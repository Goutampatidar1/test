import { useEffect, useState } from "react";
import { ArrowLeft, Check, CreditCard, Download, MapPin, Package, ShieldCheck, Store, Truck, X } from "lucide-react";
import { request, currency } from "./api";
import OrderImage from "./OrderImage";
import OrderReview from "./OrderReview";
import { API_BASE } from "../lib/api";
import { useStoreI18n } from "../i18n/LanguageProvider";
import { orderTone } from "./orderStatus";
import "./orders.css";

type Order = {
  orderNumber: string; orderStatus?: string; paymentStatus?: string; paymentMethod?: string;
  canCancel?: boolean; canDownloadInvoice?: boolean; placedAtLabel: string;
  items: { productId?: string; productName: string; quantity: number; thumbnail?: string; variantLabel?: string; unitPrice?: number; totalPrice?: number }[];
  summary: { totalAmount: number; subTotal?: number; shippingCost?: number };
  paymentDetail?: { subTotal?: number; discountTotal?: number; taxTotal?: number; shippingCost?: number; total?: number };
  paymentMethodLabel: string;
  address?: { fullName?: string; phone?: string; fullAddress?: string; addressLine?: string; pincode?: string };
  vendor?: { name?: string; location?: string } | null;
  tracking: { key: string; title: string; description: string; state: string }[];
  deliveryOtp?: { otp?: string; message?: string };
  refund?: { refundedToWallet?: boolean; refundAmount?: number };
  cancellationReason?: string;
};

export default function Tracking({ id, token, onBack }: { id: string; token: string; onBack: () => void }) {
  const { translate } = useStoreI18n();
  const [row, setRow] = useState<Order | null>(null);
  const [error, setError] = useState("");
  const [version, retry] = useState(0);
  const [working, setWorking] = useState(false);
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  async function invoice() {
    setWorking(true); setActionError("");
    try {
      const response = await fetch(API_BASE + "/user/order-invoice/" + id + "?format=pdf", {
        headers: { Authorization: "Bearer " + token }, signal: AbortSignal.timeout(15000),
      });
      if (!response.ok || !response.headers.get("content-type")?.includes("application/pdf")) {
        throw Error(translate("The invoice is currently unavailable.", "अभी बिल उपलब्ध नहीं है।"));
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url; link.download = (row?.orderNumber || "invoice") + ".pdf"; link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (e) { setActionError((e as Error).message); }
    finally { setWorking(false); }
  }
  useEffect(() => {
    const controller = new AbortController();
    setRow(null); setError("");
    request<Order>("/user/order/" + id, token, undefined, controller.signal)
      .then((response) => {
        if (!controller.signal.aborted) {
          if (!response.data[0]) throw Error(translate("Order not found.", "ऑर्डर नहीं मिला।"));
          setRow(response.data[0]);
        }
      }).catch((e) => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [id, token, version, translate]);
  const current = row?.tracking.find((step) => step.state === "current" || step.state === "cancelled")
    || row?.tracking.filter((step) => step.state === "completed").at(-1);
  const tone = orderTone(row?.orderStatus || current?.title || "");
  const payment = row?.paymentDetail;
  const paid = row?.paymentStatus === "paid" || row?.paymentStatus === "completed";
  const notCollected = row?.orderStatus === "cancelled" && row.paymentMethod === "cod" && ["pending", "failed"].includes(row.paymentStatus || "");
  const paymentLabel = paid ? translate("Paid", "भुगतान हो गया")
    : row?.paymentStatus === "partially_refunded" ? translate("Partially refunded", "आंशिक रिफंड हो गया")
    : row?.paymentStatus === "refunded" ? translate("Refunded", "रिफंड हो गया")
    : notCollected ? translate("Not collected", "भुगतान नहीं लिया गया")
    : row?.paymentStatus === "failed" ? translate("Payment not completed", "भुगतान पूरा नहीं हुआ")
    : translate("Payment pending", "भुगतान बाकी है");
  return (
    <section className="ordersPage orderDetail themeOrderDetail" aria-labelledby="order-detail-title">
      <button className="ordersBack text" onClick={onBack}><ArrowLeft size={16} aria-hidden="true" />{translate("All orders", "सभी ऑर्डर")}</button>
      <header className="ordersHeading">
        <div><p className="ordersEyebrow">{translate("ORDER DETAILS", "ऑर्डर की जानकारी")}</p>
          <h2 id="order-detail-title">{row?.orderNumber || translate("Track order.", "ऑर्डर ट्रैक करें।")}</h2>
          {row?.placedAtLabel ? <p>{translate("Placed on", "ऑर्डर किया गया")} {row.placedAtLabel}</p> : null}</div>
        {row?.orderStatus === "delivered" && row.canDownloadInvoice ? <button className="ordersOutline btn line small" disabled={working} onClick={invoice}><Download size={17} aria-hidden="true" />{translate("Download invoice", "बिल डाउनलोड करें")}</button> : null}
      </header>
      {error ? <div className="ordersEmpty" role="alert"><Package size={32} aria-hidden="true" /><h3>{translate("Order unavailable", "ऑर्डर उपलब्ध नहीं है")}</h3><p>{error}</p><button className="primary btn" onClick={() => retry((value) => value + 1)}>{translate("Retry", "फिर कोशिश करें")}</button></div> : null}
      {!row && !error ? <p className="ordersLoading" role="status">{translate("Loading order…", "ऑर्डर लोड हो रहा है…")}</p> : null}
      {actionError ? <p className="ordersAlert" role="alert">{actionError}</p> : null}
      {notice ? <p className="ordersNotice" role="status">{notice}</p> : null}
      {row ? <div className="orderDetail__layout">
        <div className="orderDetail__main">
          <section className="orderPanel panel orderJourney" aria-labelledby="order-journey-title">
            <div className="orderJourney__lead" data-tone={tone}>
              <span className="orderJourney__icon" aria-hidden="true">{tone === "done" ? <Check /> : tone === "stop" ? <X /> : <Truck />}</span>
              <div><p className="ordersEyebrow">{translate("ORDER STATUS", "ऑर्डर की स्थिति")}</p>
                <h3 id="order-journey-title">{current?.key === "payment_done" && row.paymentMethod === "cod" ? translate("Cash on delivery", "कैश ऑन डिलीवरी") : current?.title || translate("Order placed", "ऑर्डर किया गया")}</h3>
                {current?.description ? <p>{current.description}</p> : null}</div>
            </div>
            <ol className="orderTimeline">
              {row.tracking.map((step, index) => <li key={step.key} data-state={step.state} aria-current={step.state === "current" ? "step" : undefined}>
                <span className="orderTimeline__marker" aria-hidden="true">{step.state === "completed" ? <Check size={15} /> : step.state === "cancelled" ? <X size={15} /> : index + 1}</span>
                <div><h4>{step.key === "payment_done" && row.paymentMethod === "cod" ? translate("Cash on delivery", "कैश ऑन डिलीवरी") : step.title}</h4><p>{step.state === "pending" ? translate("Awaiting this step", "इस चरण की प्रतीक्षा है") : step.description}</p>
                  {step.state === "current" ? <span className="orderTimeline__current">{translate("Current step", "वर्तमान चरण")}</span> : null}</div>
              </li>)}
            </ol>
            {row.deliveryOtp?.otp ? <div className="orderDeliveryCode"><ShieldCheck size={22} aria-hidden="true" /><div><span>{translate("Delivery code", "डिलीवरी कोड")}</span><strong>{row.deliveryOtp.otp}</strong><p>{row.deliveryOtp.message}</p></div></div> : null}
          </section>
          <section className="orderPanel" aria-labelledby="ordered-items-title">
            <div className="orderPanel__title"><Package size={20} aria-hidden="true" /><h3 id="ordered-items-title">{translate("Items in your order", "आपके ऑर्डर के उत्पाद")}</h3></div>
            <div className="orderItems">{row.items.map((item, index) => <div className="orderItem" key={index}>
              <OrderImage key={item.thumbnail} src={item.thumbnail} />
              <div className="orderItem__info"><h4>{item.productName}</h4>{item.variantLabel ? <p>{item.variantLabel}</p> : null}<span>{translate("Quantity", "मात्रा")}: {item.quantity}{item.unitPrice != null ? ` · ${currency(item.unitPrice)} ${translate("each", "प्रति उत्पाद")}` : ""}</span>
                {row.orderStatus === "delivered" && item.productId && <OrderReview productId={item.productId} token={token} name={item.productName} />}
              </div>
              {item.totalPrice != null ? <strong>{currency(item.totalPrice)}</strong> : null}
            </div>)}</div>
            {row.vendor?.name ? <div className="orderSeller"><Store size={18} aria-hidden="true" /><div><span>{translate("Sold by", "विक्रेता")}</span><strong>{row.vendor.name}</strong>{row.vendor.location ? <p>{row.vendor.location}</p> : null}</div></div> : null}
          </section>
        </div>
        <aside className="orderDetail__aside" aria-label={translate("Order summary", "ऑर्डर सारांश")}>
          <section className="orderPanel">
            <div className="orderPanel__title"><CreditCard size={20} aria-hidden="true" /><h3>{translate("Payment summary", "भुगतान सारांश")}</h3></div>
            <dl className="orderPayment">
              {(payment?.subTotal ?? row.summary.subTotal) != null ? <div><dt>{translate("Subtotal", "उप-योग")}</dt><dd>{currency(payment?.subTotal ?? row.summary.subTotal)}</dd></div> : null}
              {payment?.taxTotal != null ? <div><dt>{translate("Tax", "कर")}</dt><dd>{currency(payment.taxTotal)}</dd></div> : null}
              {(payment?.shippingCost ?? row.summary.shippingCost) != null ? <div><dt>{translate("Shipping cost", "शिपिंग शुल्क")}</dt><dd>{currency(payment?.shippingCost ?? row.summary.shippingCost)}</dd></div> : null}
              <div className="orderPayment__total"><dt>{translate("Total amount", "कुल राशि")}</dt><dd>{currency(row.summary.totalAmount)}</dd></div>
              {payment?.discountTotal ? <div className="orderPayment__discount"><dt>{translate("Savings already included", "बचत पहले से शामिल है")}</dt><dd>{currency(payment.discountTotal)}</dd></div> : null}
            </dl>
            <div className="orderPaymentMethod"><span>{row.paymentMethodLabel}</span><span className="orderBadge" data-tone={paid ? "done" : row.paymentStatus === "failed" ? "stop" : "wait"}>{paymentLabel}</span></div>
            {row.refund?.refundedToWallet && row.refund.refundAmount != null ? <p className="ordersNotice">{currency(row.refund.refundAmount)} {translate("refunded to your wallet", "आपके वॉलेट में वापस किए गए")}</p> : null}
          </section>
          {row.address ? <section className="orderPanel"><div className="orderPanel__title"><MapPin size={20} aria-hidden="true" /><h3>{translate("Delivery address", "डिलीवरी का पता")}</h3></div><address className="orderAddress"><strong>{row.address.fullName}</strong><p>{row.address.fullAddress || row.address.addressLine}</p>{row.address.phone ? <span>{row.address.phone}</span> : null}</address></section> : null}
          {row.canCancel ? <details className="orderPanel panel orderCancellation">
            <summary>{translate("Cancel this order", "यह ऑर्डर रद्द करें")}</summary><p>{translate("Please tell us why you'd like to cancel.", "कृपया बताएँ कि आप ऑर्डर क्यों रद्द करना चाहते हैं।")}</p>
            <form onSubmit={async (event) => {
              event.preventDefault();
              const reason = String(new FormData(event.currentTarget).get("reason") || "").trim();
              if (!reason || working) return;
              setWorking(true); setActionError("");
              try {
                const response = await request<Order>("/user/order-cancel/" + id, token, { reason });
                if (!response.data[0]) throw Error(translate("Could not update this order.", "यह ऑर्डर अपडेट नहीं हो सका।"));
                setRow(response.data[0]); setNotice(translate("Your order has been cancelled.", "आपका ऑर्डर रद्द कर दिया गया है।"));
              } catch (e) { setActionError((e as Error).message); }
              finally { setWorking(false); }
            }}>
              <label htmlFor="order-cancel-reason">{translate("Reason", "कारण")}</label><textarea id="order-cancel-reason" name="reason" required maxLength={500} rows={3} />
              <button className="ordersDanger" disabled={working}>{translate("Confirm cancellation", "ऑर्डर रद्द करने की पुष्टि करें")}</button>
            </form>
          </details> : row.cancellationReason ? <section className="orderPanel"><h3>{translate("Cancellation reason", "रद्द करने का कारण")}</h3><p>{row.cancellationReason}</p></section> : null}
        </aside>
      </div> : null}
    </section>
  );
}
