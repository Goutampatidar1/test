export function productIdFromPath(path: string): string | null {
  return /^\/products\/([a-f\d]{24})(?:-[^/]*)?\/?$/i.exec(path)?.[1] ?? null;
}

export function productPath(product: { _id: string; name: string }): string {
  if (!/^[a-f\d]{24}$/i.test(product._id))
    return "/shop?product=" + encodeURIComponent(product._id);
  const slug = product.name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "");
  return (
    "/products/" + product._id + (slug ? "-" + encodeURIComponent(slug) : "")
  );
}
