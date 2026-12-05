import { useEffect, useState } from "react";
import { request, type Option } from "./api";
import { useStoreI18n } from "../i18n/LanguageProvider";

export type DeliveryArea = {
  city?: string;
  cityId?: string;
  subDistrict?: string;
  subDistrictId?: string;
};

export const hasDeliveryArea = (area?: DeliveryArea | null) =>
  Boolean((area?.cityId || area?.city) && (area?.subDistrictId || area?.subDistrict));

export default function ShoppingArea({ token, current, onSaved }: {
  token: string;
  current: DeliveryArea | null;
  onSaved: (area: DeliveryArea) => void;
}) {
  const { lang, translate } = useStoreI18n();
  const [cities, setCities] = useState<Option[]>([]);
  const [districts, setDistricts] = useState<Option[]>([]);
  const [city, setCity] = useState(current?.cityId || "");
  const [district, setDistrict] = useState(current?.subDistrictId || "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const ac = new AbortController();
    request<Option>("/public/cities", "", undefined, ac.signal)
      .then(r => {
        if (ac.signal.aborted) return;
        setCities(r.data);
        setCity(value => value || r.data.find(item => item.name === "Indore")?._id || "");
      })
      .catch(e => { if (!ac.signal.aborted) setError(e.message); });
    return () => ac.abort();
  }, []);

  useEffect(() => {
    if (!city) return;
    const ac = new AbortController();
    request<Option>("/public/cities/" + city + "/sub-districts", "", undefined, ac.signal)
      .then(r => { if (!ac.signal.aborted) setDistricts(r.data); })
      .catch(e => { if (!ac.signal.aborted) setError(e.message); });
    return () => ac.abort();
  }, [city]);

  async function save() {
    const selected = cities.find(item => item._id === city);
    if (!selected || !district || busy) return;
    setBusy(true);
    setError("");
    try {
      const r = await request<{ user: DeliveryArea }>("/user/auth/me", token, {
        city: selected.name, cityId: city, subDistrictId: district,
      }, undefined, "PATCH");
      const area = r.data[0]?.user;
      if (!hasDeliveryArea(area)) throw Error(translate("The delivery area could not be saved.", "डिलीवरी क्षेत्र सहेजा नहीं जा सका।"));
      onSaved(area);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return <>
    <h2 lang={lang}>{translate("Choose your delivery area", "अपना डिलीवरी क्षेत्र चुनें")}</h2>
    <form className="authForm" lang={lang} onSubmit={e => { e.preventDefault(); void save(); }}>
      <label>{translate("City", "शहर")}
        <select required value={city} onChange={e => {
          setCity(e.target.value);
          setDistrict("");
          setDistricts([]);
        }}>
          <option value="">{translate("Choose city", "शहर चुनें")}</option>
          {cities.map(item => <option key={item._id} value={item._id}>{item.name}</option>)}
        </select>
      </label>
      <label>{translate("Tehsil", "तहसील")}
        <select required value={district} disabled={!districts.length} onChange={e => setDistrict(e.target.value)}>
          <option value="">{translate("Choose tehsil", "तहसील चुनें")}</option>
          {districts.map(item => <option key={item._id} value={item._id}>{item.name}</option>)}
        </select>
      </label>
      {error && <p role="alert">{error}</p>}
      <button className="primary" disabled={busy || !city || !district}>{translate("Show products in my area", "मेरे क्षेत्र के उत्पाद दिखाएँ")}</button>
    </form>
  </>;
}
