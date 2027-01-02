import { useCallback, useEffect, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Wallet,
  X,
} from "lucide-react";
import { API_BASE } from "../lib/api";
import { useStoreI18n } from "../i18n/LanguageProvider";
import AccountFeedback from "./AccountFeedback";
import { currency, request } from "./api";
import { validateWalletAmount } from "./validation";
import {
  collectRazorpayPayment,
  type RazorpayOrderDetails,
  type RazorpayResult,
} from "./razorpay";
import "./wallet.css";

type WalletTransactionRow = {
  _id: string;
  transactionId: string;
  transactionIdLabel?: string;
  title: string;
  type: "topup" | "payment" | "refund" | string;
  direction: "credit" | "debit";
  directionLabel?: string;
  amount: number;
  amountLabel?: string;
  signedAmountLabel?: string;
  status: string;
  statusLabel?: string;
  referenceNumber?: string;
  remarks?: string;
  dateTimeLabel?: string;
  createdAt?: string;
};

type WalletTransactionsResponse = {
  status: boolean;
  message: string;
  data: WalletTransactionRow[];
  walletBalance?: number;
  pagination?: {
    page: number;
    limit: number;
    total: number;
    pages: number;
  };
};

type PendingTopUp = {
  amount: number;
  orderId: string;
  proof: RazorpayResult;
  savedAt: number;
};

const QUICK_AMOUNTS = [100, 250, 500, 1000, 2000];
const pendingTopUpKey = (token: string) => "oho-pending-wallet-" + token.slice(-24);

function readPendingTopUp(token: string): PendingTopUp | null {
  if (!token) return null;
  try {
    const raw = JSON.parse(sessionStorage.getItem(pendingTopUpKey(token)) || "null") as PendingTopUp | null;
    if (
      !raw?.proof?.razorpay_payment_id ||
      !Number.isFinite(raw.amount) ||
      !Number.isFinite(raw.savedAt) ||
      Date.now() - raw.savedAt > 86400000
    ) {
      return null;
    }
    return raw;
  } catch {
    return null;
  }
}

function savePendingTopUp(token: string, value: PendingTopUp | null) {
  try {
    if (value) sessionStorage.setItem(pendingTopUpKey(token), JSON.stringify(value));
    else sessionStorage.removeItem(pendingTopUpKey(token));
  } catch {
    /* Private browsing / restricted storage */
  }
}

export default function WalletPanel({ token }: { token: string }) {
  const { lang, translate } = useStoreI18n();
  const [balance, setBalance] = useState<number | null>(null);
  const [onlineActive, setOnlineActive] = useState(true);
  const [amountInput, setAmountInput] = useState("500");
  const [busyAdd, setBusyAdd] = useState(false);
  const [feedback, setFeedback] = useState<{ title: string; message: string; success: boolean } | null>(null);
  const [pendingTopUp, setPendingTopUp] = useState<PendingTopUp | null>(() => readPendingTopUp(token));

  const [rows, setRows] = useState<WalletTransactionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [direction, setDirection] = useState<"" | "credit" | "debit">("");
  const [typeFilter, setTypeFilter] = useState<"" | "topup" | "payment" | "refund">("");
  const [sort, setSort] = useState<"desc" | "asc">("desc");
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    setPendingTopUp(readPendingTopUp(token));
  }, [token]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearchQuery(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const ac = new AbortController();
    request<{ payment_methods?: { type: string; isActive: boolean }[] }>(
      "/public/app-config",
      "",
      undefined,
      ac.signal,
    )
      .then((res) => {
        if (ac.signal.aborted) return;
        const methods = res.data[0]?.payment_methods;
        if (Array.isArray(methods)) {
          setOnlineActive(methods.some((m) => m.type === "online" && m.isActive));
        }
      })
      .catch(() => {});
    return () => ac.abort();
  }, []);

  const loadWalletAndHistory = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setLoadError("");
      try {
        const params = new URLSearchParams({
          page: String(page),
          limit: "10",
          sort,
        });
        if (direction) params.set("direction", direction);
        if (typeFilter) params.set("type", typeFilter);
        if (searchQuery) params.set("search", searchQuery);

        const [walletRes, txRes] = await Promise.all([
          request<{ walletBalance: number }>("/user/wallet", token, undefined, signal),
          fetch(`${API_BASE}/user/wallet/transactions?${params}`, {
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${token}`,
            },
            signal: signal
              ? AbortSignal.any([signal, AbortSignal.timeout(15000)])
              : AbortSignal.timeout(15000),
          }),
        ]);

        if (txRes.status === 401) {
          window.dispatchEvent(new Event("shop-session-expired"));
          throw new Error(translate("Session expired. Please log in again.", "सत्र समाप्त हो गया है। कृपया फिर से लॉगिन करें।"));
        }

        const txJson = (await txRes.json().catch(() => null)) as WalletTransactionsResponse | null;
        if (!txRes.ok || !txJson || !Array.isArray(txJson.data)) {
          throw new Error(
            txJson?.message ||
              translate("Could not load wallet history.", "वॉलेट इतिहास लोड नहीं हो सका।"),
          );
        }

        if (signal?.aborted) return;
        const bal = walletRes.data[0]?.walletBalance ?? txJson.walletBalance;
        setBalance(typeof bal === "number" && Number.isFinite(bal) ? bal : 0);
        setRows(txJson.data);
        setPages(Math.max(1, txJson.pagination?.pages ?? 1));
        setTotal(txJson.pagination?.total ?? txJson.data.length);
      } catch (e) {
        if (!signal?.aborted) {
          setLoadError((e as Error).message || translate("Failed to load wallet.", "वॉलेट लोड नहीं हो सका।"));
        }
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [direction, page, searchQuery, sort, token, translate, typeFilter],
  );

  useEffect(() => {
    const ac = new AbortController();
    void loadWalletAndHistory(ac.signal);
    return () => ac.abort();
  }, [loadWalletAndHistory, refreshTick]);

  async function confirmTopUpWithBackend(amount: number, proof: RazorpayResult) {
    const res = await request<{ walletBalance: number; alreadyCredited?: boolean }>(
      "/user/wallet/add",
      token,
      {
        amount,
        transaction_id: proof.razorpay_payment_id,
        razorpay_order_id: proof.razorpay_order_id,
        razorpay_payment_id: proof.razorpay_payment_id,
        razorpay_signature: proof.razorpay_signature,
      },
    );
    const updatedBalance = res.data[0]?.walletBalance;
    if (typeof updatedBalance === "number" && Number.isFinite(updatedBalance)) {
      setBalance(updatedBalance);
    }
    savePendingTopUp(token, null);
    setPendingTopUp(null);
    setFeedback({
      success: true,
      title: res.data[0]?.alreadyCredited
        ? translate("Already credited", "पहले से जमा")
        : translate("Wallet updated", "वॉलेट अपडेट हो गया"),
      message: res.data[0]?.alreadyCredited
        ? translate("This payment was already verified and credited to your wallet.", "यह भुगतान पहले ही सत्यापित होकर आपके वॉलेट में जुड़ चुका है।")
        : `${currency(amount)} ${translate("verified and added to your wallet.", "सत्यापित होकर आपके वॉलेट में जोड़ दिए गए हैं।")}`,
    });
    setPage(1);
    setRefreshTick((t) => t + 1);
  }

  async function handleAddMoney(e: React.FormEvent) {
    e.preventDefault();
    if (busyAdd) return;
    setFeedback(null);

    const amountError = validateWalletAmount(amountInput, translate);
    if (amountError) {
      setFeedback({
        success: false,
        title: translate("Invalid amount", "अमान्य राशि"),
        message: amountError,
      });
      return;
    }
    const parsed = Math.round(Number(amountInput) * 100) / 100;

    setBusyAdd(true);
    let savedProof: PendingTopUp | null = null;
    try {
      const orderRes = await request<{
        amount: number;
        razorpay: RazorpayOrderDetails;
      }>("/user/wallet/topup/order", token, { amount: parsed });

      const rzp = orderRes.data[0]?.razorpay;
      if (!rzp?.orderId || !rzp?.keyId) {
        throw new Error(translate("Could not start wallet payment.", "वॉलेट भुगतान शुरू नहीं हो सका।"));
      }

      const proof = await collectRazorpayPayment(
        rzp,
        `OHO Wallet Top-up (${currency(parsed)})`,
      );

      savedProof = {
        amount: parsed,
        orderId: rzp.orderId,
        proof,
        savedAt: Date.now(),
      };
      savePendingTopUp(token, savedProof);
      setPendingTopUp(savedProof);

      await confirmTopUpWithBackend(parsed, proof);
    } catch (err) {
      const msg = (err as Error).message || translate("Wallet top-up failed.", "वॉलेट में पैसे नहीं जुड़ सके।");
      setFeedback({
        success: false,
        title: translate("Wallet update failed", "वॉलेट अपडेट नहीं हो सका"),
        message: savedProof
          ? `${msg} ${translate("Use Verify & credit below to credit your captured payment.", "नीचे सत्यापित करें दबाकर अपना भुगतान क्रेडिट करें।")}`
          : msg,
      });
    } finally {
      setBusyAdd(false);
    }
  }

  async function retryPendingVerification() {
    if (!pendingTopUp || busyAdd) return;
    setBusyAdd(true);
    setFeedback(null);
    try {
      await confirmTopUpWithBackend(pendingTopUp.amount, pendingTopUp.proof);
    } catch (err) {
      setFeedback({
        success: false,
        title: translate("Verification failed", "सत्यापन विफल रहा"),
        message: (err as Error).message || translate("Verification failed.", "सत्यापन विफल रहा।"),
      });
    } finally {
      setBusyAdd(false);
    }
  }

  const hasFilters = Boolean(direction || typeFilter || searchQuery);

  return (
    <section className="walletPage themeWallet" lang={lang} aria-labelledby="wallet-page-title">
      <header className="walletHeading">
        <div>
          <p className="walletEyebrow">{translate("OHO WALLET", "ओहो वॉलेट")}</p>
          <h2 id="wallet-page-title">{translate("Wallet & transactions", "वॉलेट और लेन-देन")}</h2>
          <p>
            {translate(
              "Add money securely via Razorpay and track every top-up, order payment and refund.",
              "Razorpay से सुरक्षित रूप से पैसे जोड़ें और हर टॉप-अप, ऑर्डर भुगतान व रिफ़ंड देखें।",
            )}
          </p>
        </div>
        <button
          type="button"
          className="walletRefreshBtn"
          onClick={() => setRefreshTick((t) => t + 1)}
          disabled={loading || busyAdd}
        >
          <RefreshCw size={16} aria-hidden="true" />
          {translate("Refresh", "रिफ़्रेश")}
        </button>
      </header>

      {pendingTopUp && (
        <div className="walletPendingCard" role="status">
          <div>
            <strong>
              {translate("Pending wallet verification", "वॉलेट सत्यापन लंबित है")}: {currency(pendingTopUp.amount)}
            </strong>
            <p>
              {translate("Payment ID", "भुगतान आईडी")}: <code>{pendingTopUp.proof.razorpay_payment_id}</code>
            </p>
          </div>
          <div className="walletPendingActions">
            <button type="button" className="primary btn" onClick={retryPendingVerification} disabled={busyAdd}>
              {busyAdd ? translate("Verifying…", "सत्यापित हो रहा है…") : translate("Verify & credit", "सत्यापित करें")}
            </button>
            <button
              type="button"
              className="walletGhostBtn btn line"
              onClick={() => {
                savePendingTopUp(token, null);
                setPendingTopUp(null);
              }}
              disabled={busyAdd}
            >
              {translate("Dismiss", "हटाएँ")}
            </button>
          </div>
        </div>
      )}

      <div className="walletGrid">
        <article className="walletBalanceCard panel bal">
          <div className="walletBalanceCard__top">
            <span className="walletBalanceCard__icon" aria-hidden="true">
              <Wallet size={24} />
            </span>
            <span>{translate("Available balance", "उपलब्ध बैलेंस")}</span>
          </div>
          <strong className="walletBalanceCard__amount">
            {balance === null ? "—" : currency(balance)}
          </strong>
          <p className="walletBalanceCard__hint">
            <ShieldCheck size={16} aria-hidden="true" />
            {translate(
              "Verified server-side before credit. Use your balance directly at checkout.",
              "क्रेडिट से पहले सर्वर पर सत्यापित। चेकआउट पर सीधे उपयोग करें।",
            )}
          </p>
        </article>

        <form className="walletTopUpCard panel form" noValidate onSubmit={handleAddMoney}>
          <h3>{translate("Add money to wallet", "वॉलेट में पैसे जोड़ें")}</h3>
          {!onlineActive && (
            <p className="walletBanner walletBanner--error" role="status">
              {translate(
                "Online payments are currently disabled in store settings.",
                "ऑनलाइन भुगतान अभी स्टोर सेटिंग में बंद हैं।",
              )}
            </p>
          )}
          <div className="walletQuickPills" role="group" aria-label={translate("Quick amounts", "त्वरित राशि")}>
            {QUICK_AMOUNTS.map((amt) => (
              <button
                key={amt}
                type="button"
                className={Number(amountInput) === amt ? "selected" : ""}
                onClick={() => setAmountInput(String(amt))}
                disabled={busyAdd}
              >
                +{currency(amt)}
              </button>
            ))}
          </div>
          <label className="walletAmountField field">
            <span>{translate("Amount (INR)", "राशि (₹)")}</span>
            <div className="walletAmountInputWrap">
              <span aria-hidden="true">₹</span>
              <input
                type="number"
                min={1}
                max={100000}
                step="1"
                inputMode="numeric"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder="500"
                disabled={busyAdd}
                required
              />
            </div>
          </label>
          <button
            type="submit"
            className="primary walletAddBtn btn"
            disabled={busyAdd || !onlineActive}
          >
            <Plus size={18} aria-hidden="true" />
            {busyAdd
              ? translate("Processing payment…", "भुगतान प्रक्रिया जारी है…")
              : translate("Add money securely", "सुरक्षित रूप से पैसे जोड़ें")}
          </button>
        </form>
      </div>

      <section className="walletHistory panel" aria-labelledby="wallet-history-title">
        <div className="walletHistory__head">
          <div>
            <h3 id="wallet-history-title">{translate("Transaction history", "लेन-देन का इतिहास")}</h3>
            <p>
              {total}{" "}
              {translate(total === 1 ? "transaction" : "transactions", "लेन-देन")}
            </p>
          </div>
          <div className="walletFilters">
            <div className="walletTabs seg" role="group" aria-label={translate("Filter by flow", "प्रकार चुनें")}>
              {([
                ["", translate("All", "सभी")],
                ["credit", translate("Credits", "जमा")],
                ["debit", translate("Debits", "खर्च")],
              ] as const).map(([val, label]) => (
                <button
                  key={val || "all"}
                  type="button"
                  aria-pressed={direction === val}
                  onClick={() => {
                    setDirection(val);
                    setPage(1);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            <select
              aria-label={translate("Transaction type", "लेन-देन श्रेणी")}
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value as typeof typeFilter);
                setPage(1);
              }}
            >
              <option value="">{translate("All types", "सभी श्रेणियाँ")}</option>
              <option value="topup">{translate("Top-ups", "वॉलेट टॉप-अप")}</option>
              <option value="payment">{translate("Order payments", "ऑर्डर भुगतान")}</option>
              <option value="refund">{translate("Refunds", "रिफ़ंड")}</option>
            </select>

            <select
              aria-label={translate("Sort order", "क्रम")}
              value={sort}
              onChange={(e) => {
                setSort(e.target.value as "desc" | "asc");
                setPage(1);
              }}
            >
              <option value="desc">{translate("Newest first", "नए पहले")}</option>
              <option value="asc">{translate("Oldest first", "पुराने पहले")}</option>
            </select>

            <label className="walletSearch">
              <Search size={17} aria-hidden="true" />
              <input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                aria-label={translate("Search transactions", "लेन-देन खोजें")}
                placeholder={translate("Search ID, order or note", "आईडी, ऑर्डर या नोट खोजें")}
              />
              {searchInput && (
                <button
                  type="button"
                  className="walletSearchClear"
                  aria-label={translate("Clear search", "खोज साफ़ करें")}
                  onClick={() => setSearchInput("")}
                >
                  <X size={15} aria-hidden="true" />
                </button>
              )}
            </label>
          </div>
        </div>

        {loadError ? (
          <div className="walletEmpty" role="alert">
            <p>{loadError}</p>
            <button type="button" className="primary btn" onClick={() => setRefreshTick((t) => t + 1)}>
              {translate("Try again", "फिर कोशिश करें")}
            </button>
          </div>
        ) : loading ? (
          <div className="walletEmpty" role="status">
            <p>{translate("Loading wallet history…", "वॉलेट इतिहास लोड हो रहा है…")}</p>
          </div>
        ) : rows.length === 0 ? (
          <div className="walletEmpty">
            <Wallet size={34} aria-hidden="true" />
            <h4>
              {hasFilters
                ? translate("No matching transactions", "कोई मेल खाता लेन-देन नहीं")
                : translate("No wallet activity yet", "अभी कोई वॉलेट लेन-देन नहीं है")}
            </h4>
            <p>
              {hasFilters
                ? translate("Try clearing your filters or searching another term.", "फ़िल्टर हटाकर या दूसरा शब्द खोजकर देखें।")
                : translate("Top up your wallet above or earn rewards from referrals and refunds.", "ऊपर से पैसे जोड़ें या रेफ़रल व रिफ़ंड से इनाम पाएँ।")}
            </p>
            {hasFilters && (
              <button
                type="button"
                className="walletGhostBtn btn line"
                onClick={() => {
                  setDirection("");
                  setTypeFilter("");
                  setSearchInput("");
                  setSearchQuery("");
                  setPage(1);
                }}
              >
                {translate("Clear filters", "फ़िल्टर हटाएँ")}
              </button>
            )}
          </div>
        ) : (
          <>
            <ul className="walletTxList">
              {rows.map((tx) => {
                const isDebit = tx.direction === "debit";
                return (
                  <li className="walletTxRow" key={tx._id || tx.transactionId}>
                    <span
                      className={`walletTxRow__icon ${isDebit ? "is-debit" : "is-credit"}`}
                      aria-hidden="true"
                    >
                      {isDebit ? <ArrowUpRight size={18} /> : <ArrowDownLeft size={18} />}
                    </span>
                    <div className="walletTxRow__body">
                      <div className="walletTxRow__title">
                        <b>{tx.title}</b>
                        <span className={`walletStatus walletStatus--${tx.status}`}>
                          {tx.statusLabel || tx.status}
                        </span>
                      </div>
                      <p className="walletTxRow__meta">
                        <span>{tx.transactionIdLabel || `#${tx.transactionId}`}</span>
                        {tx.referenceNumber ? <span>· {tx.referenceNumber}</span> : null}
                        {tx.dateTimeLabel ? <span>· {tx.dateTimeLabel}</span> : null}
                      </p>
                      {tx.remarks ? <p className="walletTxRow__remarks">{tx.remarks}</p> : null}
                    </div>
                    <strong className={`walletTxRow__amount ${isDebit ? "is-debit" : "is-credit"}`}>
                      {tx.signedAmountLabel || `${isDebit ? "-" : "+"}${currency(tx.amount)}`}
                    </strong>
                  </li>
                );
              })}
            </ul>

            {pages > 1 && (
              <div className="walletPager">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft size={16} aria-hidden="true" />
                  {translate("Previous", "पिछला")}
                </button>
                <span>
                  {translate("Page", "पृष्ठ")} {page} {translate("of", "/")} {pages}
                </span>
                <button
                  type="button"
                  disabled={page >= pages}
                  onClick={() => setPage((p) => Math.min(pages, p + 1))}
                >
                  {translate("Next", "अगला")}
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
              </div>
            )}
          </>
        )}
      </section>
      {feedback ? (
        <AccountFeedback
          title={feedback.title}
          message={feedback.message}
          success={feedback.success}
          onClose={() => setFeedback(null)}
        />
      ) : null}
    </section>
  );
}
