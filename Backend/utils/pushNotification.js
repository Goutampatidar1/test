/**
 * Firebase Cloud Messaging via Admin SDK (firebase-admin v14+ modular API).
 *
 * Credentials (first match wins):
 * 1. FIREBASE_SERVICE_ACCOUNT_JSON — full service-account JSON string
 * 2. FIREBASE_SERVICE_ACCOUNT_PATH or GOOGLE_APPLICATION_CREDENTIALS — path to JSON file
 * 3. Backend/config/firebase-service-account.json (default local path)
 *
 * Legacy FCM_SERVER_KEY is no longer used (HTTP legacy API is deprecated).
 */

const fs = require("fs");
const path = require("path");

let messaging = null;
let initAttempted = false;
let initError = null;
let projectId = null;

function backendRootDir() {
  // utils/ -> Backend/  (stable even when PM2 cwd is not the Backend folder)
  return path.join(__dirname, "..");
}

function resolveServiceAccountPath() {
  const fromEnv = String(
    process.env.FIREBASE_SERVICE_ACCOUNT_PATH || process.env.GOOGLE_APPLICATION_CREDENTIALS || ""
  ).trim();
  const fallback = path.join(backendRootDir(), "config", "firebase-service-account.json");
  if (!fromEnv) return fallback;

  if (path.isAbsolute(fromEnv)) return fromEnv;

  // Prefer Backend-root-relative path (./config/...), then fall back to process.cwd().
  const fromBackendRoot = path.resolve(backendRootDir(), fromEnv);
  if (fs.existsSync(fromBackendRoot)) return fromBackendRoot;

  const fromCwd = path.resolve(process.cwd(), fromEnv);
  if (fs.existsSync(fromCwd)) return fromCwd;

  return fromBackendRoot;
}

function loadServiceAccount() {
  const inline = String(process.env.FIREBASE_SERVICE_ACCOUNT_JSON || "").trim();
  if (inline) {
    try {
      return JSON.parse(inline);
    } catch {
      throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON");
    }
  }

  const filePath = resolveServiceAccountPath();
  if (!fs.existsSync(filePath)) {
    throw new Error(
      `Firebase service account not found at ${filePath}. Set FIREBASE_SERVICE_ACCOUNT_PATH or place config/firebase-service-account.json`
    );
  }
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function getMessagingClient() {
  if (messaging) return messaging;
  if (initAttempted) return null;
  initAttempted = true;

  try {
    const { initializeApp, getApps, cert } = require("firebase-admin/app");
    const { getMessaging } = require("firebase-admin/messaging");

    const serviceAccount = loadServiceAccount();
    projectId = serviceAccount.project_id || null;

    const app =
      getApps().length > 0
        ? getApps()[0]
        : initializeApp({
            credential: cert(serviceAccount),
            projectId: serviceAccount.project_id,
          });

    messaging = getMessaging(app);
    initError = null;
    return messaging;
  } catch (error) {
    initError = error.message || "firebase_init_failed";
    messaging = null;
    projectId = null;
    return null;
  }
}

function toStringData(data = {}) {
  return Object.fromEntries(
    Object.entries(data || {}).map(([key, value]) => [key, String(value ?? "")])
  );
}

async function sendFcmNotification(token, { title, body, data = {} } = {}) {
  const deviceToken = String(token || "").trim();
  if (!deviceToken) {
    return { sent: false, reason: "missing_token" };
  }

  const fcm = getMessagingClient();
  if (!fcm) {
    return { sent: false, reason: initError || "not_configured" };
  }

  const notificationTitle = String(title || "Notification").slice(0, 120);
  const notificationBody = String(body || "").slice(0, 500);
  const stringData = toStringData(data);

  try {
    const messageId = await fcm.send({
      token: deviceToken,
      notification: {
        title: notificationTitle,
        body: notificationBody,
      },
      data: stringData,
      android: {
        priority: "high",
        notification: {
          sound: "default",
          channelId: "default",
        },
      },
      apns: {
        payload: {
          aps: {
            sound: "default",
          },
        },
      },
    });

    return { sent: true, result: { messageId } };
  } catch (error) {
    return {
      sent: false,
      reason: error?.errorInfo?.code || error.message || "fcm_request_failed",
      result: {
        code: error?.errorInfo?.code || null,
        message: error.message || null,
      },
    };
  }
}

function getFirebasePushStatus() {
  const fcm = getMessagingClient();
  return {
    configured: Boolean(fcm),
    error: fcm ? null : initError || "not_configured",
    projectId: fcm ? projectId : null,
  };
}

module.exports = {
  sendFcmNotification,
  getFirebasePushStatus,
};
