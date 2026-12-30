# Customer booking ratings

`POST /api/user/booking-rating/:bookingId` requires a customer Bearer access token.

Body: `{ "rating": 5, "review": "Optional review" }`.

- Booking must belong to this customer and be completed according to the existing booking-status rules (delivered, or past booking dates; cancelled/refunded bookings are excluded).
- Rating must be a JSON integer from 1 to 5. Review is optional, trimmed, limited to 50 whitespace-separated words and the existing 1,000-character review storage limit.
- HTTP 200: `{ status: true, message: "Booking rating submitted", data: [{ bookingId, venueId, rating, review, ... }] }`. The rating has been saved before this response.
- HTTP 409 duplicate: `{ status: false, message: "You have already rated this booking", data: [], code: "BOOKING_ALREADY_RATED" }`. Concurrent submissions are protected by the existing unique `{ user, booking }` database index.
- HTTP 400: invalid rating/review or incomplete/cancelled booking. HTTP 401: missing/invalid customer authentication. HTTP 404: unknown booking or another customer's booking.

Fresh `GET /api/user/booking-detail/:bookingId` data item and every `GET /api/user/booking-history` data item include `myRating` (integer or null) and `myReview` (string or empty string), scoped to the authenticated customer. Detail includes `myVenueReview` for the previously returned richer review object, and `canRate` is false after rating. Existing separate venue-review edit/delete endpoints retain their contracts.

Local verification: `RUN_BOOKING_RATING_DB_TEST=1 npm test` from Backend. The integration test writes only to an automatically named disposable MongoDB database on 127.0.0.1:27017 and drops it afterwards. The ordinary test command skips this optional database test when the variable is absent.

Actual-device acceptance remains pending: submit a rating for a completed fixture booking, close/reopen the screen, confirm `Your rating: N` replaces the rating button, then confirm retry and API errors do not falsely show success. No production booking or device was used during local verification.
