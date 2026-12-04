const STORAGE_KEY = "oho.referral.pending.v1";
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export function normalizeReferralCode(value: string) {
  const code = value.trim().toUpperCase();
  return /^[A-Z0-9]{10}$/.test(code) ? code : "";
}

export function savePendingReferral(value: string) {
  const code = normalizeReferralCode(value);
  if (!code) return "";
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ code, capturedAt: Date.now() }));
  } catch {
    // The visible registration input remains usable when storage is unavailable.
  }
  return code;
}

export function readPendingReferral() {
  try {
    const pending = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (!pending || !Number.isFinite(pending.capturedAt) || pending.capturedAt > Date.now() || Date.now() - pending.capturedAt > MAX_AGE_MS) {
      localStorage.removeItem(STORAGE_KEY);
      return "";
    }
    return normalizeReferralCode(String(pending.code || ""));
  } catch {
    return "";
  }
}

export function clearPendingReferral() {
  try { localStorage.removeItem(STORAGE_KEY); } catch { /* Optional browser storage. */ }
}

export function captureReferralFromLocation() {
  const match = /^\/refer\/([^/]+)\/?$/.exec(location.pathname);
  const params = new URLSearchParams(location.search);
  const code = match?.[1] || params.get("ref") || params.get("referralCode");
  if (code) savePendingReferral(code);
}
