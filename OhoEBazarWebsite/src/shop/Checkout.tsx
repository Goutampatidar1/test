import { useEffect, useRef, useState } from "react";
import "./checkout-polish.css";
import AddressEditor, { type ShippingAddress } from "./AddressEditor";
import { request, currency, type Totals, type Line } from "./api";
import { Banknote, CreditCard, Wallet, Pencil, Plus } from "lucide-react";
import { useStoreI18n } from "../i18n/LanguageProvider";
import {
  collectRazorpayPayment,
  type RazorpayOrderDetails,
  type RazorpayResult,
} from "./razorpay";

/** Online order awaiting payment: kept so a dismissed payment can be retried on the same Razorpay order. */
export type PendingPayment = {
  orderId: string;
  orderNumber?: string;
  requiresPayment?: boolean;
  razorpay?: RazorpayOrderDetails;
};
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
export async function collectPayment(p: PendingPayment): Promise<RazorpayResult> {
  if (!p.razorpay) throw Error("The server did not return payment details.");
  return collectRazorpayPayment(
    p.razorpay,
    p.orderNumber ? "Order " + p.orderNumber : "Order payment",
  );
}
type Address = ShippingAddress;
type Method = { type: string; isActive: boolean };
// Keep the location comparison consistent with ecomCheckout's server validation.
const locationToken = (value?: string) => String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
function addressMatchesCart(address: Address, lines: Line[]) {
  return address.ecomAvailable !== false && lines.every(({ vendor }) => !vendor || (
    !!locationToken(vendor.city) && !!locationToken(vendor.subDistrict) &&
    locationToken(vendor.city) === locationToken(address.city) &&
    locationToken(vendor.subDistrict) === locationToken(address.subDistrict)
  ));
}
function deliveryMismatchReason(
  address: Address,
  lines: Line[],
  translate: (en: string, hi: string) => string,
) {
  if (address.ecomAvailable === false) {
    return (
      address.ecomUnavailableReason ||
      translate(
        "E-commerce delivery is not enabled for this tehsil.",
        "इस तहसील में ई-कॉमर्स डिलीवरी उपलब्ध नहीं है।",
      )
    );
  }
  const seller = lines.find((line) => line.vendor)?.vendor;
  if (seller?.city && seller?.subDistrict) {
    return translate(
      `This seller only delivers in ${seller.subDistrict}, ${seller.city}. Choose a matching address.`,
      `यह विक्रेता केवल ${seller.subDistrict}, ${seller.city} में डिलीवरी करता है। मेल खाता पता चुनें।`,
    );
  }
  return translate(
    "This address is outside this seller’s delivery area. Choose the same city and tehsil as the seller.",
    "यह पता विक्रेता के डिलीवरी क्षेत्र से बाहर है। विक्रेता वाला शहर और तहसील चुनें।",
  );
}
export default function Checkout({
  token,
  totals,
  onPlaced,
  onSubmitting,
  onManageWallet,
}: {
  token: string;
  totals: Totals;
  onPlaced: (id: string) => void;
  onSubmitting: (value: boolean) => void;
  onManageWallet?: () => void;
}) {
  const { lang, translate } = useStoreI18n();
  const [addresses, setAddresses] = useState<Address[]>([]),
    [address, setAddress] = useState(""),
    [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Address | null>(null);
  const addressOpener = useRef<"add" | "edit">("add");
  const addAddressButton = useRef<HTMLButtonElement>(null);
  const editAddressButton = useRef<HTMLButtonElement>(null);
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [cartLines, setCartLines] = useState<Line[]>([]);
  const [deliveryChecked, setDeliveryChecked] = useState(false);
  const [methods, setMethods] = useState<Method[]>([]),
    [method, setMethod] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(true),
    [version, retry] = useState(0);
  const placing = useRef(false);
  const pending = useRef<SavedPayment | null>(readPendingPayment(token));
  const [awaitingPayment, setAwaitingPayment] = useState(pending.current?.orderNumber || pending.current?.orderId || "");
  const bill = pending.current?.totals || totals;
  const walletUnavailable = walletBalance === null || walletBalance < bill.grandTotal;
  const canDeliver = deliveryChecked && cartLines.length > 0 && addresses.some((row) => row._id === address && addressMatchesCart(row, cartLines));
  function restoreAddressFocus() {
    window.requestAnimationFrame(() => {
      const target = addressOpener.current === "edit" ? editAddressButton.current || addAddressButton.current : addAddressButton.current;
      target?.focus({ preventScroll: true });
    });
  }
  useEffect(() => {
    if (method === "wallet" && walletUnavailable) setMethod(methods.find((m) => m.type !== "wallet")?.type || "");
  }, [method, walletUnavailable, methods]);
  useEffect(() => {
    let active = true;
    setBusy(true);
    setDeliveryChecked(false);
    setError("");
    Promise.all([
      request<Address>("/user/shipping-addresses", token),
      request<{ payment_methods: Method[] }>("/public/app-config"),
      request<{ walletBalance: number }>("/user/wallet", token).catch(() => null),
      request<Line>("/user/cart", token),
    ])
      .then(([a, c, wallet, cart]) => {
        if (!active) return;
        const available = (c.data[0]?.payment_methods ?? []).filter(
          (m) => m.isActive && ["wallet", "cod", "online"].includes(m.type),
        ).sort((a, b) => ["online", "cod", "wallet"].indexOf(a.type) - ["online", "cod", "wallet"].indexOf(b.type));
        setAddresses(a.data);
        setCartLines(cart.data);
        setDeliveryChecked(true);
        setAddress(pending.current ? pending.current.addressId || "" : a.data.find((r) => addressMatchesCart(r, cart.data))?._id ?? "");
        setAdding(!a.data.length);
        setMethods(available);
        const balance = wallet?.data[0]?.walletBalance;
        const validBalance = typeof balance === "number" && Number.isFinite(balance) ? balance : null;
        setWalletBalance(validBalance);
        setMethod(pending.current ? "online" : available.find((m) => m.type !== "wallet" || (validBalance !== null && validBalance >= totals.grandTotal))?.type ?? "");
      })
      .catch((e) => active && setError(e.message))
      .finally(() => active && setBusy(false));
    return () => {
      active = false;
    };
  }, [token, version]);
  async function place() {
    if (!pending.current && !canDeliver) return;
    if (method === "wallet" && walletUnavailable) return;
    if (placing.current || (!pending.current && (!address || !method))) return;
    placing.current = true;
    onSubmitting(true);
    setBusy(true);
    setError("");
    try {
      // A dismissed online payment is retried on the same order instead of creating a new one.
      let order: PendingPayment | null = pending.current;
      if (!order) {
        await request("/user/checkout/validate", token, {
          addressId: address, paymentMethod: method, totalAmount: totals.grandTotal,
        });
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
        const confirmation = await request<{ paymentStatus: string; deliveryOtp?: { otp?: string } }>(
          "/user/confirm-order-payment/" + encodeURIComponent(order.orderId), token, paid,
        );
        const confirmed = confirmation.data[0];
        if (confirmed?.paymentStatus !== "paid" || !confirmed.deliveryOtp?.otp) {
          throw Error(translate("Payment confirmation and delivery code are not ready yet. Verify this payment again; do not pay again.", "भुगतान की पुष्टि और डिलीवरी कोड अभी तैयार नहीं हैं। इसी भुगतान को फिर सत्यापित करें; दोबारा भुगतान न करें।"));
        }
        pending.current = null;
        savePendingPayment(token, null);
        setAwaitingPayment("");
      }
      onPlaced(id);
    } catch (e) {
      setError(
        pending.current?.proof
          ? (e as Error).message + translate(" Your payment proof is saved. Choose Verify payment to retry confirmation; do not pay again.", " आपके भुगतान का प्रमाण सुरक्षित है। पुष्टि के लिए भुगतान सत्यापित करें चुनें; दोबारा भुगतान न करें।")
          : pending.current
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
    <div className="checkout themeCheckout" lang={lang}>
      <h2>{translate("Checkout", "ऑर्डर पूरा करें")}</h2>
      {awaitingPayment && <p className="checkoutProvider" role="status">{translate("Order", "ऑर्डर")} {awaitingPayment} {translate("is awaiting payment confirmation. Your saved order total is", "के भुगतान की पुष्टि बाकी है। आपके सुरक्षित ऑर्डर का कुल मूल्य है")} {currency(bill.grandTotal)}. {translate("Resume below or check your", "नीचे से आगे बढ़ें या देखें")} <a href="/orders">{translate("order history", "अपने ऑर्डर")}</a>.</p>}
      {error && (
        <p role="alert">
          {error}{" "}
          <button onClick={() => retry((v) => v + 1)}>{translate("Reload checkout", "चेकआउट फिर लोड करें")}</button>
        </p>
      )}
      <fieldset className="checkoutDelivery panel" aria-label={translate("Delivery address", "डिलीवरी का पता")} disabled={!!awaitingPayment || busy}>
      <h3>{translate("Delivery address", "डिलीवरी का पता")}</h3>
      {deliveryChecked && !busy && !awaitingPayment && addresses.length > 0 && !addresses.some((row) => addressMatchesCart(row, cartLines)) && (
        <p role="status">{translate("None of your saved addresses match this seller’s city and tehsil. Add a matching delivery address or shop from a seller in your area.", "आपके सहेजे गए पतों का शहर और तहसील इस विक्रेता से नहीं मिलता। सही डिलीवरी पता जोड़ें या अपने क्षेत्र के विक्रेता से खरीदें।")}</p>
      )}
      {busy && !addresses.length && !adding ? (
        <p role="status">{translate("Loading delivery and payment options…", "डिलीवरी और भुगतान के विकल्प लोड हो रहे हैं…")}</p>
      ) : adding ? (
        <AddressEditor key={editing?._id || "new"} token={token} initial={editing}
          onCancel={() => { setAdding(false); setEditing(null); restoreAddressFocus(); }}
          onSaved={(saved) => {
            setAddresses((prev) => editing ? prev.map((row) => row._id === saved._id ? saved : row) : [...prev, saved]);
            setAddress(addressMatchesCart(saved, cartLines) ? saved._id : "");
            setAdding(false); setEditing(null);
            restoreAddressFocus();
          }} />
      ) : (
        <>
          {addresses.map((a) => (
            <label className="choice" key={a._id}>
              <input
                type="radio"
                name="address"
                checked={address === a._id}
                disabled={!deliveryChecked || !addressMatchesCart(a, cartLines)}
                onChange={() => setAddress(a._id)}
              />
              <span>
                <b>{a.fullName}</b>
                <br />
                {a.addressLine ||
                  [a.houseNoBuilding, a.roadAreaColony, a.city, a.pincode]
                    .filter(Boolean)
                    .join(", ")}
                {!addressMatchesCart(a, cartLines) && (
                  <small className="checkoutDeliveryReason">
                    {deliveryMismatchReason(a, cartLines, translate)}
                  </small>
                )}
              </span>
            </label>
          ))}
          <div className="checkoutAddressActions">
          {address && (
            <button
              ref={editAddressButton}
              className="checkoutAddressAction text"
              onClick={() => {
                const a = addresses.find((row) => row._id === address);
                if (a) {
                  addressOpener.current = "edit";
                  setEditing(a);
                  setAdding(true);
                }
              }}
            >
              <Pencil size={16} aria-hidden="true" /> {translate("Edit selected address", "चुना गया पता बदलें")}
            </button>
          )}
          <button
            ref={addAddressButton}
            className="checkoutAddressAction checkoutAddressAction--add btn line small"
            onClick={() => {
              addressOpener.current = "add";
              setEditing(null);
              setAdding(true);
            }}
          >
            <Plus size={17} aria-hidden="true" />{translate("Add delivery address", "डिलीवरी का पता जोड़ें")}
          </button>
          </div>
        </>
      )}
      </fieldset>
      {!adding && (
        <aside className="checkoutPayment sum panel" aria-label={translate("Payment and order summary", "भुगतान और ऑर्डर का सारांश")}>
          <h3>{translate("Payment", "भुगतान")}</h3>
          <div className="pays">{methods.map((m) => (
            <div key={m.type}>
            <label className="choice">
              <input
                type="radio"
                name="method"
                checked={method === m.type}
                disabled={!!awaitingPayment || (m.type === "wallet" && walletUnavailable)}
                onChange={() => setMethod(m.type)}
              />
              {m.type === "cod" ? <Banknote /> : m.type === "online" ? <CreditCard /> : <Wallet />}
              {m.type === "cod" ? translate("Cash on delivery", "डिलीवरी पर नकद भुगतान") : m.type === "online" ? translate("Net banking, UPI or card", "नेट बैंकिंग, UPI या कार्ड") : translate("OHO wallet", "ओहो वॉलेट")}
            </label>
            {m.type === "wallet" ? (
              <small className="walletAvailability">
                {walletBalance === null
                  ? translate("Wallet balance unavailable. Choose another payment method.", "वॉलेट बैलेंस उपलब्ध नहीं है। दूसरा भुगतान विकल्प चुनें।")
                  : `${translate("Available balance", "उपलब्ध बैलेंस")}: ${currency(walletBalance)}${walletUnavailable ? ` · ${translate("Insufficient balance", "अपर्याप्त बैलेंस")}` : ""}`}
                {onManageWallet ? (
                  <>
                    {" · "}
                    <button type="button" className="textBtn text" onClick={onManageWallet}>
                      {translate("Add money", "पैसे जोड़ें")}
                    </button>
                  </>
                ) : null}
              </small>
            ) : null}
            </div>
          ))}
          </div>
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
            <span>{translate("Shipping cost", "शिपिंग शुल्क")}</span>
            <span>{currency(bill.shippingCharge)}</span>
          </div>
          <div className="bill">
            <span>{translate("Order total", "ऑर्डर का कुल मूल्य")}</span>
            <strong>{currency(bill.grandTotal)}</strong>
          </div>
          <button
            className="primary btn wide"
            disabled={busy || (!awaitingPayment && (!canDeliver || !address || !method || (method === "wallet" && walletUnavailable)))}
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
