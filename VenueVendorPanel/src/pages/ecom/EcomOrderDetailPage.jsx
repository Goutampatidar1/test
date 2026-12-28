import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import Swal from "sweetalert2";
import { FiDownload, FiRefreshCw, FiCheck, FiX, FiTruck, FiCheckCircle } from "react-icons/fi";
import { vendorEcomGetOrder, vendorEcomUpdateOrder, vendorEcomDownloadOrderInvoice } from "../../api/vendorEcom.js";
import { AppImage } from "../../components/AppImage.jsx";
import { OrderStatusBadge } from "../../components/ecom/OrderStatusBadge.jsx";
import { formatInr } from "../../utils/venueListMapper.js";
import "./vendor-order-detail.css";

export function EcomOrderDetailPage() {
  const { orderId } = useParams();
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [working, setWorking] = useState(false);
  const [version, retry] = useState(0);
  const actionLock = useRef(false);
  const actionHeading = useRef(null);
  useEffect(() => {
    let active = true;
    setLoading(true); setError(""); setDetail(null); setNotice(""); setActionError("");
    vendorEcomGetOrder(orderId).then((row) => { if (active) setDetail(row); })
      .catch((e) => { if (active) setError(e.message || "Could not load order."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [orderId, version]);

  async function update(action) {
    if (actionLock.current) return;
    actionLock.current = true;
    setWorking(true); setActionError(""); setNotice("");
    const labels = { accept: "Accept order", reject: "Reject order", shipped: "Mark out for delivery", delivered: "Mark delivered" };
    try {
      const confirmation = await Swal.fire({
        title: `${labels[action]}?`,
        text: action === "reject" ? "Rejecting cancels the entire customer order, including other sellers' items when present. Enter a reason to continue."
          : action === "delivered" ? "Confirm that the customer has received the order. Cash-on-delivery payment is recorded by the server when the full order is delivered."
          : action === "shipped" ? "Confirm this order is ready and out for delivery." : "Confirm you will fulfill this order.",
        icon: action === "reject" ? "warning" : "question",
        showCancelButton: true, confirmButtonText: labels[action],
        confirmButtonColor: action === "reject" ? "#b42318" : "#245bea",
        ...(action === "reject" ? { input: "textarea", inputLabel: "Rejection reason", inputAttributes: { maxlength: "500" },
          inputValidator: (value) => !String(value || "").trim() ? "A rejection reason is required." : undefined } : {}),
      });
      if (!confirmation.isConfirmed) return;
      const row = await vendorEcomUpdateOrder(orderId, action, String(confirmation.value || "").trim());
      setDetail(row); setNotice(action === "reject" ? "Order rejected." : "Order status updated.");
    } catch (e) {
      setActionError(e.message || "Could not update the order. Refresh to check its current status.");
    } finally {
      actionLock.current = false; setWorking(false);
      window.requestAnimationFrame(() => actionHeading.current?.focus());
    }
  }

  async function invoice() {
    if (actionLock.current) return;
    actionLock.current = true; setWorking(true); setActionError("");
    try {
      const blob = await vendorEcomDownloadOrderInvoice(orderId);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url; link.download = `${detail.orderNumber || "invoice"}.pdf`; link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (e) { setActionError(e.message || "Could not download invoice."); }
    finally { actionLock.current = false; setWorking(false); }
  }

  const actions = detail?.actions || {};
  const payment = detail?.paymentDetail || detail?.payment || {};
  const customer = detail?.customer || detail?.customerDetail || {};
  const address = detail?.address || detail?.shippingAddress || {};
  const driver = detail?.driver || detail?.driverDetail || {};
  const paymentStatus = String(detail?.paymentStatus || "");
  const paymentLabel = ({ paid: "Paid", pending: "Pending", failed: "Not completed", refunded: "Refunded", partially_refunded: "Partially refunded" })[paymentStatus] || paymentStatus || "Unavailable";
  const hasActions = actions.canAccept || actions.canReject || actions.canMarkOutForDelivery || actions.canMarkDelivered;
  const status = detail?.vendorOrderStatus || actions.vendorOrderStatus || detail?.status;

  return <div className="vendor-bookings-page vendor-order-detail">
    <Link className="vendor-order-back" to="/vendor/orders">← Back to orders</Link>
    <header className="vendor-venues-page__head">
      <div><p className="vendor-order-eyebrow">ORDER DETAILS</p><h1 className="vendor-venues-page__title">{detail?.orderDisplayId || detail?.orderNumber || "Order details"}</h1>
        <p className="vendor-venues-page__subtitle">{detail?.orderDate || (loading ? "Loading order…" : "Manage your shop's order")}</p></div>
      {detail ? <div className="vendor-order-header-actions"><OrderStatusBadge status={detail.status || status} label={detail.statusLabel} />
        <button type="button" className="btn btn-light border" onClick={invoice} disabled={working}><FiDownload aria-hidden="true" /> Download invoice</button>
        <button type="button" className="vendor-action-icon" aria-label="Refresh" title="Refresh order" onClick={() => retry((v) => v + 1)} disabled={working}><FiRefreshCw aria-hidden="true" /></button></div> : null}
    </header>
    {error ? <div className="vendor-order-error" role="alert"><p>{error}</p><button className="btn btn-light border" onClick={() => retry((v) => v + 1)}>Retry</button></div> : null}
    {loading ? <p className="vendor-bookings-empty" role="status">Loading order details…</p> : null}
    {actionError ? <p className="vendor-order-error" role="alert">{actionError}</p> : null}
    {notice ? <p className="vendor-order-notice" role="status">{notice}</p> : null}
    {detail ? <>
      <section className="vendor-order-status-card" aria-labelledby="vendor-order-status-title" aria-busy={working}>
        <div><p className="vendor-order-eyebrow">FULFILLMENT</p><h2 id="vendor-order-status-title" ref={actionHeading} tabIndex={-1}>{detail.statusLabel || "Order status"}</h2>
          <p>{hasActions ? "Review the order and choose the next action below." : "No status updates are available for this order."}</p>
          {actions.multiVendorOrder ? <p>This page shows your shop's items and allocated totals.</p> : null}</div>
        <div className="vendor-order-action-buttons">
          {actions.canReject ? <button className="btn btn-outline-danger" disabled={working} onClick={() => update("reject")}><FiX aria-hidden="true" /> Reject order</button> : null}
          {actions.canAccept ? <button className="vendor-venues-add-btn" disabled={working} onClick={() => update("accept")}><FiCheck aria-hidden="true" /> Accept order</button> : null}
          {actions.canMarkOutForDelivery ? <button className="vendor-venues-add-btn" disabled={working} onClick={() => update("shipped")}><FiTruck aria-hidden="true" /> Mark out for delivery</button> : null}
          {actions.canMarkDelivered ? <button className="vendor-venues-add-btn" disabled={working} onClick={() => update("delivered")}><FiCheckCircle aria-hidden="true" /> Mark delivered</button> : null}
        </div>
      </section>
      <div className="vendor-order-columns">
        <div className="vendor-order-stack">
          <section className="vendor-order-panel"><h2>Order items <span>({detail.items?.length || 0})</span></h2>
            {(detail.items || []).map((item, index) => <div className="vendor-order-item" key={`${item.productId}-${index}`}>
              {item.thumbnail ? <AppImage src={item.thumbnail} alt="" width={80} height={80} /> : <span className="vendor-order-item-placeholder" aria-hidden="true">▧</span>}
              <div><h3>{item.productName}</h3>{item.variantSku ? <p>Variant: {item.variantSku}</p> : item.sku ? <p>SKU: {item.sku}</p> : null}<p>Quantity: {item.quantity} · {item.unitPriceLabel || formatInr(item.unitPrice ?? 0)} each</p></div>
              <strong>{item.totalPriceLabel || formatInr(item.totalPrice ?? 0)}</strong>
            </div>)}
          </section>
          <section className="vendor-order-panel"><h2>Customer & delivery address</h2><div className="vendor-order-customer-grid">
            <div><h3>{customer.name || address.fullName || "Customer"}</h3>{customer.phone ? <p>Phone: {customer.phone}</p> : null}</div>
            <address><strong>{address.fullName}</strong><p>{address.fullAddress || address.addressLine || "Address unavailable"}</p>{address.phone ? <p>Delivery phone: {address.phone}</p> : null}</address>
          </div></section>
          <section className="vendor-order-panel"><h2>Delivery partner</h2>
            {driver.name ? <><h3>{driver.name}</h3>{driver.phone ? <p>Phone: {driver.phone}</p> : null}{driver.ratingLabel ? <p>Rating: {driver.ratingLabel}</p> : null}</>
              : <p>Delivery partner details are not available yet.</p>}
          </section>
          {detail.cancellationReason ? <section className="vendor-order-panel"><h2>Cancellation reason</h2><p>{detail.cancellationReason}</p></section> : null}
          {detail.notes ? <section className="vendor-order-panel"><h2>Order notes</h2><p>{detail.notes}</p></section> : null}
          {detail.customerReviews?.length ? <section className="vendor-order-panel"><h2>Customer reviews</h2>{detail.customerReviews.map((review, index) => <div key={index}><strong>{review.rating != null ? `${review.rating}/5` : "Review"}</strong><p>{review.review || review.comment || "No written review."}</p></div>)}</section> : null}
        </div>
        <aside className="vendor-order-stack" aria-label="Payment and earnings">
          <section className="vendor-order-panel"><h2>Payment summary</h2><dl className="vendor-order-payment">
            <div><dt>Items subtotal</dt><dd>{payment.subTotalLabel || formatInr(payment.subTotal ?? 0)}</dd></div>
            {payment.taxAmount != null ? <div><dt>{payment.taxLineLabel || "Tax"}</dt><dd>{payment.taxAmountLabel || formatInr(payment.taxAmount)}</dd></div> : null}
            <div><dt>Delivery charge</dt><dd>{payment.shippingCostLabel || formatInr(payment.shippingCost ?? 0)}</dd></div>
            <div className="vendor-order-payment-total"><dt>Total</dt><dd>{payment.totalLabel || formatInr(payment.total ?? 0)}</dd></div>
            {payment.discountTotal > 0 ? <div className="vendor-order-savings"><dt>Savings already included</dt><dd>{formatInr(payment.discountTotal)}</dd></div> : null}
          </dl><div className="vendor-order-payment-method"><span>{detail.paymentMethodLabel || payment.paymentMethodLabel || "Payment"}</span><span className="vendor-order-payment-state" data-paid={paymentStatus === "paid"}>{paymentLabel}</span></div></section>
          <section className="vendor-order-panel vendor-order-earnings"><h2>Your earnings</h2><dl className="vendor-order-payment">
            <div><dt>Order total</dt><dd>{payment.totalLabel || formatInr(payment.total ?? 0)}</dd></div>
            <div><dt>Admin commission{payment.adminCommissionPercent != null ? ` (${payment.adminCommissionPercent}%)` : ""}</dt><dd>{payment.adminCommissionAmountLabel || formatInr(payment.adminCommissionAmount ?? 0)}</dd></div>
            <div className="vendor-order-payment-total"><dt>Vendor earnings</dt><dd>{payment.vendorEarningsLabel || formatInr(payment.vendorEarnings ?? 0)}</dd></div>
          </dl></section>
        </aside>
      </div>
    </> : null}
  </div>;
}
