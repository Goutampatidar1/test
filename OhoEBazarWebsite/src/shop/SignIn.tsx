import { useEffect, useRef, useState } from "react";
import "./signIn.css";
import ProfileLocation from "./ProfileLocation";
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
        noValidate
        key={mode + sentTo + (collectingProfile ? ":profile" : "")}
        onSubmit={(e) => {
          e.preventDefault();
          const fields = Object.fromEntries(new FormData(e.currentTarget));
          void run(async () => {
            try {
              if (usingOtp && !sentTo) {
                const phone = sanitizeIndianMobile(String(fields.phone || ""));
                const phoneError = validateIndianMobile(phone, translate);
                if (phoneError) {
                  setFeedback({
                    success: false,
                    title: translate("Invalid mobile number", "अमान्य मोबाइल नंबर"),
                    message: phoneError,
                  });
                  return;
                }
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
              if (usingOtp && sentTo && !collectingProfile) {
                const otpError = validateOtpCode(String(fields.otp || ""), translate);
                if (otpError) {
                  setFeedback({
                    success: false,
                    title: translate("Invalid verification code", "अमान्य सत्यापन कोड"),
                    message: otpError,
                  });
                  return;
                }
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
              if (collectingProfile) {
                const name = String(fields.name || "").trim().replace(/\s+/g, " ");
                const email = String(fields.email || "").trim();
                const password = String(fields.password || "");
                const code = String(fields.referralCode || "").trim().toUpperCase();
                const profileError =
                  validateFullName(name, translate) ||
                  validateEmail(email, translate, { required: false }) ||
                  (!fields.cityId || !fields.subDistrictId ? "Please select your city and tehsil." : "") ||
                  (password && password.length < 6
                    ? translate("Password must be at least 6 characters.", "पासवर्ड कम से कम 6 अक्षरों का होना चाहिए।")
                    : "") ||
                  (code && !/^[A-Z0-9]{10}$/.test(code)
                    ? translate("Referral code must be 10 letters or numbers.", "रेफ़रल कोड 10 अक्षरों या अंकों का होना चाहिए।")
                    : "");
                if (profileError) {
                  setFeedback({
                    success: false,
                    title: translate("Check your details", "अपनी जानकारी जाँचें"),
                    message: profileError,
                  });
                  return;
                }
              } else if (mode === "login") {
                const email = String(fields.email || "").trim();
                const password = String(fields.password || "");
                const loginError =
                  validateEmail(email, translate, { required: true }) ||
                  (!password ? translate("Password is required.", "पासवर्ड आवश्यक है।") : "");
                if (loginError) {
                  setFeedback({
                    success: false,
                    title: translate("Check your sign-in details", "लॉगिन जानकारी जाँचें"),
                    message: loginError,
                  });
                  return;
                }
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
              setFeedback({
                success: false,
                title:
                  mode === "register"
                    ? translate("Registration could not complete", "पंजीकरण पूरा नहीं हो सका")
                    : translate("Sign-in failed", "लॉगिन नहीं हो सका"),
                message: (err as Error).message || translate("Please try again.", "कृपया फिर कोशिश करें।"),
              });
            }
          });
        }}
      >
        {collectingProfile && (
          <>
            <label>
              {translate("Full name", "पूरा नाम")}
              <input name="name" autoComplete="name" required />
            </label>
            <label>Mobile number<input type="tel" value={sentTo} readOnly aria-readonly="true" /></label>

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
                  e.currentTarget.value = sanitizeIndianMobile(e.currentTarget.value);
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
            {collectingProfile && <>
              <ProfileLocation disabled={busy} />
              <label>Date of birth<input type="date" name="dob" max={new Date().toLocaleDateString("en-CA")} /></label>
              <label>Gender<select name="gender" defaultValue=""><option value="">Prefer not to say</option><option value="male">Male</option><option value="female">Female</option><option value="other">Other</option></select></label>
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
                  const value = event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10);
                  setReferralCode(value);
                  if (value) savePendingReferral(value);
                  else clearPendingReferral();
                }}
              />
              <small>{translate("For new accounts. Rewards follow the Refer & Earn rules.", "नए खातों के लिए। इनाम रेफ़र करें और कमाएँ के नियमों के अनुसार मिलेंगे।")}</small>
            </label>
            </>}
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
                setFeedback({
                  success: false,
                  title: translate("Could not resend code", "कोड दोबारा नहीं भेजा जा सका"),
                  message: (err as Error).message || translate("Please try again.", "कृपया फिर कोशिश करें।"),
                });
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
