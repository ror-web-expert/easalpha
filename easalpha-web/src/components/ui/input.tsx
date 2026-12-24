"use client";
import { cloneElement, forwardRef, isValidElement, type InputHTMLAttributes, type KeyboardEvent, type LabelHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { CalendarDays } from "lucide-react";
import { cn } from "@/lib/utils";
import { MONEY_SCAN_GUARD, createScanGuard, keyTime, type ScanGuard } from "@/lib/barcode";

// Material Design 3 outlined text field (dense 40px): outline border, extra-small (4px) corners,
// Body Large input text, 2px primary outline on focus.
// Theme pass of 24 Dec 2026: 10 px corners and a card fill so a field reads as one family with the cards and
// tabs, a navy border on hover and a 3 px navy halo on focus (the same ring the buttons use), no 2 px inset.
const base = "flex w-full rounded-[10px] border border-border-strong/70 bg-card px-3 text-base text-fg shadow-[0_1px_0_rgba(11,31,58,0.03)] transition-[border-color,box-shadow,background-color] placeholder:text-fg-muted hover:border-primary/70 focus-visible:border-primary focus-visible:shadow-[0_0_0_3px_var(--primary-soft)] focus-visible:outline-none disabled:opacity-40";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...props }, ref) => (
  props.type === "date" ? <DateInput ref={ref} className={className} {...props} /> : <input ref={ref} className={cn(base, "h-10", className)} {...props} />
));
Input.displayName = "Input";

/**
 * Review 5.4: a native date field shows the browser's locale order, so a Pakistani owner on an en-US browser read
 * 10/17/2026 in a filter while every table said 17 Oct 2026. Decision: every date field shows "17 Oct 2026", the
 * same day-month-year the tables print, whatever the browser locale; the month is a word, so no order is ambiguous.
 * The native input stays the real control (value, events, ref, validation and min/max unchanged, so forms and tests
 * are untouched). Its own text is hidden and the formatted date is drawn over it. A mouse click opens the browser's
 * calendar; keyboard focus shows the native fields for typing; touch keeps the phone's own date wheel.
 */
const DateInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, onChange, onPointerDown, ...props }, ref) => {
  const own = useRef<HTMLInputElement>(null);
  const controlled = props.value !== undefined;
  const [uncontrolled, setUncontrolled] = useState(String(props.defaultValue ?? ""));
  const value = controlled ? String(props.value ?? "") : uncontrolled;
  // An uncontrolled field may get its first value through the ref (a form library) rather than defaultValue.
  useLayoutEffect(() => { if (!controlled && own.current?.value) setUncontrolled(own.current.value); }, [controlled]);
  const setRefs = (el: HTMLInputElement | null) => {
    own.current = el;
    if (typeof ref === "function") ref(el); else if (ref) ref.current = el;
  };
  const inline = /(^|\s)w-(auto|\d|\[)/.test(className ?? "");
  const small = /(^|\s)text-xs(\s|$)/.test(className ?? "");
  return (
    <span className={cn("relative", inline ? "inline-flex" : "flex w-full")}>
      <input ref={setRefs} {...props}
        className={cn(base, "h-10 pr-9 text-transparent focus:text-fg [&::-webkit-datetime-edit]:text-inherit [&::-webkit-calendar-picker-indicator]:opacity-0", "peer", className)}
        onChange={(e) => { if (!controlled) setUncontrolled(e.target.value); onChange?.(e); }}
        onPointerDown={(e) => {
          onPointerDown?.(e);
          const el = e.currentTarget;
          if (e.pointerType !== "mouse" || props.disabled || props.readOnly || typeof el.showPicker !== "function") return;
          e.preventDefault();
          try { el.showPicker(); } catch { el.focus(); }
        }} />
      <span aria-hidden className={cn("pointer-events-none absolute inset-y-0 left-0 right-8 flex items-center overflow-hidden whitespace-nowrap px-3 peer-focus:invisible", small ? "text-xs" : "text-base", value ? "text-fg" : "text-fg-muted", props.disabled && "opacity-40")}>
        {value ? formatDay(value) : "Pick a date"}
      </span>
      <CalendarDays aria-hidden className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-primary/70 peer-focus:text-primary" />
    </span>
  );
});
DateInput.displayName = "DateInput";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-10-17" as "17 Oct 2026" (the tables' format), without a timezone shift. */
export function formatDay(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1] ?? m[2]} ${m[1]}`;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...props }, ref) => (
  <textarea ref={ref} className={cn(base, "min-h-20 py-2.5", className)} {...props} />
));
Textarea.displayName = "Textarea";

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(({ className, children, ...props }, ref) => (
  <select ref={ref} className={cn(base, "h-10 appearance-none bg-transparent pr-9", className)} {...props}>
    {children}
  </select>
));
Select.displayName = "Select";

export function Label({ className, ...props }: LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn("mb-1 block text-xs font-medium tracking-[0.4px] text-fg-secondary", className)} {...props} />;
}

export function Field({ label, hint, error, children, className, htmlFor: given }: { label?: string; hint?: string; error?: string; children: React.ReactNode; className?: string; htmlFor?: string }) {
  // The label points at the control: a single child element without its own id gets one, so screen readers and
  // Lighthouse see the association (clicking the label focuses the field too). A control wrapped in another element
  // (an input with a button inside a div) passes htmlFor and carries that id itself.
  const generated = useId();
  const child = !given && isValidElement<{ id?: string }>(children) && !children.props.id ? cloneElement(children, { id: generated }) : children;
  const htmlFor = given ?? (isValidElement<{ id?: string }>(children) ? (children.props.id ?? generated) : undefined);
  return (
    <div className={cn("space-y-0", className)}>
      {label ? <Label htmlFor={htmlFor}>{label}</Label> : null}
      {child}
      {error ? <p className="mt-1 text-xs text-danger">{error}</p> : hint ? <p className="mt-1 text-xs text-fg-muted">{hint}</p> : null}
    </div>
  );
}

export function Checkbox({ label, className, ...props }: InputHTMLAttributes<HTMLInputElement> & { label?: React.ReactNode }) {
  return (
    <label className={cn("flex w-fit cursor-pointer items-center gap-3 text-sm", className)}>
      <input type="checkbox" className="h-[18px] w-[18px] shrink-0 rounded-[2px] accent-[var(--primary)]" {...props} />
      {label}
    </label>
  );
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: string; disabled?: boolean }) {
  return (
    // A block-level flex row (w-fit keeps the click area to the control and its label): two switches in a column never share a line.
    <label className={cn("flex w-fit max-w-full items-center gap-3 text-sm", disabled ? "opacity-40" : "cursor-pointer")}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn("relative h-8 w-[52px] shrink-0 rounded-full border-2 transition-colors", checked ? "border-primary bg-primary" : "border-border-strong bg-muted")}
      >
        <span className={cn("absolute top-1/2 -translate-y-1/2 rounded-full transition-all", checked ? "left-[22px] h-6 w-6 bg-primary-fg" : "left-[6px] h-4 w-4 bg-border-strong")} />
      </button>
      {label}
    </label>
  );
}

/**
 * Money in major units; value/onChange in minor units. A barcode scanned while the field has the focus is not an
 * amount (review 6 Nov 2026, R27: an EAN-13 tendered Rs 40 billion): the field goes back to what it held before the
 * scanner's burst and its Enter is swallowed. A person's typing is never that fast (MONEY_SCAN_GUARD).
 */
export const MoneyInput = forwardRef<HTMLInputElement, Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> & { value: number; onChange: (minor: number) => void; /** The simple till's money fields: a bigger "Rs" and more room for it. */ large?: boolean }>(function MoneyInput({ value, onChange, className, onKeyDown, large, ...props }, ref) {
  const live = useRef({ value, onChange });
  useLayoutEffect(() => { live.current = { value, onChange }; });
  const guard = useRef<ScanGuard | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const watch = (e: KeyboardEvent<HTMLInputElement>) => {
    onKeyDown?.(e);
    clearTimeout(timer.current);
    // Shortcuts, held keys and IME input are a person (as the till scanner judges them).
    if (e.nativeEvent.isComposing || e.repeat || e.metaKey || (e.ctrlKey && !e.altKey)) return;
    const g = (guard.current ??= createScanGuard());
    const r = g.key({ key: e.key, time: keyTime(e.nativeEvent) }, live.current.value);
    if (r) {
      live.current.onChange(r.restore);
      if (r.swallow) { e.preventDefault(); e.stopPropagation(); }
    }
    if (g.pending) {
      timer.current = setTimeout(() => {
        const back = g.flush(performance.now());
        if (back !== null) live.current.onChange(back);
      }, MONEY_SCAN_GUARD.maxKeyIntervalMs + 20);
    }
  };
  return (
    <div className="relative">
      <span className={cn("pointer-events-none absolute top-1/2 -translate-y-1/2 text-fg-muted", large ? "left-4 text-sm font-semibold" : "left-3 text-xs")}>Rs</span>
      <Input
        ref={ref}
        type="number"
        inputMode="decimal"
        step="1"
        className={cn("tabular", large ? "pl-12" : "pl-9", className)}
        value={value === 0 ? "" : value / 100}
        onChange={(e) => onChange(Math.round(parseFloat(e.target.value || "0") * 100) || 0)}
        onKeyDown={watch}
        {...props}
      />
    </div>
  );
});
