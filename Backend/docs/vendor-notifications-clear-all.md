# Clear vendor notifications

- Shop: `DELETE /api/vendor/notifications/clear-all`
- Service: `DELETE /api/venue-vendor/notifications/clear-all`
- Header: `Authorization: Bearer <matching account token>`
- No body or pagination parameters required.

HTTP 200:

```json
{
  "status": true,
  "message": "Notifications cleared successfully",
  "unreadCount": 0
}
```

The operation soft-deletes the authenticated account's existing inbox notifications
across all pages and records account-specific dismissals for existing admin broadcasts.
It does not delete shared broadcasts, orders, or another account's notifications.
Repeated calls succeed, including when the inbox is empty.

For a both-mode vendor, call the shop endpoint with the shop token and the service
endpoint with the service token. Each inbox remains independent.

Notifications arriving after the clear snapshot remain visible. The response's zero
count acknowledges the cleared snapshot; refresh GET after clearing to obtain any
new arrivals and their current unread count. Do not keep a permanent local empty flag.

Refresh using `GET /api/vendor/notifications` or
`GET /api/venue-vendor/notifications`. Empty lists return `status:true`, `data:[]`,
and `unreadCount:0`. Invalid/missing credentials return 401; a token for the wrong
account role returns 403.
