import { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Link } from "react-router-dom";
import Swal from "sweetalert2";
import {
  getReferralSettings,
  saveReferralSettings,
} from "../../api/adminReferrals.js";
import { logout } from "../../store/authSlice.js";

const FIELDS = [
  ["referrerReward", "Referrer reward (INR)", 0],
  ["inviteeReward", "New customer reward (INR)", 0],
  ["minOrderAmount", "Minimum qualifying order (INR)", 0],
  ["holdDays", "Reward hold (days)", 0, 3650],
  ["attributionWindowDays", "Attribution window (days)", 1, 3650],
  ["expiryDays", "Referral expiry (days)", 1, 3650],
];

export function ReferralSettings() {
  const token = useSelector((state) => state.auth.adminToken);
  const dispatch = useDispatch();
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    getReferralSettings(token)
      .then((result) => {
        if (active) setForm(result.settings);
      })
      .catch((failure) => {
        if (!active) return;
        if (failure.status === 401) dispatch(logout());
        setError(failure.message || "Could not load referral settings.");
      });
    return () => {
      active = false;
    };
  }, [token, dispatch]);

  function update(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
    setNotice("");
  }

  async function save(event) {
    event.preventDefault();
    setError("");
    if (
      form.enabled &&
      Number(form.referrerReward) <= 0 &&
      Number(form.inviteeReward) <= 0
    ) {
      setError(
        "Configure at least one positive reward before enabling referrals.",
      );
      return;
    }
    const confirmed = await Swal.fire({
      icon: "question",
      title: "Save referral rules?",
      text: `${form.enabled ? "Enable" : "Disable"} new referrals with a ${Number(form.referrerReward).toLocaleString("en-IN")} INR referrer reward and ${Number(form.inviteeReward).toLocaleString("en-IN")} INR new customer reward. Existing referrals retain their recorded rules.`,
      showCancelButton: true,
      confirmButtonText: "Save settings",
    });
    if (!confirmed.isConfirmed) return;
    setSaving(true);
    try {
      const payload = {
        enabled: Boolean(form.enabled),
        terms: form.terms || "",
      };
      for (const [key] of FIELDS) payload[key] = Number(form[key]);
      const result = await saveReferralSettings(token, payload);
      setForm(result.settings);
      setNotice("Referral settings saved.");
    } catch (failure) {
      if (failure.status === 401) dispatch(logout());
      setError(failure.message || "Could not save referral settings.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="user-page">
      <div className="page-card">
        <div className="page-card__head">
          <div>
            <h2 className="page-card__title">Referral settings</h2>
            <p className="text-muted small mb-0 mt-2">
              Configure eligibility and wallet rewards for Refer &amp; Earn.
            </p>
          </div>
          <Link className="btn btn--ghost" to="/admin/referrals">
            Referral dashboard
          </Link>
        </div>
        {error && (
          <div className="alert alert-danger mx-3" role="alert">
            {error}
          </div>
        )}
        {notice && (
          <div className="alert alert-success mx-3" role="status">
            {notice}
          </div>
        )}
        {!form ? (
          !error && (
            <p className="table-placeholder" role="status">
              Loading settings…
            </p>
          )
        ) : (
          <form onSubmit={save} className="p-3 p-lg-4">
            <label className="form-check form-switch mb-4">
              <input
                className="form-check-input"
                type="checkbox"
                checked={Boolean(form.enabled)}
                onChange={(event) => update("enabled", event.target.checked)}
                disabled={saving}
              />
              <span className="form-check-label">Enable Refer &amp; Earn</span>
            </label>
            <div className="row g-4">
              {FIELDS.map(([key, title, min, max]) => (
                <label className="col-md-6" key={key}>
                  {title}
                  <input
                    className="form-control mt-2"
                    type="number"
                    min={min}
                    max={max}
                    step={
                      key.includes("Reward") || key === "minOrderAmount"
                        ? "0.01"
                        : "1"
                    }
                    required
                    value={form[key] ?? 0}
                    onChange={(event) => update(key, event.target.value)}
                    disabled={saving}
                  />
                </label>
              ))}
              <label className="col-12">
                Customer terms
                <textarea
                  aria-label="Customer terms"
                  className="form-control mt-2"
                  rows={5}
                  maxLength={5000}
                  value={form.terms || ""}
                  onChange={(event) => update("terms", event.target.value)}
                  disabled={saving}
                />
              </label>
            </div>
            <p className="text-muted small mt-3">
              Amounts and eligibility are saved with each referral when it is
              attributed. Approval credits the recorded rewards to customer
              wallets after server eligibility checks.
            </p>
            <button className="btn btn--primary mt-2" disabled={saving}>
              {saving ? "Saving…" : "Save settings"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
