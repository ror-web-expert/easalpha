import type { Notification } from "@/lib/types";

// ARFAPOS Settings group (24 Dec 2026): the notification feed behind Settings, Notifications.
export type NotificationTab = "all" | "unread" | "stock" | "expiry";
export type NotificationSeverity = "info" | "warning" | "danger";
export interface NotificationItem { id: string; name: string; sku: string | null; on_hand: string; unit: string | null; minimum: string }
export interface NotificationFeedRow extends Notification { severity: NotificationSeverity; item: NotificationItem | null }
export interface NotificationFeedPage { data: NotificationFeedRow[]; next_cursor: string | null; counts: Record<NotificationTab, number> }
