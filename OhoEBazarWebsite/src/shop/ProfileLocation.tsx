import { useEffect, useState } from "react";
import { request, type Option } from "./api";

export default function ProfileLocation({ initialCity = "", initialTehsil = "", initialCityName = "", disabled = false, errors = {} }: { initialCity?: string; initialTehsil?: string; initialCityName?: string; disabled?: boolean; errors?: Record<string, string> }) {
  const [cities, setCities] = useState<Option[]>([]);
  const [tehsils, setTehsils] = useState<Option[]>([]);
  const [city, setCity] = useState(initialCity);
  const [tehsil, setTehsil] = useState(initialTehsil);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    const ac = new AbortController(); setError("");
    void request<Option>("/public/cities", "", undefined, ac.signal).then(r => {
      if (!ac.signal.aborted) { setCities(r.data); if (!initialCity && initialCityName) setCity(r.data.find(row => row.name === initialCityName)?._id || ""); }
    }).catch(e => { if (!ac.signal.aborted) setError(e.message); });
    return () => ac.abort();
  }, [initialCity, initialCityName, retry]);
  useEffect(() => {
    const ac = new AbortController(); setTehsils([]);
    if (!city) return () => ac.abort();
    setLoading(true); setError("");
    void request<Option>("/public/cities/" + city + "/sub-districts", "", undefined, ac.signal)
      .then(r => { if (!ac.signal.aborted) { setTehsils(r.data); setLoading(false); } })
      .catch(e => { if (!ac.signal.aborted) { setError(e.message); setLoading(false); } });
    return () => ac.abort();
  }, [city, retry]);
  return <>
    <label>City<select aria-invalid={!!errors.cityId} aria-describedby={errors.cityId ? "auth-error-cityId" : undefined} name="cityId" value={city} required disabled={disabled} onChange={e => { setCity(e.target.value); setTehsil(""); }}><option value="">Select city</option>{cities.map(row => <option key={row._id} value={row._id}>{row.name}</option>)}</select>{errors.cityId && <span className="authFieldError" id="auth-error-cityId" role="alert">{errors.cityId}</span>}</label>
    <input type="hidden" name="city" value={cities.find(row => row._id === city)?.name || ""} />
    <label>Tehsil / District<select aria-invalid={!!errors.subDistrictId} aria-describedby={errors.subDistrictId ? "auth-error-subDistrictId" : undefined} name="subDistrictId" value={tehsil} required disabled={disabled || !city || loading} onChange={e => setTehsil(e.target.value)}><option value="">{loading ? "Loading areas…" : "Select tehsil"}</option>{tehsils.map(row => <option key={row._id} value={row._id}>{row.name}</option>)}</select>{errors.subDistrictId && <span className="authFieldError" id="auth-error-subDistrictId" role="alert">{errors.subDistrictId}</span>}</label>
    {error && <p role="alert">{error} <button type="button" onClick={() => setRetry(n => n + 1)}>Retry locations</button></p>}
  </>;
}
