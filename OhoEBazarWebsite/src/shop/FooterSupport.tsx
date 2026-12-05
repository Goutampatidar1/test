import { useEffect, useState } from "react";
import { Mail, Phone, RotateCcw } from "lucide-react";
import type { AppConfig } from "../lib/types";
import { request } from "./api";
import { useStoreI18n } from "../i18n/LanguageProvider";
import "./FooterSupport.css";

function contactLinks(config: AppConfig | null) {
  const email = config?.app_email?.trim() || "";
  const phone = config?.app_mobile?.trim() || "";
  const digits = phone.replace(/\D/g, "");
  const validEmail = /^[a-z\d._%+-]+@[a-z\d.-]+\.[a-z]{2,}$/i.test(email);
  const validPhone = /^\+?[\d\s()-]+$/.test(phone) && /^\d{7,15}$/.test(digits);
  return {
    email: validEmail ? email : "",
    phone: validPhone ? phone : "",
    phoneHref: validPhone
      ? `tel:${phone.startsWith("+") ? "+" : ""}${digits}`
      : "",
  };
}

export function FooterSupport() {
  const { translate } = useStoreI18n();
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    request<AppConfig>("/public/app-config", "", undefined, controller.signal)
      .then((response) => {
        if (controller.signal.aborted) return;
        setConfig(response.data[0] || null);
        setStatus("ready");
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatus("error");
      });
    return () => controller.abort();
  }, [attempt]);
  const links = contactLinks(config);
  return (
    <section className="footerSupport" aria-labelledby="footerSupportTitle">
      <h2 id="footerSupportTitle">{translate("Get in touch", "हमसे संपर्क करें")}</h2>
      <div className="footerSupportContacts" aria-busy={status === "loading"}>
        {status === "loading" && <p role="status">{translate("Loading contact details…", "संपर्क विवरण लोड हो रहे हैं…")}</p>}
        {status === "error" && (
          <>
            <p role="status">{translate("Contact details are unavailable.", "संपर्क विवरण उपलब्ध नहीं हैं।")}</p>
            <button
              onClick={() => {
                setStatus("loading");
                setAttempt((value) => value + 1);
              }}
            >
              <RotateCcw size={15} aria-hidden="true" /> {translate("Retry", "फिर कोशिश करें")}
            </button>
          </>
        )}
        {status === "ready" && (
          <>
            {links.email && (
              <a href={`mailto:${links.email}`}>
                <Mail size={17} aria-hidden="true" />
                <span>{links.email}</span>
              </a>
            )}
            {links.phone && (
              <a href={links.phoneHref}>
                <Phone size={17} aria-hidden="true" />
                <span>{links.phone}</span>
              </a>
            )}
            {!links.email && !links.phone && (
              <p>{translate("Contact details have yet to be configured.", "संपर्क विवरण अभी जोड़े जाने बाकी हैं।")}</p>
            )}
          </>
        )}
      </div>
    </section>
  );
}
