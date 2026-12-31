const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const express = require('express');
const { once } = require('node:events');
const Product = require('../models/other/product');
const Rating = require('../models/other/productRating');
const User = require('../models/entity/user');
const { signAccessToken } = require('../utils/jwt');
const { errorHandler } = require('../middleware/errorHandler');

test('product ratings are immutable after first persisted submission', {
  skip: process.env.RUN_PRODUCT_RATING_DB_TEST !== '1',
}, async t => {
  // Deliberately ignore application connection settings; writes are disposable and loopback-only.
  const dbName = `oho_product_rating_once_qa_${process.pid}_${Date.now()}`;
  await mongoose.connect(`mongodb://127.0.0.1:27017/${dbName}`, { serverSelectionTimeoutMS: 5000 });
  let server;
  try {
    await Rating.init();
    const user = new mongoose.Types.ObjectId(), other = new mongoose.Types.ObjectId();
    const product = new mongoose.Types.ObjectId(), race = new mongoose.Types.ObjectId();
    await User.collection.insertMany([{ _id: user, name: 'Fixture', status: 'active' }, { _id: other, name: 'Other fixture', status: 'active' }]);
    await Product.collection.insertMany([product, race].map(_id => ({ _id, sku: `QA-${_id}`, name: 'Fixture product', role: 'Vendor', status: 'active', adminApproved: true })));
    const token = signAccessToken({ sub: String(user), role: 'user' });
    const otherToken = signAccessToken({ sub: String(other), role: 'user' });
    const app = express(); app.use(express.json()); app.use('/user', require('../routes/userRoutes/productRatingRoutes')); app.use(errorHandler);
    server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
    const base = `http://127.0.0.1:${server.address().port}/user`;
    async function call(id, method = 'GET', body, auth = token, alias = 'product-review') {
      const res = await fetch(`${base}/${alias}/${id}`, { method, headers: { Authorization: `Bearer ${auth}`, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
      return { status: res.status, body: await res.json() };
    }
    await t.test('first submission is stored and a fresh GET returns the saved rating', async () => {
      const first = await call(product, 'POST', { rating: 5, review: 'Original review' });
      assert.equal(first.status, 200); assert.equal(first.body.status, true);
      assert.equal((await Rating.findOne({ user, product }).lean()).rating, 5);
      const fresh = await call(product);
      assert.equal(fresh.body.data[0].rating, 5); assert.equal(fresh.body.data[0].review, 'Original review');
    });
    await t.test('duplicate POST, PUT and PATCH cannot overwrite a saved rating or review', async () => {
      for (const method of ['POST', 'PUT', 'PATCH']) {
        const res = await call(product, method, { rating: 1, review: 'Replacement' });
        assert.equal(res.status, 409); assert.equal(res.body.status, false); assert.equal(res.body.code, 'PRODUCT_ALREADY_RATED');
      }
      const saved = await Rating.findOne({ user, product }).lean();
      assert.equal(saved.rating, 5); assert.equal(saved.review, 'Original review');
    });
    await t.test('delete and legacy aliases cannot bypass one-time submission', async () => {
      for (const alias of ['product-review', 'product-rating']) {
        assert.equal((await call(product, 'DELETE', undefined, token, alias)).status, 409);
        assert.equal((await call(product, 'POST', { rating: 1 }, token, alias)).status, 409);
      }
      assert.equal(await Rating.countDocuments({ user, product }), 1);
    });
    await t.test('simultaneous first submissions create exactly one saved review', async () => {
      const results = await Promise.all(Array.from({ length: 10 }, () => call(race, 'POST', { rating: 4 })));
      assert.equal(results.filter(res => res.status === 200).length, 1);
      assert.equal(results.filter(res => res.status === 409).length, 9);
      assert.equal(await Rating.countDocuments({ user, product: race }), 1);
    });
    await t.test('another customer has a separate one-time rating and cannot overwrite the first', async () => {
      const res = await call(product, 'POST', { rating: 3, review: 'Other review' }, otherToken);
      assert.equal(res.status, 200);
      assert.equal((await call(product)).body.data[0].rating, 5);
      assert.equal((await call(product, 'GET', undefined, otherToken)).body.data[0].rating, 3);
      assert.equal(await Rating.countDocuments({ product }), 2);
    });
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});
