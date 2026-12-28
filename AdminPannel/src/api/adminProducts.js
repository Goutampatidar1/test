import api, { authHeader, normalizeApiError } from "../api.js";

function createProductsApi(basePath) {
  async function adminListProducts(
    token,
    {
      page = 1,
      limit = 10,
      status,
      search,
      role,
      addedById,
      category,
      subCategory,
      variantType,
      adminApproved,
    } = {}
  ) {
    const q = new URLSearchParams();
    q.set("page", String(page));
    q.set("limit", String(limit));
    if (status) q.set("status", String(status));
    if (search && String(search).trim()) q.set("search", String(search).trim());
    if (role) q.set("role", String(role));
    if (addedById) q.set("addedById", String(addedById));
    if (category) q.set("category", String(category));
    if (subCategory) q.set("subCategory", String(subCategory));
    if (variantType) q.set("variantType", String(variantType));
    if (adminApproved !== undefined && adminApproved !== "") {
      q.set("adminApproved", String(adminApproved));
    }

    try {
      const { data } = await api.get(`${basePath}?${q}`, { headers: authHeader(token) });
      return {
        products: Array.isArray(data.products) ? data.products : [],
        pagination: data.pagination ?? { page, limit, total: 0, pages: 1 },
      };
    } catch (error) {
      normalizeApiError(error);
    }
  }

  async function adminGetProductById(token, id) {
    try {
      const { data } = await api.get(`${basePath}/${encodeURIComponent(id)}`, {
        headers: authHeader(token),
      });
      return data;
    } catch (error) {
      normalizeApiError(error);
    }
  }

  async function adminCreateProduct(token, fields) {
    try {
      const isFormData = typeof FormData !== "undefined" && fields instanceof FormData;
      const { data } = await api.post(
        basePath,
        isFormData
          ? fields
          : {
              ...fields,
              combinations: Array.isArray(fields.combinations) ? fields.combinations : [],
            },
        { headers: authHeader(token) }
      );
      return data.product;
    } catch (error) {
      normalizeApiError(error);
    }
  }

  async function adminUpdateProduct(token, id, fields) {
    try {
      const isFormData = typeof FormData !== "undefined" && fields instanceof FormData;
      const { data } = await api.patch(
        `${basePath}/${encodeURIComponent(id)}`,
        isFormData
          ? fields
          : {
              ...fields,
              ...(fields.combinations !== undefined
                ? { combinations: Array.isArray(fields.combinations) ? fields.combinations : [] }
                : {}),
            },
        { headers: authHeader(token) }
      );
      return data.product;
    } catch (error) {
      normalizeApiError(error);
    }
  }

  async function adminDeleteProduct(token, id) {
    try {
      await api.delete(`${basePath}/${encodeURIComponent(id)}`, {
        headers: authHeader(token),
      });
    } catch (error) {
      normalizeApiError(error);
    }
  }

  async function adminApproveProduct(token, id) {
    try {
      const { data } = await api.post(`${basePath}/${encodeURIComponent(id)}/approve`, null, {
        headers: authHeader(token),
      });
      return data.product;
    } catch (error) {
      normalizeApiError(error);
    }
  }

  async function adminRejectProduct(token, id) {
    try {
      const { data } = await api.post(`${basePath}/${encodeURIComponent(id)}/reject`, null, {
        headers: authHeader(token),
      });
      return data.product;
    } catch (error) {
      normalizeApiError(error);
    }
  }

  return { adminListProducts, adminGetProductById, adminCreateProduct, adminUpdateProduct, adminDeleteProduct, adminApproveProduct, adminRejectProduct };
}

const productsApi = createProductsApi("/admin/products");
const allIndiaProductsApi = createProductsApi("/admin/all-india-products");

export function getAdminProductsApi(catalogue = "local") {
  return catalogue === "all-india" ? allIndiaProductsApi : productsApi;
}

export const { adminListProducts, adminGetProductById, adminCreateProduct, adminUpdateProduct, adminDeleteProduct, adminApproveProduct, adminRejectProduct } = productsApi;
