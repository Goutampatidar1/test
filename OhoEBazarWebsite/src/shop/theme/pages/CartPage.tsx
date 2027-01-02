import { ArrowLeft, ArrowRight, Minus, Plus, RefreshCw, ShoppingBag, Store, Trash2 } from "lucide-react";
import { currency } from "../../api";
import { productPath } from "../../../lib/store-routes";
import { useStoreI18n } from "../../../i18n/LanguageProvider";
import CheckoutNoticeButton from "../../CheckoutNoticeButton";
import ThemeImage from "../ThemeImage";
import type { CartProps } from "../contracts";
import "./cart-page.css";

const shopUrl = "/shop#catalog";

export default function CartPage({ lines, totals, signedIn, busy, ready, notice, onChange, onCheckout, onReload }: CartProps) {
  const { translate: t } = useStoreI18n();
  const quantity = lines.reduce((count, line) => count + line.quantity, 0);
  const countLabel = t(quantity === 1 ? "1 item" : quantity + " items", quantity + " सामान");
  const atCheckout = t("At checkout", "चेकआउट पर");

  return (
    <section className="wrap page cartPage" aria-labelledby="cart-title">
      <header className="cartHeading">
        <div className="cartTitle">
          <span className="cartMark"><ShoppingBag size={23} aria-hidden="true" /></span>
          <div>
            <h1 id="cart-title">{t("Your cart", "आपका कार्ट")}</h1>
            {ready && quantity > 0 && <p aria-live="polite">{countLabel}</p>}
          </div>
        </div>
        <a className="cartBack" href={shopUrl}><ArrowLeft size={17} aria-hidden="true" />{t("Continue shopping", "खरीदारी जारी रखें")}</a>
      </header>
      {notice && <p className="cartNotice" role="status">{notice}</p>}
      {!ready ? (
        <div className="cartState">
          <p role="status">{t("Loading your cart…", "आपका कार्ट लोड हो रहा है…")}</p>
          <button type="button" className="cartBack" disabled={busy} onClick={onReload}>
            <RefreshCw size={17} aria-hidden="true" />{t("Reload", "फिर से लोड करें")}
          </button>
        </div>
      ) : !lines.length ? (
        <div className="cartState cartEmptyState">
          <img src="/images/cart.webp" alt="" width="160" height="160" />
          <h2>{t("Your cart is empty", "आपका कार्ट खाली है")}</h2>
          <p>{t("Products you add will wait for you here.", "जो सामान आप जोड़ेंगे, वह यहाँ मिलेगा।")}</p>
          <a className="btn" href={shopUrl}>{t("Start shopping", "खरीदारी शुरू करें")}<ArrowRight size={18} aria-hidden="true" /></a>
        </div>
      ) : (
        <div className="cartLayout" aria-busy={busy}>
          <section className="cartItems" aria-labelledby="cart-items-title">
            <h2 id="cart-items-title">{t("Cart items", "कार्ट का सामान")}</h2>
            <ul className="lines cartItemsList">
              {lines.map(line => {
                const href = productPath({ _id: line.productId, name: line.productName });
                return (
                  <li className="cartItem" key={line.productId + ":" + line.variantSku}>
                    <a className="cartImage" href={href} tabIndex={-1} aria-hidden="true">
                      <ThemeImage src={line.thumbnail} width={96} height={96} loading="lazy" />
                    </a>
                    <div className="cartItemInfo">
                      <h3><a href={href}>{line.productName}</a></h3>
                      {line.vendor?.name && <div className="cartSeller"><Store size={15} aria-hidden="true" /><span>{line.vendor.name}</span></div>}
                      {line.variantSku && <span className="cartVariant">{line.variantSku}</span>}
                      {line.quantity > 1 && <small>{t(currency(line.unitPrice) + " each", "प्रति इकाई " + currency(line.unitPrice))}</small>}
                    </div>
                    <strong className="cartItemPrice">{currency(line.unitPrice * line.quantity)}</strong>
                    <div className="cartItemActions">
                      <div className="cartStepper">
                        <button type="button" disabled={busy} aria-label={t("Decrease " + line.productName, line.productName + " की मात्रा घटाएँ")} onClick={() => onChange(line, Math.max(0, line.quantity - 1))}><Minus size={16} aria-hidden="true" /></button>
                        <span aria-live="polite">{line.quantity}</span>
                        <button type="button" disabled={busy} aria-label={t("Increase " + line.productName, line.productName + " की मात्रा बढ़ाएँ")} onClick={() => onChange(line, line.quantity + 1)}><Plus size={16} aria-hidden="true" /></button>
                      </div>
                      <button type="button" className="cartRemove" disabled={busy} onClick={() => onChange(line, 0)} aria-label={t("Remove " + line.productName, line.productName + " हटाएँ")}>
                        <Trash2 size={16} aria-hidden="true" />{t("Remove", "हटाएँ")}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
          <aside className="cartReview" aria-labelledby="cart-summary-title">
            <h2 id="cart-summary-title">{t("Order summary", "ऑर्डर का सारांश")}</h2>
            <dl className="cartBreakdown">
              <div><dt>{t("Subtotal", "उप-योग")}</dt><dd>{currency(totals.subTotal)}</dd></div>
              <div><dt>{t("Shipping cost", "शिपिंग शुल्क")}</dt><dd>{signedIn ? currency(totals.shippingCharge) : atCheckout}</dd></div>
              <div><dt>{t("Tax", "टैक्स")}</dt><dd>{signedIn ? currency(totals.taxTotal) : atCheckout}</dd></div>
              <div className="cartTotal"><dt>{signedIn ? t("Total", "कुल") : t("Item total", "सामान का कुल")}</dt><dd aria-live="polite">{currency(signedIn ? totals.grandTotal : totals.subTotal)}</dd></div>
            </dl>
            <CheckoutNoticeButton className="btn wide cartCheckout" disabled={busy} onProceed={onCheckout}>
              {t("Checkout", "चेकआउट")}<ArrowRight size={19} aria-hidden="true" />
            </CheckoutNoticeButton>
            {!signedIn && <p className="cartCheckoutNote">{t("Sign in at checkout to confirm prices and delivery.", "कीमत और डिलीवरी की पुष्टि के लिए चेकआउट पर लॉगिन करें।")}</p>}
          </aside>
        </div>
      )}
    </section>
  );
}
