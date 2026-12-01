import { useState } from "react";
import { request } from "./api";
export default function SignIn({
  busy,
  run,
  onToken,
}: {
  busy: boolean;
  run: (operation: () => Promise<void>) => Promise<void>;
  onToken: (token: string) => Promise<void>;
}) {
  const [mode, setMode] = useState<"login" | "register" | "phone">("login");
  const [sentTo, setSentTo] = useState("");
  const [showPassword,setShowPassword]=useState(false);
  return (
    <>
      <h2>{mode === "register" ? "Create account" : "Welcome back."}</h2>
      <form
        className="authForm"
        key={mode + sentTo}
        onSubmit={(e) => {
          e.preventDefault();
          const fields = Object.fromEntries(new FormData(e.currentTarget));
          void run(async () => {
            if (mode === "phone" && !sentTo) {
              await request("/user/auth/otp/send", "", {
                phone: fields.phone,
                purpose: "login",
              });
              setSentTo(String(fields.phone));
              return;
            }
            const r =
              mode === "phone"
                ? await request<{ token: string }>(
                    "/user/auth/otp/verify",
                    "",
                    { phone: sentTo, otp: fields.otp, purpose: "login" },
                  )
                : await request<{ token: string }>(
                    "/user/auth/" + mode,
                    "",
                    fields,
                  );
            const token = r.data[0]?.token;
            if (!token) throw Error("Sign-in did not complete.");
            await onToken(token);
          });
        }}
      >
        {mode === "register" && (
          <label>
            Full name
            <input name="name" autoComplete="name" required />
          </label>
        )}
        {(mode === "register" || (mode === "phone" && !sentTo)) && (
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
        {mode === "phone" ? (
          sentTo && (
            <label>
              Code sent to {sentTo}
              <input
                name="otp"
                autoComplete="one-time-code"
                inputMode="numeric"
                pattern="[0-9]{4,8}"
                required
              />
            </label>
          )
        ) : (
          <>
            <label>
              Email
              <input name="email" type="email" autoComplete="email" required />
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
                required
              />
            </label>
            <button type="button" className="textBtn" aria-pressed={showPassword} onClick={()=>setShowPassword(v=>!v)}>{showPassword?"Hide password":"Show password"}</button>
          </>
        )}
        <button className="primary" disabled={busy}>
          {mode === "phone"
            ? sentTo
              ? "Verify code"
              : "Send code"
            : mode === "register"
              ? "Create account"
              : "Sign in"}
        </button>
      </form>
      {mode === "phone" && sentTo && (
        <button
          className="textBtn"
          disabled={busy}
          onClick={() => setSentTo("")}
        >
          Request another code
        </button>
      )}
      <button
        disabled={busy}
        className="textBtn"
        onClick={() => {
          setSentTo("");
          setMode(mode === "phone" ? "login" : "phone");
        }}
      >
        {mode === "phone"
          ? "Use email and password"
          : "Use a mobile sign-in code"}
      </button>
      <button
        disabled={busy}
        className="textBtn"
        onClick={() => {
          setSentTo("");
          setMode(mode === "register" ? "login" : "register");
        }}
      >
        {mode === "register"
          ? "Already registered? Sign in"
          : "New here? Create an account"}
      </button>
    </>
  );
}
