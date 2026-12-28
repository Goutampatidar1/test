const mongoose = require("mongoose");

/**
 * Singleton SMS gateway settings (one document, key = "default").
 * The API key is never selected by default: read it only with `.select("+api_key")`
 * inside the SMS gateway helper, and never return it from any API.
 */
const smsSettingSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      default: "default",
      unique: true,
      immutable: true,
    },
    provider: {
      type: String,
      enum: ["fast2sms"],
      default: "fast2sms",
    },
    route: {
      type: String,
      enum: ["dlt"],
      default: "dlt",
    },
    api_key: {
      type: String,
      default: "",
      select: false,
    },
    /** DLT-approved Sender ID (header), e.g. DPHUBM */
    sender_id: {
      type: String,
      default: "DPHUBM",
      trim: true,
    },
    /** Fast2SMS Message ID of the approved DLT template (numeric, kept as a string) */
    message_id: {
      type: String,
      default: "204281",
      trim: true,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

module.exports = mongoose.model("SmsSetting", smsSettingSchema);
