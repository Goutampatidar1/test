import { useEffect, useRef, useState } from "react";
import { MapPin, UserRound, Check, Plus, Pencil, Wallet, ArrowRight, Heart, ShoppingBag, Gift, LogOut, Camera } from "lucide-react";
import AddressEditor, { type ShippingAddress } from "./AddressEditor";
import "./account-profile.css";
import AccountFeedback from "./AccountFeedback";
import { currency, request, photo } from "./api";
import ProfileLocation from "./ProfileLocation";
import { useStoreI18n } from "../i18n/LanguageProvider";
import { validateEmail, validateFullName } from "./validation";

type Profile = { name: string; email?: string; phone?: string; dob?: string | null; gender?: string | null; profileImage?: string; city?: string; cityId?: string; subDistrictId?: string };
type Address = ShippingAddress;

/** Account header (avatar, name, email), the caller's shortcut tiles, then profile and address cards. */
export default function AccountProfile({
  token,
  onOpenWallet,
  onOrders, onSavedItems, onArea, onSignOut,
}: {
  token: string;
  onOpenWallet?: () => void;
  onOrders: () => void; onSavedItems: () => void; onArea: () => void; onSignOut: () => void;
}) {
  const { lang, translate } = useStoreI18n();
  const [section, setSection] = useState<"details" | "addresses">("details");
  const [preview, setPreview] = useState("");
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ title?: string; message: string; success: boolean } | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [addressEditor, setAddressEditor] = useState<Address | "new" | null>(null);
  const saveButton = useRef<HTMLButtonElement>(null);
  const addressOpener = useRef<HTMLButtonElement | null>(null);
  const addAddressButton = useRef<HTMLButtonElement>(null);
  const [retry, refresh] = useState(0);
  useEffect(() => {
    const ac = new AbortController();
    setLoadFailed(false);
    Promise.all([
      request<{ user: Profile }>("/user/auth/me", token, undefined, ac.signal),
      request<Address>("/user/shipping-addresses", token, undefined, ac.signal),
      request<{ walletBalance: number }>("/user/wallet", token, undefined, ac.signal).catch(() => null),
    ])
      .then(([p, a, w]) => {
        if (ac.signal.aborted) return;
        setProfile(p.data[0].user);
        setAddresses(a.data);
        const bal = w?.data[0]?.walletBalance;
        setWalletBalance(typeof bal === "number" && Number.isFinite(bal) ? bal : null);
        setFeedback(null);
      })
      .catch((e) => {
        if (!ac.signal.aborted) { setLoadFailed(true); setFeedback({ success: false, message: e.message }); }
      });
    return () => ac.abort();
  }, [token, retry]);
  function restoreAddressFocus() {
    window.requestAnimationFrame(() => {
      const target = addressOpener.current?.isConnected ? addressOpener.current : addAddressButton.current;
      target?.focus({ preventScroll: true });
    });
  }
  async function updateName(form: HTMLFormElement) {
    const fields = new FormData(form);
    const name = String(fields.get("name") || "").trim().replace(/\s+/g, " ");
    const email = String(fields.get("email") || "").trim();
    const dob = String(fields.get("dob") || "");
    const gender = String(fields.get("gender") || "");
    const cityId = String(fields.get("cityId") || "");
    const subDistrictId = String(fields.get("subDistrictId") || "");
    if (!profile || busy) return;
    const validationError =
      validateFullName(name, translate) ||
      validateEmail(email, translate, { required: false }) || (!cityId || !subDistrictId ? "Please select your city and tehsil." : "");
    if (validationError) {
      setFeedback({
        success: false,
        title: translate("Check your details", "अपनी जानकारी जाँचें"),
        message: validationError,
      });
      return;
    }
    setBusy(true);
    try {
      const body = new FormData();
      for (const [key, value] of Object.entries({ name, email, dob, gender, cityId, subDistrictId, city: String(fields.get("city") || "") })) body.set(key, value);
      const image = fields.get("profileImage");
      if (image instanceof File && image.size) {
        if (!/^image\/(jpeg|png|webp)$/.test(image.type) || image.size > 5 * 1024 * 1024) throw Error("Choose a JPG, PNG or WebP photo up to 5 MB.");
        body.set("profileImage", image);
      }
      const response = await request<{ user: Profile }>("/user/auth/me", token, body, undefined, "PATCH");
      if (!response.data[0]?.user) throw new Error("The server did not return the saved profile. Please reload your account.");
      setProfile(response.data[0].user);
      window.dispatchEvent(new Event("shop-profile-updated"));
      setFeedback({
        success: true,
        title: translate("Profile saved", "प्रोफ़ाइल सहेज दी गई"),
        message: translate("Your profile details have been updated.", "आपकी प्रोफ़ाइल अपडेट कर दी गई है।"),
      });
    } catch (e) {
      setFeedback({ success: false, message: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="accountProfile accountRedesign" lang={lang}>
      {profile ? (
        <div className="accountWorkspace acct">
          <aside className="accountSidebar">
            <div className="accountIdentity me"><span className="accountIdentityPhoto">{profile.profileImage ? <img src={photo(profile.profileImage)} alt="" width="56" height="56" /> : <UserRound size={26} aria-hidden="true" />}</span><div><strong>{profile.name}</strong><span>{profile.phone}</span></div></div>
            <nav aria-label="Account navigation">
              <button type="button" onClick={onOrders}><ShoppingBag size={19} />{translate("Orders", "ऑर्डर")}<ArrowRight size={16} /></button>
              <button type="button" onClick={onSavedItems}><Heart size={19} />{translate("Saved items", "पसंदीदा सामान")}<ArrowRight size={16} /></button>
              <button type="button" aria-current={section === "addresses" ? "page" : undefined} onClick={() => setSection("addresses")}><MapPin size={19} />{translate("Addresses", "पते")}<ArrowRight size={16} /></button>
              <button type="button" aria-current={section === "details" ? "page" : undefined} onClick={() => setSection("details")}><UserRound size={19} />{translate("Your details", "आपकी जानकारी")}<ArrowRight size={16} /></button>
              {onOpenWallet && <button type="button" onClick={onOpenWallet}><Wallet size={19} /><span>{translate("Wallet", "वॉलेट")}<small>{walletBalance == null ? "" : currency(walletBalance)}</small></span><ArrowRight size={16} /></button>}
              <a href="/refer-and-earn"><Gift size={19} />{translate("Refer & earn", "रेफ़र करें और कमाएँ")}<ArrowRight size={16} /></a>
              <button type="button" onClick={onArea}><MapPin size={19} />{translate("Delivery area", "डिलीवरी क्षेत्र")}<ArrowRight size={16} /></button>
            </nav>
            <button type="button" className="accountSidebarSignout text" onClick={onSignOut}><LogOut size={19} />{translate("Sign out", "साइन आउट")}</button>
          </aside>
          <section className="accountContent panel" aria-label={section === "details" ? "Your details" : "Saved addresses"}>
            <div className="title"><h2>{section === "details" ? translate("Your details", "आपकी जानकारी") : translate("Saved addresses", "सहेजे गए पते")}</h2></div>
            {section === "details" ? <>
            <form
              className="form"
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                void updateName(e.currentTarget);
              }}
            >
              <div className="accountPhotoRow"><span className="accountPhotoPreview">{preview || profile.profileImage ? <img src={preview || photo(profile.profileImage)} alt="Your profile" width="80" height="80" /> : <UserRound size={34} aria-hidden="true" />}</span><div><label className="accountPhotoUpload"><Camera size={17} aria-hidden="true" />{translate("Change photo", "फ़ोटो बदलें")}<input type="file" name="profileImage" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={event => {
                const file = event.target.files?.[0];
                if (!file) { setPreview(""); return; }
                if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 5 * 1024 * 1024) { event.target.value = ""; setFeedback({ success: false, message: "Choose a JPG, PNG or WebP photo up to 5 MB." }); return; }
                setPreview(URL.createObjectURL(file));
              }} /></label><small>{translate("JPG, PNG or WebP, up to 5 MB.", "JPG, PNG या WebP, अधिकतम 5 MB।")}</small></div></div>
              <div className="accountDetailsFields"><div className="accountFormFields"><label className="field">
                {translate("Full name", "पूरा नाम")}
                <input
                  required
                  maxLength={100}
                  name="name"
                  defaultValue={profile.name}
                  autoComplete="name"
                />
              </label>
              <label className="field">{translate("Mobile number", "मोबाइल नंबर")}
                <input type="tel" value={profile.phone || ""} readOnly aria-readonly="true" autoComplete="tel"
                  placeholder={translate("Not available", "उपलब्ध नहीं है")} />
                <small>{translate("Your registered mobile number cannot be edited here.", "आपका पंजीकृत मोबाइल नंबर यहाँ बदला नहीं जा सकता।")}</small>
              </label></div>
              <label className="field">{translate("Email address", "ईमेल पता")}
                <input type="email" name="email" maxLength={254} defaultValue={profile.email || ""} autoComplete="email" placeholder="you@example.com" />
              </label>
              <ProfileLocation key={[profile.cityId, profile.subDistrictId].join("-")} initialCity={profile.cityId} initialCityName={profile.city} initialTehsil={profile.subDistrictId} disabled={busy} />
              <label className="field">{translate("Date of birth", "जन्म तिथि")}
                <input type="date" name="dob" autoComplete="bday" defaultValue={profile.dob?.slice(0, 10) || ""} max={new Date().toLocaleDateString("en-CA")} />
              </label>
              <label className="field">{translate("Gender", "लिंग")}
                <select name="gender" defaultValue={profile.gender || ""} autoComplete="sex">
                  <option value="">{translate("Prefer not to say", "बताना नहीं चाहते")}</option>
                  <option value="male">{translate("Male", "पुरुष")}</option>
                  <option value="female">{translate("Female", "महिला")}</option>
                  <option value="other">{translate("Other", "अन्य")}</option>
                </select>
              </label>

              </div>
              <button ref={saveButton} className="primary accountSave btn" disabled={busy}>
                <Check size={17} aria-hidden="true" /> {busy ? translate("Saving…", "सहेज रहे हैं…") : translate("Save changes", "बदलाव सहेजें")}
              </button>
            </form>
            </> : <>
            <div className="accountAddressActions"><span>{translate("Manage delivery addresses", "डिलीवरी पते प्रबंधित करें")}</span><button ref={addAddressButton} type="button" onClick={(event) => { addressOpener.current = event.currentTarget; setAddressEditor("new"); }}><Plus size={16} aria-hidden="true" />{translate("Add address", "पता जोड़ें")}</button></div>
            {addressEditor ? <AddressEditor key={addressEditor === "new" ? "new" : addressEditor._id} token={token} initial={addressEditor === "new" ? null : addressEditor}
              onCancel={() => { setAddressEditor(null); restoreAddressFocus(); }} onSaved={(saved) => {
                const wasEdit = addressEditor !== "new";
                setAddresses((prev) => prev.some((row) => row._id === saved._id) ? prev.map((row) => row._id === saved._id ? saved : row) : [...prev, saved]);
                setAddressEditor(null);
                setFeedback({
                  success: true,
                  title: translate(wasEdit ? "Address updated" : "Address saved", wasEdit ? "पता अपडेट हो गया" : "पता सहेजा गया"),
                  message: translate("Your delivery address has been saved.", "आपका डिलीवरी पता सहेज दिया गया है।"),
                });
              }} /> : null}
            {addresses.length ? (
              addresses.map((a) => (
                <div className="accountAddress" key={a._id}>
                  <b>{a.fullName}</b>
                  <br />
                  {a.addressLine}
                  {a.phone ? <><br />{a.phone}</> : null}<br />
                  <button type="button" onClick={(event) => { addressOpener.current = event.currentTarget; setAddressEditor(a); }} aria-label={`${translate("Edit address", "पता बदलें")} ${a.fullName}`}><Pencil size={15} aria-hidden="true" />{translate("Edit", "बदलें")}</button>
                </div>
              ))
            ) : (
              <p>{translate("Add a delivery address to make checkout quicker.", "तेज़ चेकआउट के लिए डिलीवरी पता जोड़ें।")}</p>
            )}
            </>}
          </section>
        </div>
      ) : (
        !feedback && !loadFailed && <p role="status">{translate("Loading account…", "खाता लोड हो रहा है…")}</p>
      )}
      {!profile && loadFailed ? <button className="primary btn" onClick={() => { setFeedback(null); refresh((n) => n + 1); }}>{translate("Retry", "फिर कोशिश करें")}</button> : null}
      {feedback ? (
        <AccountFeedback
          title={feedback.title}
          message={feedback.message}
          success={feedback.success}
          onClose={() => {
            setFeedback(null);
            if (section === "addresses") restoreAddressFocus();
            else window.requestAnimationFrame(() => saveButton.current?.focus());
          }}
        />
      ) : null}
    </div>
  );
}
