import { useEffect, useRef } from "react";
import { Check, CircleAlert } from "lucide-react";
import { useStoreI18n } from "../i18n/LanguageProvider";
import "./account-feedback.css";

export default function AccountFeedback({
  title,
  message,
  success,
  confirmLabel,
  onClose,
}: {
  title?: string;
  message: string;
  success: boolean;
  confirmLabel?: string;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const { translate } = useStoreI18n();
  useEffect(() => {
    const dialog = ref.current!;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    dialog.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      dialog.close();
      document.body.style.overflow = overflow;
      previous?.focus({ preventScroll: true });
    };
  }, []);
  const heading =
    title ||
    (success
      ? translate("Profile saved", "प्रोफ़ाइल सहेज दी गई")
      : translate("Something went wrong", "कुछ गलत हो गया"));
  return (
    <dialog
      ref={ref}
      className="accountFeedback"
      aria-labelledby="account-feedback-title"
      aria-describedby="account-feedback-message"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="accountFeedback__icon" data-success={success} aria-hidden="true">
        {success ? <Check size={30} /> : <CircleAlert size={30} />}
      </div>
      <h2 id="account-feedback-title">{heading}</h2>
      <p id="account-feedback-message">{message}</p>
      <button type="button" className="primary" autoFocus onClick={onClose}>
        {confirmLabel || translate("OK", "ठीक है")}
      </button>
    </dialog>
  );
}
