/**
 * Fast2SMS DLT OTP delivery.
 * Docs: https://docs.fast2sms.com/reference/dlt-sms-single
 *
 * Settings (API key, Sender ID, Message ID) live in the SmsSetting document and are
 * managed from the admin panel (App Settings → SMS). The API key never leaves the server:
 * it is not logged, not returned by any API, and not read from .env.
 */
const AppError = require("./AppError");
const SmsSetting = require("../models/other/smsSetting");
const crypto = require("node:crypto");
const timers = require("node:timers/promises");

const FAST2SMS_URL = "https://www.fast2sms.com/dev/bulkV2";
const SMART_OTP_URL = "https://www.fast2sms.com/dev/otp/send";
const SEND_TIMEOUT_MS = 10 * 1000;
const MIN_SEND_DELAY_MS = 21 * 1000;
const MAX_SEND_DELAY_MS = 40 * 1000;
const inFlightPhones = new Set();
const DEFAULT_SENDER_ID = "DPHUBM";
const DEFAULT_MESSAGE_ID = "204281";
const SETTINGS_KEY = "default";

const SENDER_ID_REGEX = /^[A-Z]{6}$/;
const MESSAGE_ID_REGEX = /^\d{1,12}$/;
const MOBILE_REGEX = /^[6-9]\d{9}$/;

const UNAVAILABLE_MESSAGE = "Could not send OTP right now. Please try again in a moment.";

function maskPhone(phone) {
  const digits = String(phone || "");
  return digits.length >= 4 ? `******${digits.slice(-4)}` : "******";
}

/** Admin-safe view: never includes the API key. */
function toPublicSmsSettings(doc) {
  return {
    provider: "fast2sms",
    route: "dlt",
    sender_id: doc?.sender_id || DEFAULT_SENDER_ID,
    message_id: doc?.message_id || DEFAULT_MESSAGE_ID,
    api_key_configured: Boolean(String(doc?.api_key || "").trim()),
    updatedAt: doc?.updatedAt || null,
  };
}

async function loadSmsSettingsWithKey() {
  return SmsSetting.findOne({ key: SETTINGS_KEY }).select("+api_key").lean();
}

/**
 * Partial update. Blank / missing api_key keeps the stored key.
 * @returns admin-safe settings
 */
async function updateSmsSettings(input = {}) {
  const $set = {};

  if (input.sender_id !== undefined) {
    const senderId = String(input.sender_id ?? "").trim().toUpperCase();
    if (!SENDER_ID_REGEX.test(senderId)) {
      throw new AppError("Sender ID must be exactly 6 letters (e.g. DPHUBM)", 400);
    }
    $set.sender_id = senderId;
  }

  if (input.message_id !== undefined) {
    const messageId = String(input.message_id ?? "").trim();
    if (!MESSAGE_ID_REGEX.test(messageId)) {
      throw new AppError("Fast2SMS Message ID must be numeric (e.g. 204281)", 400);
    }
    $set.message_id = messageId;
  }

  if (input.api_key !== undefined && input.api_key !== null) {
    const apiKey = String(input.api_key).trim();
    if (apiKey) {
      if (apiKey.length < 20 || apiKey.length > 200 || /\s/.test(apiKey)) {
        throw new AppError("Fast2SMS API key looks invalid", 400);
      }
      $set.api_key = apiKey;
    }
  }

  const doc = await SmsSetting.findOneAndUpdate(
    { key: SETTINGS_KEY },
    Object.keys($set).length ? { $set } : {},
    { upsert: true, new: true, setDefaultsOnInsert: true, runValidators: true }
  )
    .select("+api_key")
    .lean();

  return toPublicSmsSettings(doc);
}

async function getSmsSettingsForAdmin() {
  return toPublicSmsSettings(await loadSmsSettingsWithKey());
}

/**
 * Send the app-generated OTP through the approved Fast2SMS DLT template.
 * Resolves only when Fast2SMS accepts the request (`return: true`); otherwise throws AppError.
 * @param {string} phone normalized 10-digit Indian mobile
 * @param {string} otp OTP exactly as stored for verification (leading zeros kept)
 */
async function sendOtpSms(phone, otp, { smartTemplateId } = {}) {
  const phoneDigits = String(phone ?? "");
  const otpValue = String(otp ?? "");
  if (!MOBILE_REGEX.test(phoneDigits)) {
    throw new AppError("Invalid phone number", 400);
  }
  if (!/^\d{4,8}$/.test(otpValue)) {
    throw new Error("sendOtpSms: OTP must be 4-8 digits");
  }

  if (require("./otp").isFixedOtpPhone(phoneDigits)) return { accepted: false, skipped: "fixed_otp_phone" };
  if (inFlightPhones.has(phoneDigits)) {
    throw new AppError("A verification code is already being sent. Please wait before trying again.", 429, "SMS_IN_PROGRESS");
  }
  inFlightPhones.add(phoneDigits);
  try {
    const settings = await loadSmsSettingsWithKey();
    const apiKey = String(settings?.api_key || "").trim();
    const senderId = settings?.sender_id || DEFAULT_SENDER_ID;
    const messageId = settings?.message_id || DEFAULT_MESSAGE_ID;

    if (!apiKey) {
      console.error("[sms] Fast2SMS is not configured (no API key saved in admin SMS settings)");
      throw new AppError(UNAVAILABLE_MESSAGE, 503, "SMS_NOT_CONFIGURED");
    }

    const body = smartTemplateId ? {
      mobile: phoneDigits,
      otp_id: smartTemplateId,
      otp: otpValue,
      otp_length: otpValue.length,
      otp_expiry: require("./otp").OTP_TTL_MS / 60000,
    } : {
      route: "dlt",
      sender_id: senderId,
      message: Number(messageId),
      variables_values: otpValue,
      numbers: phoneDigits,
    };

    // Keep this request open until the delayed provider call has actually succeeded.
    // The provider's timeout starts only after the intentional outgoing delay.
    await timers.setTimeout(crypto.randomInt(MIN_SEND_DELAY_MS, MAX_SEND_DELAY_MS + 1));
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS);
    let response;
    let data = null;
    try {
      response = await fetch(smartTemplateId ? SMART_OTP_URL : FAST2SMS_URL, {
        method: "POST",
        headers: {
          authorization: apiKey,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      const text = await response.text();
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        data = null;
      }
    } catch (err) {
      if (controller.signal.aborted || err?.name === "AbortError") {
        console.error(`[sms] Fast2SMS timed out after ${SEND_TIMEOUT_MS}ms for ${maskPhone(phoneDigits)}`);
        throw new AppError(UNAVAILABLE_MESSAGE, 504, "SMS_TIMEOUT");
      }
      console.error(`[sms] Fast2SMS request failed for ${maskPhone(phoneDigits)}: ${err?.code || err?.name || "error"}`);
      throw new AppError(UNAVAILABLE_MESSAGE, 502, "SMS_SEND_FAILED");
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok || data?.return !== true) {
      console.error(
        `[sms] Fast2SMS rejected OTP for ${maskPhone(phoneDigits)}: HTTP ${response.status}` +
          ` status_code=${data?.status_code ?? "-"}`
      );
      throw new AppError(UNAVAILABLE_MESSAGE, 502, "SMS_SEND_FAILED");
    }

    const requestId = data.request_id ? String(data.request_id) : "";
    console.log(`[sms] Fast2SMS accepted OTP for ${maskPhone(phoneDigits)} request_id=${requestId || "-"}`);
    return { accepted: true, requestId };
  } finally {
    inFlightPhones.delete(phoneDigits);
  }
}

/**
 * Shared OTP delivery for auth flows: call BEFORE saving the OTP so a failed send leaves
 * earlier OTP state (and resend cooldowns) untouched.
 * - Fixed-OTP demo numbers (utils/otp.js) never get an SMS.
 * - Local development without a saved key continues (OTP is returned by devOnlyOtp there).
 */
async function deliverOtpBySms(phone, otp) {
  const { isFixedOtpPhone } = require("./otp");
  if (isFixedOtpPhone(phone)) return { accepted: false, skipped: "fixed_otp_phone" };
  try {
    return await sendOtpSms(phone, otp);
  } catch (err) {
    if (err?.errorCode === "SMS_NOT_CONFIGURED" && process.env.NODE_ENV === "development") {
      console.warn("[sms] development: SMS not configured, OTP returned in API response only");
      return { accepted: false, skipped: "dev_not_configured" };
    }
    throw err;
  }
}

module.exports = {
  deliverOtpBySms,
  FAST2SMS_URL,
  SMART_OTP_URL,
  SEND_TIMEOUT_MS,
  MIN_SEND_DELAY_MS,
  MAX_SEND_DELAY_MS,
  DEFAULT_SENDER_ID,
  DEFAULT_MESSAGE_ID,
  sendOtpSms,
  updateSmsSettings,
  getSmsSettingsForAdmin,
  toPublicSmsSettings,
  maskPhone,
};
