// ARFAPOS settings pages (24 Dec 2026): Loyalty Points overview tabs, voucher cards and Customer Feedback.
import type { ID, Page } from "@/lib/types";

export interface LoyaltyOverview { active_rules: number; customers_with_points: number; issued: number; redeemed: number; outstanding: number; redemption_options: number }
export interface LoyaltyCustomerRow { id: ID; name: string; phone: string | null; khata_no: number | null; points: number; value_minor: number; earned_total: number; last_movement_at: string | null }
export interface LoyaltyHistoryRow { id: ID; at: string; customer_id: ID; customer: string | null; kind: string; points: number; balance_after: number; order_id: ID | null; order: string | null; note: string | null; by: string | null }
export interface VoucherOverview { codes: number; sent: number; used: number }

export type FeedbackMode = "off" | "google" | "simple";
export interface FeedbackSettings { mode: FeedbackMode; google_review_url: string | null; slug: string; business_name: string }
export interface PublicFeedbackInfo { mode: FeedbackMode; google_review_url: string | null; business_name: string; logo_key: string | null; theme_color: string | null }
export type FeedbackTab = "all" | "new" | "complaints" | "suggestions" | "compliments" | "resolved";
export interface FeedbackRow { id: ID; kind: "complaint" | "suggestion" | "compliment" | "other"; message: string; who: string | null; rating: number | null; customer_name: string | null; status: "new" | "resolved"; created_at: string }
export interface FeedbackPage extends Page<FeedbackRow> { counts: Record<FeedbackTab, number> }
