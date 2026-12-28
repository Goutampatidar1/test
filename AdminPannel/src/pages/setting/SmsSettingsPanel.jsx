import { useEffect, useState } from "react";
import { useDispatch } from "react-redux";
import Swal from "sweetalert2";
import { getSmsSettings, patchSmsSettings } from "../../api/adminMisc.js";
import { logout } from "../../store/authSlice.js";

const DEFAULT_SENDER_ID = "DPHUBM";
const DEFAULT_MESSAGE_ID = "204281";

/**
 * Fast2SMS OTP settings. Saved on its own endpoint, independent of the other settings tabs.
 * The API key is write-only: it is never loaded back, and a blank field keeps the saved key.
 */
export function SmsSettingsPanel({ adminToken, baseId }) {
  const dispatch = useDispatch();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [apiKey, setApiKey] = useState("");
  const [senderId, setSenderId] = useState(DEFAULT_SENDER_ID);
  const [messageId, setMessageId] = useState(DEFAULT_MESSAGE_ID);
  const [keyConfigured, setKeyConfigured] = useState(false);

  const apply = (data) => {
    setSenderId(data?.sender_id || DEFAULT_SENDER_ID);
    setMessageId(data?.message_id || DEFAULT_MESSAGE_ID);
    setKeyConfigured(Boolean(data?.api_key_configured));
  };

  const handleError = async (err, title) => {
    if (err?.status === 401) {
      dispatch(logout());
      return;
    }
    await Swal.fire({ icon: "error", title, text: err?.message || "Request failed." });
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await getSmsSettings(adminToken);
        if (!cancelled) apply(data);
      } catch (err) {
        if (!cancelled) await handleError(err, "Load failed");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminToken]);

  const save = async () => {
    const sender = senderId.trim().toUpperCase();
    const message = messageId.trim();
    if (!/^[A-Z]{6}$/.test(sender)) {
      await Swal.fire({ icon: "error", title: "Validation error", text: "Sender ID must be exactly 6 letters (e.g. DPHUBM)." });
      return;
    }
    if (!/^\d+$/.test(message)) {
      await Swal.fire({ icon: "error", title: "Validation error", text: "Fast2SMS Message ID must be numeric (e.g. 204281)." });
      return;
    }
    if (!keyConfigured && !apiKey.trim()) {
      await Swal.fire({ icon: "error", title: "Validation error", text: "Enter the Fast2SMS API key." });
      return;
    }

    setSaving(true);
    try {
      const payload = { sender_id: sender, message_id: message };
      if (apiKey.trim()) payload.api_key = apiKey.trim();
      const data = await patchSmsSettings(adminToken, payload);
      apply(data);
      setApiKey("");
      await Swal.fire({ icon: "success", title: "SMS settings saved", timer: 1500 });
    } catch (err) {
      await handleError(err, "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const onKeyDown = (e) => {
    // The panel sits inside the main settings <form>; keep Enter from submitting that form.
    if (e.key === "Enter") {
      e.preventDefault();
      if (!saving) void save();
    }
  };

  if (loading) {
    return <p className="settings-panel-hint">Loading SMS settings…</p>;
  }

  return (
    <>
      <p className="settings-panel-hint">
        OTP SMS for customer login and sign-up is sent through Fast2SMS (DLT route) using the approved template.
        These settings save separately from the other tabs.
      </p>
      <div className="user-form__grid">
        <div className="user-field">
          <span className="user-field__label">
            Fast2SMS API key {!keyConfigured && <span className="required-dot">*</span>}
          </span>
          <input
            id={`${baseId}-sms-api-key`}
            type="password"
            className="user-field__input"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder={keyConfigured ? "Saved — leave blank to keep the current key" : "Paste the Fast2SMS API key"}
            autoComplete="new-password"
            spellCheck={false}
          />
          <span className="settings-panel-hint">
            {keyConfigured ? "A key is saved. Enter a new key only to replace it." : "No key saved yet — OTP SMS cannot be sent."}
          </span>
        </div>
        <div className="user-field">
          <span className="user-field__label">
            Sender ID <span className="required-dot">*</span>
          </span>
          <input
            id={`${baseId}-sms-sender-id`}
            className="user-field__input"
            value={senderId}
            onChange={(e) => setSenderId(e.target.value.toUpperCase())}
            onKeyDown={onKeyDown}
            maxLength={6}
            autoComplete="off"
          />
        </div>
        <div className="user-field">
          <span className="user-field__label">
            Fast2SMS Message ID <span className="required-dot">*</span>
          </span>
          <input
            id={`${baseId}-sms-message-id`}
            className="user-field__input"
            inputMode="numeric"
            value={messageId}
            onChange={(e) => setMessageId(e.target.value.replace(/\D/g, ""))}
            onKeyDown={onKeyDown}
            maxLength={12}
            autoComplete="off"
          />
        </div>
      </div>
      <div className="settings-form-footer settings-form-footer--centered">
        <button type="button" className="btn--settings-save" disabled={saving} onClick={() => void save()}>
          {saving ? "Saving…" : "Save SMS settings"}
        </button>
      </div>
    </>
  );
}
