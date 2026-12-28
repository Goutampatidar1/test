const { asyncHandler } = require("../../utils/asyncHandler");
const { getSmsSettingsForAdmin, updateSmsSettings } = require("../../utils/smsGateway");

/** GET /api/admin/misc/sms-settings — never returns the API key. */
exports.getSmsSettings = asyncHandler(async (req, res) => {
  res.json({
    message: "SMS settings fetched",
    data: await getSmsSettingsForAdmin(),
  });
});

/**
 * PATCH /api/admin/misc/sms-settings  { api_key?, sender_id?, message_id? }
 * Independent of the app-config document. A blank api_key keeps the saved key.
 */
exports.updateSmsSettings = asyncHandler(async (req, res) => {
  const { api_key, sender_id, message_id } = req.body || {};
  const data = await updateSmsSettings({ api_key, sender_id, message_id });
  res.json({
    message: "SMS settings saved",
    data,
  });
});
