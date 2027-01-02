import { useEffect, useState } from "react";
import { request, type Option } from "../../api";
import type { DeliveryArea } from "../../ShoppingArea";
import { useStoreI18n } from "../../../i18n/LanguageProvider";

export default function LocationPage({ current, onSaved }: { current: DeliveryArea | null; onSaved: (area: DeliveryArea) => void }) {
  const { translate: t } = useStoreI18n();
  const [cities, setCities] = useState<Option[]>([]), [areas, setAreas] = useState<Option[]>([]);
  const [city, setCity] = useState(current?.cityId || ""), [area, setArea] = useState(current?.subDistrictId || "");
  const [error, setError] = useState("");
  useEffect(() => { const ac = new AbortController(); void request<Option>("/public/cities", "", undefined, ac.signal).then(r => setCities(r.data)).catch(e => { if (!ac.signal.aborted) setError(e.message); }); return () => ac.abort(); }, []);
  useEffect(() => {
    setAreas([]); if (!city) return;
    const ac = new AbortController(); void request<Option>(`/public/cities/${encodeURIComponent(city)}/sub-districts`, "", undefined, ac.signal).then(r => setAreas(r.data)).catch(e => { if (!ac.signal.aborted) setError(e.message); }); return () => ac.abort();
  }, [city]);
  return <section className="wrap page"><div className="panel"><h1>{t("Choose your delivery area", "डिलीवरी क्षेत्र चुनें")}</h1><p className="soft">{t("Find products and local shops near you. Your full delivery address is checked at checkout.", "आसपास के उत्पाद और दुकानें खोजें। पूरा पता चेकआउट पर जाँचा जाएगा।")}</p>
    <form className="form" onSubmit={e => { e.preventDefault(); const c = cities.find(row => row._id === city), a = areas.find(row => row._id === area); if (c && a) onSaved({ cityId: c._id, city: c.name, subDistrictId: a._id, subDistrict: a.name }); }}>
      <label className="field">{t("City / District", "शहर / ज़िला")}<select required value={city} onChange={e => { setCity(e.target.value); setArea(""); }}><option value="">{t("Choose city", "शहर चुनें")}</option>{cities.map(row => <option key={row._id} value={row._id}>{row.name}</option>)}</select></label>
      <label className="field">{t("Tehsil", "तहसील")}<select required value={area} disabled={!areas.length} onChange={e => setArea(e.target.value)}><option value="">{t("Choose tehsil", "तहसील चुनें")}</option>{areas.map(row => <option key={row._id} value={row._id}>{row.name}</option>)}</select></label>
      {error && <p role="alert" className="bad">{error}</p>}<button className="btn">{t("Save delivery area", "डिलीवरी क्षेत्र सहेजें")}</button>
    </form></div></section>;
}
