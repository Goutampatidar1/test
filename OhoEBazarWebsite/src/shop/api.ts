import { API_BASE, resolveMediaUrl } from "../lib/api";
import type { PublicProduct } from "../lib/types";

export type Option = { _id: string; name: string };
export type Variant = {
  sku: string;
  size?: string;
  color?: string;
  price: number;
  stock: number;
  mrp?: number;
  images?: string[];
};
export type Product = PublicProduct & {
  sku?: string;
  /** Optional binary glTF (.glb) for the 3D viewer. */
  model3d?: string | null;
  description?: string;
  rating?: number | null;
  ratingCount?: number;
  reviews?: { _id: string; rating: number; review?: string; user?: { name: string } | null }[];
  reviewTotal?: number;
  similarProducts?: Product[];
  gallery?: string[];
  videos?: string[];
  combinations?: Variant[];
  variantType?: string;
  moq?: number;
  stock?: number;
  inStock?: boolean;
};
export type Line = {
  productId: string;
  productName: string;
  variantSku: string;
  quantity: number;
  unitPrice: number;
  thumbnail?: string;
  vendor?: (Option & { city?: string; subDistrict?: string }) | null;
};
export type Totals = {
  subTotal: number;
  taxTotal: number;
  shippingCharge: number;
  grandTotal: number;
};
export type Envelope<T> = {
  data: T[];
  message: string;
  summary?: Totals;
  categories?: Option[];
  pagination?: { pages: number; total?: number; page?: number; limit?: number };
};
export const currency = (n?: number | null) =>
  n == null
    ? "Price unavailable"
    : new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 2,
        minimumFractionDigits: 0,
      }).format(n);
export const photo = (url?: string | null) =>
  url?.startsWith("/media/") ? url : resolveMediaUrl(url);
const directories = new Map<string, { expires:number; value:Envelope<unknown> }>();
export async function request<T>(
  path: string,
  token = "",
  body?: object,
  signal?: AbortSignal,
  method = body ? "POST" : "GET",
): Promise<Envelope<T>> {
  const publicDirectory=method==="GET" && !token && /^\/public\/(?:sub-categories|cities)(?:[/?]|$)/.test(path);
  const cached=publicDirectory && directories.get(path);
  if(cached && cached.expires>Date.now() && !signal?.aborted)return cached.value as Envelope<T>;
    const timeoutMs = path === "/user/auth/otp/send" ? 65000 : 15000;
    const res = await fetch(API_BASE + path, {
    method,
    headers: {
      Accept: "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(body && !(body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
    },
    body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
      signal: signal ? AbortSignal.any([signal,AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs),
  });
  const result = await res.json().catch(() => null);
  if (!res.ok || !result || !Array.isArray(result.data)) {
    if (res.status === 401 && token)
      window.dispatchEvent(new Event("shop-session-expired"));
    throw new Error(
      result?.message || "The shop could not connect. Please try again.",
    );
  }
  if(publicDirectory){
    if(directories.size>=48)directories.delete(directories.keys().next().value!);
    directories.set(path,{value:result,expires:Date.now()+60000});
  }
  return result;
}
export const studio: Product[] = import.meta.env.VITE_STUDIO_PREVIEWS === "false"
  ? []
  : previewCatalog.map(item => {
    const gallery = item.images.map(image => "/media/catalog-previews/" + image);
    return {
      _id: "studio-preview-" + item.id,
      name: item.name,
      shortDescription: item.shortDescription,
      description: item.description,
      thumbnail: gallery[0],
      gallery,
      category: { _id: item.category, name: item.category },
    };
  });
import previewCatalog from "../../../Backend/scripts/fixtures/local-catalog-v2/catalog.json";
