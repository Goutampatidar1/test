import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import Swal from "sweetalert2";
import {
  actOnReferral,
  getReferral,
  listReferrals,
} from "../../api/adminReferrals.js";
import { AdminSearchField } from "../../components/AdminSearchField.jsx";
import { ListPagination } from "../../components/ListPagination.jsx";
import { logout } from "../../store/authSlice.js";

const STATUSES = [
  "pending",
  "holding",
  "ready",
  "credited",
  "rejected",
  "expired",
  "needs_review",
  "reversed",
];
const money = (value) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(
    Number(value) || 0,
  );
const words = (value) => String(value || "—").replace(/_/g, " ");
const date = (value) => (value ? new Date(value).toLocaleString("en-IN") : "—");

export function ReferralDashboard() {
  const { referralId } = useParams();
  const token = useSelector((state) => state.auth.adminToken);
  const dispatch = useDispatch();
  const [rows, setRows] = useState([]);
  const [summary, setSummary] = useState({});
  const [pagination, setPagination] = useState({ pages: 1, total: 0 });
  const [referral, setReferral] = useState(null);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [status, setStatus] = useState("");
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    const request = referralId
      ? getReferral(token, referralId)
      : listReferrals(token, { page, search: debouncedSearch, status });
    request
      .then((result) => {
        if (!active) return;
        if (referralId) setReferral(result.referral);
        else {
          setRows(result.referrals || []);
          setSummary(result.summary || {});
          setPagination(result.pagination || { pages: 1, total: 0 });
        }
      })
      .catch((failure) => {
        if (!active) return;
        if (failure.status === 401) dispatch(logout());
        setError(failure.message || "Could not load referrals.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, dispatch, referralId, page, debouncedSearch, status, revision]);

  async function action(kind) {
    const reward =
      Number(referral.rules?.referrerReward || 0) +
      Number(referral.rules?.inviteeReward || 0);
    const approval = kind === "approve";
    const rejection = kind === "reject";
    const response = await Swal.fire({
      icon: approval ? "warning" : "question",
      title: approval
        ? `Credit ${money(reward)} to wallets?`
        : rejection
          ? "Reject this referral?"
          : "Recheck referral eligibility?",
      text: approval
        ? `${money(referral.rules?.referrerReward)} will be credited to ${referral.referrer?.name || "the referrer"} and ${money(referral.rules?.inviteeReward)} to ${referral.invitee?.name || "the new customer"} after server eligibility checks.`
        : rejection
          ? "Enter a reason. The action and administrator will be recorded in the referral audit history."
          : referral.status === "credited"
            ? `The server will recheck the qualifying order. If eligibility was invalidated, recorded wallet credits totalling ${money(reward)} may be reversed. Insufficient wallet balance requires administrator review.`
            : "The server will recheck the qualifying order, payment, delivery, hold period and refund state.",
      input: rejection ? "textarea" : undefined,
      inputLabel: rejection ? "Rejection reason" : undefined,
      inputAttributes: { maxlength: "1000" },
      inputValidator: rejection
        ? (value) => (!value?.trim() ? "Enter a rejection reason." : undefined)
        : undefined,
      showCancelButton: true,
      confirmButtonText: approval
        ? "Approve wallet credit"
        : rejection
          ? "Reject referral"
          : "Recheck eligibility",
    });
    if (!response.isConfirmed) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const result = await actOnReferral(
        token,
        referralId,
        kind,
        typeof response.value === "string" ? response.value.trim() : undefined,
      );
      setReferral(result.referral);
      setNotice(
        approval
          ? "Referral approval completed. Review wallet reward entries below."
          : rejection
            ? "Referral rejected."
            : "Referral eligibility checked.",
      );
    } catch (failure) {
      if (failure.status === 401) dispatch(logout());
      setError(
        failure.message ||
          "The server could not complete this referral action. Refresh and review its current state before retrying.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="user-page">
      <div className="page-card">
        <div className="page-card__head payment-head">
          <div>
            <h2 className="page-card__title">
              {referralId ? "Referral details" : "Refer & Earn"}
            </h2>
            <p className="text-muted small mt-2 mb-0">
              Track invitations, eligibility and customer wallet rewards.
            </p>
          </div>
          <div className="d-flex flex-wrap gap-2">
            {referralId && (
              <Link className="btn btn--ghost" to="/admin/referrals">
                Back to referrals
              </Link>
            )}
            <Link className="btn btn--ghost" to="/admin/referrals/settings">
              Referral settings
            </Link>
          </div>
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
        {loading ? (
          <p className="table-placeholder" role="status">
            Loading referrals…
          </p>
        ) : referralId ? (
          referral && (
            <ReferralDetail
              referral={referral}
              saving={saving}
              onAction={action}
            />
          )
        ) : (
          <>
            <div className="row g-3 px-3 pb-3">
              {[
                ["Invited", summary.invited || 0],
                ["Pending", summary.pending || 0],
                ["Credited", summary.credited || 0],
                ["Rejected", summary.rejected || 0],
                ["Needs review", summary.needsReview || 0],
                ["Reward liability", money(summary.pendingRewardLiability)],
                ["Wallet credits", money(summary.totalCredited)],
              ].map(([title, value]) => (
                <div className="col-6 col-md-4 col-xl-3" key={title}>
                  <div className="border rounded-3 p-3 h-100">
                    <span className="text-muted small">{title}</span>
                    <strong className="d-block fs-5 mt-1">{value}</strong>
                  </div>
                </div>
              ))}
            </div>
            <div className="user-list-filters d-flex flex-wrap gap-3">
              <AdminSearchField
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search name, phone or referral code"
                aria-label="Search referrals"
              />
              <label className="d-flex align-items-center gap-2">
                Status
                <select
                  className="user-list-status-select"
                  value={status}
                  onChange={(event) => {
                    setStatus(event.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">All statuses</option>
                  {STATUSES.map((value) => (
                    <option key={value} value={value}>
                      {words(value)}
                    </option>
                  ))}
                </select>
              </label>
              <button
                className="btn btn--ghost"
                type="button"
                onClick={() => setRevision((value) => value + 1)}
              >
                Refresh
              </button>
            </div>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Referrer</th>
                    <th>New customer</th>
                    <th>Code</th>
                    <th>Status</th>
                    <th>Recorded rewards</th>
                    <th>Created</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.length ? (
                    rows.map((row) => (
                      <tr key={row._id}>
                        <td>
                          {row.referrer?.name || "—"}
                          <div className="small text-muted">
                            {row.referrer?.phone}
                          </div>
                        </td>
                        <td>
                          {row.invitee?.name || "—"}
                          <div className="small text-muted">
                            {row.invitee?.phone}
                          </div>
                        </td>
                        <td>{row.code}</td>
                        <td className="text-capitalize">{words(row.status)}</td>
                        <td>
                          {money(
                            Number(row.rules?.referrerReward || 0) +
                              Number(row.rules?.inviteeReward || 0),
                          )}
                        </td>
                        <td>{date(row.createdAt)}</td>
                        <td>
                          <Link
                            className="btn btn--ghost btn--sm"
                            to={`/admin/referrals/${row._id}`}
                          >
                            View referral
                          </Link>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={7}>
                        <p className="table-placeholder">No referrals found.</p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <ListPagination
              page={page}
              pages={pagination.pages}
              total={pagination.total}
              onPageChange={setPage}
            />
          </>
        )}
      </div>
    </div>
  );
}

function ReferralDetail({ referral, saving, onAction }) {
  const rules = referral.rules || {};
  return (
    <div className="p-3 p-lg-4">
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-3">
        <div>
          <strong className="fs-5">{referral.code}</strong>
          <span className="badge text-bg-light text-capitalize ms-2">
            {words(referral.status)}
          </span>
        </div>
        <div className="d-flex flex-wrap gap-2">
          {referral.canApprove && (
            <button
              className="btn btn--primary"
              disabled={saving}
              onClick={() => onAction("approve")}
            >
              Approve reward
            </button>
          )}
          {referral.canReject && (
            <button
              className="btn btn--ghost"
              disabled={saving}
              onClick={() => onAction("reject")}
            >
              Reject
            </button>
          )}
          {referral.canReconcile !== false && (
            <button
              className="btn btn--ghost"
              disabled={saving}
              onClick={() => onAction("reconcile")}
            >
              Recheck eligibility
            </button>
          )}
        </div>
      </div>
      {referral.reason && (
        <div className="alert alert-info" role="status">
          {referral.reason}
        </div>
      )}
      <div className="row g-4 mb-4">
        {[
          ["Referrer", referral.referrer],
          ["New customer", referral.invitee],
        ].map(([title, person]) => (
          <section className="col-md-6" key={title}>
            <h3 className="h6">{title}</h3>
            <p className="mb-1">{person?.name || "—"}</p>
            <p className="mb-0 text-muted">{person?.phone || "—"}</p>
          </section>
        ))}
      </div>
      <section className="border rounded-3 p-3 mb-4">
        <h3 className="h6">Qualifying order</h3>
        {referral.order ? (
          <>
            <p className="mb-1">
              {referral.order.orderNumber || referral.order.id} ·{" "}
              {money(referral.order.amount)}
            </p>
            <p className="small text-muted mb-0">
              {referral.order.source === "AllIndiaOrder"
                ? "All India website order"
                : "Ecommerce order"}{" "}
              · Qualified {date(referral.order.qualifiedAt)}
            </p>
          </>
        ) : (
          <p className="text-muted mb-0">
            A qualifying paid and delivered order has not been recorded.
          </p>
        )}
        <div className="d-flex flex-wrap gap-4 small mt-3">
          <span>Reward ready {date(referral.readyAt)}</span>
          <span>Referral expires {date(referral.expiresAt)}</span>
        </div>
      </section>
      <section className="mb-4">
        <h3 className="h6">Recorded referral rules</h3>
        <div className="row g-3 mt-0">
          {[
            ["Referrer reward", money(rules.referrerReward)],
            ["New customer reward", money(rules.inviteeReward)],
            ["Minimum order", money(rules.minOrderAmount)],
            ["Hold period", `${rules.holdDays || 0} days`],
            ["Attribution window", `${rules.attributionWindowDays || 0} days`],
            ["Referral expiry", `${rules.expiryDays || 0} days`],
          ].map(([title, value]) => (
            <div className="col-6 col-lg-4" key={title}>
              <span className="small text-muted">{title}</span>
              <strong className="d-block">{value}</strong>
            </div>
          ))}
        </div>
        {rules.terms && (
          <p
            className="small text-muted mt-3"
            style={{ whiteSpace: "pre-wrap" }}
          >
            {rules.terms}
          </p>
        )}
      </section>
      <section className="mb-4">
        <h3 className="h6">Wallet rewards</h3>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Customer</th>
                <th>Amount</th>
                <th>Status</th>
                <th>Credited</th>
              </tr>
            </thead>
            <tbody>
              {referral.ledgers?.length ? (
                referral.ledgers.map((entry, index) => (
                  <tr key={entry._id || index}>
                    <td className="text-capitalize">{words(entry.role)}</td>
                    <td>{money(entry.amount)}</td>
                    <td className="text-capitalize">{words(entry.status)}</td>
                    <td>{date(entry.creditedAt)}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={4}>Wallet rewards have not been credited.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
      <section>
        <h3 className="h6">Audit history</h3>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Action</th>
                <th>Administrator</th>
                <th>Reason</th>
                <th>Time</th>
              </tr>
            </thead>
            <tbody>
              {referral.audit?.length ? (
                referral.audit.map((entry, index) => (
                  <tr key={index}>
                    <td className="text-capitalize">{words(entry.action)}</td>
                    <td>
                      {typeof entry.admin === "object"
                        ? entry.admin?.name || entry.admin?._id || "System"
                        : entry.admin || "System"}
                    </td>
                    <td>{entry.reason || "—"}</td>
                    <td>{date(entry.at)}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={4}>No audit events recorded.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
