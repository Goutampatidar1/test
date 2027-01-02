import { useEffect, useRef, useState } from "react";
import "./signIn.css";
import ProfileLocation from "./ProfileLocation";
import { Banknote, ShieldCheck, Truck, Eye, EyeOff, Mail, Smartphone } from "lucide-react";

/** Four one-digit boxes posting one "otp" field: auto-advance, backspace back, paste or SMS autofill fills all. */
function OtpBoxes({ label, onComplete, error, onEdit }: { label: string; onComplete: () => void; error?: string; onEdit: () => void }) {
  const [digits, setDigits] = useState(["", "", "", ""]);
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  useEffect(() => boxes.current[0]?.focus(), []);
  const complete = useRef(onComplete);
  complete.current = onComplete;
  useEffect(() => { if (digits.every(Boolean)) complete.current(); }, [digits]);
  function fill(from: number, text: string) {
    const clean = text.replace(/\D/g, "").slice(0, 4 - from).split("");
    if (!clean.length) return;
    const next = [...digits];
    clean.forEach((d, i) => (next[from + i] = d));
    setDigits(next);
    boxes.current[Math.min(from + clean.length, 3)]?.focus();
    onEdit();
  }
  return (
    <fieldset className="otpBoxes" aria-invalid={!!error} aria-describedby={error ? "auth-error-otp" : undefined}>
      <legend>{label}</legend>
      <input type="hidden" name="otp" value={digits.join("")} />
      <div className="otp">
        {digits.map((d, i) => (
          <input
            key={i}
            ref={(el) => { boxes.current[i] = el; }}
            value={d}
            aria-invalid={!!error}
            aria-describedby={error ? "auth-error-otp" : undefined}
            inputMode="numeric"
            autoComplete={i === 0 ? "one-time-code" : "off"}
            maxLength={i === 0 ? 4 : 1}
            aria-label={"Digit " + (i + 1) + " of 4"}
            required
            onChange={(e) => {
              if (!e.target.value) { const next = [...digits]; next[i] = ""; setDigits(next); onEdit(); return; }
              fill(i, e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Backspace" && !d && i > 0) boxes.current[i - 1]?.focus();
            }}
            onPaste={(e) => { e.preventDefault(); fill(i, e.clipboardData.getData("text")); }}
          />
        ))}
      </div>
      {error && <span className="authFieldError" id="auth-error-otp" role="alert">{error}</span>}
    </fieldset>
  );
}
import { useStoreI18n } from "../i18n/LanguageProvider";
import AccountFeedback from "./AccountFeedback";
import { request } from "./api";
import { clearPendingReferral, readPendingReferral, savePendingReferral } from "../lib/referral-attribution";
import {
  sanitizeIndianMobile,
  validateEmail,
  validateFullName,
  validateIndianMobile,
  validateOtpCode,
} from "./validation";
export default function SignIn({
  busy,
  run,
  onToken,
  initialMode,
}: {
  busy: boolean;
  run: (operation: () => Promise<void>) => Promise<void>;
  onToken: (token: string) => Promise<void>;
  initialMode?: "login" | "signup";
}) {
  const { lang, translate } = useStoreI18n();
  const [mode, setMode] = useState<"login" | "register" | "phone">(() => initialMode === "signup" || new URLSearchParams(location.search).get("mode") === "signup" ? "register" : "phone");
  const [sentTo, setSentTo] = useState("");
  const [registrationToken, setRegistrationToken] = useState("");
  const [referralCode, setReferralCode] = useState(readPendingReferral);
  const usingOtp = mode !== "login";
  const collectingProfile = mode === "register" && !!registrationToken;
  const purpose = mode === "register" ? "register" : "login";
  const [showPassword,setShowPassword]=useState(false);
  const form = useRef<HTMLFormElement>(null);
  const [wait, setWait] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  useEffect(() => { setErrors({}); }, [mode, sentTo, registrationToken]);
  const fieldProps = (name: string) => ({ "aria-invalid": !!errors[name], "aria-describedby": errors[name] ? "auth-error-" + name : undefined });
  const fieldError = (name: string) => errors[name] ? <span className="authFieldError" id={"auth-error-" + name} role="alert">{errors[name]}</span> : null;
  function showErrors(next: Record<string, string>) {
    setErrors(next);
    const name = Object.keys(next)[0];
    requestAnimationFrame(() => {
      const selector = name === "otp" ? '.otpBoxes input:not([type="hidden"])' : `[name="${name}"]`;
      (form.current?.querySelector<HTMLElement>(selector) || document.getElementById("auth-form-error"))?.focus();
    });
  }
  function showRequestError(error: unknown) {
    const message = (error as Error).message || "Please try again.";
    const field = /otp|verification code|expired code/i.test(message) ? "otp" : /email/i.test(message) ? "email" : /referral/i.test(message) ? "referralCode" : /password/i.test(message) ? "password" : /tehsil|sub.?district/i.test(message) ? "subDistrictId" : /city/i.test(message) ? "cityId" : /phone|mobile/i.test(message) ? "phone" : "form";
    showErrors({ [field === "phone" && sentTo ? "form" : field]: message });
  }
  const [feedback, setFeedback] = useState<{
    title: string;
    message: string;
    success: boolean;
    onOk?: () => Promise<void> | void;
  } | null>(null);
  useEffect(() => {
    if (!wait) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);
  return (
    <div className="themeAuth auth" lang={lang}><div className={"authLayout sheet" + (collectingProfile ? " authLayout--profile" : "")}>
      <aside className="authBrand art" aria-hidden="true">
        <p className="authBrandKicker">OHO E-BAZAR</p>
        <h2 className="authBrandTitle">{translate("Your city's bazaar, in your pocket.", "आपके शहर का बाज़ार, आपकी जेब में।")}</h2>
        <img className="authBrandArt" src="/images/cart.webp" alt="" width="420" height="420" />
        <ul>
          <li><Banknote />{translate("Cash on delivery", "डिलीवरी पर भुगतान")}</li>
          <li><ShieldCheck />{translate("Secure UPI & card payments", "सुरक्षित UPI और कार्ड भुगतान")}</li>
          <li><Truck />{translate("Track every order", "हर ऑर्डर ट्रैक करें")}</li>
        </ul>
      </aside>
      <div className="authCard lform">
      <nav className={"authModeSwitch tabs" + (mode === "register" ? " two2" : "")} aria-label="Account access">
        <button type="button" disabled={busy} aria-pressed={mode !== "register"} onClick={() => { setMode("phone"); setSentTo(""); setRegistrationToken(""); setWait(0); }}>{translate("Sign in", "\u0938\u093e\u0907\u0928 \u0907\u0928")}</button>
        <button type="button" disabled={busy} aria-pressed={mode === "register"} onClick={() => { setMode("register"); setSentTo(""); setRegistrationToken(""); setWait(0); }}>{translate("Create account", "\u0916\u093e\u0924\u093e \u092c\u0928\u093e\u090f\u0901")}</button>
      </nav>
      <h1 lang={lang}>{mode === "register" ? translate("Create account", "खाता बनाएँ") : translate("Welcome back.", "फिर से स्वागत है।")}</h1>
      {usingOtp && !sentTo && (
        <p className="authLead">{translate("We'll text a 4-digit code to your mobile.", "हम आपके मोबाइल पर 4 अंकों का कोड भेजेंगे।")}</p>
      )}
      <form
        ref={form}
        className={"authForm authStep form" + (collectingProfile ? " authForm--profile" : "")}
        lang={lang}
        noValidate
        onChange={event => {
          const target: EventTarget = event.target;
          const name = target instanceof HTMLInputElement || target instanceof HTMLSelectElement ? target.name : "";
          setErrors(previous => { const next = { ...previous }; delete next[name]; delete next.form; return next; });
        }}
        key={mode + sentTo + (collectingProfile ? ":profile" : "")}
        onSubmit={(e) => {
          e.preventDefault();
          const fields = Object.fromEntries(new FormData(e.currentTarget));
          const invalid: Record<string, string> = {};
          if (usingOtp && !sentTo) {
            const message = validateIndianMobile(sanitizeIndianMobile(String(fields.phone || "")), translate);
            if (message) invalid.phone = message;
          } else if (usingOtp && sentTo && !collectingProfile) {
            const message = validateOtpCode(String(fields.otp || ""), translate);
            if (message) invalid.otp = message;
          } else {
            if (collectingProfile) {
              const nameError = validateFullName(String(fields.name || "").trim().replace(/\s+/g, " "), translate);
              if (nameError) invalid.name = nameError;
              if (!fields.cityId) invalid.cityId = "Please select your city.";
              if (!fields.subDistrictId) invalid.subDistrictId = "Please select your tehsil.";
              if (fields.dob && String(fields.dob) > new Date().toLocaleDateString("en-CA")) invalid.dob = "Date of birth cannot be in the future.";
              if (fields.referralCode && !/^[A-Z0-9]{10}$/.test(String(fields.referralCode))) invalid.referralCode = "Referral code must be 10 letters or numbers.";
            }
            const emailError = validateEmail(String(fields.email || "").trim(), translate, { required: !collectingProfile });
            if (emailError) invalid.email = emailError;
            const password = String(fields.password || "");
            if (!collectingProfile && !password) invalid.password = "Password is required.";
            if (collectingProfile && password && password.length < 6) invalid.password = "Password must be at least 6 characters.";
          }
          if (Object.keys(invalid).length) { showErrors(invalid); return; }
          setErrors({});
          void run(async () => {
            try {
              if (usingOtp && !sentTo) {
                const phone = sanitizeIndianMobile(String(fields.phone || ""));
                await request("/user/auth/otp/send", "", {
                  phone,
                  purpose,
                });
                setSentTo(phone);
                setWait(30);
                setFeedback({
                  success: true,
                  title: translate("Verification code sent", "सत्यापन कोड भेजा गया"),
                  message: translate(
                    `We sent a 4-digit verification code to +91 ${phone}.`,
                    `हमने +91 ${phone} पर 4 अंकों का सत्यापन कोड भेजा है।`,
                  ),
                });
                return;
              }
              if (mode === "register" && !collectingProfile) {
                const verified = await request<{ registrationToken: string }>(
                  "/user/auth/otp/verify", "", { phone: sentTo, otp: fields.otp, purpose },
                );
                const verifiedToken = verified.data[0]?.registrationToken;
                if (!verifiedToken) throw Error(translate("Phone verification did not complete.", "मोबाइल सत्यापन पूरा नहीं हुआ।"));
                setRegistrationToken(verifiedToken);
                setFeedback({
                  success: true,
                  title: translate("Mobile verified", "मोबाइल सत्यापित हो गया"),
                  message: translate(
                    "Your mobile number is verified. Enter your details to complete registration.",
                    "आपका मोबाइल नंबर सत्यापित हो गया है। पंजीकरण पूरा करने के लिए अपनी जानकारी भरें।",
                  ),
                });
                return;
              }
              const r = await request<{ token: string; referral?: { status: string } }>(
                mode === "phone" ? "/user/auth/otp/verify"
                  : collectingProfile ? "/user/auth/register/complete" : "/user/auth/login",
                "",
                mode === "phone" ? { phone: sentTo, otp: fields.otp, purpose }
                  : collectingProfile
                    ? {
                        name: String(fields.name || "").trim().replace(/\s+/g, " "),
                        email: String(fields.email || "").trim(),
                        password: String(fields.password || ""),
                        cityId: fields.cityId, city: fields.city, subDistrictId: fields.subDistrictId, dob: fields.dob, gender: fields.gender,
                        registrationToken,
                        ...(referralCode ? { referralCode } : {}),
                      }
                    : {
                        email: String(fields.email || "").trim(),
                        password: String(fields.password || ""),
                      },
              );
              const token = r.data[0]?.token;
              if (!token) throw Error(translate("Sign-in did not complete.", "लॉगिन पूरा नहीं हुआ।"));
              if (r.data[0]?.referral?.status === "applied") clearPendingReferral();
              const isRegistration = collectingProfile;
              setFeedback({
                success: true,
                title: isRegistration
                  ? translate("Account created!", "खाता बन गया!")
                  : translate("Welcome back!", "फिर से स्वागत है!"),
                message: isRegistration
                  ? translate(
                      "Welcome to OHO E-Bazar! Your account has been created successfully.",
                      "ओहो ई-बाज़ार में आपका स्वागत है! आपका खाता सफलतापूर्वक बन गया है।",
                    )
                  : translate(
                      "You have signed in to your OHO E-Bazar account successfully.",
                      "आप अपने ओहो ई-बाज़ार खाते में सफलतापूर्वक लॉगिन हो गए हैं।",
                    ),
                onOk: () => onToken(token),
              });
            } catch (err) {
              showRequestError(err);
            }
          });
        }}
      >
        {errors.form && <p className="authFormError" id="auth-form-error" role="alert" tabIndex={-1}>{errors.form}</p>}
        {collectingProfile && (
          <>
            <label className="field">
              {translate("Full name", "पूरा नाम")}
              <input name="name" autoComplete="name" required {...fieldProps("name")} />{fieldError("name")}
            </label>
            <label className="field">Mobile number<input type="tel" value={sentTo} readOnly aria-readonly="true" /></label>

          </>
        )}
        {usingOtp && !sentTo && (
          <label className="field">
            {translate("Mobile number", "मोबाइल नंबर")}
            <span className="phoneField tel">
              <span aria-hidden="true">+91</span>
              <input
                {...fieldProps("phone")}
                name="phone"
                autoComplete="tel-national"
                inputMode="numeric"
                pattern="[6-9][0-9]{9}"
                placeholder="98765 43210"
                title={translate("10-digit Indian mobile number", "10 अंकों का भारतीय मोबाइल नंबर")}
                onInput={(e) => {
                  e.currentTarget.value = sanitizeIndianMobile(e.currentTarget.value);
                }}
                required
              />
            </span>
            {fieldError("phone")}
          </label>
        )}
        {usingOtp && !collectingProfile ? (
          sentTo && (
            <OtpBoxes
              label={translate("Enter the 4-digit code sent to", "भेजा गया 4 अंकों का कोड डालें") + " +91 " + sentTo}
              error={errors.otp}
              onEdit={() => setErrors(previous => { const next = { ...previous }; delete next.otp; delete next.form; return next; })}
              onComplete={() => form.current?.requestSubmit()}
            />
          )
        ) : (
          <>
            <label className="field">
              {translate("Email", "ईमेल")}
              <input name="email" type="email" autoComplete="email" required={!collectingProfile} {...fieldProps("email")} />{fieldError("email")}
            </label>
            {collectingProfile && <>
              <ProfileLocation disabled={busy} errors={errors} />
              <label className="field">Date of birth<input {...fieldProps("dob")} type="date" name="dob" max={new Date().toLocaleDateString("en-CA")} />{fieldError("dob")}</label>
              <label className="field">Gender<select name="gender" defaultValue=""><option value="">Prefer not to say</option><option value="male">Male</option><option value="female">Female</option><option value="other">Other</option></select></label>
            <label className="field">
              {translate("Referral code (optional)", "रेफ़रल कोड (वैकल्पिक)")}
              <input
                {...fieldProps("referralCode")}
                name="referralCode"
                value={referralCode}
                autoCapitalize="characters"
                autoComplete="off"
                maxLength={10}
                pattern="[A-Z0-9]{10}"
                onChange={event => {
                  const value = event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10);
                  setReferralCode(value);
                  if (value) savePendingReferral(value);
                  else clearPendingReferral();
                }}
              />
              {fieldError("referralCode")}
              <small>{translate("For new accounts. Rewards follow the Refer & Earn rules.", "नए खातों के लिए। इनाम रेफ़र करें और कमाएँ के नियमों के अनुसार मिलेंगे।")}</small>
            </label>
            </>}
            <label className="field">
              {translate("Password", "पासवर्ड")}
              <span className="authPasswordField tel"><input
                {...fieldProps("password")}
                name="password"
                type={showPassword?"text":"password"}
                minLength={mode === "register" ? 6 : 1}
                autoComplete={
                  mode === "register" ? "new-password" : "current-password"
                }
                required={!collectingProfile}
              /><button type="button" aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword} onClick={() => setShowPassword(v => !v)}>{showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}</button></span>
              {fieldError("password")}
            </label>

          </>
        )}
        <button className="primary btn wide" disabled={busy}>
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
              try {
                await request("/user/auth/otp/send", "", { phone: sentTo, purpose });
                setWait(30);
                setFeedback({
                  success: true,
                  title: translate("Verification code resent", "नया कोड भेजा गया"),
                  message: translate(
                    `We sent a new 4-digit code to +91 ${sentTo}.`,
                    `हमने +91 ${sentTo} पर नया 4 अंकों का कोड भेजा है।`,
                  ),
                });
              } catch (err) {
                showRequestError(err);
              }
            })}
          >
            {wait > 0 ? translate("Resend code in ", "नया कोड ") + wait + "s" : translate("Resend code", "कोड दोबारा भेजें")}
          </button>
          <button className="textBtn" disabled={busy} onClick={() => { setSentTo(""); setRegistrationToken(""); setWait(0); }}>
            {translate("Change number", "नंबर बदलें")}
          </button>
        </div>
      )}
      <div className="authDivider or"><span>{translate("or continue with", "\u092f\u093e \u091c\u093e\u0930\u0940 \u0930\u0916\u0947\u0902")}</span></div>
      <button
        disabled={busy}
        className="textBtn authMethod btn line wide"
        onClick={() => {
          setSentTo("");
          setRegistrationToken("");
          setMode(usingOtp ? "login" : "phone");
        }}
      >
        {usingOtp ? <Mail size={17} aria-hidden="true" /> : <Smartphone size={17} aria-hidden="true" />}
        {usingOtp
          ? translate("Use email and password", "ईमेल और पासवर्ड से लॉगिन करें")
          : translate("Use a mobile sign-in code", "मोबाइल कोड से लॉगिन करें")}
      </button>
      <button
        disabled={busy}
        className="textBtn authAccountLink text in"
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
      {feedback ? (
        <AccountFeedback
          title={feedback.title}
          message={feedback.message}
          success={feedback.success}
          onClose={() => {
            const next = feedback.onOk;
            setFeedback(null);
            if (next) void run(async () => { await next(); });
          }}
        />
      ) : null}
    </div>
  );
}
