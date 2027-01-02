import { useEffect, useRef, useState, type ReactNode } from "react";
import { TriangleAlert } from "lucide-react";
import "./checkout-notice.css";

export default function CheckoutNoticeButton({ disabled, onProceed, children, className = "primary wide" }: {
  disabled: boolean; onProceed: () => void; children: ReactNode; className?: string;
}) {
  const [visible, setVisible] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!visible) return;
    const element = dialog.current!;
    const overflow = document.body.style.overflow;
    element.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      element.close();
      document.body.style.overflow = overflow;
      trigger.current?.focus({ preventScroll: true });
    };
  }, [visible]);
  return <>
    <button ref={trigger} className={className} disabled={disabled} onClick={() => setVisible(true)}>{children}</button>
    {visible && <dialog ref={dialog} className="checkoutNotice" aria-labelledby="checkout-notice-title" aria-describedby="checkout-notice-content"
      onCancel={event => { event.preventDefault(); setVisible(false); }}>
      <div className="checkoutNoticeHeading">
        <div className="checkoutNoticeIcon" aria-hidden="true"><TriangleAlert size={30} /></div>
        <h2 id="checkout-notice-title"><span lang="hi">ध्यान दें</span> / Attention</h2>
      </div>
      <div className="checkoutNoticeContent" id="checkout-notice-content">
        <p lang="hi">कृपया भुगतान करने से पहले विक्रेता / सेवा प्रदाता की प्रोफ़ाइल और सभी विवरण ध्यान से जाँच लें।</p>
        <p lang="hi">OhoeBazar केवल एक प्लेटफ़ॉर्म है जो खरीदार और विक्रेता को जोड़ता है। यदि आप "I Agree &amp; Proceed" पर क्लिक करते हैं, तो आप स्वीकार करते हैं कि विक्रेता की जाँच करना और लेन-देन की ज़िम्मेदारी पूरी तरह आपकी है। किसी भी विवाद की स्थिति में OhoeBazar App की कोई ज़िम्मेदारी नहीं होगी।</p>
        <p lang="en">Please verify the seller's profile and service details before making any payment. OhoeBazar will not be liable for any disputes arising from the transaction.</p>
      </div>
      <div className="checkoutNoticeActions">
        <button type="button" className="checkoutNoticeProceed" disabled={disabled} onClick={() => { setVisible(false); onProceed(); }}>I Agree &amp; Proceed</button>
        <button type="button" className="checkoutNoticeCancel" autoFocus onClick={() => setVisible(false)}>Cancel</button>
      </div>
    </dialog>}
  </>;
}
