import { currency, photo } from "../../api";
import { productPath } from "../../../lib/store-routes";
import { useStoreI18n } from "../../../i18n/LanguageProvider";
import type { CartProps } from "../contracts";
import CheckoutNoticeButton from "../../CheckoutNoticeButton";

export default function CartPage({ lines, totals, signedIn, busy, ready, notice, onChange, onCheckout, onReload }: CartProps) {
  const { translate: t } = useStoreI18n();
  return <div className="wrap page" aria-busy={busy || !ready}>
    <div className="title"><h1>{t("Your cart", "आपका कार्ट")}</h1><p>{t("Review your items before checkout.", "चेकआउट से पहले अपने सामान की जाँच करें।")}</p></div>
    {notice && <p className="soft" role="status">{notice}</p>}
    {!ready ? <div className="panel"><p role="status">{t("Loading your cart…", "आपका कार्ट लोड हो रहा है…")}</p><button className="text" onClick={onReload}>{t("Reload", "फिर लोड करें")}</button></div> : !lines.length ? <div className="empty"><img src="/images/cart.webp" alt="" width="260" height="260" /><h2>{t("Your cart is empty", "आपका कार्ट खाली है")}</h2><p>{t("Products you add will wait for you here.", "जो सामान आप जोड़ेंगे वह यहाँ मिलेगा।")}</p><a className="btn" href="/shop#catalog">{t("Start shopping", "खरीदारी शुरू करें")}</a></div> : <div className="split">
      <ul className="lines">{lines.map(line => <li key={line.productId + ":" + line.variantSku}>
        <a className="thumb" href={productPath({ _id: line.productId, name: line.productName })}><img src={photo(line.thumbnail)} alt={line.productName} width="110" height="110" style={{ objectFit: "contain" }} /></a>
        <div><a href={productPath({ _id: line.productId, name: line.productName })}>{line.productName}</a><small>{[line.variantSku, line.vendor?.name].filter(Boolean).join(" · ")}</small>
          <div className="row"><span className="qty"><button disabled={busy} aria-label={t("Decrease " + line.productName, line.productName + " की मात्रा घटाएँ")} onClick={() => onChange(line, Math.max(0, line.quantity - 1))}>−</button><b aria-live="polite">{line.quantity}</b><button disabled={busy} aria-label={t("Increase " + line.productName, line.productName + " की मात्रा बढ़ाएँ")} onClick={() => onChange(line, line.quantity + 1)}>+</button></span><button className="text" disabled={busy} onClick={() => onChange(line, 0)} aria-label={t("Remove " + line.productName, line.productName + " हटाएँ")}>{t("Remove", "हटाएँ")}</button></div>
        </div><b>{currency(line.unitPrice * line.quantity)}</b>
      </li>)}</ul>
      <aside className="sum"><h2>{t("Order summary", "ऑर्डर का सारांश")}</h2><p><span>{t("Subtotal", "उप-योग")}</span><span>{currency(totals.subTotal)}</span></p>
        <p><span>{t("Delivery", "डिलीवरी")}</span><span>{signedIn ? currency(totals.shippingCharge) : t("At checkout", "चेकआउट पर")}</span></p>
        <p><span>{t("Tax", "टैक्स")}</span><span>{signedIn ? currency(totals.taxTotal) : t("At checkout", "चेकआउट पर")}</span></p>
        <p className="tot"><span>{signedIn ? t("Total", "कुल") : t("Item total", "सामान का कुल")}</span><b>{currency(signedIn ? totals.grandTotal : totals.subTotal)}</b></p>
        <CheckoutNoticeButton className="btn wide" disabled={busy} onProceed={onCheckout}>{t("Checkout", "चेकआउट")}</CheckoutNoticeButton>
        {!signedIn && <small>{t("Your cart is saved on this device. Sign in at checkout; current prices and delivery will be checked.", "आपका कार्ट इस डिवाइस पर सुरक्षित है। चेकआउट पर लॉगिन करें; मौजूदा कीमत और डिलीवरी की जाँच होगी।")}</small>}
      </aside>
    </div>}
  </div>;
}
