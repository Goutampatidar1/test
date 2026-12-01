import { useEffect, useState } from "react";
import { request, currency } from "./api";
import { API_BASE } from "../lib/api";
type Order = {
  orderNumber: string;
  canCancel?: boolean;
  canDownloadInvoice?: boolean;
  placedAtLabel: string;
  items: { productName: string; quantity: number }[];
  summary: { totalAmount: number };
  paymentMethodLabel: string;
  tracking: {
    key: string;
    title: string;
    description: string;
    state: string;
  }[];
  deliveryOtp?: { otp?: string; message?: string };
};
export default function Tracking({
  id,
  token,
  onBack,
}: {
  id: string;
  token: string;
  onBack: () => void;
}) {
  const [row, setRow] = useState<Order | null>(null),
    [error, setError] = useState(""),
    [version, retry] = useState(0);
  const [working, setWorking] = useState(false);
  const [actionError, setActionError] = useState("");
  async function invoice() {
    setWorking(true);
    setActionError("");
    try {
      const r = await fetch(
        API_BASE + "/user/order-invoice/" + id + "?format=pdf",
        {
          headers: { Authorization: "Bearer " + token },
          signal: AbortSignal.timeout(15000),
        },
      );
      if (!r.ok || !r.headers.get("content-type")?.includes("application/pdf"))
        throw Error("The invoice is currently unavailable.");
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = (row?.orderNumber || "invoice") + ".pdf";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (e) {
      setActionError((e as Error).message);
    } finally {
      setWorking(false);
    }
  }
  useEffect(() => {
    let active = true;
    request<Order>("/user/order/" + id, token)
      .then((r) => {
        if (active) {
          setRow(r.data[0]);
          setError("");
        }
      })
      .catch((e) => active && setError(e.message));
    return () => {
      active = false;
    };
  }, [id, token, version]);
  return (
    <>
      <button className="textBtn" onClick={onBack}>
        All orders
      </button>
      <h2>Track order.</h2>
      {error && (
        <p role="alert">
          {error} <button onClick={() => retry((v) => v + 1)}>Retry</button>
        </p>
      )}
      {row ? (
        <>
          <strong>{row.orderNumber}</strong>
          {row.canDownloadInvoice && (
            <button className="textBtn" disabled={working} onClick={invoice}>
              Download invoice
            </button>
          )}
          {row.canCancel && (
            <details className="productFacts">
              <summary>Cancel this order</summary>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const reason = String(
                    new FormData(e.currentTarget).get("reason") || "",
                  ).trim();
                  if (!reason || working) return;
                  setWorking(true);
                  setActionError("");
                  try {
                    const r = await request<Order>(
                      "/user/order-cancel/" + id,
                      token,
                      { reason },
                    );
                    setRow(r.data[0]);
                  } catch (err) {
                    setActionError((err as Error).message);
                  } finally {
                    setWorking(false);
                  }
                }}
              >
                <label>
                  Reason
                  <input required name="reason" maxLength={500} />
                </label>
                <button className="textBtn" disabled={working}>
                  Confirm cancellation
                </button>
              </form>
            </details>
          )}
          {actionError && <p role="alert">{actionError}</p>}
          <p>{row.placedAtLabel}</p>
          <ol className="tracking">
            {row.tracking.map((step) => (
              <li key={step.key} className={step.state}>
                <b>{step.title}</b>
                <span>{step.description}</span>
              </li>
            ))}
          </ol>
          {row.deliveryOtp?.otp && (
            <div className="notice">
              <b>Delivery code · {row.deliveryOtp.otp}</b>
              <p>{row.deliveryOtp.message}</p>
            </div>
          )}
          {row.items.map((item, i) => (
            <div className="bill" key={i}>
              <span>{item.productName}</span> × {item.quantity}
            </div>
          ))}
          <div className="bill">
            <span>{row.paymentMethodLabel}</span>
            <strong>{currency(row.summary.totalAmount)}</strong>
          </div>
        </>
      ) : (
        !error && <p>Loading order…</p>
      )}
    </>
  );
}
