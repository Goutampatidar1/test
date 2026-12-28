import { useEffect, useState } from "react";
import { request, type Option } from "./api";
import { useStoreI18n } from "../i18n/LanguageProvider";
import { MapPin, ArrowRight } from "lucide-react";
import AccountFeedback from "./AccountFeedback";
import "./shopping-area.css";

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
  const [feedback, setFeedback] = useState<{ title: string; message: string; success: boolean; area?: DeliveryArea } | null>(null);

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
      setFeedback({
        success: true,
        title: translate("Delivery area saved", "डिलीवरी क्षेत्र सहेजा गया"),
        message: translate(
          "Your delivery city and tehsil have been updated.",
          "आपका डिलीवरी शहर और तहसील अपडेट कर दिए गए हैं।",
        ),
        area,
      });
    } catch (e) {
      const msg = (e as Error).message;
      setError(msg);
      setFeedback({
        success: false,
        title: translate("Could not save area", "क्षेत्र सहेजा नहीं जा सका"),
        message: msg,
      });
    } finally {
      setBusy(false);
    }
  }

  return <section className="deliveryAreaCard" lang={lang} aria-labelledby="delivery-area-heading">
    <div className="deliveryAreaCard__icon" aria-hidden="true"><MapPin size={27} /></div>
    <p className="deliveryAreaCard__eyebrow">{translate("SHOP LOCAL", "स्थानीय खरीदारी")}</p>
    <h2 id="delivery-area-heading">{translate("Choose your delivery area", "अपना डिलीवरी क्षेत्र चुनें")}</h2>
    <p className="deliveryAreaCard__lead">{translate("Select your city and tehsil to discover shops that deliver to your area.", "अपने क्षेत्र में डिलीवरी करने वाली दुकानें देखने के लिए शहर और तहसील चुनें।")}</p>
    <form className="deliveryAreaForm" onSubmit={e => { e.preventDefault(); void save(); }}>
      <div className="deliveryAreaForm__fields">
      <label>{translate("City", "शहर")}
        <select required value={city} onChange={e => {
          if (e.target.value === city) return;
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
      </div>
      {error && <p role="alert">{error}</p>}
      <button className="primary" disabled={busy || !city || !district}>{busy ? translate("Saving…", "सहेज रहे हैं…") : translate("Show products in my area", "मेरे क्षेत्र के उत्पाद दिखाएँ")}<ArrowRight size={18} aria-hidden="true" /></button>
    </form>
    {feedback ? (
      <AccountFeedback
        title={feedback.title}
        message={feedback.message}
        success={feedback.success}
        onClose={() => {
          const savedArea = feedback.area;
          setFeedback(null);
          if (savedArea) onSaved(savedArea);
        }}
      />
    ) : null}
  </section>;
}
