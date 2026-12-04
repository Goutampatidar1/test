import { useState } from "react";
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
      <h2>{mode === "register" ? "Create account" : "Welcome back."}</h2>
      <form
        className="authForm"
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
              if (!verifiedToken) throw Error("Phone verification did not complete.");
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
            if (!token) throw Error("Sign-in did not complete.");
            if (r.data[0]?.referral?.status === "applied") clearPendingReferral();
            await onToken(token);
          });
        }}
      >
        {collectingProfile && (
          <>
            <label>
              Full name
              <input name="name" autoComplete="name" required />
            </label>
            <label>
              Referral code (optional)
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
              <small>For new accounts. Rewards follow the Refer &amp; Earn rules.</small>
            </label>
          </>
        )}
        {usingOtp && !sentTo && (
          <label>
            Mobile number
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
              Code sent to {sentTo}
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
              Email
              <input name="email" type="email" autoComplete="email" required={!collectingProfile} />
            </label>
            <label>
              Password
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
            <button type="button" className="textBtn" aria-pressed={showPassword} onClick={()=>setShowPassword(v=>!v)}>{showPassword?"Hide password":"Show password"}</button>
          </>
        )}
        <button className="primary" disabled={busy}>
          {busy && usingOtp && !sentTo ? "Sending code…"
            : collectingProfile ? "Create account"
            : usingOtp ? sentTo ? "Verify code" : "Send code"
              : "Sign in"}
        </button>
        {busy && usingOtp && !sentTo && (
          <p role="status">Sending your code. This can take up to a minute.</p>
        )}
      </form>
      {usingOtp && sentTo && (
        <button
          className="textBtn"
          disabled={busy}
          onClick={() => { setSentTo(""); setRegistrationToken(""); }}
        >
          Change number or request another code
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
          ? "Use email and password"
          : "Use a mobile sign-in code"}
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
          ? "Already registered? Sign in"
          : "New here? Create an account"}
      </button>
    </>
  );
}
