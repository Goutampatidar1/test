const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const express = require('express');
const { once } = require('node:events');
const Vendor = require('../models/entity/vendor');
const Service = require('../models/entity/venueVendor');
const Withdrawal = require('../models/other/vendorWithdrawalRequest');
const { signAccessToken } = require('../utils/jwt');
const { errorHandler } = require('../middleware/errorHandler');

const bank = { bankName: 'Fixture Bank', branchName: 'Fixture Branch', accountType: 'Savings' };
function bankSnapshot(doc) {
  return { bankName: doc.bankName, branchName: doc.branchName, accountType: doc.accountType,
    accountNumber: doc.accountNumber ?? doc.accountNo, ifsc: doc.ifscCode ?? doc.ifsc };
}

test('vendor account holder PATCH/GET and persisted withdrawal bank validation', {
  skip: process.env.RUN_VENDOR_BANK_DB_TEST !== '1',
}, async t => {
  // All writes are restricted to a disposable loopback DB, never the configured application DB.
  const dbName = `oho_vendor_bank_qa_${process.pid}_${Date.now()}`;
  await mongoose.connect(`mongodb://127.0.0.1:27017/${dbName}`, { serverSelectionTimeoutMS: 5000 });
  let server;
  try {
    const shop = await Vendor.create({ name: 'Fixture Shop', phone: '9000011101', status: 'active',
      walletBalance: 1000, ...bank, accountNo: '00123456789', ifsc: 'TEST0001234' });
    const profileShop = await Vendor.create({ name: 'Fixture Profile Shop', phone: '9000011102', status: 'active',
      walletBalance: 500, ...bank, accountNo: '00987654321', ifsc: 'TEST0004321' });
    const service = await Service.create({ name: 'Fixture Service', phone: '9000011103', status: 'active',
      ...bank, accountNumber: '00111222333', ifscCode: 'TEST0009876' });
    const otherService = await Service.create({ name: 'Other Fixture Service', phone: '9000011104', status: 'active',
      ...bank, accountHolderName: 'Other owner', accountNumber: '00444555666', ifscCode: 'TEST0007654' });
    const originalShopBank = bankSnapshot(shop), originalServiceBank = bankSnapshot(service);
    const tokens = {
      shop: signAccessToken({ sub: shop.id, role: 'vendor' }),
      profile: signAccessToken({ sub: profileShop.id, role: 'vendor' }),
      service: signAccessToken({ sub: service.id, role: 'venueVendor' }),
      other: signAccessToken({ sub: otherService.id, role: 'venueVendor' }),
    };
    const app = express(); app.use(express.json());
    app.use('/api/vendor/auth', require('../routes/vendorRoutes/authRoutes'));
    app.use('/api/vendor/profile', require('../routes/vendorRoutes/profileRoutes'));
    app.use('/api/vendor/wallet', require('../routes/vendorRoutes/walletRoutes'));
    app.use('/api/venue-vendor/auth', require('../routes/venueVendorRoutes/authRoutes'));
    app.use(errorHandler);
    server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
    const base = `http://127.0.0.1:${server.address().port}/api`;
    async function call(path, token, body, method = body ? 'PATCH' : 'GET') {
      const multipart = body instanceof FormData;
      const res = await fetch(base + path, { method,
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(!multipart && body ? { 'Content-Type': 'application/json' } : {}) },
        ...(body ? { body: multipart ? body : JSON.stringify(body) } : {}) });
      return { status: res.status, body: await res.json() };
    }
    const profile = res => res.body.user ?? res.body.data?.[0]?.user;

    await t.test('service camelCase persists to database and fresh GET; existing bank data survives', async () => {
      const updated = await call('/venue-vendor/auth/me', tokens.service, { accountHolderName: '  Service Account Owner  ' });
      assert.equal(updated.status, 200); assert.equal(profile(updated).accountHolderName, 'Service Account Owner');
      const stored = await Service.findById(service._id).lean();
      assert.equal(stored.accountHolderName, 'Service Account Owner'); assert.deepEqual(bankSnapshot(stored), originalServiceBank);
      assert.equal(profile(await call('/venue-vendor/auth/me', tokens.service)).accountHolderName, 'Service Account Owner');
      await call('/venue-vendor/auth/me', tokens.service, { businessDescription: 'Updated fixture description' });
      const fresh = profile(await call('/venue-vendor/auth/me', tokens.service));
      assert.equal(fresh.accountHolderName, 'Service Account Owner'); assert.deepEqual(bankSnapshot(fresh), originalServiceBank);
    });
    await t.test('service multipart alias works and camelCase takes precedence', async () => {
      const body = new FormData(); body.set('account_holder_name', '  Multipart Owner  ');
      assert.equal((await call('/venue-vendor/auth/me', tokens.service, body)).status, 200);
      assert.equal(profile(await call('/venue-vendor/auth/me', tokens.service)).accountHolderName, 'Multipart Owner');
      await call('/venue-vendor/auth/me', tokens.service, { accountHolderName: 'Camel Owner', account_holder_name: 'Alias Owner' });
      assert.equal(profile(await call('/venue-vendor/auth/me', tokens.service)).accountHolderName, 'Camel Owner');
    });
    await t.test('authentication and account isolation remain enforced', async () => {
      assert.equal((await call('/venue-vendor/auth/me', '', { accountHolderName: 'Rejected' })).status, 401);
      assert.equal((await call('/venue-vendor/auth/me', tokens.shop, { accountHolderName: 'Rejected' })).status, 403);
      assert.equal((await call('/vendor/auth/me', tokens.service, { accountHolderName: 'Rejected' })).status, 403);
      assert.equal(profile(await call('/venue-vendor/auth/me', tokens.other)).accountHolderName, 'Other owner');
      // Service JWTs do not gain withdrawal permissions through this profile fix.
      assert.equal((await call('/vendor/wallet/withdraw', tokens.service, { amount: 100 }, 'POST')).status, 403);
    });
    await t.test('shop withdrawal rejects missing persisted name even if supplied in withdrawal body', async () => {
      const res = await call('/vendor/wallet/withdraw', tokens.shop, { amount: 100, accountHolderName: 'Unpersisted Name' }, 'POST');
      assert.equal(res.status, 400); assert.equal(res.body.status, false); assert.match(res.body.message, /account holder name/);
      assert.equal(await Withdrawal.countDocuments({ vendor: shop._id }), 0);
      assert.equal((await Vendor.findById(shop._id)).walletBalance, 1000);
    });
    await t.test('shop auth PATCH then GET then withdrawal uses saved name and preserves bank fields', async () => {
      assert.equal((await call('/vendor/auth/me', tokens.shop, { accountHolderName: '  Shop Account Owner  ' })).status, 200);
      const get = await call('/vendor/auth/me', tokens.shop);
      assert.equal(profile(get).accountHolderName, 'Shop Account Owner'); assert.deepEqual(bankSnapshot(profile(get)), originalShopBank);
      const mobile = await call('/vendor/auth/me?format=mobile', tokens.shop);
      assert.equal(profile(mobile).accountHolderName, 'Shop Account Owner');
      await call('/vendor/auth/me', tokens.shop, { businessName: 'Updated Fixture Shop' });
      assert.equal(profile(await call('/vendor/auth/me', tokens.shop)).accountHolderName, 'Shop Account Owner');
      const response = await call('/vendor/wallet/withdraw', tokens.shop, { amount: 100, accountHolderName: 'Forged Override' }, 'POST');
      assert.equal(response.status, 200); assert.equal(response.body.status, true);
      const withdrawal = await Withdrawal.findOne({ vendor: shop._id }).lean();
      assert.equal(withdrawal.bankAccountName, 'Shop Account Owner'); assert.equal(withdrawal.accountNumber, '00123456789');
      assert.equal(withdrawal.ifscCode, originalShopBank.ifsc); assert.equal(withdrawal.bankName, bank.bankName);
      assert.equal((await Vendor.findById(shop._id)).walletBalance, 900);
    });
    await t.test('existing shop profile alias PATCH/GET still supports withdrawal', async () => {
      assert.equal((await call('/vendor/profile', tokens.profile, { account_holder_name: '  Profile Account Owner  ' })).status, 200);
      assert.equal(profile(await call('/vendor/profile', tokens.profile)).accountHolderName, 'Profile Account Owner');
      assert.equal(profile(await call('/vendor/auth/me', tokens.profile)).accountHolderName, 'Profile Account Owner');
      const res = await call('/vendor/wallet/withdraw', tokens.profile, { amount: 50 }, 'POST');
      assert.equal(res.status, 200); assert.equal(res.body.status, true);
      assert.equal((await Withdrawal.findOne({ vendor: profileShop._id }).lean()).bankAccountName, 'Profile Account Owner');
    });
    await t.test('explicit empty service name clears only that field', async () => {
      await call('/venue-vendor/auth/me', tokens.service, { accountHolderName: '' });
      const fresh = profile(await call('/venue-vendor/auth/me', tokens.service));
      assert.equal(fresh.accountHolderName, null); assert.deepEqual(bankSnapshot(fresh), originalServiceBank);
    });
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});
