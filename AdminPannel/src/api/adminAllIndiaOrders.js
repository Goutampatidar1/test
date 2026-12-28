import api, { authHeader, normalizeApiError } from "../api.js";

export async function adminListAllIndiaOrders(
  token,
  { page = 1, limit = 10, search = "", status = "" } = {},
) {
  const query = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  if (search.trim()) query.set("search", search.trim());
  if (status) query.set("status", status);
  try {
    const { data } = await api.get(`/admin/all-india-orders?${query}`, {
      headers: authHeader(token),
    });
    return data;
  } catch (error) {
    normalizeApiError(error);
  }
}

export async function adminGetAllIndiaOrder(token, orderId) {
  try {
    const { data } = await api.get(
      `/admin/all-india-orders/${encodeURIComponent(orderId)}`,
      { headers: authHeader(token) },
    );
    return data.order;
  } catch (error) {
    normalizeApiError(error);
  }
}

export async function adminUpdateAllIndiaOrder(token, orderId, status) {
  try {
    const { data } = await api.patch(
      `/admin/all-india-orders/${encodeURIComponent(orderId)}`,
      { status },
      { headers: authHeader(token) },
    );
    return data.order;
  } catch (error) {
    normalizeApiError(error);
  }
}
