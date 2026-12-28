import api, { authHeader, normalizeApiError } from "../api.js";

async function request(token, method, path, body) {
  try {
    const { data } = await api.request({
      method,
      url: `/admin/referrals${path}`,
      headers: authHeader(token),
      data: body,
    });
    return data;
  } catch (error) {
    normalizeApiError(error);
  }
}

export const getReferralSettings = (token) =>
  request(token, "get", "/settings");
export const saveReferralSettings = (token, settings) =>
  request(token, "patch", "/settings", settings);
export function listReferrals(
  token,
  { page = 1, status = "", search = "" } = {},
) {
  const query = new URLSearchParams({ page: String(page), limit: "10" });
  if (status) query.set("status", status);
  if (search.trim()) query.set("search", search.trim());
  return request(token, "get", `?${query}`);
}
export const getReferral = (token, id) =>
  request(token, "get", `/${encodeURIComponent(id)}`);
export const actOnReferral = (token, id, action, reason) =>
  request(token, "post", `/${encodeURIComponent(id)}/${action}`, { reason });
