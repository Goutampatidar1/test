import { request } from "../shop/api";

export type ReferralSettings = {
  enabled: boolean;
  referrerReward: number;
  inviteeReward: number;
  minOrderAmount: number;
  holdDays: number;
  attributionWindowDays: number;
  expiryDays: number;
  currency: "INR";
  approvalMode: "manual";
  terms?: string;
};
export type AppliedReferral = {
  code: string;
  status: string;
  reason?: string;
  referrerReward: number;
  inviteeReward: number;
  readyAt?: string;
  expiresAt?: string;
  rules?: Pick<
    ReferralSettings,
    | "referrerReward"
    | "inviteeReward"
    | "minOrderAmount"
    | "holdDays"
    | "attributionWindowDays"
    | "expiryDays"
    | "terms"
  >;
};
export type ReferralDashboard = {
  code: string;
  shareUrl: string;
  enabled: boolean;
  counts: {
    invited: number;
    pending: number;
    credited: number;
    rejected: number;
  };
  rewards: { earned: number; pending: number };
  walletBalance: number;
  canApplyCode: boolean;
  appliedReferral: AppliedReferral | null;
  settings: ReferralSettings;
};
export type ReferralHistory = {
  _id: string;
  role: "referrer" | "invitee";
  invitee?: { name?: string; phone?: string };
  status: string;
  reason?: string;
  rewardAmount: number;
  creditedAmount: number;
  createdAt?: string;
  readyAt?: string;
  expiresAt?: string;
  orderNumber?: string;
};
export const referralApi = {
  settings: (signal: AbortSignal) =>
    request<ReferralSettings>(
      "/public/referrals/config",
      "",
      undefined,
      signal,
    ),
  validate: (code: string, signal: AbortSignal) =>
    request<{ valid: boolean; code: string }>(
      "/public/referrals/validate/" + encodeURIComponent(code),
      "",
      undefined,
      signal,
    ),
  dashboard: (token: string, signal: AbortSignal) =>
    request<ReferralDashboard>("/user/referrals", token, undefined, signal),
  history: (token: string, page: number, signal: AbortSignal) =>
    request<ReferralHistory>(
      "/user/referrals/history?page=" + page + "&limit=10",
      token,
      undefined,
      signal,
    ),
  apply: (token: string, code: string) =>
    request<AppliedReferral>("/user/referrals/apply", token, { code }),
};
