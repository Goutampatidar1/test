import { request, type Option, type Product } from "../shop/api";

export type AllIndiaProduct = Product & {
  isDemo: boolean;
  discountType?: "percentage" | "flat";
  discountValue?: number;
  finalPrice?: number;
  stock?: number;
  shortDescription?: string;
  images?: string[];
};

export type AllIndiaCatalogue = {
  data: AllIndiaProduct[];
  categories: Option[];
  pagination: { page: number; pages: number; total: number; limit: number };
};

export function allIndiaPath(product: { _id: string }) {
  return "/all-india/products/" + encodeURIComponent(product._id);
}

export async function getAllIndiaCatalogue(
  params: URLSearchParams,
  signal: AbortSignal,
) {
  const response = await request<AllIndiaProduct>(
    "/website/all-india-products?" + params,
    "",
    undefined,
    signal,
  );
  return {
    data: response.data,
    categories: response.categories || [],
    pagination: {
      page: response.pagination?.page || 1,
      pages: response.pagination?.pages || 1,
      total: response.pagination?.total || 0,
      limit: response.pagination?.limit || 24,
    },
  };
}

export async function getAllIndiaProduct(id: string, signal: AbortSignal) {
  const response = await request<AllIndiaProduct>(
    "/website/all-india-products/" + encodeURIComponent(id),
    "",
    undefined,
    signal,
  );
  return response.data[0];
}
