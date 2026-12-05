import { useEffect, useRef, useState } from "react";
import { request, currency, type Option, type Totals } from "./api";
import { Banknote, CreditCard, Wallet } from "lucide-react";
import { useStoreI18n } from "../i18n/LanguageProvider";

/** Online order awaiting payment: kept so a dismissed payment can be retried on the same Razorpay order. */
export type PendingPayment = {
  orderId: string;
  orderNumber?: string;
  requiresPayment?: boolean;
  razorpay?: { keyId: string; orderId: string; amountPaise: number; currency: string };
};
type RazorpayResult = { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string };
type SavedPayment = PendingPayment & { savedAt: number; totals: Totals; addressId?: string; proof?: RazorpayResult };
const paymentStorageKey = (token: string) => "oho-pending-payment-" + token.slice(-24);

export function readPendingPayment(token: string): SavedPayment | null {
  if (!token) return null;
  try {
    const saved = JSON.parse(sessionStorage.getItem(paymentStorageKey(token)) || "null") as SavedPayment | null;
    if (!saved?.orderId || !saved.requiresPayment || !saved.razorpay || !saved.totals ||
      !Number.isFinite(saved.savedAt) || Date.now() - saved.savedAt > 86400000) return null;
    return saved;
  } catch {
    return null;
  }
}

function savePendingPayment(token: string, payment: SavedPayment | null) {
  try {
    if (payment) sessionStorage.setItem(paymentStorageKey(token), JSON.stringify(payment));
    else sessionStorage.removeItem(paymentStorageKey(token));
  } catch {
    // Payment can still be retried in this view when browser storage is unavailable.
  }
}
type RazorpayCtor = new (options: object) => { open(): void; on(event: string, fn: (r: { error?: { description?: string } }) => void): void };

function loadRazorpay(): Promise<RazorpayCtor> {
  const w = window as unknown as { Razorpay?: RazorpayCtor };
  if (w.Razorpay) return Promise.resolve(w.Razorpay);
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => (w.Razorpay ? resolve(w.Razorpay) : reject(Error("The payment window could not load.")));
    script.onerror = () => reject(Error("The payment window could not load. Check your connection."));
    document.head.append(script);
  });
}

/** Opens Razorpay (UPI, cards, net banking). Resolves only on success; closing the window rejects. */
export async function collectPayment(p: PendingPayment): Promise<RazorpayResult> {
  if (!p.razorpay) throw Error("The server did not return payment details.");
  const Razorpay = await loadRazorpay();
  return new Promise((resolve, reject) => {
    // Razorpay lets the shopper retry inside the window after a failure, so only closing it ends the attempt.
    let lastFailure = "";
    const rzp = new Razorpay({
      key: p.razorpay!.keyId,
      order_id: p.razorpay!.orderId,
      amount: p.razorpay!.amountPaise,
      currency: p.razorpay!.currency,
      name: "OHO E-Bazar",
      description: p.orderNumber ? "Order " + p.orderNumber : "Order payment",
      theme: { color: "#F5A524" },
      handler: resolve,
      modal: { ondismiss: () => reject(Error(lastFailure || "Payment was not completed.")) },
    });
    rzp.on("payment.failed", (r) => {
      lastFailure = r?.error?.description || "Payment failed.";
    });
    rzp.open();
  });
}
type Address = {
  _id: string;
  fullName: string;
  addressLine?: string;
  houseNoBuilding: string;
  roadAreaColony: string;
  city: string;
  cityId?: string;
  subDistrictId?: string;
  phone?: string;
  houseNo?: string;
  buildingName?: string;
  roadName?: string;
  areaColony?: string;
  pincode: string;
  ecomAvailable?: boolean;
};
type Method = { type: string; isActive: boolean };
export default function Checkout({
  token,
  totals,
  onPlaced,
  onSubmitting,
}: {
  token: string;
  totals: Totals;
  onPlaced: (id: string) => void;
  onSubmitting: (value: boolean) => void;
}) {
  const { lang, translate } = useStoreI18n();
  const [addresses, setAddresses] = useState<Address[]>([]),
    [address, setAddress] = useState(""),
    [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Address | null>(null);
  const [cities, setCities] = useState<Option[]>([]),
    [districts, setDistricts] = useState<Option[]>([]),
    [city, setCity] = useState("");
  const [methods, setMethods] = useState<Method[]>([]),
    [method, setMethod] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(true),
    [version, retry] = useState(0);
  const placing = useRef(false);
  const pending = useRef<SavedPayment | null>(readPendingPayment(token));
  const [awaitingPayment, setAwaitingPayment] = useState(pending.current?.orderNumber || pending.current?.orderId || "");
  const bill = pending.current?.totals || totals;
  useEffect(() => {
    let active = true;
    setBusy(true);
    setError("");
    Promise.all([
      request<Address>("/user/shipping-addresses", token),
      request<{ payment_methods: Method[] }>("/public/app-config"),
    ])
      .then(([a, c]) => {
        if (!active) return;
        const available = (c.data[0]?.payment_methods ?? []).filter(
          (m) => m.isActive && ["wallet", "cod", "online"].includes(m.type),
        );
        setAddresses(a.data);
        setAddress(pending.current ? pending.current.addressId || "" : a.data.find((r) => r.ecomAvailable !== false)?._id ?? "");
        setAdding(!a.data.length);
        setMethods(available);
        setMethod(pending.current ? "online" : available[0]?.type ?? "");
      })
      .catch((e) => active && setError(e.message))
      .finally(() => active && setBusy(false));
    return () => {
      active = false;
    };
  }, [token, version]);
  useEffect(() => {
    if (!adding) return;
    let active = true;
    request<Option>("/public/cities")
      .then((r) => {
        if (active) setCities(r.data);
      })
      .catch((e) => active && setError(e.message));
    return () => {
      active = false;
    };
  }, [adding, version]);
  useEffect(() => {
    setDistricts([]);
    if (!city) return;
    let active = true;
    request<Option>("/public/cities/" + city + "/sub-districts")
      .then((r) => active && setDistricts(r.data))
      .catch((e) => active && setError(e.message));
    return () => {
      active = false;
    };
  }, [city]);
  async function saveAddress(form: HTMLFormElement) {
    setError("");
    setBusy(true);
    try {
      const fields = Object.fromEntries(new FormData(form));
      const r = await request<Address>(
        "/user/shipping-address" + (editing ? "/" + editing._id : ""),
        token,
        {
          ...fields,
          city: cities.find((c) => c._id === city)?.name,
        },
        undefined,
        editing ? "PATCH" : "POST",
      );
      const a = r.data[0];
      setAddresses((prev) =>
        editing
          ? prev.map((row) => (row._id === a._id ? a : row))
          : [...prev, a],
      );
      setAddress(a.ecomAvailable === false ? "" : a._id);
      setAdding(false);
      setEditing(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function place() {
    if (placing.current || (!pending.current && (!address || !method))) return;
    placing.current = true;
    onSubmitting(true);
    setBusy(true);
    setError("");
    try {
      // A dismissed online payment is retried on the same order instead of creating a new one.
      let order: PendingPayment | null = pending.current;
      if (!order) {
        const r = await request<PendingPayment>(
          "/user/checkout",
          token,
          {
            addressId: address,
            paymentMethod: method,
            totalAmount: totals.grandTotal,
          },
        );
        order = r.data[0] ?? null;
      }
      const id = order?.orderNumber || order?.orderId;
      if (!order || !id) throw Error(translate("The server did not return an order confirmation.", "सर्वर से ऑर्डर की पुष्टि नहीं मिली।"));
      if (order.requiresPayment) {
        pending.current = pending.current || {
          orderId: order.orderId,
          orderNumber: order.orderNumber,
          requiresPayment: true,
          razorpay: order.razorpay,
          addressId: address,
          totals,
          savedAt: Date.now(),
        };
        savePendingPayment(token, pending.current);
        setAwaitingPayment(id);
        const paid = pending.current.proof || await collectPayment(order);
        pending.current.proof = paid;
        savePendingPayment(token, pending.current);
        await request("/user/confirm-order-payment/" + encodeURIComponent(order.orderId), token, paid);
        pending.current = null;
        savePendingPayment(token, null);
        setAwaitingPayment("");
      }
      onPlaced(id);
    } catch (e) {
      setError(
        pending.current
          ? (e as Error).message + translate(" Your order ", " आपका ऑर्डर ") + (pending.current.orderNumber || "") + translate(" is saved and waiting for payment. Press Retry payment to pay now.", " सहेजा गया है और भुगतान बाकी है। भुगतान करने के लिए फिर से भुगतान करें दबाएँ।")
          : (e as Error).message +
              translate(" Check your order history before retrying if the connection was interrupted.", " कनेक्शन टूटने पर दोबारा कोशिश करने से पहले अपने ऑर्डर देखें।"),
      );
    } finally {
      placing.current = false;
      onSubmitting(false);
      setBusy(false);
    }
  }
  return (
    <div className="checkout" lang={lang}>
      <h2>{translate("Checkout", "ऑर्डर पूरा करें")}</h2>
      {awaitingPayment && <p className="checkoutProvider" role="status">{translate("Order", "ऑर्डर")} {awaitingPayment} {translate("is awaiting payment confirmation. Your saved order total is", "के भुगतान की पुष्टि बाकी है। आपके सुरक्षित ऑर्डर का कुल मूल्य है")} {currency(bill.grandTotal)}. {translate("Resume below or check your", "नीचे से आगे बढ़ें या देखें")} <a href="/orders">{translate("order history", "अपने ऑर्डर")}</a>.</p>}
      {error && (
        <p role="alert">
          {error}{" "}
          <button onClick={() => retry((v) => v + 1)}>{translate("Reload checkout", "चेकआउट फिर लोड करें")}</button>
        </p>
      )}
      <fieldset className="checkoutDelivery" aria-label={translate("Delivery address", "डिलीवरी का पता")} disabled={!!awaitingPayment || busy}>
      <h3>{translate("Delivery address", "डिलीवरी का पता")}</h3>
      {busy && !addresses.length && !adding ? (
        <p role="status">{translate("Loading delivery and payment options…", "डिलीवरी और भुगतान के विकल्प लोड हो रहे हैं…")}</p>
      ) : adding ? (
        <form
          className="formGrid"
          onSubmit={(e) => {
            e.preventDefault();
            void saveAddress(e.currentTarget);
          }}
        >
          {(
            [
              ["fullName", translate("Full name", "पूरा नाम")],
              ["phone", translate("Mobile number", "मोबाइल नंबर")],
              ["houseNoBuilding", translate("House or building", "मकान या भवन")],
              ["roadAreaColony", translate("Street or locality", "सड़क या मोहल्ला")],
              ["pincode", translate("PIN code", "पिन कोड")],
            ] as const
          ).map(([key, label]) => (
            <label key={key}>
              {label}
              <input
                name={key}
                defaultValue={
                  editing
                    ? key === "houseNoBuilding"
                      ? [editing.houseNo, editing.buildingName]
                          .filter(Boolean)
                          .join(", ")
                      : key === "roadAreaColony"
                        ? [editing.roadName, editing.areaColony]
                            .filter(Boolean)
                            .join(", ")
                        : editing[key]
                    : ""
                }
                required
                pattern={
                  key === "phone"
                    ? "[0-9]{10}"
                    : key === "pincode"
                      ? "[0-9]{6}"
                      : undefined
                }
                inputMode={
                  ["phone", "pincode"].includes(key) ? "numeric" : "text"
                }
              />
            </label>
          ))}
          <label>
            {translate("City", "शहर")}
            <select
              value={city}
              required
              onChange={(e) => setCity(e.target.value)}
            >
              <option value="">{translate("Choose city", "शहर चुनें")}</option>
              {cities.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {translate("Tehsil", "तहसील")}
            <select
              name="subDistrictId"
              required
              key={city + districts.length}
              defaultValue={
                editing?.cityId === city ? editing.subDistrictId : ""
              }
            >
              <option value="">{translate("Choose tehsil", "तहसील चुनें")}</option>
              {districts.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <button className="primary" disabled={busy}>
            {translate("Save address", "पता सहेजें")}
          </button>
          {addresses.length > 0 && (
            <button type="button" onClick={() => setAdding(false)}>
              {translate("Use saved address", "सहेजा गया पता चुनें")}
            </button>
          )}
        </form>
      ) : (
        <>
          {addresses.map((a) => (
            <label className="choice" key={a._id}>
              <input
                type="radio"
                name="address"
                checked={address === a._id}
                disabled={a.ecomAvailable === false}
                onChange={() => setAddress(a._id)}
              />
              <span>
                <b>{a.fullName}</b>
                <br />
                {a.addressLine ||
                  [a.houseNoBuilding, a.roadAreaColony, a.city, a.pincode]
                    .filter(Boolean)
                    .join(", ")}
                {a.ecomAvailable === false && translate(" · Outside delivery area", " · डिलीवरी क्षेत्र के बाहर")}
              </span>
            </label>
          ))}
          {address && (
            <button
              className="textBtn"
              onClick={() => {
                const a = addresses.find((row) => row._id === address);
                if (a) {
                  setEditing(a);
                  setCity(a.cityId || "");
                  setAdding(true);
                }
              }}
            >
              {translate("Edit selected address", "चुना गया पता बदलें")}
            </button>
          )}
          <button
            className="textBtn"
            onClick={() => {
              setEditing(null);
              setCity("");
              setAdding(true);
            }}
          >
            {translate("Add delivery address", "डिलीवरी का पता जोड़ें")}
          </button>
        </>
      )}
      </fieldset>
      {!adding && (
        <aside className="checkoutPayment" aria-label={translate("Payment and order summary", "भुगतान और ऑर्डर का सारांश")}>
          <h3>{translate("Payment", "भुगतान")}</h3>
          {methods.map((m) => (
            <label className="choice" key={m.type}>
              <input
                type="radio"
                name="method"
                checked={method === m.type}
                disabled={!!awaitingPayment}
                onChange={() => setMethod(m.type)}
              />
              {m.type === "cod" ? <Banknote /> : m.type === "online" ? <CreditCard /> : <Wallet />}
              {m.type === "cod" ? translate("Cash on delivery", "डिलीवरी पर नकद भुगतान") : m.type === "online" ? translate("UPI, card or net banking", "UPI, कार्ड या नेट बैंकिंग") : translate("OHO wallet", "ओहो वॉलेट")}
            </label>
          ))}
          {!busy && !methods.length && (
            <p>{translate("No supported payment method is currently available.", "अभी कोई समर्थित भुगतान विकल्प उपलब्ध नहीं है।")}</p>
          )}
          {method === "online" && <p className="checkoutProvider">{translate("Secure payment through Razorpay", "Razorpay से सुरक्षित भुगतान")}</p>}
          <div className="bill">
            <span>{translate("Subtotal", "उप-योग")}</span>
            <span>{currency(bill.subTotal)}</span>
          </div>
          <div className="bill">
            <span>{translate("Tax", "कर")}</span>
            <span>{currency(bill.taxTotal)}</span>
          </div>
          <div className="bill">
            <span>{translate("Delivery", "डिलीवरी")}</span>
            <span>{currency(bill.shippingCharge)}</span>
          </div>
          <div className="bill">
            <span>{translate("Order total", "ऑर्डर का कुल मूल्य")}</span>
            <strong>{currency(bill.grandTotal)}</strong>
          </div>
          <button
            className="primary wide"
            disabled={busy || (!awaitingPayment && (!address || !method))}
            onClick={place}
          >
            {busy
              ? translate("Please wait…", "कृपया प्रतीक्षा करें…")
              : awaitingPayment
                ? pending.current?.proof ? translate("Verify payment", "भुगतान सत्यापित करें") : translate("Retry payment", "फिर से भुगतान करें")
                : method === "online"
                  ? translate("Pay ", "भुगतान करें ") + currency(totals.grandTotal)
                  : translate("Place order", "ऑर्डर करें")}
          </button>
        </aside>
      )}
    </div>
  );
}
