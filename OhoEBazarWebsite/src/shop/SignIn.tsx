import { useState } from "react";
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
  return (
    <>
      <h2 lang={lang}>{mode === "register" ? translate("Create account", "खाता बनाएँ") : translate("Welcome back.", "फिर से स्वागत है।")}</h2>
      <form
        className="authForm"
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
            <input
              name="phone"
              autoComplete="tel"
              inputMode="numeric"
              pattern="[0-9]{10}"
              required
            />
          </label>
        )}
        {usingOtp && !collectingProfile ? (
          sentTo && (
            <label>
              {translate("Code sent to", "कोड भेजा गया")} {sentTo}
              <input
                name="otp"
                autoComplete="one-time-code"
                inputMode="numeric"
                pattern="[0-9]{4}"
                required
              />
            </label>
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
      {usingOtp && sentTo && (
        <button
          className="textBtn"
          disabled={busy}
          onClick={() => { setSentTo(""); setRegistrationToken(""); }}
        >
          {translate("Change number or request another code", "नंबर बदलें या नया कोड मँगाएँ")}
        </button>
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
    </>
  );
}
