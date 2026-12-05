import { useEffect, useState, type ReactNode } from "react";
import { request } from "./api";
import { useStoreI18n } from "../i18n/LanguageProvider";

type Profile = { name: string; email?: string };
type Address = { _id: string; addressLine: string; fullName: string };

/** Account header (avatar, name, email), the caller's shortcut tiles, then profile and address cards. */
export default function AccountProfile({ token, children }: { token: string; children?: ReactNode }) {
  const { lang, translate } = useStoreI18n();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [retry, refresh] = useState(0);
  useEffect(() => {
    const ac = new AbortController();
    Promise.all([
      request<{ user: Profile }>("/user/auth/me", token, undefined, ac.signal),
      request<Address>("/user/shipping-addresses", token, undefined, ac.signal),
    ])
      .then(([p, a]) => {
        if (ac.signal.aborted) return;
        setProfile(p.data[0].user);
        setAddresses(a.data);
        setMessage("");
      })
      .catch((e) => {
        if (!ac.signal.aborted) setMessage(e.message);
      });
    return () => ac.abort();
  }, [token, retry]);
  async function updateName(form: HTMLFormElement) {
    const name = String(new FormData(form).get("name") || "").trim();
    if (!name || !profile || busy) return;
    setBusy(true);
    try {
      await request("/user/auth/me", token, { name }, undefined, "PATCH");
      setProfile({ ...profile, name });
      setMessage("Profile saved.");
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="accountProfile productFacts" lang={lang}>
      {profile ? (
        <>
          <div className="accountHead">
            <span className="accountAvatar" aria-hidden="true">{(profile.name || "?").trim().charAt(0).toUpperCase()}</span>
            <div>
              <b>{profile.name}</b>
              {profile.email && <span>{profile.email}</span>}
            </div>
          </div>
          {children}
          <details>
            <summary>{translate("Edit profile", "प्रोफ़ाइल बदलें")}</summary>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void updateName(e.currentTarget);
              }}
            >
              <label>
                {translate("Full name", "पूरा नाम")}
                <input
                  required
                  maxLength={100}
                  name="name"
                  defaultValue={profile.name}
                  autoComplete="name"
                />
              </label>
              <button className="textBtn" disabled={busy}>
                {translate("Save name", "नाम सहेजें")}
              </button>
            </form>
          </details>
          <details>
            <summary>{translate("Saved addresses", "सहेजे गए पते")} ({addresses.length})</summary>
            {addresses.length ? (
              addresses.map((a) => (
                <p key={a._id}>
                  <b>{a.fullName}</b>
                  <br />
                  {a.addressLine}
                </p>
              ))
            ) : (
              <p>{translate("Add your first delivery address during checkout.", "चेकआउट के समय अपना पहला डिलीवरी पता जोड़ें।")}</p>
            )}
          </details>
        </>
      ) : (
        !message && <p role="status">{translate("Loading account…", "खाता लोड हो रहा है…")}</p>
      )}
      {message && (
        <p role="status">
          {message === "Profile saved." ? translate("Profile saved.", "प्रोफ़ाइल सहेज दी गई।") : message}{" "}
          {!profile && (
            <button onClick={() => refresh((n) => n + 1)}>{translate("Retry", "फिर कोशिश करें")}</button>
          )}
        </p>
      )}
    </div>
  );
}
