import { useEffect, useState } from "react";
import { request } from "./api";

type Profile = { name: string; email?: string };
type Address = { _id: string; addressLine: string; fullName: string };

export default function AccountProfile({ token }: { token: string }) {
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
    <div className="accountProfile productFacts">
      {profile ? (
        <>
          <p>
            <b>{profile.name}</b>
            {profile.email && <> · {profile.email}</>}
          </p>
          <details>
            <summary>Edit profile</summary>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void updateName(e.currentTarget);
              }}
            >
              <label>
                Full name
                <input
                  required
                  maxLength={100}
                  name="name"
                  defaultValue={profile.name}
                  autoComplete="name"
                />
              </label>
              <button className="textBtn" disabled={busy}>
                Save name
              </button>
            </form>
          </details>
          <details>
            <summary>Saved addresses ({addresses.length})</summary>
            {addresses.length ? (
              addresses.map((a) => (
                <p key={a._id}>
                  <b>{a.fullName}</b>
                  <br />
                  {a.addressLine}
                </p>
              ))
            ) : (
              <p>Add your first delivery address during checkout.</p>
            )}
          </details>
        </>
      ) : (
        !message && <p role="status">Loading account…</p>
      )}
      {message && (
        <p role="status">
          {message}{" "}
          {!profile && (
            <button onClick={() => refresh((n) => n + 1)}>Retry</button>
          )}
        </p>
      )}
    </div>
  );
}
