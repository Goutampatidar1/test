import { useEffect, useRef, useState } from "react";
import "./signIn.css";
import { Banknote, ShieldCheck, Truck } from "lucide-react";
import { Cutout } from "../components/media/Photo";

/** Four one-digit boxes posting one "otp" field: auto-advance, backspace back, paste or SMS autofill fills all. */
function OtpBoxes({ label, onComplete }: { label: string; onComplete: () => void }) {
  const [digits, setDigits] = useState(["", "", "", ""]);
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  useEffect(() => boxes.current[0]?.focus(), []);
  function fill(from: number, text: string) {
    const clean = text.replace(/\D/g, "").slice(0, 4 - from).split("");
    if (!clean.length) return;
    const next = [...digits];
    clean.forEach((d, i) => (next[from + i] = d));
    setDigits(next);
    boxes.current[Math.min(from + clean.length, 3)]?.focus();
    if (next.every(Boolean)) setTimeout(onComplete, 0);
  }
  return (
    <fieldset className="otpBoxes">
      <legend>{label}</legend>
      <input type="hidden" name="otp" value={digits.join("")} />
      <div>
        {digits.map((d, i) => (
          <input
            key={i}
            ref={(el) => { boxes.current[i] = el; }}
            value={d}
            inputMode="numeric"
            autoComplete={i === 0 ? "one-time-code" : "off"}
            maxLength={i === 0 ? 4 : 1}
            aria-label={"Digit " + (i + 1) + " of 4"}
            required
            onChange={(e) => {
              if (!e.target.value) { const next = [...digits]; next[i] = ""; setDigits(next); return; }
              fill(i, e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Backspace" && !d && i > 0) boxes.current[i - 1]?.focus();
            }}
            onPaste={(e) => { e.preventDefault(); fill(i, e.clipboardData.getData("text")); }}
          />
        ))}
      </div>
    </fieldset>
  );
}
import { useStoreI18n } from "../i18n/LanguageProvider";
import { request } from "./api";
import { clearPendingReferral, readPendingReferral, savePendingReferral } from "../lib/referral-attribution";
export default function SignIn({
  busy,
  run,
  onToken,
}: {
  busy: boolean;
  run: (operation: () => Promise<void>) => Promise<void>;
  onToken: (token: string) => Promise<void>;
}) {
  const { lang, translate } = useStoreI18n();
  const [mode, setMode] = useState<"login" | "register" | "phone">("phone");
  const [sentTo, setSentTo] = useState("");
  const [registrationToken, setRegistrationToken] = useState("");
  const [referralCode, setReferralCode] = useState(readPendingReferral);
  const usingOtp = mode !== "login";
  const collectingProfile = mode === "register" && !!registrationToken;
  const purpose = mode === "register" ? "register" : "login";
  const [showPassword,setShowPassword]=useState(false);
  const form = useRef<HTMLFormElement>(null);
  const [wait, setWait] = useState(0);
  useEffect(() => {
    if (!wait) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);
  // Mobile + OTP flows show progress: login is Mobile → Verify, sign-up adds Your details.
  const steps = mode === "register"
    ? [translate("Mobile", "मोबाइल"), translate("Verify", "सत्यापन"), translate("Your details", "आपकी जानकारी")]
    : [translate("Mobile", "मोबाइल"), translate("Verify", "सत्यापन")];
  const step = collectingProfile ? 2 : sentTo ? 1 : 0;
  return (
    <div className="authLayout" lang={lang}>
      <aside className="authBrand" aria-hidden="true">
        <p className="authBrandKicker">OHO E-BAZAR</p>
        <p className="authBrandTitle">{translate("Your city's bazaar, in your pocket.", "आपके शहर का बाज़ार, आपकी जेब में।")}</p>
        <Cutout className="authBrandArt" name="headphones" alt="" sizes="(min-width: 900px) 22vw, 40vw" />
        <ul>
          <li><Banknote />{translate("Cash on delivery", "डिलीवरी पर भुगतान")}</li>
          <li><ShieldCheck />{translate("Secure UPI & card payments", "सुरक्षित UPI और कार्ड भुगतान")}</li>
          <li><Truck />{translate("Track every order", "हर ऑर्डर ट्रैक करें")}</li>
        </ul>
      </aside>
      <div className="authCard">
      {usingOtp && (
        <ol className="authSteps" aria-label={translate("Progress", "प्रगति")}>
          {steps.map((label, i) => (
            <li key={label} data-state={i < step ? "done" : i === step ? "current" : "next"} aria-current={i === step ? "step" : undefined}>
              <span>{i < step ? "✓" : i + 1}</span>{label}
            </li>
          ))}
        </ol>
      )}
      <h2 lang={lang}>{mode === "register" ? translate("Create account", "खाता बनाएँ") : translate("Welcome back.", "फिर से स्वागत है।")}</h2>
      {usingOtp && !sentTo && (
        <p className="authLead">{translate("We'll text a 4-digit code to your mobile.", "हम आपके मोबाइल पर 4 अंकों का कोड भेजेंगे।")}</p>
      )}
      <form
        ref={form}
        className="authForm authStep"
        lang={lang}
        key={mode + sentTo + (collectingProfile ? ":profile" : "")}
        onSubmit={(e) => {
          e.preventDefault();
          const fields = Object.fromEntries(new FormData(e.currentTarget));
          void run(async () => {
            if (usingOtp && !sentTo) {
              await request("/user/auth/otp/send", "", {
                phone: fields.phone,
                purpose,
              });
              setSentTo(String(fields.phone));
              setWait(30);
              return;
            }
            if (mode === "register" && !collectingProfile) {
              const verified = await request<{ registrationToken: string }>(
                "/user/auth/otp/verify", "", { phone: sentTo, otp: fields.otp, purpose },
              );
              const verifiedToken = verified.data[0]?.registrationToken;
              if (!verifiedToken) throw Error(translate("Phone verification did not complete.", "मोबाइल सत्यापन पूरा नहीं हुआ।"));
              setRegistrationToken(verifiedToken);
              return;
            }
            const r = await request<{ token: string; referral?: { status: string } }>(
              mode === "phone" ? "/user/auth/otp/verify"
                : collectingProfile ? "/user/auth/register/complete" : "/user/auth/login",
              "",
              mode === "phone" ? { phone: sentTo, otp: fields.otp, purpose }
                : collectingProfile ? { ...fields, registrationToken, ...(referralCode ? { referralCode } : {}) } : fields,
            );
            const token = r.data[0]?.token;
            if (!token) throw Error(translate("Sign-in did not complete.", "लॉगिन पूरा नहीं हुआ।"));
            if (r.data[0]?.referral?.status === "applied") clearPendingReferral();
            await onToken(token);
          });
        }}
      >
        {collectingProfile && (
          <>
            <label>
              {translate("Full name", "पूरा नाम")}
              <input name="name" autoComplete="name" required />
            </label>
            <label>
              {translate("Referral code (optional)", "रेफ़रल कोड (वैकल्पिक)")}
              <input
                name="referralCode"
                value={referralCode}
                autoCapitalize="characters"
                autoComplete="off"
                maxLength={10}
                pattern="[A-Z0-9]{10}"
                onChange={event => {
                  const value = event.target.value.toUpperCase().replace(/\s/g, "");
                  setReferralCode(value);
                  if (value) savePendingReferral(value);
                  else clearPendingReferral();
                }}
              />
              <small>{translate("For new accounts. Rewards follow the Refer & Earn rules.", "नए खातों के लिए। इनाम रेफ़र करें और कमाएँ के नियमों के अनुसार मिलेंगे।")}</small>
            </label>
          </>
        )}
        {usingOtp && !sentTo && (
          <label>
            {translate("Mobile number", "मोबाइल नंबर")}
            <span className="phoneField">
              <span aria-hidden="true">+91</span>
              <input
                name="phone"
                autoComplete="tel-national"
                inputMode="numeric"
                pattern="[6-9][0-9]{9}"
                placeholder="98765 43210"
                title={translate("10-digit Indian mobile number", "10 अंकों का भारतीय मोबाइल नंबर")}
                onInput={(e) => {
                  // Accept pasted "+91 98765 43210" / "098765…": keep the 10-digit mobile number.
                  let v = e.currentTarget.value.replace(/\D/g, "");
                  if (v.length > 10 && v.startsWith("91")) v = v.slice(2);
                  if (v.length > 10 && v.startsWith("0")) v = v.slice(1);
                  e.currentTarget.value = v.slice(0, 10);
                }}
                required
              />
            </span>
          </label>
        )}
        {usingOtp && !collectingProfile ? (
          sentTo && (
            <OtpBoxes
              label={translate("Enter the 4-digit code sent to", "भेजा गया 4 अंकों का कोड डालें") + " +91 " + sentTo}
              onComplete={() => form.current?.requestSubmit()}
            />
          )
        ) : (
          <>
            <label>
              {translate("Email", "ईमेल")}
              <input name="email" type="email" autoComplete="email" required={!collectingProfile} />
            </label>
            <label>
              {translate("Password", "पासवर्ड")}
              <input
                name="password"
                type={showPassword?"text":"password"}
                minLength={mode === "register" ? 6 : 1}
                autoComplete={
                  mode === "register" ? "new-password" : "current-password"
                }
                required={!collectingProfile}
              />
            </label>
            <button type="button" className="textBtn" aria-pressed={showPassword} onClick={()=>setShowPassword(v=>!v)}>{showPassword ? translate("Hide password", "पासवर्ड छिपाएँ") : translate("Show password", "पासवर्ड दिखाएँ")}</button>
          </>
        )}
        <button className="primary" disabled={busy}>
          {busy && usingOtp && !sentTo ? translate("Sending code…", "कोड भेज रहे हैं…")
            : collectingProfile ? translate("Create account", "खाता बनाएँ")
            : usingOtp ? sentTo ? translate("Verify code", "कोड सत्यापित करें") : translate("Send code", "कोड भेजें")
              : translate("Sign in", "लॉगिन करें")}
        </button>
        {busy && usingOtp && !sentTo && (
          <p role="status">{translate("Sending your code. This can take up to a minute.", "आपका कोड भेजा जा रहा है। इसमें एक मिनट तक लग सकता है।")}</p>
        )}
      </form>
      {usingOtp && sentTo && !collectingProfile && (
        <div className="otpActions">
          <button
            className="textBtn"
            disabled={busy || wait > 0}
            onClick={() => void run(async () => {
              await request("/user/auth/otp/send", "", { phone: sentTo, purpose });
              setWait(30);
            })}
          >
            {wait > 0 ? translate("Resend code in ", "नया कोड ") + wait + "s" : translate("Resend code", "कोड दोबारा भेजें")}
          </button>
          <button className="textBtn" disabled={busy} onClick={() => { setSentTo(""); setRegistrationToken(""); setWait(0); }}>
            {translate("Change number", "नंबर बदलें")}
          </button>
        </div>
      )}
      <button
        disabled={busy}
        className="textBtn"
        onClick={() => {
          setSentTo("");
          setRegistrationToken("");
          setMode(usingOtp ? "login" : "phone");
        }}
      >
        {usingOtp
          ? translate("Use email and password", "ईमेल और पासवर्ड से लॉगिन करें")
          : translate("Use a mobile sign-in code", "मोबाइल कोड से लॉगिन करें")}
      </button>
      <button
        disabled={busy}
        className="textBtn"
        onClick={() => {
          setSentTo("");
          setRegistrationToken("");
          setMode(mode === "register" ? "phone" : "register");
        }}
      >
        {mode === "register"
          ? translate("Already registered? Sign in", "पहले से खाता है? लॉगिन करें")
          : translate("New here? Create an account", "नए हैं? खाता बनाएँ")}
      </button>
      </div>
    </div>
  );
}
