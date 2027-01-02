import { useMemo, useState } from "react";
import { ArrowRight, Package, Search, ShoppingBag } from "lucide-react";
import { currency } from "./api";
import OrderImage from "./OrderImage";
import { useStoreI18n } from "../i18n/LanguageProvider";
import { orderTone } from "./orderStatus";
import "./orders.css";

export type HistoryRow = {
  orderId: string;
  orderNumber: string;
  productName: string;
  statusLabel: string;
  totalAmount: number;
  thumbnail?: string;
  placedAtLabel?: string;
  groupDateLabel?: string;
  itemCount?: number;
  orderStatus?: string;
};

export default function OrderHistory({ orders, error, onRetry, onSelect, onShop }: {
  orders: HistoryRow[] | null;
  error: string;
  onRetry: () => void;
  onSelect: (id: string) => void;
  onShop: () => void;
}) {
  const { translate } = useStoreI18n();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const rows = useMemo(() => (orders || []).filter((order) => {
    const tone = orderTone(order.orderStatus || order.statusLabel);
    const matches = filter === "all" || (filter === "active" ? tone === "wait" || tone === "move" : tone === filter);
    return matches && `${order.orderNumber} ${order.productName}`.toLowerCase().includes(query.trim().toLowerCase());
  }), [orders, query, filter]);
  const tabs = [["all", translate("All orders", "सभी ऑर्डर")], ["active", translate("In progress", "प्रगति में")],
    ["done", translate("Delivered", "डिलीवर हो गया")], ["stop", translate("Cancelled & returns", "रद्द और वापसी")]];

  return (
    <section className="ordersPage themeOrders" aria-labelledby="orders-title">
      <header className="ordersHeading title">
        <div><p className="ordersEyebrow">{translate("YOUR SHOPPING, ALL IN ONE PLACE", "आपकी खरीदारी, एक ही जगह")}</p>
          <h2 id="orders-title">{translate("Your orders", "आपके ऑर्डर")}</h2>
          <p>{translate("Follow your deliveries and find every order detail here.", "अपनी डिलीवरी की स्थिति और ऑर्डर की जानकारी यहाँ देखें।")}</p></div>
        <div className="ordersHeading__icon" aria-hidden="true"><ShoppingBag size={30} /></div>
      </header>
      <div className="ordersToolbar">
        <div className="ordersFilters seg" role="group" aria-label={translate("Filter orders", "ऑर्डर फ़िल्टर करें")}>
          {tabs.map(([value, label]) => <button key={value} aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}</button>)}
        </div>
        <label className="ordersSearch"><Search size={18} aria-hidden="true" />
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)}
            aria-label={translate("Search orders", "ऑर्डर खोजें")} placeholder={translate("Order number or product", "ऑर्डर नंबर या उत्पाद")} />
        </label>
      </div>
      {error ? <div className="ordersEmpty empty" role="alert"><Package size={32} aria-hidden="true" />
        <h3>{translate("We couldn't load your orders", "आपके ऑर्डर लोड नहीं हो सके")}</h3><p>{error}</p>
        <button className="primary btn" onClick={onRetry}>{translate("Try again", "फिर कोशिश करें")}</button></div>
      : !orders ? <div className="ordersLoading" role="status">{translate("Loading your orders…", "आपके ऑर्डर लोड हो रहे हैं…")}</div>
      : !rows.length ? <div className="ordersEmpty empty"><Package size={38} aria-hidden="true" />
        <h3>{orders.length ? translate("No matching orders", "कोई मेल खाता ऑर्डर नहीं") : translate("Your next find is waiting", "आपकी अगली खरीदारी आपका इंतज़ार कर रही है")}</h3>
        <p>{orders.length ? translate("Try another search or filter.", "दूसरी खोज या फ़िल्टर आज़माएँ।") : translate("When you place an order, you'll find it right here.", "ऑर्डर करने के बाद वह यहाँ दिखाई देगा।")}</p>
        {orders.length ? <button className="ordersOutline btn line" onClick={() => { setFilter("all"); setQuery(""); }}>{translate("Clear filters", "फ़िल्टर हटाएँ")}</button>
          : <button className="primary btn" onClick={onShop}>{translate("Explore the shop", "दुकान देखें")}<ArrowRight size={18} aria-hidden="true" /></button>}
      </div> : <div className="ordersList">
        <p className="ordersResultCount">{translate(`${rows.length} ${rows.length === 1 ? "order" : "orders"}`, `${rows.length} ऑर्डर`)}</p>
        {rows.map((order) => <button className="orderCard order" key={order.orderId} onClick={() => onSelect(order.orderId)}>
          <span className="trio"><i><OrderImage key={order.thumbnail} src={order.thumbnail} /></i></span>
          <div className="orderCard__product"><h3>{order.productName || translate("Your order", "आपका ऑर्डर")}</h3>
            <small>{order.orderNumber} · {order.placedAtLabel || order.groupDateLabel || translate("View delivery updates", "डिलीवरी की जानकारी देखें")}</small>
            {order.itemCount ? <small>{translate(`${order.itemCount} ${order.itemCount === 1 ? "item" : "items"}`, `${order.itemCount} उत्पाद`)}</small> : null}
          </div>
          <div className="orderCard__amount"><b>{currency(order.totalAmount)}</b>
            <small className={orderTone(order.orderStatus || order.statusLabel) === "done" ? "good" : "busy"}>{order.statusLabel}</small>
          </div>
          <ArrowRight size={20} aria-hidden="true" />
          <span className="srOnly">{translate("View order details", "ऑर्डर की जानकारी देखें")}</span>
        </button>)}
      </div>}
    </section>
  );
}
