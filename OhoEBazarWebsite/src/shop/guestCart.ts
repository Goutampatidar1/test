import { request } from "./api";
import type { Envelope, Line, Product, Totals } from "./api";

export const GUEST_CART_KEY = "oho.shop.guest-cart.v1";
export const GUEST_CART_EVENT = "oho-guest-cart";
const PLAN_PREFIX = "oho.shop.cart-merge.v1:";
export type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export type GuestLine = Line & { minimum: number; stock?: number; revision: string };
export type GuestCartErrorCode = "VENDOR_CONFLICT" | "CART_CHANGED" | "INVALID_VARIANT" |
  "OUT_OF_STOCK" | "MINIMUM_QUANTITY" | "INVALID_PRODUCT" | "STORAGE_UNAVAILABLE" | "MERGE_BUSY";

export class GuestCartError extends Error {
  readonly code: GuestCartErrorCode;
  constructor(code: GuestCartErrorCode, message: string) { super(message); this.name = "GuestCartError"; this.code = code; }
}
export type CartOptions = { allowReplace?: boolean; storage?: StorageLike };
export type CartApi = <T>(path: string, token?: string, body?: object) => Promise<Envelope<T>>;
export type MergeOptions = CartOptions & { accountId?: string; api?: CartApi };
type Target = { productId: string; variantSku: string; base: number; quantity: number; sourceRevision: string; sourceQuantity: number };
type MergePlan = { version: 1; id: string; account: string; generation: string; vendor: string; targets: Target[] };
const inFlight = new Set<string>();

function storageOrThrow(storage?: StorageLike): StorageLike {
  if (storage) return storage;
  try { return window.localStorage; } catch { throw new GuestCartError("STORAGE_UNAVAILABLE", "Your browser cannot save the guest cart. Allow site storage and try again."); }
}
function key(line: Pick<Line, "productId" | "variantSku">) { return JSON.stringify([line.productId, line.variantSku || ""]); }
function revision() { return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`; }
function notify() { if (typeof window !== "undefined") window.dispatchEvent(new Event(GUEST_CART_EVENT)); }
function load<T>(storage: StorageLike, name: string): T | null {
  try { const value = storage.getItem(name); return value ? JSON.parse(value) as T : null; }
  catch { return null; }
}
function persist(storage: StorageLike, name: string, value: unknown) {
  try { storage.setItem(name, JSON.stringify(value)); }
  catch { throw new GuestCartError("STORAGE_UNAVAILABLE", "Your cart could not be saved. Allow site storage and try again."); }
}
export function readGuestCart(storage?: StorageLike): GuestLine[] {
  let store: StorageLike;
  try { store = storageOrThrow(storage); } catch { return []; }
  const value = load<{ version?: number; lines?: GuestLine[] }>(store, GUEST_CART_KEY);
  if (value?.version !== 1 || !Array.isArray(value.lines)) return [];
  const rows = value.lines.filter(line => line && typeof line.productId === "string" && line.productId.length > 0 &&
    typeof line.variantSku === "string" && typeof line.productName === "string" &&
    Number.isSafeInteger(line.quantity) && line.quantity > 0 && Number.isFinite(line.unitPrice) && line.unitPrice >= 0 &&
    typeof line.vendor?._id === "string" && typeof line.revision === "string");
  // Malformed/manual browser data cannot create a mixed-vendor merge.
  const seen = new Set<string>();
  return rows.filter(line => { const identity = key(line); if (line.vendor?._id !== rows[0]?.vendor?._id || seen.has(identity)) return false; seen.add(identity); return true; });
}
export function writeGuestCart(lines: GuestLine[], storage?: StorageLike, completedPlan?: string): GuestLine[] {
  const store = storageOrThrow(storage);
  const previous = load<{ lines?: GuestLine[]; generation?: string; completedPlans?: string[] }>(store, GUEST_CART_KEY);
  const completedPlans = Array.isArray(previous?.completedPlans) ? previous.completedPlans.filter(value => typeof value === "string") : [];
  if (completedPlan && !completedPlans.includes(completedPlan)) completedPlans.push(completedPlan);
  // The cart cleanup and its completion marker share one localStorage write.
  // A crash before separate plan-key removal cannot replay against a new cart.
  const generation = previous?.lines?.length && typeof previous.generation === "string" ? previous.generation : revision();
  persist(store, GUEST_CART_KEY, { version: 1, lines, generation, completedPlans });
  notify();
  return lines;
}
function freshLine(product: Product, quantity: number, variantSku: string): GuestLine {
  if (!product?._id || !product.name || !product.vendor?._id) throw new GuestCartError("INVALID_PRODUCT", "This product's shop is unavailable. Refresh the product and try again.");
  const variant = product.variantType === "multi" ? product.combinations?.find(item => item.sku === variantSku) : undefined;
  if ((product.variantType === "multi" && !variant) || (product.variantType !== "multi" && variantSku)) {
    throw new GuestCartError("INVALID_VARIANT", "Choose an available product option before adding it to your cart.");
  }
  const minimum = Math.max(1, Math.ceil(product.moq || 1));
  if (!Number.isSafeInteger(quantity) || quantity < minimum) throw new GuestCartError("MINIMUM_QUANTITY", `The minimum quantity for this product is ${minimum}.`);
  const rawStock = variant?.stock ?? product.stock;
  const stock = typeof rawStock === "number" && Number.isFinite(rawStock) ? rawStock : undefined;
  if (product.inStock === false || (stock !== undefined && quantity > stock)) throw new GuestCartError("OUT_OF_STOCK", "The requested quantity is no longer in stock. Review your cart.");
  const unitPrice = variant?.price ?? product.price;
  if (typeof unitPrice !== "number" || !Number.isFinite(unitPrice) || unitPrice < 0) throw new GuestCartError("INVALID_PRODUCT", "This product's price is unavailable. Refresh the product and try again.");
  return { productId: product._id, productName: product.name, variantSku: variant?.sku || "", quantity,
    unitPrice, thumbnail: variant?.images?.[0] || product.thumbnail || product.image || undefined,
    vendor: { _id: product.vendor._id, name: product.vendor.name }, minimum, stock, revision: revision() };
}
/** Supply a freshly fetched product; this function does not trust a stored price or stock. */
export function changeGuestCartQuantity(product: Product, quantity: number, variantSku = "", options: CartOptions = {}): GuestLine[] {
  const lines = readGuestCart(options.storage), identity = key({ productId: product._id, variantSku });
  if (quantity === 0) return writeGuestCart(lines.filter(line => key(line) !== identity), options.storage);
  const fresh = freshLine(product, quantity, variantSku);
  const conflicts = lines.some(line => line.vendor?._id !== fresh.vendor?._id);
  if (conflicts && !options.allowReplace) throw new GuestCartError("VENDOR_CONFLICT", "Your cart contains products from another shop. Replace those items to continue?");
  const previous = conflicts ? [] : lines;
  return writeGuestCart([...previous.filter(line => key(line) !== identity), fresh], options.storage);
}
export function addGuestCartProduct(product: Product, quantity: number, variantSku = "", options: CartOptions = {}): GuestLine[] {
  if (!Number.isSafeInteger(quantity) || quantity < 1) throw new GuestCartError("MINIMUM_QUANTITY", "Choose a valid quantity.");
  const existing = readGuestCart(options.storage).find(line => key(line) === key({ productId: product._id, variantSku }));
  return changeGuestCartQuantity(product, (existing?.quantity || 0) + quantity, variantSku, options);
}
/** Display estimate only. Delivery/tax stay unknown until the authenticated server cart responds. */
export function guestCartSummary(lines: Line[]): Totals {
  const subTotal = Math.round(lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0) * 100) / 100;
  return { subTotal, taxTotal: 0, shippingCharge: 0, grandTotal: subTotal };
}
function accountKey(token: string, accountId?: string) {
  if (accountId?.trim()) return accountId.trim();
  try {
    const part = token.split(".")[1];
    const decoded = JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/"))) as { sub?: string };
    if (typeof decoded.sub === "string" && decoded.sub) return decoded.sub;
  } catch { /* Require an explicit stable account identity when the token has no subject. */ }
  throw new GuestCartError("CART_CHANGED", "Sign in again before merging your saved cart.");
}
function validatePlan(value: MergePlan | null, account: string): value is MergePlan {
  return value?.version === 1 && typeof value.id === "string" && value.account === account && typeof value.generation === "string" && typeof value.vendor === "string" && Array.isArray(value.targets) &&
    value.targets.every(target => typeof target.productId === "string" && typeof target.variantSku === "string" &&
      typeof target.sourceRevision === "string" && Number.isSafeInteger(target.sourceQuantity) && target.sourceQuantity > 0 &&
      Number.isSafeInteger(target.base) && target.base >= 0 && Number.isSafeInteger(target.quantity) && target.quantity > 0);
}
async function mergeLocked(token: string, options: MergeOptions, store: StorageLike, account: string): Promise<Envelope<Line>> {
  const api = options.api || request;
  const name = PLAN_PREFIX + encodeURIComponent(account);
  let cart = await api<Line>("/user/cart", token);
  const source = readGuestCart(store);
  const generation = load<{ generation?: string }>(store, GUEST_CART_KEY)?.generation || "";
  let plan = load<MergePlan>(store, name);
  if (!validatePlan(plan, account) || plan.generation !== generation) plan = null;
  const completed = load<{ completedPlans?: string[] }>(store, GUEST_CART_KEY)?.completedPlans || [];
  if (plan && completed.includes(plan.id)) plan = null;
  if (!source.length && !plan) return cart;
  const vendor = plan?.vendor || source[0]?.vendor?._id || "";
  if (cart.data.some(line => line.vendor?._id !== vendor) && !options.allowReplace) {
    throw new GuestCartError("VENDOR_CONFLICT", "Your signed-in cart contains products from another shop. Keep that cart or replace it with your guest cart.");
  }
  if (!plan) {
    const targets: Target[] = [];
    for (const line of source) {
      const response = await api<Product>("/public/product-detail/" + encodeURIComponent(line.productId));
      const product = response.data[0];
      const base = cart.data.find(item => key(item) === key(line))?.quantity || 0;
      const fresh = freshLine(product, base + line.quantity, line.variantSku);
      if (fresh.vendor?._id !== vendor) throw new GuestCartError("CART_CHANGED", "A product's shop changed. Review your guest cart before merging.");
      targets.push({ productId: line.productId, variantSku: line.variantSku, base, quantity: fresh.quantity, sourceRevision: line.revision, sourceQuantity: line.quantity });
    }
    // Another tab may have persisted its targets while the product fetches ran.
    if (load<{ generation?: string }>(store, GUEST_CART_KEY)?.generation !== generation) throw new GuestCartError("CART_CHANGED", "Your guest cart changed. Review it before continuing.");
    const existing = load<MergePlan>(store, name);
    plan = validatePlan(existing, account) && existing.generation === generation && !completed.includes(existing.id) ? existing : { version: 1, id: revision(), account, generation, vendor, targets };
    persist(store, name, plan);
  }
  for (const target of plan.targets) {
    cart = await api<Line>("/user/cart", token);
    if (cart.data.some(line => line.vendor?._id !== plan.vendor) && !options.allowReplace) throw new GuestCartError("VENDOR_CONFLICT", "Your signed-in cart changed shops. Review it before continuing.");
    const current = cart.data.find(line => key(line) === key(target))?.quantity || 0;
    // A lost acknowledgement is already applied. Never lower a concurrent larger quantity.
    if (current >= target.quantity) continue;
    if (current !== target.base) throw new GuestCartError("CART_CHANGED", "Your signed-in cart changed during the merge. Review its quantities before continuing.");
    const freshResponse = await api<Product>("/public/product-detail/" + encodeURIComponent(target.productId));
    const fresh = freshLine(freshResponse.data[0], target.quantity, target.variantSku);
    if (fresh.vendor?._id !== plan.vendor) throw new GuestCartError("CART_CHANGED", "This product moved to another shop. Review your cart.");
    await api("/user/cart-add/" + encodeURIComponent(target.productId), token, { quantity: target.quantity, variantSku: target.variantSku });
  }
  cart = await api<Line>("/user/cart", token);
  if (!plan.targets.every(target => cart.data.some(line => key(line) === key(target) && line.quantity >= target.quantity))) {
    throw new GuestCartError("CART_CHANGED", "The cart update could not be confirmed. Retry to check it before continuing.");
  }
  // Keep lines edited while the request ran. Their next merge must be reviewed,
  // rather than silently discarding another tab's additions.
  const remaining = readGuestCart(store).flatMap(line => {
    const target = plan.targets.find(item => key(item) === key(line));
    if (!target) return [line];
    if (target.sourceRevision === line.revision || line.quantity <= target.sourceQuantity) return [];
    // Only the additions made after the merge snapshot stay local. Keeping the
    // whole changed line here would add the original quantity a second time.
    return [{ ...line, quantity: line.quantity - target.sourceQuantity, revision: revision() }];
  });
  writeGuestCart(remaining, store, plan.id);
  try { store.removeItem(name); } catch { /* Completion marker already makes this stale plan harmless. */ }
  return cart;
}

/** Merge final quantities through existing APIs. No guest state grants a server price or payment. */
export async function mergeGuestCart(token: string, options: MergeOptions = {}): Promise<Envelope<Line>> {
  const store = storageOrThrow(options.storage), api = options.api || request;
  if (!readGuestCart(store).length) return api<Line>("/user/cart", token);
  // Guest storage is shared across accounts/tabs. Serialize its consumption
  // globally; the resumable plans themselves remain strictly account-scoped.
  const account = accountKey(token, options.accountId), lockName = "oho.shop.guest-cart.merge";
  const perform = async () => {
    if (inFlight.has(lockName)) throw new GuestCartError("MERGE_BUSY", "Your cart is already being merged. Please wait.");
    inFlight.add(lockName);
    try { return await mergeLocked(token, options, store, account); }
    finally { inFlight.delete(lockName); }
  };
  if (typeof navigator !== "undefined" && navigator.locks) return navigator.locks.request(lockName, perform);
  // Older browsers still coordinate tabs with a short lease. A persistent plan
  // is written before any POST, so even a lost tab/lease resumes final targets.
  const leaseName = lockName + ":lease", owner = revision();
  const currentLease = load<{ owner: string; expires: number }>(store, leaseName);
  if (currentLease && currentLease.expires > Date.now()) throw new GuestCartError("MERGE_BUSY", "Your cart is being merged in another tab. Please wait.");
  persist(store, leaseName, { owner, expires: Date.now() + 90000 });
  await Promise.resolve();
  if (load<{ owner: string }>(store, leaseName)?.owner !== owner) throw new GuestCartError("MERGE_BUSY", "Your cart is being merged in another tab. Please wait.");
  const heartbeat = setInterval(() => {
    try { if (load<{ owner: string }>(store, leaseName)?.owner === owner) persist(store, leaseName, { owner, expires: Date.now() + 90000 }); }
    catch { /* The final persisted plan/cleanup will report a storage failure if it continues. */ }
  }, 25000);
  try { return await perform(); }
  finally {
    clearInterval(heartbeat);
    try { if (load<{ owner: string }>(store, leaseName)?.owner === owner) store.removeItem(leaseName); } catch { /* The lease expires by itself. */ }
  }
}
