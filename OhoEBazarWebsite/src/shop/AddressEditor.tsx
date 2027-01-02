import { useEffect, useState } from "react";
import { Check, MapPin, X } from "lucide-react";
import { request, type Option } from "./api";
import { useStoreI18n } from "../i18n/LanguageProvider";
import {
  sanitizeIndianMobile,
  validateAddressField,
  validateFullName,
  validateIndianMobile,
  validatePinCode,
} from "./validation";
import "./address-editor.css";

export type ShippingAddress = {
  _id: string; fullName: string; phone?: string; addressLine?: string;
  houseNoBuilding?: string; roadAreaColony?: string; houseNo?: string; buildingName?: string;
  roadName?: string; areaColony?: string; pincode: string; city: string; cityId?: string;
  subDistrictId?: string; subDistrict?: string; ecomAvailable?: boolean; ecomUnavailableReason?: string | null;
  landmark?: string; label?: "home" | "office" | "other";
};

export default function AddressEditor({ token, initial, onSaved, onCancel }: {
  token: string; initial?: ShippingAddress | null; onSaved: (address: ShippingAddress) => void; onCancel: () => void;
}) {
  const { translate } = useStoreI18n();
  const [cities, setCities] = useState<Option[]>([]);
  const [districts, setDistricts] = useState<Option[]>([]);
  const [city, setCity] = useState(initial?.cityId || "");
  const [district, setDistrict] = useState(initial?.subDistrictId || "");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [contact, setContact] = useState({ name: initial?.fullName || "", phone: initial?.phone || "" });
  useEffect(() => {
    if (initial) return;
    const ac = new AbortController();
    void request<{ user: { name?: string; phone?: string } }>("/user/auth/me", token, undefined, ac.signal).then(r => {
      if (!ac.signal.aborted) setContact(value => ({ name: value.name || r.data[0]?.user.name || "", phone: value.phone || r.data[0]?.user.phone || "" }));
    }).catch(() => {});
    return () => ac.abort();
  }, [initial, token]);
  useEffect(() => {
    const ac = new AbortController();
    request<Option>("/public/cities", "", undefined, ac.signal).then((r) => {
      setCities(r.data);
      if (!initial?.cityId && initial?.city) setCity(r.data.find((c) => c.name === initial.city)?._id || "");
    }).catch((e) => { if (!ac.signal.aborted) setError(e.message); });
    return () => ac.abort();
  }, [initial]);
  useEffect(() => {
    const ac = new AbortController();
    setDistricts([]);
    if (!city) { setLoading(false); return () => ac.abort(); }
    setLoading(true);
    request<Option>(`/public/cities/${city}/sub-districts`, "", undefined, ac.signal)
      .then((r) => { if (!ac.signal.aborted) setDistricts(r.data); })
      .catch((e) => { if (!ac.signal.aborted) setError(e.message); })
      .finally(() => { if (!ac.signal.aborted) setLoading(false); });
    return () => ac.abort();
  }, [city]);
  const fields = [
    ["fullName", translate("Full name", "पूरा नाम"), initial?.fullName || ""],
    ["phone", translate("Mobile number", "मोबाइल नंबर"), initial?.phone || ""],
    ["houseNo", "House number", initial?.houseNo || initial?.houseNoBuilding || ""],
    ["buildingName", "Building name", initial?.buildingName || ""],
    ["areaColony", "Area / Colony", initial?.areaColony || initial?.roadAreaColony || ""],
    ["landmark", "Landmark", initial?.landmark || ""],
  ];
  return <form className="addressEditor form" noValidate onSubmit={async (event) => {
    event.preventDefault(); if (busy) return;
    setError("");
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const fullName = String(values.fullName || "").trim().replace(/\s+/g, " ");
    const phone = sanitizeIndianMobile(String(values.phone || ""));
    const houseNo = String(values.houseNo || "").trim();
    const buildingName = String(values.buildingName || "").trim();
    const areaColony = String(values.areaColony || "").trim();
    const landmark = String(values.landmark || "").trim();
    const pincode = String(values.pincode || "").replace(/\D/g, "").slice(0, 6);

    const validationError =
      validateFullName(fullName, translate) ||
      validateIndianMobile(phone, translate) ||
      (!houseNo ? "Please enter a house number." : "") ||
      validateAddressField(areaColony, "Area / Colony", "क्षेत्र / कॉलोनी", translate) ||
      validatePinCode(pincode, translate) ||
      (!city ? translate("Please choose a city.", "कृपया शहर चुनें।") : "") ||
      (!district ? translate("Please choose a tehsil.", "कृपया तहसील चुनें।") : "");

    if (validationError) {
      setError(validationError);
      return;
    }

    setBusy(true);
    try {
      const result = await request<ShippingAddress>("/user/shipping-address" + (initial ? `/${initial._id}` : ""), token,
        { fullName, phone, houseNo, buildingName, areaColony, landmark, roadName: initial?.roadName || "", label: String(values.label || "home"), pincode, city: cities.find((c) => c._id === city)?.name, cityId: city, subDistrictId: district }, undefined, initial ? "PATCH" : "POST");
      if (!result.data[0]?._id) throw Error(translate("Address could not be saved.", "पता सहेजा नहीं जा सका।"));
      onSaved(result.data[0]);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }}>
    <header className="addressEditor__head"><MapPin size={21} aria-hidden="true" /><h4>{initial ? translate("Edit address", "पता बदलें") : translate("Add new address", "नया पता जोड़ें")}</h4></header>
    <p className="addressEditor__lead">{translate("Enter the address where you'd like your order delivered.", "वह पता दर्ज करें जहाँ आप डिलीवरी चाहते हैं।")}</p>
    <fieldset disabled={busy} className="addressEditor__fields">
      {fields.map(([name, label, value]) => <label className="field" key={name}>{label}<input name={name} defaultValue={name === "fullName" || name === "phone" ? undefined : value} value={name === "fullName" ? contact.name : name === "phone" ? contact.phone : undefined} onChange={name === "fullName" ? e => setContact(c => ({ ...c, name: e.target.value })) : name === "phone" ? e => setContact(c => ({ ...c, phone: sanitizeIndianMobile(e.target.value) })) : undefined} required={!['buildingName', 'landmark'].includes(name)}
        type={name === "phone" ? "tel" : "text"} maxLength={name === "phone" ? 10 : name === "pincode" ? 6 : 150}
        inputMode={name === "phone" || name === "pincode" ? "numeric" : "text"}
        pattern={name === "phone" ? "[6-9][0-9]{9}" : name === "pincode" ? "[1-9][0-9]{5}" : undefined}
        onInput={name === "phone"
          ? (e) => { e.currentTarget.value = sanitizeIndianMobile(e.currentTarget.value); }
          : name === "pincode"
            ? (e) => { e.currentTarget.value = e.currentTarget.value.replace(/\D/g, "").slice(0, 6); }
            : undefined} /></label>)}
      <label className="field">{translate("City", "शहर")}<select aria-label={translate("City", "शहर")} value={city} required onChange={(e) => {
        if (e.target.value !== city) { setCity(e.target.value); setDistrict(""); }
      }}><option value="">{translate("Choose city", "शहर चुनें")}</option>{cities.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</select></label>
      <label className="field">{translate("Tehsil", "तहसील")}<select aria-label={translate("Tehsil", "तहसील")} value={district} required disabled={!city || loading} onChange={(e) => setDistrict(e.target.value)}>
        <option value="">{loading ? translate("Loading…", "लोड हो रहा है…") : translate("Choose tehsil", "तहसील चुनें")}</option>{districts.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}</select></label>
      <label className="field">PIN code<input name="pincode" defaultValue={initial?.pincode || ""} required inputMode="numeric" maxLength={6} pattern="[1-9][0-9]{5}" onInput={e => { e.currentTarget.value = e.currentTarget.value.replace(/\D/g, "").slice(0, 6); }} /></label>
      <fieldset className="addressEditor__types"><legend>Save address as</legend>{(["home", "office", "other"] as const).map(label => <label key={label}><input type="radio" name="label" value={label} defaultChecked={(initial?.label || "home") === label} />{label[0].toUpperCase() + label.slice(1)}</label>)}</fieldset>
    </fieldset>
    {error ? <p className="addressEditor__error" role="alert">{error}</p> : null}
    <div className="addressEditor__actions"><button className="primary btn" disabled={busy || loading || !city || !district}><Check size={17} aria-hidden="true" />{busy ? translate("Saving…", "सहेज रहे हैं…") : translate("Save address", "पता सहेजें")}</button>
      <button type="button" className="addressEditor__cancel btn line" disabled={busy} onClick={onCancel}><X size={16} aria-hidden="true" />{translate("Cancel", "रद्द करें")}</button></div>
  </form>;
}
