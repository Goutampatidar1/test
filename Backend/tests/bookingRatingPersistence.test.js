const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const express = require('express');
const { once } = require('node:events');
const Order = require('../models/other/venueOrder');
const Venue = require('../models/other/venue');
const Rating = require('../models/other/venueRating');
const User = require('../models/entity/user');
const { signAccessToken } = require('../utils/jwt');
const { errorHandler } = require('../middleware/errorHandler');

test('booking rating persistence, authorization, validation and concurrent duplicates', { skip: process.env.RUN_BOOKING_RATING_DB_TEST !== '1' }, async t => {
  // Never use application DB configuration: every write targets a disposable loopback DB.
  const dbName = `oho_booking_rating_qa_${process.pid}_${Date.now()}`;
  await mongoose.connect(`mongodb://127.0.0.1:27017/${dbName}`, { serverSelectionTimeoutMS: 5000 });
  let server;
  try {
    await Rating.init();
    const customer = new mongoose.Types.ObjectId(), other = new mongoose.Types.ObjectId(), venue = new mongoose.Types.ObjectId();
    await User.collection.insertMany([{ _id: customer, name: 'Fixture', status: 'active' }, { _id: other, name: 'Other fixture', status: 'active' }]);
    await Venue.collection.insertOne({ _id: venue, name: 'Fixture venue', status: 'active', adminApproved: true });
    const makeOrder = (orderStatus = 'delivered') => Order.create({ user: customer, orderNumber: `QA-${new mongoose.Types.ObjectId()}`, orderStatus, paymentMethod: 'cod', paymentStatus: 'pending', subTotal: 0, grandTotal: 0, items: [{ venue, name: 'Fixture', quantity: 1, unitPrice: 0, totalPrice: 0, bookingDate: new Date('2099-01-01') }] });
    const completed = await makeOrder(), incomplete = await makeOrder('confirmed'), unrated = await makeOrder(), race = await makeOrder();
    const app = express(); app.use(express.json());
    app.use('/user', require('../routes/userRoutes/venueRatingRoutes'));
    app.use('/user', require('../routes/userRoutes/venueBookingRoutes')); app.use(errorHandler);
    server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
    const base = `http://127.0.0.1:${server.address().port}/user`;
    const token = signAccessToken({ sub: String(customer), role: 'user' }), otherToken = signAccessToken({ sub: String(other), role: 'user' });
    async function call(path, body, auth = token) {
      const res = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${auth}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
      return { status: res.status, body: await res.json() };
    }
    const submit = (id, body, auth) => call(`/booking-rating/${id}`, body, auth);
    await t.test('authentication and booking ownership', async () => {
      assert.equal((await submit(completed.id, { rating: 5 }, '')).status, 401);
      assert.equal((await submit(completed.id, { rating: 5 }, otherToken)).status, 404);
    });
    await t.test('incomplete booking and invalid ratings or review', async () => {
      assert.equal((await submit(incomplete.id, { rating: 5 })).status, 400);
      for (const rating of [0, 6, 4.5, '5', null, true]) assert.equal((await submit(unrated.id, { rating })).status, 400);
      assert.equal((await submit(unrated.id, { rating: 5, review: Array(51).fill('word').join(' ') })).status, 400);
      assert.equal((await submit(unrated.id, { rating: 5, review: {} })).status, 400);
    });
    await t.test('success persisted before response and fresh GET detail/history', async () => {
      const saved = await submit(completed.id, { rating: 5, review: ' Great venue ' });
      assert.equal(saved.status, 200); assert.equal(saved.body.status, true);
      assert.equal((await Rating.findOne({ booking: completed._id }).lean()).rating, 5);
      const detail = await call(`/booking-detail/${completed.id}`);
      assert.equal(detail.status, 200); assert.equal(detail.body.data[0].myRating, 5); assert.equal(detail.body.data[0].myReview, 'Great venue');
      const fresh = await call('/booking-history?limit=50');
      const rated = fresh.body.data.find(row => String(row.orderId) === completed.id), empty = fresh.body.data.find(row => String(row.orderId) === unrated.id);
      assert.equal(rated.myRating, 5); assert.equal(rated.myReview, 'Great venue'); assert.equal(empty.myRating, null); assert.equal(empty.myReview, '');
      assert.equal((await call(`/booking-detail/${completed.id}`, undefined, otherToken)).status, 404);
      assert.equal((await call('/booking-history', undefined, otherToken)).body.data.length, 0);
    });
    await t.test('duplicate rejection preserves original', async () => {
      const duplicate = await submit(completed.id, { rating: 1 });
      assert.equal(duplicate.status, 409); assert.equal(duplicate.body.status, false); assert.equal(duplicate.body.code, 'BOOKING_ALREADY_RATED');
      assert.equal((await Rating.findOne({ booking: completed._id }).lean()).rating, 5);
    });
    await t.test('simultaneous submissions create exactly one record', async () => {
      const results = await Promise.all(Array.from({ length: 12 }, () => submit(race.id, { rating: 4 })));
      assert.equal(results.filter(r => r.status === 200).length, 1); assert.equal(results.filter(r => r.status === 409).length, 11);
      assert.equal(await Rating.countDocuments({ booking: race._id, user: customer }), 1);
    });
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});
