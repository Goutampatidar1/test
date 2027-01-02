import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, Package } from "lucide-react";
import { useStoreI18n } from "../i18n/LanguageProvider";
import "./order-confirmation.css";

export default function OrderConfirmation({ orderNumber, onOrders, onShop }: {
  orderNumber: string;
  onOrders: () => void;
  onShop?: () => void;
}) {
  const { translate } = useStoreI18n();
  const [seconds, setSeconds] = useState(3);
  const navigate = useRef(onOrders);
  useEffect(() => { navigate.current = onOrders; }, [onOrders]);
  useEffect(() => {
    const countdown = window.setInterval(() => setSeconds((value) => Math.max(0, value - 1)), 1000);
    const redirect = window.setTimeout(() => navigate.current(), 3000);
    return () => {
      window.clearInterval(countdown);
      window.clearTimeout(redirect);
    };
  }, []);

  return (
    <section className="orderConfirmation" aria-labelledby="order-confirmation-title">
      <div className="orderConfirmation__icon" aria-hidden="true"><Check size={38} strokeWidth={2.5} /></div>
      <div role="status">
        <p className="orderConfirmation__eyebrow">{translate("THANK YOU FOR SHOPPING WITH US", "हमारे साथ खरीदारी के लिए धन्यवाद")}</p>
        <h2 id="order-confirmation-title">{translate("Order placed.", "ऑर्डर हो गया।")}</h2>
        <p className="orderConfirmation__message">{translate("Your order is confirmed. You can follow its progress in My orders.", "आपके ऑर्डर की पुष्टि हो गई है। इसकी स्थिति मेरे ऑर्डर में देखें।")}</p>
      </div>
      <div className="orderConfirmation__reference">
        <Package size={22} aria-hidden="true" />
        <div><span>{translate("Order number", "ऑर्डर नंबर")}</span><strong>{orderNumber}</strong></div>
        <span className="orderConfirmation__badge">{translate("Confirmed", "पुष्टि हो गई")}</span>
      </div>
      <button className="primary orderConfirmation__action" onClick={onOrders}>
        {translate("View my orders", "मेरे ऑर्डर देखें")}<ArrowRight size={19} aria-hidden="true" />
      </button>
      {onShop && <button className="btn line" onClick={onShop}>{translate("Continue shopping", "खरीदारी जारी रखें")}</button>}
      <p className="orderConfirmation__redirect">
        {translate(`Taking you to My orders in ${seconds} ${seconds === 1 ? "second" : "seconds"}…`, `${seconds} सेकंड में मेरे ऑर्डर पर जा रहे हैं…`)}
      </p>
    </section>
  );
}
