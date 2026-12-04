import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ArrowRight,
  CheckCircle2,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
  X,
} from "lucide-react";
import SignIn from "../shop/SignIn";
import { collectPayment } from "../shop/Checkout";
import {
  request,
  currency,
  photo,
  type Totals,
  type Variant,
} from "../shop/api";
import { allIndiaPath, type AllIndiaProduct } from "./catalog";

const BASE = "/website/all-india";
const SESSION_KEY = "oho.shop.session";
export type IndiaLine = {
  productId: string;
  productName: string;
  variantSku?: string;
  quantity: number;
  unitPrice: number;
  thumbnail?: string;
  stock?: number;
};
type IndiaSummary = Totals & {
  isTestOrder?: boolean;
  paymentMethods?: string[];
};
type ShippingAddress = {
  fullName: string;
  phone: string;
  houseNoBuilding: string;
  roadAreaColony: string;
  city: string;
  state: string;
  pincode: string;
};
type IndiaOrder = {
  _id: string;
  orderId?: string;
  orderNumber?: string;
  status: string;
  paymentStatus: string;
  paymentMethod: string;
  isTestOrder: boolean;
  items: IndiaLine[];
  summary: IndiaSummary;
  shippingAddress: ShippingAddress;
  createdAt?: string;
  requiresPayment?: boolean;
  paymentResult?: Awaited<ReturnType<typeof collectPayment>>;
  payment?: {
    keyId: string;
    orderId: string;
    amountPaise: number;
    currency: string;
  };
};
type IndiaCartResponse = { data: IndiaLine[]; summary?: IndiaSummary };
type Commerce = {
  token: string;
  lines: IndiaLine[];
  summary: IndiaSummary;
  loading: boolean;
  error: string;
  busy: boolean;
  reload: () => Promise<void>;
  login: (next?: (token: string) => Promise<void>) => void;
  add: (
    product: AllIndiaProduct,
    quantity: number,
    variantSku: string,
    buyNow?: boolean,
  ) => Promise<void>;
  update: (line: IndiaLine, quantity: number) => Promise<void>;
  remove: (line: IndiaLine) => Promise<void>;
  run: (task: () => Promise<void>) => Promise<void>;
};
const emptySummary: IndiaSummary = {
  subTotal: 0,
  taxTotal: 0,
  shippingCharge: 0,
  grandTotal: 0,
};
const CommerceContext = createContext<Commerce | null>(null);
export function useIndiaCommerce() {
  const value = useContext(CommerceContext);
  if (!value) throw Error("All India commerce context is unavailable.");
  return value;
}

export function AllIndiaCommerceProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [token, setToken] = useState(
    () => sessionStorage.getItem(SESSION_KEY) || "",
  );
  const [lines, setLines] = useState<IndiaLine[]>([]);
  const [summary, setSummary] = useState<IndiaSummary>(emptySummary);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showLogin, setShowLogin] = useState(false);
  const [notice, setNotice] = useState("");
  const pending = useRef<((token: string) => Promise<void>) | undefined>(
    undefined,
  );
  const authDialog = useRef<HTMLDialogElement>(null);
  async function reload(session = token) {
    if (!session) {
      setLines([]);
      setSummary(emptySummary);
      return;
    }
    setLoading(true);
    try {
      const response = (await request<IndiaLine>(
        BASE + "/cart",
        session,
      )) as IndiaCartResponse;
      setLines(response.data);
      setSummary(response.summary || emptySummary);
    } finally {
      setLoading(false);
    }
  }
  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await task();
    } catch (failure) {
      setError((failure as Error).message || "Please try again.");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (token) void run(() => reload(token));
  }, [token]);
  useEffect(() => {
    const expired = () => {
      sessionStorage.removeItem(SESSION_KEY);
      setToken("");
      setLines([]);
      setSummary(emptySummary);
      setError("Your session ended. Please sign in to continue.");
    };
    window.addEventListener("shop-session-expired", expired);
    return () => window.removeEventListener("shop-session-expired", expired);
  }, []);
  useEffect(() => {
    if (!showLogin || !authDialog.current) return;
    const element = authDialog.current;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    element.showModal();
    return () => {
      element.close();
      document.body.style.overflow = overflow;
      previous?.focus({ preventScroll: true });
    };
  }, [showLogin]);
  function login(next?: (token: string) => Promise<void>) {
    pending.current = next;
    setError("");
    setShowLogin(true);
  }
  async function add(
    product: AllIndiaProduct,
    quantity: number,
    variantSku: string,
    buyNow = false,
  ) {
    async function submit(session: string) {
      const existing = await request<IndiaLine>(BASE + "/cart", session);
      const line = existing.data.find(
        (item) =>
          item.productId === product._id &&
          (item.variantSku || "") === variantSku,
      );
      await request(
        BASE + "/cart-add/" + encodeURIComponent(product._id),
        session,
        {
          quantity: (line?.quantity || 0) + quantity,
          ...(variantSku ? { variantSku } : {}),
        },
      );
      await reload(session);
      if (!buyNow) setNotice("Added to your cart.");
      if (buyNow) location.assign("/all-india/checkout");
    }
    if (!token) {
      login(submit);
      return;
    }
    await submit(token);
  }
  async function update(line: IndiaLine, quantity: number) {
    await request(
      BASE + "/cart-add/" + encodeURIComponent(line.productId),
      token,
      { quantity, ...(line.variantSku ? { variantSku: line.variantSku } : {}) },
    );
    await reload();
  }
  async function remove(line: IndiaLine) {
    await request(
      BASE +
        "/cart-remove/" +
        encodeURIComponent(line.productId) +
        (line.variantSku
          ? "?variantSku=" + encodeURIComponent(line.variantSku)
          : ""),
      token,
      undefined,
      undefined,
      "DELETE",
    );
    await reload();
  }
  return (
    <CommerceContext.Provider
      value={{
        token,
        lines,
        summary,
        loading,
        error,
        busy,
        reload: () => reload(),
        login,
        add,
        update,
        remove,
        run,
      }}
    >
      {children}
      {notice && (
        <div className="indiaGlobalNotice" role="status">
          {notice} <a href="/all-india/cart">View cart</a>
          <button
            aria-label="Dismiss confirmation"
            onClick={() => setNotice("")}
          >
            <X size={16} />
          </button>
        </div>
      )}
      {error && !showLogin && (
        <div className="indiaGlobalError" role="alert">
          {error}
          <button aria-label="Dismiss message" onClick={() => setError("")}>
            <X size={16} />
          </button>
        </div>
      )}
      <dialog
        ref={authDialog}
        className="indiaAuthDialog"
        aria-label="Sign in to shop"
        onCancel={() => {
          pending.current = undefined;
          setShowLogin(false);
        }}
      >
        <button
          type="button"
          className="indiaDialogClose"
          aria-label="Close sign in"
          onClick={() => {
            pending.current = undefined;
            setShowLogin(false);
          }}
        >
          <X size={21} />
        </button>
        <p className="indiaEyebrow">Your OHO account</p>
        <p>Sign in to add products and continue shopping.</p>
        {showLogin && (
          <SignIn
            busy={busy}
            run={run}
            onToken={async (session) => {
              sessionStorage.setItem(SESSION_KEY, session);
              setToken(session);
              const resume = pending.current;
              pending.current = undefined;
              setShowLogin(false);
              if (resume) await resume(session);
            }}
          />
        )}
        {error && (
          <p className="indiaActionError" role="alert">
            {error}
          </p>
        )}
      </dialog>
    </CommerceContext.Provider>
  );
}

export function IndiaAccountLink() {
  const { token, lines, login } = useIndiaCommerce();
  return token ? (
    <a className="indiaLogin" href="/all-india/cart">
      <ShoppingBag size={17} /> Cart{" "}
      <span>{lines.reduce((sum, line) => sum + line.quantity, 0)}</span>
    </a>
  ) : (
    <button className="indiaLogin" onClick={() => login()}>
      Login <ArrowRight size={16} />
    </button>
  );
}

function variantLabel(variant: Variant) {
  const attributes =
    (
      variant as Variant & {
        attributes?: { attributeValue?: { name?: string; value?: string } }[];
      }
    ).attributes || [];
  return (
    [
      variant.size,
      variant.color,
      ...attributes.map(
        (attribute) =>
          attribute.attributeValue?.name || attribute.attributeValue?.value,
      ),
    ]
      .filter(Boolean)
      .join(" / ") || variant.sku
  );
}

function variantSellingPrice(product: AllIndiaProduct, variant: Variant) {
  const pricing = variant as Variant & {
    discountType?: string;
    discountValue?: number;
  };
  const value = Number(pricing.discountValue ?? product.discountValue) || 0;
  const discountType = pricing.discountType || product.discountType;
  const discount =
    discountType === "percentage"
      ? (variant.price * Math.min(100, value)) / 100
      : value;
  return (
    Math.round(Math.max(0, variant.price - Math.max(0, discount)) * 100) / 100
  );
}

async function payForIndiaOrder(order: IndiaOrder, token: string) {
  const id = order.orderId || order._id;
  const storageKey = "oho.india.payment." + token.slice(-24) + "." + id;
  let saved: Awaited<ReturnType<typeof collectPayment>> | null = null;
  try {
    saved = JSON.parse(sessionStorage.getItem(storageKey) || "null");
  } catch {
    /* Retry collection when no valid payment result was stored. */
  }
  const result =
    saved ||
    (await collectPayment({
      orderId: id,
      orderNumber: order.orderNumber,
      razorpay: order.payment,
    }));
  sessionStorage.setItem(storageKey, JSON.stringify(result));
  await request(
    BASE + "/confirm-order-payment/" + encodeURIComponent(id),
    token,
    result,
  );
  sessionStorage.removeItem(storageKey);
}

export function IndiaPurchaseControls({
  product,
}: {
  product: AllIndiaProduct;
}) {
  const commerce = useIndiaCommerce();
  const variants =
    product.variantType === "multi" ? product.combinations || [] : [];
  const [sku, setSku] = useState(variants[0]?.sku || "");
  const [quantity, setQuantity] = useState(Math.max(1, product.moq || 1));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const variant = variants.find((item) => item.sku === sku);
  const stock = variant?.stock ?? product.stock ?? 0;
  const minimum = Math.max(1, product.moq || 1);
  const unavailable =
    stock < minimum || (product.variantType === "multi" && !variant);
  async function purchase(buyNow: boolean) {
    setBusy(true);
    setMessage("");
    setError("");
    try {
      await commerce.add(product, quantity, sku, buyNow);
      if (commerce.token && !buyNow) setMessage("Added to your cart.");
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="indiaPurchase">
      {variants.length > 0 && (
        <label>
          Choose an option
          <select
            value={sku}
            onChange={(event) => {
              setSku(event.target.value);
              setQuantity(minimum);
            }}
          >
            {variants.map((item) => (
              <option
                key={item.sku}
                value={item.sku}
                disabled={item.stock < minimum}
              >
                {variantLabel(item)} ·{" "}
                {currency(variantSellingPrice(product, item))}
                {item.stock < minimum ? " · Out of stock" : ""}
              </option>
            ))}
          </select>
        </label>
      )}
      {variant && (
        <p className="indiaVariantPrice">
          {currency(variantSellingPrice(product, variant))}
        </p>
      )}
      <div className="indiaPurchaseMeta">
        <span>{unavailable ? "Out of stock" : "In stock"}</span>
        <div className="indiaQuantity" aria-label="Quantity">
          <button
            aria-label="Decrease quantity"
            disabled={busy || quantity <= minimum}
            onClick={() => setQuantity((value) => Math.max(minimum, value - 1))}
          >
            <Minus size={15} />
          </button>
          <output aria-live="polite">{quantity}</output>
          <button
            aria-label="Increase quantity"
            disabled={busy || quantity >= stock}
            onClick={() => setQuantity((value) => Math.min(stock, value + 1))}
          >
            <Plus size={15} />
          </button>
        </div>
      </div>
      <button
        className="indiaPrimary"
        disabled={busy || unavailable}
        onClick={() => void purchase(false)}
      >
        <ShoppingBag size={18} />
        {busy ? "Adding…" : unavailable ? "Out of stock" : "Add to cart"}
      </button>
      <button
        className="indiaSecondary"
        disabled={busy || unavailable}
        onClick={() => void purchase(true)}
      >
        Buy now <ArrowRight size={17} />
      </button>
      {message && (
        <p className="indiaActionSuccess" role="status">
          {message} <a href="/all-india/cart">View cart</a>
        </p>
      )}
      {error && (
        <p className="indiaActionError" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function Summary({ summary }: { summary: IndiaSummary }) {
  return (
    <dl className="indiaTotals">
      <div>
        <dt>Subtotal</dt>
        <dd>{currency(summary.subTotal)}</dd>
      </div>
      <div>
        <dt>Tax</dt>
        <dd>{currency(summary.taxTotal)}</dd>
      </div>
      <div>
        <dt>Delivery</dt>
        <dd>
          {summary.shippingCharge ? currency(summary.shippingCharge) : "Free"}
        </dd>
      </div>
      <div className="indiaGrandTotal">
        <dt>Total</dt>
        <dd>{currency(summary.grandTotal)}</dd>
      </div>
    </dl>
  );
}

function CartLines({
  editable = false,
  lines,
}: {
  editable?: boolean;
  lines: IndiaLine[];
}) {
  const { run, update, remove, busy } = useIndiaCommerce();
  return (
    <div className="indiaCartLines">
      {lines.map((line) => (
        <article
          key={line.productId + (line.variantSku || "")}
          className="indiaCartLine"
        >
          <a href={allIndiaPath({ _id: line.productId })}>
            <img
              src={photo(line.thumbnail)}
              alt={line.productName}
              width="112"
              height="112"
            />
          </a>
          <div>
            <a
              className="indiaLineName"
              href={allIndiaPath({ _id: line.productId })}
            >
              {line.productName}
            </a>
            {line.variantSku && <p className="indiaMuted">{line.variantSku}</p>}
            <strong>{currency(line.unitPrice)}</strong>
            {editable ? (
              <div className="indiaLineActions">
                <div className="indiaQuantity">
                  <button
                    aria-label={"Decrease " + line.productName}
                    disabled={busy || line.quantity <= 1}
                    onClick={() =>
                      void run(() => update(line, line.quantity - 1))
                    }
                  >
                    <Minus size={15} />
                  </button>
                  <output>{line.quantity}</output>
                  <button
                    aria-label={"Increase " + line.productName}
                    disabled={busy}
                    onClick={() =>
                      void run(() => update(line, line.quantity + 1))
                    }
                  >
                    <Plus size={15} />
                  </button>
                </div>
                <button
                  className="indiaTextButton"
                  disabled={busy}
                  onClick={() => void run(() => remove(line))}
                >
                  <Trash2 size={15} /> Remove
                </button>
              </div>
            ) : (
              <p className="indiaMuted">Quantity {line.quantity}</p>
            )}
          </div>
          <strong className="indiaLineTotal">
            {currency(line.unitPrice * line.quantity)}
          </strong>
        </article>
      ))}
    </div>
  );
}

export function AllIndiaCommercePage({
  page,
}: {
  page: "cart" | "checkout" | "orders";
}) {
  const commerce = useIndiaCommerce();
  if (!commerce.token)
    return (
      <section className="indiaCommercePage">
        <h1>
          {page === "cart"
            ? "Your cart"
            : page === "checkout"
              ? "Checkout"
              : "Your orders"}
        </h1>
        <div className="indiaEmpty">
          <h2>Sign in to continue</h2>
          <p>Your OHO account keeps your cart and orders together.</p>
          <button className="indiaPrimary" onClick={() => commerce.login()}>
            Login or register <ArrowRight size={17} />
          </button>
        </div>
      </section>
    );
  return (
    <section className="indiaCommercePage">
      <nav className="indiaCommerceTabs" aria-label="Your shopping">
        <a href="/all-india">Continue shopping</a>
        <a
          href="/all-india/cart"
          aria-current={page === "cart" ? "page" : undefined}
        >
          Cart
        </a>
        <a
          href="/all-india/orders"
          aria-current={page === "orders" ? "page" : undefined}
        >
          My orders
        </a>
      </nav>
      {commerce.error && (
        <p className="indiaActionError" role="alert">
          {commerce.error}
        </p>
      )}
      {page === "cart" ? (
        <>
          <h1>Your cart</h1>
          {commerce.loading && !commerce.lines.length ? (
            <p role="status">Loading your cart…</p>
          ) : !commerce.lines.length ? (
            <div className="indiaEmpty">
              <h2>Your cart is waiting</h2>
              <p>Explore the collection and add your favourites.</p>
              <a className="indiaBrowse" href="/all-india">
                Explore products <ArrowRight size={18} />
              </a>
            </div>
          ) : (
            <div className="indiaCheckoutLayout">
              <CartLines editable lines={commerce.lines} />
              <aside className="indiaOrderSummary">
                <h2>Order summary</h2>
                <Summary summary={commerce.summary} />
                <a className="indiaPrimary" href="/all-india/checkout">
                  Proceed to checkout <ArrowRight size={18} />
                </a>
              </aside>
            </div>
          )}
        </>
      ) : page === "checkout" ? (
        <IndiaCheckout />
      ) : (
        <IndiaOrders />
      )}
    </section>
  );
}

function IndiaCheckout() {
  const { token, lines, summary, loading, reload } = useIndiaCommerce();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [method, setMethod] = useState("");
  const [consent, setConsent] = useState(false);
  const pendingStorageKey = "oho.india.pending-order." + token.slice(-24);
  const checkoutStorageKey = "oho.india.checkout-key." + token.slice(-24);
  const [pendingOrder, setPendingOrder] = useState<IndiaOrder | null>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(pendingStorageKey) || "null");
    } catch {
      return null;
    }
  });
  const checkoutKey = useRef(
    sessionStorage.getItem(checkoutStorageKey) || crypto.randomUUID(),
  );
  const methods =
    summary.paymentMethods ||
    (summary.isTestOrder ? ["test"] : ["cod", "online"]);
  const selectedMethod = methods.includes(method) ? method : methods[0] || "";
  async function finish(order: IndiaOrder) {
    const id = order.orderId || order._id;
    if (order.requiresPayment) await payForIndiaOrder(order, token);
    sessionStorage.removeItem(pendingStorageKey);
    sessionStorage.removeItem(checkoutStorageKey);
    sessionStorage.removeItem(checkoutStorageKey + ".signature");
    await reload().catch(() => {});
    location.assign("/all-india/orders/" + encodeURIComponent(id));
  }
  if (loading && !lines.length) return <p role="status">Loading checkout…</p>;
  if (!lines.length && !pendingOrder)
    return (
      <div className="indiaEmpty">
        <h1>Your cart is empty</h1>
        <a className="indiaBrowse" href="/all-india">
          Explore products <ArrowRight size={17} />
        </a>
      </div>
    );
  return (
    <>
      <h1>Checkout</h1>
      <div className="indiaCheckoutLayout">
        <form
          className="indiaAddressForm"
          onSubmit={(event) => {
            event.preventDefault();
            const shippingAddress = Object.fromEntries(
              new FormData(event.currentTarget),
            ) as ShippingAddress;
            setBusy(true);
            setError("");
            void (async () => {
              try {
                let order = pendingOrder;
                if (!order) {
                  const signature = JSON.stringify({
                    shippingAddress,
                    paymentMethod: selectedMethod,
                    lines: lines.map((line) => [
                      line.productId,
                      line.variantSku || "",
                      line.quantity,
                      line.unitPrice,
                    ]),
                  });
                  if (
                    sessionStorage.getItem(
                      checkoutStorageKey + ".signature",
                    ) !== signature
                  )
                    checkoutKey.current = crypto.randomUUID();
                  sessionStorage.setItem(
                    checkoutStorageKey + ".signature",
                    signature,
                  );
                  sessionStorage.setItem(
                    checkoutStorageKey,
                    checkoutKey.current,
                  );
                  const response = await request<IndiaOrder>(
                    BASE + "/checkout",
                    token,
                    {
                      checkoutKey: checkoutKey.current,
                      paymentMethod: selectedMethod,
                      shippingAddress,
                    },
                  );
                  order = response.data[0];
                  if (!order) throw Error("Your order could not be created.");
                  setPendingOrder(order);
                  sessionStorage.setItem(
                    pendingStorageKey,
                    JSON.stringify(order),
                  );
                }
                await finish(order);
              } catch (failure) {
                setError((failure as Error).message);
              } finally {
                setBusy(false);
              }
            })();
          }}
        >
          <h2>Delivery address</h2>
          <div className="indiaAddressFields">
            {(
              [
                ["fullName", "Full name", "name"],
                ["phone", "Mobile number", "tel"],
                ["houseNoBuilding", "House number / building", "address-line1"],
                ["roadAreaColony", "Road / area / colony", "address-line2"],
                ["city", "City", "address-level2"],
                ["state", "State", "address-level1"],
                ["pincode", "PIN code", "postal-code"],
              ] as const
            ).map(([field, label, complete]) => (
              <label key={field}>
                {label}
                <input
                  name={field}
                  autoComplete={complete}
                  required
                  maxLength={
                    field === "phone" ? 10 : field === "pincode" ? 6 : 180
                  }
                  inputMode={
                    field === "phone" || field === "pincode"
                      ? "numeric"
                      : "text"
                  }
                  pattern={
                    field === "phone"
                      ? "[6-9][0-9]{9}"
                      : field === "pincode"
                        ? "[1-9][0-9]{5}"
                        : undefined
                  }
                  defaultValue={pendingOrder?.shippingAddress?.[field]}
                  disabled={!!pendingOrder}
                />
              </label>
            ))}
          </div>
          <fieldset className="indiaPaymentMethods">
            <legend>Payment method</legend>
            {methods.map((value) => (
              <label key={value}>
                <input
                  type="radio"
                  name="paymentChoice"
                  value={value}
                  checked={selectedMethod === value}
                  disabled={busy || !!pendingOrder}
                  onChange={() => setMethod(value)}
                />
                {value === "test"
                  ? "Test order"
                  : value === "cod"
                    ? "Cash on delivery"
                    : "Pay online · UPI, cards and net banking"}
              </label>
            ))}
          </fieldset>
          {summary.isTestOrder && (
            <div className="indiaTestNotice">
              <strong>Test checkout</strong>
              <p>
                This cart contains testing products. A test order records the
                complete flow with no payment collected or delivery scheduled.
              </p>
              <label>
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(event) => setConsent(event.target.checked)}
                  required
                />{" "}
                I understand this is a test order.
              </label>
            </div>
          )}
          {error && (
            <p className="indiaActionError" role="alert">
              {error}
            </p>
          )}
          <button
            className="indiaPrimary"
            disabled={
              busy ||
              (!pendingOrder &&
                (!selectedMethod || (summary.isTestOrder && !consent)))
            }
          >
            {busy
              ? "Processing…"
              : pendingOrder
                ? "Continue payment"
                : selectedMethod === "test"
                  ? "Place test order"
                  : selectedMethod === "online"
                    ? "Continue to payment"
                    : "Place order"}
            <ArrowRight size={18} />
          </button>
        </form>
        <aside className="indiaOrderSummary">
          <h2>Your order</h2>
          <CartLines lines={pendingOrder?.items || lines} />
          <Summary summary={pendingOrder?.summary || summary} />
        </aside>
      </div>
    </>
  );
}

function IndiaOrders() {
  const { token } = useIndiaCommerce();
  const orderId = /^\/all-india\/orders\/([a-f\d]{24})\/?$/i.exec(
    location.pathname,
  )?.[1];
  const [orders, setOrders] = useState<IndiaOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [paying, setPaying] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    void request<IndiaOrder>(
      BASE + "/orders" + (orderId ? "/" + encodeURIComponent(orderId) : ""),
      token,
      undefined,
      controller.signal,
    )
      .then((response) => setOrders(response.data))
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [token, orderId, retry]);
  return (
    <>
      <h1>{orderId ? "Order details" : "Your orders"}</h1>
      {loading ? (
        <p role="status">Loading orders…</p>
      ) : error ? (
        <div role="alert">
          <p>{error}</p>
          <button
            className="indiaSecondary"
            onClick={() => {
              setError("");
              setRetry((value) => value + 1);
            }}
          >
            Try again
          </button>
        </div>
      ) : !orders.length ? (
        <div className="indiaEmpty">
          <h2>No orders yet</h2>
          <a className="indiaBrowse" href="/all-india">
            Explore products
          </a>
        </div>
      ) : (
        orders.map((order) => (
          <article className="indiaOrderCard" key={order._id || order.orderId}>
            <div className="indiaOrderHeading">
              <div>
                <span className="indiaEyebrow">
                  {order.isTestOrder ? "Test order" : "Order"}
                </span>
                <h2>{order.orderNumber || order._id}</h2>
                {order.createdAt && (
                  <p>{new Date(order.createdAt).toLocaleDateString("en-IN")}</p>
                )}
              </div>
              <span className="indiaOrderStatus">
                <CheckCircle2 size={18} />
                {order.status}
              </span>
            </div>
            {order.isTestOrder && (
              <p className="indiaTestNotice">
                Test order recorded. No payment collected or delivery scheduled.
              </p>
            )}
            <CartLines lines={order.items || []} />
            <Summary summary={order.summary || emptySummary} />
            {order.shippingAddress && (
              <p className="indiaMuted">
                Delivery address · {order.shippingAddress.fullName},{" "}
                {order.shippingAddress.houseNoBuilding},{" "}
                {order.shippingAddress.roadAreaColony},{" "}
                {order.shippingAddress.city}, {order.shippingAddress.state}{" "}
                {order.shippingAddress.pincode}
              </p>
            )}
            <p className="indiaMuted">
              Payment · {order.paymentMethod} · {order.paymentStatus}
            </p>
            {order.requiresPayment && (
              <button
                className="indiaPrimary"
                disabled={!!paying}
                onClick={() => {
                  setPaying(order._id);
                  setError("");
                  void payForIndiaOrder(order, token)
                    .then(() => setRetry((value) => value + 1))
                    .catch((failure) => setError(failure.message))
                    .finally(() => setPaying(""));
                }}
              >
                {paying === order._id ? "Opening payment…" : "Pay now"}
                <ArrowRight size={17} />
              </button>
            )}
            {!orderId && (
              <a
                className="indiaBrowse"
                href={
                  "/all-india/orders/" +
                  encodeURIComponent(order.orderId || order._id)
                }
              >
                View order <ArrowRight size={17} />
              </a>
            )}
          </article>
        ))
      )}
    </>
  );
}
