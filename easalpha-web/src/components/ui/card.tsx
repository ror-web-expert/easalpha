import { cn } from "@/lib/utils";
import { statIcon, type StatTone } from "./stat-icon";

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("min-w-0 rounded-2xl border bg-card shadow-[var(--shadow-card)]", className)} {...props} />;
}
export function CardHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex min-h-14 items-center justify-between gap-3 border-b px-5 py-4", className)} {...props} />;
}
export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return <h3 className={cn("text-base font-semibold leading-6 tracking-[-0.01em] text-heading", className)} {...props} />;
}
export function CardBody({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("p-5", className)} {...props} />;
}

/** A KPI tile: small uppercase label, big navy figure, optional sub-text and a soft icon chip at the top right.
 *  Without an `icon` the chip comes from the label (stat-icon.ts), so the same figure looks alike on every page;
 *  `icon={null}` leaves the chip out. `size="compact"` is the small tile for a secondary strip (the dashboard's
 *  second tier). The helper line wraps instead of being clamped, so it is never cut off mid-sentence (review 4.5). */
export function SummaryCard({ label, value, sub, icon, tone, className, size = "default" }: { label: string; value: React.ReactNode; sub?: React.ReactNode; icon?: React.ComponentType<{ className?: string }> | null; tone?: StatTone; className?: string; size?: "default" | "large" | "compact" | "hero" }) {
  const tones: Record<StatTone, string> = { primary: "bg-primary-soft text-primary-ink", success: "bg-success-soft text-success-ink", danger: "bg-danger-soft text-danger-ink", warning: "bg-warning-soft text-warning-ink", info: "bg-info-soft text-info-ink", neutral: "bg-muted text-fg-secondary" };
  const auto = icon === undefined ? statIcon(label) : null;
  const Icon = auto ? auto.icon : icon;
  const chip = tones[tone ?? auto?.tone ?? "primary"];
  const compact = size === "compact", large = size === "large", hero = size === "hero";
  // "hero" (24 Dec 2026): the headline figure on a navy gradient with white text, as the owner's reference shows for
  // a finance total; the chip goes frosted so the icon still reads.
  return (
    <Card className={cn("flex items-start justify-between gap-3 transition-[transform,box-shadow] hover:-translate-y-px hover:shadow-[var(--elev-1)]", compact ? "p-3.5" : large || hero ? "p-6" : "p-5",
      hero && "relative overflow-hidden border-transparent bg-[linear-gradient(135deg,var(--pos-bar),var(--primary-hover))] text-white", className)}>
      {hero ? <span aria-hidden className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-white/10" /> : null}
      <div className="relative min-w-0">
        <div className={cn("font-semibold uppercase leading-4 tracking-[0.04em]", hero ? "text-white/70" : "text-fg-muted", compact ? "text-[11px]" : "text-[12px]")}>{label}</div>
        <div className={cn("font-bold leading-tight tracking-[-0.01em] tabular", hero ? "text-white" : "text-heading", compact ? "mt-1 text-lg" : large ? "mt-2 text-[clamp(26px,2.2vw,36px)]" : hero ? "mt-2 whitespace-nowrap text-[clamp(22px,1.7vw,32px)]" : "mt-2 text-[clamp(20px,1.5vw,28px)]")}>{value}</div>
        {sub ? <div className={cn("mt-1 leading-4", hero ? "text-white/70" : "text-fg-muted", compact ? "text-xs" : "text-[13px]")}>{sub}</div> : null}
      </div>
      {Icon ? (
        <span className={cn("relative grid shrink-0 place-items-center rounded-xl", compact ? "h-8 w-8" : hero ? "h-12 w-12" : "h-10 w-10", hero ? "bg-white/15 text-white" : chip)} aria-hidden="true">
          <Icon className={compact ? "h-4 w-4" : hero ? "h-6 w-6" : "h-5 w-5"} />
        </span>
      ) : null}
    </Card>
  );
}

/** The shape of a SummaryCard while its figure loads, so nobody reads a false Rs 0 (review 6). */
export function SummaryCardSkeleton({ size = "default", className }: { size?: "default" | "large" | "compact" | "hero"; className?: string }) {
  return (
    <Card aria-hidden className={cn("flex animate-pulse items-start justify-between gap-3", size === "compact" ? "p-3.5" : size === "large" || size === "hero" ? "p-6" : "p-5", className)}>
      <div className="min-w-0">
        <div className="h-3 w-24 rounded bg-muted" />
        <div className={cn("mt-3 rounded bg-muted", size === "large" || size === "hero" ? "h-8 w-40" : size === "compact" ? "h-5 w-20" : "h-7 w-32")} />
        {size === "compact" ? null : <div className="mt-2 h-3 w-36 rounded bg-muted" />}
      </div>
      <div className={cn("shrink-0 rounded-xl bg-muted", size === "compact" ? "h-8 w-8" : "h-10 w-10")} />
    </Card>
  );
}
