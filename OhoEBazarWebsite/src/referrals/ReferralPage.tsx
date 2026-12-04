import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Gift,
  HeartHandshake,
  Share2,
  ShieldCheck,
  Users,
  Wallet,
  X,
} from "lucide-react";
import SignIn from "../shop/SignIn";
import { currency } from "../shop/api";
import {
  referralApi,
  type ReferralSettings,
  type ReferralDashboard,
  type ReferralHistory,
} from "./api";
import "./referrals.css";

const SESSION_KEY = "oho.shop.session";
const date = (value?: string) =>
  value
    ? new Date(value).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "";
const label = (value: string) => value.replace(/[_-]/g, " ");

function ProgramRules({ settings }: { settings: ReferralSettings }) {
  return (
    <section className="refRules" aria-labelledby="ref-how">
      <div className="refSectionHeading">
        <span className="refEyebrow">
          A little introduction goes a long way
        </span>
        <h2 id="ref-how">How it works</h2>
      </div>
      <div className="refSteps">
        <article>
          <Users aria-hidden="true" />
          <h3>Invite someone new</h3>
          <p>
            Share your personal link with a friend who is creating their first
            OHO account. They verify their phone and register using your
            invitation.
          </p>
        </article>
        <article>
          <HeartHandshake aria-hidden="true" />
          <h3>They shop with OHO</h3>
          <p>
            Their first eligible order must be paid and delivered
            {settings.minOrderAmount > 0
              ? " with a product subtotal of at least " +
                currency(settings.minOrderAmount)
              : ""}
            . Delivery charges and tax are excluded from the qualifying
            subtotal. Test orders are excluded.
          </p>
        </article>
        <article>
          <ShieldCheck aria-hidden="true" />
          <h3>Rewards are reviewed</h3>
          <p>
            After delivery
            {settings.holdDays > 0
              ? " and a " + settings.holdDays + "-day hold"
              : ""}
            , our team reviews the referral. Approved rewards are credited to
            the OHO wallet.
          </p>
        </article>
      </div>
      <div className="refFinePrint">
        <p>
          Eligible new accounts can apply an invitation within{" "}
          {settings.attributionWindowDays} days of account creation and before
          their first purchase. The first eligible paid and delivered order must
          qualify within {settings.expiryDays} days after the invitation is
          applied. After qualification, the review window ends{" "}
          {settings.expiryDays} days after the {settings.holdDays}-day hold
          finishes. Phone verification is required to qualify. Self-referrals,
          repeat accounts and cancelled or refunded orders are ineligible.
        </p>
        <p>
          Rewards follow the programme rules recorded with the invitation.
          Wallet balance and credited rewards are shown separately from pending
          rewards.
        </p>
      </div>
      {settings.terms?.trim() && (
        <section className="refProgrammeTerms" aria-labelledby="ref-terms">
          <h3 id="ref-terms">Programme terms</h3>
          <p>{settings.terms}</p>
        </section>
      )}
    </section>
  );
}

export default function ReferralPage() {
  const invitation = /^\/refer\/([^/]+)\/?$/.exec(location.pathname)?.[1] || "";
  const incomingCode = invitation.trim().toUpperCase();
  const [token, setToken] = useState(
    () => sessionStorage.getItem(SESSION_KEY) || "",
  );
  const [settings, setSettings] = useState<ReferralSettings | null>(null);
  const [dashboard, setDashboard] = useState<ReferralDashboard | null>(null);
  const [history, setHistory] = useState<ReferralHistory[]>([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [valid, setValid] = useState<boolean | null>(
    incomingCode ? null : true,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [showLogin, setShowLogin] = useState(false);
  const [retry, setRetry] = useState(0);
  const [applyCode, setApplyCode] = useState(incomingCode);
  const authDialog = useRef<HTMLDialogElement>(null);
  const shareUrl =
    dashboard?.shareUrl ||
    (dashboard?.code
      ? new URL("/refer/" + encodeURIComponent(dashboard.code), location.origin)
          .href
      : "");

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    void (async () => {
      try {
        const response = await referralApi.settings(controller.signal);
        if (!response.data[0])
          throw Error("Programme information is currently unavailable.");
        if (!controller.signal.aborted) setSettings(response.data[0]);
        if (incomingCode) {
          const checked = await referralApi.validate(
            incomingCode,
            controller.signal,
          );
          if (!controller.signal.aborted)
            setValid(checked.data[0]?.valid === true);
        }
        if (token) {
          const [account, events] = await Promise.all([
            referralApi.dashboard(token, controller.signal),
            referralApi.history(token, page, controller.signal),
          ]);
          if (!account.data[0])
            throw Error("Your referral account could not be loaded.");
          if (!controller.signal.aborted) {
            setDashboard(account.data[0]);
            setSettings(account.data[0].settings);
            setHistory(events.data);
            setPages(events.pagination?.pages || 1);
          }
        }
      } catch (failure) {
        if (!controller.signal.aborted) setError((failure as Error).message);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [token, incomingCode, page, retry]);

  useEffect(() => {
    const expired = () => {
      sessionStorage.removeItem(SESSION_KEY);
      setToken("");
      setDashboard(null);
      setHistory([]);
      setPage(1);
      setActionError("Your session ended. Please sign in again.");
    };
    window.addEventListener("shop-session-expired", expired);
    return () => window.removeEventListener("shop-session-expired", expired);
  }, []);
  useEffect(() => {
    if (!showLogin || !authDialog.current) return;
    const element = authDialog.current;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    element.showModal();
    return () => {
      element.close();
      document.body.style.overflow = overflow;
      previous?.focus({ preventScroll: true });
    };
  }, [showLogin]);

  async function run(operation: () => Promise<void>) {
    setBusy(true);
    setActionError("");
    setNotice("");
    try {
      await operation();
    } catch (failure) {
      setActionError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function copyLink() {
    if (!navigator.clipboard)
      throw Error("Please select and copy your invitation link.");
    await navigator.clipboard.writeText(shareUrl);
    setNotice("Invitation link copied.");
  }
  const enabled = !!settings?.enabled;
  const shareText =
    "Join me on OHO E-Bazar. Create your account using my invitation " +
    (dashboard?.code || "") +
    ". " +
    shareUrl;
  return (
    <div className="refPage">
      <a href="#ref-main" className="refSkip">
        Skip to referral programme
      </a>
      <header className="refHeader">
        <a href="/" aria-label="OHO E-Bazar home" className="refBrand">
          <img src="/oho-logo.png" alt="OHO E-Bazar" width="96" height="50" />
        </a>
        <nav aria-label="Shopping navigation">
          <a href="/shop">Shop</a>
          <a href="/all-india">All India</a>
          <a href="/refer-and-earn" aria-current="page">
            Refer &amp; Earn
          </a>
        </nav>
        {token ? (
          <a href="/account" className="refAccount">
            My account <ArrowRight size={16} />
          </a>
        ) : (
          <button
            className="refAccount"
            onClick={() => {
              setActionError("");
              setShowLogin(true);
            }}
          >
            Login <ArrowRight size={16} />
          </button>
        )}
      </header>
      <main id="ref-main">
        <section className="refHero">
          <div>
            <span className="refEyebrow">
              <Gift size={17} aria-hidden="true" /> Good things are better
              shared
            </span>
            <h1>
              Bring your people.
              <br />
              <em>Share the good finds.</em>
            </h1>
            <p>
              Invite a friend to OHO E-Bazar and keep track of your invitations,
              qualifying purchases and wallet rewards in one place.
            </p>
            {incomingCode && (
              <div className="refInvitation" role="status">
                {valid === null ? (
                  "Checking your invitation…"
                ) : valid ? (
                  <>
                    <CheckCircle2 size={18} />
                    <span>
                      You have an invitation with code{" "}
                      <strong>{incomingCode}</strong>.
                    </span>
                  </>
                ) : (
                  "This invitation code is invalid or unavailable. You can still join OHO E-Bazar."
                )}
              </div>
            )}
            {settings && !enabled && (
              <div className="refPaused" role="status">
                <span /> Programme currently paused. Your past referrals and
                rewards remain available below.
              </div>
            )}
            {!token && (
              <button
                className="refPrimary"
                onClick={() => {
                  setActionError("");
                  setShowLogin(true);
                }}
              >
                Login or create account <ArrowRight size={18} />
              </button>
            )}
          </div>
          <aside className="refRewardCard" aria-label="Programme rewards">
            <Gift size={35} aria-hidden="true" />
            <span className="refEyebrow">A rewarding introduction</span>
            {settings ? (
              <>
                <div className="refRewardAmount">
                  {enabled
                    ? settings.referrerReward > 0
                      ? currency(settings.referrerReward)
                      : "Invite friends"
                    : "On pause"}
                </div>
                <p>
                  {enabled
                    ? settings.referrerReward > 0
                      ? "For you, after an eligible referral is approved."
                      : "Share your personal invitation with someone new to OHO."
                    : "New rewards are currently unavailable."}
                </p>
                {enabled && settings.inviteeReward > 0 && (
                  <div className="refFriendReward">
                    <HeartHandshake size={19} />
                    <span>
                      Your friend can earn {currency(settings.inviteeReward)}.
                    </span>
                  </div>
                )}
                <span className="refRewardTerms">
                  First paid and delivered order · Eligibility and review apply
                </span>
              </>
            ) : (
              <p>Loading programme details…</p>
            )}
          </aside>
        </section>
        {loading && (
          <p className="refLoading" role="status">
            Loading your referral programme…
          </p>
        )}
        {error && (
          <div className="refError" role="alert">
            <p>{error}</p>
            <button
              className="refSecondary"
              onClick={() => setRetry((value) => value + 1)}
            >
              Try again
            </button>
          </div>
        )}
        {token && dashboard && (
          <section className="refDashboard" aria-labelledby="ref-dashboard">
            <div className="refSectionHeading">
              <span className="refEyebrow">Your circle, your rewards</span>
              <h2 id="ref-dashboard">Your referral dashboard</h2>
            </div>
            <div className="refStats">
              <article>
                <Users aria-hidden="true" />
                <span>Friends invited</span>
                <strong>{dashboard.counts.invited}</strong>
              </article>
              <article>
                <HeartHandshake aria-hidden="true" />
                <span>Pending rewards</span>
                <strong>{currency(dashboard.rewards.pending)}</strong>
                <small>
                  {dashboard.counts.pending} referrals awaiting qualification or
                  review
                </small>
              </article>
              <article>
                <CheckCircle2 aria-hidden="true" />
                <span>Credited earnings</span>
                <strong>{currency(dashboard.rewards.earned)}</strong>
                <small>{dashboard.counts.credited} referrals credited</small>
              </article>
              <article>
                <Wallet aria-hidden="true" />
                <span>Wallet balance</span>
                <strong>{currency(dashboard.walletBalance)}</strong>
                <small>Your current OHO wallet balance</small>
              </article>
            </div>
            <div className="refDashboardColumns">
              <section className="refShareCard" aria-labelledby="ref-invite">
                <h3 id="ref-invite">Your personal invitation</h3>
                <p>
                  Share this code or link with someone joining OHO for the first
                  time.
                </p>
                <div className="refCode">
                  <span>Referral code</span>
                  <strong>{dashboard.code}</strong>
                </div>
                <label className="refLinkLabel">
                  Your invitation link
                  <input
                    value={shareUrl}
                    readOnly
                    onFocus={(event) => event.currentTarget.select()}
                  />
                </label>
                <div className="refShareActions">
                  <button
                    className="refPrimary"
                    disabled={busy || !shareUrl}
                    onClick={() => void run(copyLink)}
                  >
                    <Copy size={17} />
                    Copy link
                  </button>
                  <button
                    className="refSecondary"
                    disabled={busy || !shareUrl}
                    onClick={() =>
                      void run(async () => {
                        if (navigator.share) {
                          try {
                            await navigator.share({
                              title: "Join OHO E-Bazar",
                              text: "Use my invitation " + dashboard.code,
                              url: shareUrl,
                            });
                          } catch (failure) {
                            if ((failure as Error).name !== "AbortError")
                              throw failure;
                          }
                        } else await copyLink();
                      })
                    }
                  >
                    <Share2 size={17} />
                    Share
                  </button>
                  <a
                    className="refWhatsApp"
                    href={
                      "https://wa.me/?text=" + encodeURIComponent(shareText)
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    WhatsApp <ArrowRight size={16} />
                  </a>
                </div>
                {!enabled && (
                  <p className="refMuted">
                    You can copy your invitation while the programme is paused.
                    New rewards depend on the programme rules when referrals are
                    accepted.
                  </p>
                )}
              </section>
              <section
                className="refApplyCard"
                aria-labelledby="ref-code-heading"
              >
                <h3 id="ref-code-heading">Received an invitation?</h3>
                {dashboard.appliedReferral ? (
                  <>
                    <div className="refApplied">
                      <CheckCircle2 size={22} />
                      <div>
                        <strong>{dashboard.appliedReferral.code}</strong>
                        <span className="refStatus">
                          {label(dashboard.appliedReferral.status)}
                        </span>
                      </div>
                    </div>
                    <dl className="refAppliedRewards">
                      <div>
                        <dt>Your reward</dt>
                        <dd>
                          {currency(dashboard.appliedReferral.inviteeReward)}
                        </dd>
                      </div>
                      <div>
                        <dt>Inviter reward</dt>
                        <dd>
                          {currency(dashboard.appliedReferral.referrerReward)}
                        </dd>
                      </div>
                    </dl>
                    <p className="refMuted">
                      These amounts were recorded with your invitation and
                      remain subject to its eligibility rules.
                    </p>
                    {dashboard.appliedReferral.rules && (
                      <p className="refMuted">
                        Invitation rules require a paid and delivered first
                        order with a product subtotal of at least{" "}
                        {currency(
                          dashboard.appliedReferral.rules.minOrderAmount,
                        )}{" "}
                        within {dashboard.appliedReferral.rules.expiryDays}{" "}
                        days. The delivery hold is{" "}
                        {dashboard.appliedReferral.rules.holdDays} days,
                        followed by a{" "}
                        {dashboard.appliedReferral.rules.expiryDays}-day review
                        window.
                      </p>
                    )}
                    {dashboard.appliedReferral.rules?.terms?.trim() && (
                      <div className="refSnapshotTerms">
                        <strong>Invitation terms</strong>
                        <p>{dashboard.appliedReferral.rules?.terms}</p>
                      </div>
                    )}
                    {dashboard.appliedReferral.reason && (
                      <p className="refMuted">
                        {label(dashboard.appliedReferral.reason)}
                      </p>
                    )}
                    {dashboard.appliedReferral.readyAt && (
                      <p className="refMuted">
                        Review available from{" "}
                        {date(dashboard.appliedReferral.readyAt)}.
                      </p>
                    )}
                  </>
                ) : dashboard.canApplyCode && enabled ? (
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      void run(async () => {
                        await referralApi.apply(
                          token,
                          applyCode.trim().toUpperCase(),
                        );
                        setNotice("Referral code applied.");
                        setRetry((value) => value + 1);
                      });
                    }}
                  >
                    <p>
                      Add the code you received before your first eligible
                      purchase.
                    </p>
                    <label>
                      Invitation code
                      <input
                        required
                        minLength={10}
                        maxLength={10}
                        pattern="[A-Za-z0-9]{10}"
                        autoComplete="off"
                        value={applyCode}
                        onChange={(event) =>
                          setApplyCode(event.target.value.toUpperCase())
                        }
                      />
                    </label>
                    <button className="refSecondary" disabled={busy}>
                      Apply code <ArrowRight size={16} />
                    </button>
                  </form>
                ) : (
                  <p className="refMuted">
                    {!enabled
                      ? "Referral code application is paused with the programme."
                      : "Codes are available to eligible new accounts before their first purchase. Your account is currently ineligible to add a code."}
                  </p>
                )}
              </section>
            </div>
            <section className="refHistory" aria-labelledby="ref-history">
              <div className="refHistoryHeading">
                <h3 id="ref-history">Referral activity</h3>
                <span>{dashboard.counts.invited} invitations</span>
              </div>
              {history.length === 0 ? (
                <div className="refEmpty">
                  <Users size={30} />
                  <h4>Your circle starts here</h4>
                  <p>
                    Share your invitation and your referral activity will appear
                    here.
                  </p>
                </div>
              ) : (
                <ul>
                  {history.map((item) => (
                    <li key={item._id}>
                      <div className="refHistoryPerson">
                        <span className="refPersonIcon">
                          <Users size={18} />
                        </span>
                        <div>
                          <strong>
                            {item.role === "invitee"
                              ? "Your invitation"
                              : item.invitee?.name || "Your invited friend"}
                          </strong>
                          {item.role === "referrer" && item.invitee?.phone && (
                            <span>{item.invitee.phone}</span>
                          )}
                          <small>
                            {date(item.createdAt)}
                            {item.orderNumber ? " · " + item.orderNumber : ""}
                          </small>
                        </div>
                      </div>
                      <div className="refHistoryReward">
                        <strong>
                          {currency(
                            item.status === "credited"
                              ? item.creditedAmount
                              : item.rewardAmount,
                          )}
                        </strong>
                        <span
                          className={
                            "refStatus refStatus-" +
                            item.status.replace(/[^a-z-]/gi, "")
                          }
                        >
                          {label(item.status)}
                        </span>
                        {item.readyAt && (
                          <small>Review from {date(item.readyAt)}</small>
                        )}
                        {item.expiresAt && (
                          <small>Expires {date(item.expiresAt)}</small>
                        )}
                        {item.reason && <small>{label(item.reason)}</small>}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {pages > 1 && (
                <nav
                  className="refPagination"
                  aria-label="Referral history pages"
                >
                  <button
                    disabled={loading || page <= 1}
                    onClick={() => setPage((value) => value - 1)}
                  >
                    Previous
                  </button>
                  <span>
                    Page {page} of {pages}
                  </span>
                  <button
                    disabled={loading || page >= pages}
                    onClick={() => setPage((value) => value + 1)}
                  >
                    Next
                  </button>
                </nav>
              )}
            </section>
          </section>
        )}
        {settings && <ProgramRules settings={settings} />}
        {actionError && !showLogin && (
          <p className="refToast refToastError" role="alert">
            {actionError}
            <button
              aria-label="Dismiss error"
              onClick={() => setActionError("")}
            >
              <X size={17} />
            </button>
          </p>
        )}
        {notice && (
          <p className="refToast" role="status">
            <Check size={17} />
            {notice}
            <button
              aria-label="Dismiss confirmation"
              onClick={() => setNotice("")}
            >
              <X size={17} />
            </button>
          </p>
        )}
      </main>
      <footer className="refFooter">
        <a href="/" className="refBrand">
          <img src="/oho-logo.png" alt="OHO E-Bazar" width="96" height="50" />
        </a>
        <nav aria-label="Footer navigation">
          <a href="/shop">Shop</a>
          <a href="/all-india">All India Products</a>
          <a href="/refer-and-earn">Refer &amp; Earn</a>
          <a href="/account">My account</a>
        </nav>
        <span>© {new Date().getFullYear()} OHO E-Bazar</span>
      </footer>
      <dialog
        ref={authDialog}
        className="refAuthDialog"
        aria-label="Sign in to your OHO account"
        onCancel={() => setShowLogin(false)}
      >
        <button
          className="refDialogClose"
          aria-label="Close sign in"
          onClick={() => setShowLogin(false)}
        >
          <X size={20} />
        </button>
        <p className="refEyebrow">Your OHO account</p>
        {showLogin && (
          <SignIn
            busy={busy}
            run={run}
            onToken={async (session) => {
              sessionStorage.setItem(SESSION_KEY, session);
              setToken(session);
              setPage(1);
              setShowLogin(false);
              setNotice("You are signed in.");
            }}
          />
        )}
        {actionError && (
          <p className="refError" role="alert">
            {actionError}
          </p>
        )}
      </dialog>
    </div>
  );
}
