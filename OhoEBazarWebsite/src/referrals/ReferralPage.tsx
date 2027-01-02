import { useEffect, useState } from "react";
import SiteHeader from "../shop/SiteHeader";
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
import { currency } from "../shop/api";
import {
  referralApi,
  type ReferralSettings,
  type ReferralDashboard,
  type ReferralHistory,
} from "./api";
import "./referrals.css";
import { useStoreI18n } from "../i18n/LanguageProvider";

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
  const { translate } = useStoreI18n();
  return (
    <section className="refRules" aria-labelledby="ref-how">
      <div className="refSectionHeading">
        <span className="refEyebrow">
          {translate("A little introduction goes a long way", "एक छोटा परिचय, बड़े फायदे")}
        </span>
        <h2 id="ref-how">{translate("How it works", "यह कैसे काम करता है")}</h2>
      </div>
      <div className="refSteps steps">
        <article>
          <Users aria-hidden="true" />
          <h3>{translate("Invite someone new", "नए दोस्त को आमंत्रित करें")}</h3>
          <p>
            Share your personal link with a friend who is creating their first
            OHO account. They verify their phone and register using your
            invitation.
          </p>
        </article>
        <article>
          <HeartHandshake aria-hidden="true" />
          <h3>{translate("They shop with OHO", "वे OHO से खरीदारी करें")}</h3>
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
          <h3>{translate("Rewards are reviewed", "इनाम की समीक्षा होती है")}</h3>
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

export default function ReferralPage({ embedded = false }: { embedded?: boolean } = {}) {
  const { translate, lang } = useStoreI18n();
  const Content = embedded ? "div" : "main";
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
  const [retry, setRetry] = useState(0);
  const [applyCode, setApplyCode] = useState(incomingCode);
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
    <div className={"refPage" + (embedded ? " refPage--embedded" : "")} lang={lang}>
      <a href="#ref-main" className="refSkip">
        {translate("Skip to referral programme", "रेफ़रल कार्यक्रम पर जाएँ")}
      </a>
      {!embedded && <SiteHeader
        onAccount={token ? undefined : () => {
          setActionError("");
          window.location.assign("/account");
        }}
      />}
      <Content id="ref-main">
        <section className="refHero refer big">
          <div>
            <span className="refEyebrow">
              <Gift size={17} aria-hidden="true" /> {translate("Good things are better shared", "अच्छी चीज़ें बाँटने से और अच्छी लगती हैं")}
            </span>
            <h1>
              {enabled && settings && settings.inviteeReward > 0 && settings.referrerReward > 0
                ? translate(`Give ${currency(settings.inviteeReward)}, get ${currency(settings.referrerReward)}`, `${currency(settings.inviteeReward)} दें, ${currency(settings.referrerReward)} पाएँ`)
                : translate("Refer & earn", "रेफ़र करें और कमाएँ")}
            </h1>
            <p>
              {translate("Invite a friend to OHO E-Bazar and track your invitations, qualifying purchases and approved wallet rewards in one place.", "OHO E-Bazar पर दोस्त को बुलाएँ और अपने आमंत्रण, पात्र खरीदारी और स्वीकृत वॉलेट इनाम एक जगह देखें।")}
            </p>
            {token && dashboard?.code && <div className="code refHeroCode">
              <b>{dashboard.code}</b>
              <button className="btn" disabled={busy} onClick={() => void run(async () => {
                if (!navigator.clipboard) throw Error(translate("Please select and copy your referral code.", "कृपया अपना रेफ़रल कोड चुनकर कॉपी करें।"));
                await navigator.clipboard.writeText(dashboard.code);
                setNotice(translate("Referral code copied.", "रेफ़रल कोड कॉपी हो गया।"));
              })}><Copy size={18} aria-hidden="true" />{translate("Copy code", "कोड कॉपी करें")}</button>
            </div>}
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
                className="refPrimary btn"
                onClick={() => {
                  setActionError("");
                  window.location.assign("/account");
                }}
              >
                {translate("Login or create account", "लॉगिन करें या खाता बनाएँ")} <ArrowRight size={18} />
              </button>
            )}
          </div>
          <span className="duo2 refHeroArt"><img src="/images/cart.webp" alt="" width="420" height="420" /></span>
        </section>
          <aside className="refRewardCard panel" aria-label="Programme rewards">
            <Gift size={35} aria-hidden="true" />
            <span className="refEyebrow">{translate("A rewarding introduction", "एक फ़ायदेमंद परिचय")}</span>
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
        {loading && (
          <p className="refLoading" role="status">
            {translate("Loading your referral programme…", "आपका रेफ़रल कार्यक्रम लोड हो रहा है…")}
          </p>
        )}
        {error && (
          <div className="refError" role="alert">
            <p>{error}</p>
            <button
              className="refSecondary"
              onClick={() => setRetry((value) => value + 1)}
            >
              {translate("Try again", "फिर कोशिश करें")}
            </button>
          </div>
        )}
        {token && dashboard && (
          <section className="refDashboard" aria-labelledby="ref-dashboard">
            <div className="refSectionHeading">
              <span className="refEyebrow">Your circle, your rewards</span>
              <h2 id="ref-dashboard">{translate("Your referral dashboard", "आपका रेफ़रल डैशबोर्ड")}</h2>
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
                <a
                  href="/wallet"
                  style={{
                    display: "inline-block",
                    marginTop: "6px",
                    fontSize: "0.82rem",
                    fontWeight: 600,
                    color: "#9c4814",
                    textDecoration: "underline",
                  }}
                >
                  Manage wallet &amp; history →
                </a>
              </article>
            </div>
            <div className="refDashboardColumns">
              <section className="refShareCard" aria-labelledby="ref-invite">
                <h3 id="ref-invite">{translate("Your personal invitation", "आपका व्यक्तिगत आमंत्रण")}</h3>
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
                    {translate("Copy link", "लिंक कॉपी करें")}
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
                    {translate("Share", "साझा करें")}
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
                <h3 id="ref-code-heading">{translate("Received an invitation?", "क्या आमंत्रण मिला है?")}</h3>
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
                      {translate("Apply code", "कोड लागू करें")} <ArrowRight size={16} />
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
                <h3 id="ref-history">{translate("Referral activity", "रेफ़रल गतिविधि")}</h3>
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
                    {translate("Previous", "पिछला")}
                  </button>
                  <span>
                    Page {page} of {pages}
                  </span>
                  <button
                    disabled={loading || page >= pages}
                    onClick={() => setPage((value) => value + 1)}
                  >
                    {translate("Next", "अगला")}
                  </button>
                </nav>
              )}
            </section>
          </section>
        )}
        {settings && <ProgramRules settings={settings} />}
        {actionError && (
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
      </Content>
      {!embedded && <footer className="refFooter">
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
      </footer>}

    </div>
  );
}
