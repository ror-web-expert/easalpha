"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import QRCode from "qrcode";
import { MessageCircle, Save, Copy, Image as ImageIcon, Printer, FileText, Receipt } from "lucide-react";
import { api } from "@/lib/api";
import type { DiningTable } from "@/lib/types";
import type { FeedbackMode, FeedbackPage, FeedbackRow, FeedbackSettings, FeedbackTab } from "@/lib/types-settings-web";
import { formatDateTime } from "@/lib/dates";
import { usePagedList } from "@/lib/hooks";
import { LoadMore, PageHeader } from "@/components/admin/page";
import { useSave } from "@/components/admin/crud";
import { ReadOnly } from "@/components/admin/read-only";
import { toast } from "@/store/toast";
import { Badge, Button, Card, CardBody, CardHeader, CardTitle, EmptyRow, Field, Input, Loading, Select, Table, TBody, TD, TH, THead, TR, Tabs } from "@/components/ui";

// ARFAPOS Settings > Customer Feedback (24 Dec 2026): a table QR that opens Google reviews or a private feedback form.
// Settings: When a customer scans (Off, Google review, Simple feedback) + the Google link, Save. QR block: Copy link,
// Image (PNG), Thermal 80mm, PDF, Print, Card layout 1 / 4 / 9 per page. List: All, New, Complaints, Suggestions,
// Compliments, Resolved. Entries are kept as reviews with source "qr" until a feedback table exists (Resolved is empty).

const MODES: { value: FeedbackMode; label: string; hint: string }[] = [
  { value: "off", label: "Off", hint: "The QR shows a message that feedback is closed." },
  { value: "google", label: "Google review", hint: "The scan opens your Google review page." },
  { value: "simple", label: "Simple feedback", hint: "A short private form: complaint, suggestion or compliment, with a rating." },
];
const TABS: { value: FeedbackTab; label: string }[] = [{ value: "all", label: "All" }, { value: "new", label: "New" }, { value: "complaints", label: "Complaints" }, { value: "suggestions", label: "Suggestions" }, { value: "compliments", label: "Compliments" }, { value: "resolved", label: "Resolved" }];
const KIND_VARIANT: Record<FeedbackRow["kind"], "danger" | "info" | "success" | "neutral"> = { complaint: "danger", suggestion: "info", compliment: "success", other: "neutral" };
type Layout = 1 | 4 | 9;

function QrCanvas({ text, size, className }: { text: string; size: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => { if (ref.current) QRCode.toCanvas(ref.current, text, { width: size, margin: 1, errorCorrectionLevel: "M" }).catch(() => {}); }, [text, size]);
  return <canvas ref={ref} width={size} height={size} className={className} role="img" aria-label={`QR code for ${text}`} />;
}

export default function FeedbackPage() {
  const q = useQuery({ queryKey: ["feedback_settings"], queryFn: () => api<FeedbackSettings>("/feedback/settings") });
  const [mode, setMode] = useState<FeedbackMode | null>(null);
  const [url, setUrl] = useState("");
  useEffect(() => { if (q.data && mode === null) { setMode(q.data.mode); setUrl(q.data.google_review_url ?? ""); } }, [q.data, mode]);
  const save = useSave<Record<string, unknown>, FeedbackSettings>(["feedback_settings"], () => "/feedback/settings", { method: "PATCH", success: "Feedback settings saved" });
  const tables = useQuery({ queryKey: ["tables"], queryFn: () => api<{ data: DiningTable[] }>("/tables"), select: (r) => r.data });
  const [tableCode, setTableCode] = useState("");
  const [layout, setLayout] = useState<Layout>(4);
  const [origin, setOrigin] = useState("");
  useEffect(() => { setOrigin(window.location.origin); }, []);
  const slug = q.data?.slug ?? "";
  const linkFor = (table: string) => `${origin}/feedback/${slug}${table ? `?table=${encodeURIComponent(table)}` : ""}`;
  const link = linkFor(tableCode);
  const cards = useMemo(() => {
    const list = (tables.data ?? []).map((t) => ({ title: `Table ${t.code}`, table: t.code }));
    return tableCode ? list.filter((c) => c.table === tableCode) : list.length ? list : [{ title: q.data?.business_name ?? "Feedback", table: "" }];
  }, [tables.data, tableCode, q.data?.business_name]);
  const [tab, setTab] = useState<FeedbackTab>("all");
  const list = usePagedList<FeedbackRow>(["feedback", tab], "/feedback", { tab });
  const counts = (list.data?.pages[0] as FeedbackPage | undefined)?.counts;
  const name = q.data?.business_name ?? "";

  const copy = () => navigator.clipboard?.writeText(link).then(() => toast.success("Link copied", link)).catch(() => toast.error("Could not copy", "Select the link and copy it by hand"));
  const png = async () => {
    const data = await QRCode.toDataURL(link, { width: 1024, margin: 2, errorCorrectionLevel: "M" });
    const a = document.createElement("a"); a.href = data; a.download = `feedback-qr${tableCode ? `-${tableCode}` : ""}.png`; a.click();
  };
  const thermal = async () => {
    const w = window.open("", "_blank", "width=400,height=600");
    if (!w) { toast.error("Pop-up blocked", "Allow pop-ups for this site, then try Thermal 80mm again"); return; }
    const blocks = await Promise.all(cards.map(async (c) => `<div class="card"><div class="name">${esc(name)}</div><div class="title">${esc(c.title)}</div><img src="${await QRCode.toDataURL(linkFor(c.table), { width: 480, margin: 1 })}" /><div class="line">Scan to tell us how it was</div><div class="url">${esc(linkFor(c.table).replace(/^https?:\/\//, ""))}</div></div>`));
    w.document.write(`<!doctype html><html><head><title>Feedback QR</title><style>@page{size:80mm auto;margin:3mm}body{width:72mm;margin:0;font-family:Arial,Helvetica,sans-serif;color:#000;text-align:center}.card{padding:4mm 0;border-bottom:1px dashed #999;page-break-inside:avoid}.name{font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.5px}.title{font-size:20px;font-weight:900;margin:2mm 0}img{width:56mm;height:56mm}.line{font-size:12px;margin-top:2mm}.url{font-size:9px;color:#444;word-break:break-all;margin-top:1mm}</style></head><body>${blocks.join("")}<script>window.onload=function(){window.print();}</script></body></html>`);
    w.document.close();
  };
  const pdf = async () => {
    const { jsPDF } = await import("jspdf");
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    const cols = layout === 1 ? 1 : layout === 4 ? 2 : 3;
    const cell = (210 - 20) / cols;
    const qrSize = Math.min(cell - 20, layout === 1 ? 110 : layout === 4 ? 60 : 40);
    for (let i = 0; i < cards.length; i++) {
      if (i > 0 && i % layout === 0) doc.addPage();
      const k = i % layout, x = 10 + (k % cols) * cell, y = 15 + Math.floor(k / cols) * ((297 - 30) / (layout / cols));
      const c = cards[i];
      const data = await QRCode.toDataURL(linkFor(c.table), { width: 600, margin: 1 });
      doc.setFontSize(layout === 1 ? 14 : 10); doc.setFont("helvetica", "bold"); doc.text(name.toUpperCase(), x + cell / 2, y, { align: "center" });
      doc.setFontSize(layout === 1 ? 26 : layout === 4 ? 18 : 13); doc.text(c.title, x + cell / 2, y + (layout === 1 ? 12 : 8), { align: "center" });
      doc.addImage(data, "PNG", x + (cell - qrSize) / 2, y + (layout === 1 ? 18 : 12), qrSize, qrSize);
      doc.setFont("helvetica", "normal"); doc.setFontSize(layout === 9 ? 8 : 10);
      doc.text("Scan to tell us how it was", x + cell / 2, y + (layout === 1 ? 18 : 12) + qrSize + 6, { align: "center" });
      doc.setFontSize(7); doc.setTextColor(100); doc.text(linkFor(c.table).replace(/^https?:\/\//, ""), x + cell / 2, y + (layout === 1 ? 18 : 12) + qrSize + 11, { align: "center" }); doc.setTextColor(0);
    }
    doc.save(`feedback-qr-cards-${layout}-per-page.pdf`);
  };

  if (q.isLoading || mode === null) return <Loading />;
  return (
    <ReadOnly perms={["settings.manage"]}>
      <style>{`@media print { @page { size: A4; margin: 10mm; } body * { visibility: hidden; } .fb-print-area, .fb-print-area * { visibility: visible; } .fb-print-area { position: absolute; left: 0; top: 0; width: 100%; display: grid !important; grid-template-columns: repeat(${layout === 1 ? 1 : layout === 4 ? 2 : 3}, 1fr); gap: 8mm; } .fb-card { break-inside: avoid; border: 1px solid #ccc; } }`}</style>
      <div className="no-print">
        <PageHeader icon={MessageCircle} title="Customer Feedback" description="A table QR that opens your Google review page or a private feedback form. Print it on table cards, bags and receipts."
          actions={<Button onClick={() => save.mutate({ id: "x", mode, google_review_url: url })} loading={save.isPending} disabled={mode === "google" && !url.trim()}><Save className="h-4 w-4" /> Save</Button>} />
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader><CardTitle>When a customer scans</CardTitle><Badge variant={mode === "off" ? "neutral" : "success"}>{MODES.find((m) => m.value === mode)?.label}</Badge></CardHeader>
            <CardBody className="space-y-3">
              <div role="radiogroup" aria-label="When a customer scans" className="grid gap-2 sm:grid-cols-3">
                {MODES.map((m) => (
                  <button key={m.value} type="button" role="radio" aria-checked={mode === m.value} onClick={() => setMode(m.value)}
                    className={`rounded-xl border p-3 text-left transition-colors ${mode === m.value ? "border-primary bg-primary-soft" : "hover:bg-fg/5"}`}>
                    <div className="text-sm font-semibold">{m.label}</div>
                    <div className="mt-0.5 text-xs text-fg-secondary">{m.hint}</div>
                  </button>
                ))}
              </div>
              <Field label="Google review link" hint={mode === "google" ? "Paste the 'Get more reviews' link from your Google Business Profile" : "Used when the mode is Google review"}>
                <Input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://g.page/r/.../review" />
              </Field>
            </CardBody>
          </Card>
          <Card>
            <CardHeader>
              <div><CardTitle>Table QR</CardTitle><p className="mt-0.5 text-xs text-fg-secondary">One link for the whole place, or one per table so you know where it came from.</p></div>
              <div className="flex items-center gap-2">
                {tables.data?.length ? <Select className="w-auto" value={tableCode} onChange={(e) => setTableCode(e.target.value)} aria-label="Table"><option value="">All tables</option>{tables.data.map((t) => <option key={t.id} value={t.code}>Table {t.code}</option>)}</Select> : null}
                <Select className="w-auto" value={String(layout)} onChange={(e) => setLayout(Number(e.target.value) as Layout)} aria-label="Card layout"><option value="1">Card layout: 1 per page</option><option value="4">Card layout: 4 per page</option><option value="9">Card layout: 9 per page</option></Select>
              </div>
            </CardHeader>
            <CardBody className="flex flex-col gap-4 sm:flex-row sm:items-start">
              {origin && slug ? <QrCanvas text={link} size={168} className="shrink-0 rounded-xl bg-white p-1 ring-1 ring-border" /> : <div className="h-[168px] w-[168px] animate-pulse rounded-xl bg-muted" />}
              <div className="min-w-0 flex-1 space-y-3">
                <Input readOnly value={link} className="w-full font-mono text-xs" onFocus={(e) => e.currentTarget.select()} aria-label="Feedback link" />
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" size="sm" onClick={copy}><Copy className="h-4 w-4" /> Copy link</Button>
                  <Button variant="secondary" size="sm" onClick={() => void png()}><ImageIcon className="h-4 w-4" /> Image (PNG)</Button>
                  <Button variant="secondary" size="sm" onClick={() => void thermal()}><Receipt className="h-4 w-4" /> Thermal 80mm</Button>
                  <Button variant="secondary" size="sm" onClick={() => void pdf()}><FileText className="h-4 w-4" /> PDF</Button>
                  <Button variant="secondary" size="sm" onClick={() => window.print()}><Printer className="h-4 w-4" /> Print</Button>
                </div>
                <p className="text-xs text-fg-muted">{cards.length} card{cards.length === 1 ? "" : "s"} go to the printer, {layout} per page. {mode === "off" ? "The mode is Off: the page tells customers feedback is closed until you switch it on." : ""}</p>
              </div>
            </CardBody>
          </Card>
        </div>

        <Card className="mt-4">
          <CardHeader><CardTitle>Feedback</CardTitle><span className="text-xs text-fg-muted">From the simple form. Google reviews stay on Google.</span></CardHeader>
          <CardBody className="space-y-3 p-0">
            <div className="px-4 pt-3"><Tabs value={tab} onChange={setTab} items={TABS.map((t) => ({ ...t, count: counts?.[t.value] }))} /></div>
            {list.isLoading ? <Loading /> : (
              <Table>
                <THead><tr><TH>DATE</TH><TH>KIND</TH><TH>MESSAGE</TH><TH>FROM</TH><TH>RATING</TH><TH>STATUS</TH></tr></THead>
                <TBody>
                  {list.rows.length ? list.rows.map((r) => (
                    <TR key={r.id}>
                      <TD className="text-fg-secondary">{formatDateTime(r.created_at)}</TD>
                      <TD><Badge variant={KIND_VARIANT[r.kind]}>{r.kind}</Badge></TD>
                      <TD className="max-w-md whitespace-pre-wrap text-fg">{r.message || "-"}</TD>
                      <TD className="text-fg-secondary">{r.who ?? r.customer_name ?? <span className="text-fg-muted">Anonymous</span>}</TD>
                      <TD>{r.rating ? `${r.rating} / 5` : "-"}</TD>
                      <TD><Badge variant={r.status === "resolved" ? "success" : "info"}>{r.status}</Badge></TD>
                    </TR>
                  )) : <EmptyRow colSpan={6} icon={MessageCircle}>{tab === "resolved" ? "Marking feedback resolved needs a feedback table; nothing is resolved yet." : "No feedback here yet. Switch the mode to Simple feedback and print the QR."}</EmptyRow>}
                </TBody>
              </Table>
            )}
            <div className="px-4 pb-3"><LoadMore cursor={list.nextCursor} onLoad={() => list.fetchNextPage()} loading={list.isFetchingNextPage} /></div>
          </CardBody>
        </Card>
      </div>
      <div className="fb-print-area hidden">
        {cards.map((c) => (
          <div key={c.table || "all"} className="fb-card flex flex-col items-center rounded-lg p-4 text-center text-black">
            <div className="text-sm font-semibold uppercase tracking-wide">{name}</div>
            <div className="my-1 text-3xl font-black">{c.title}</div>
            {origin && slug ? <QrCanvas text={linkFor(c.table)} size={layout === 9 ? 150 : 220} /> : null}
            <div className="mt-2 text-sm font-medium">Scan to tell us how it was</div>
            <div className="mt-1 font-mono text-[10px] text-gray-600">{linkFor(c.table).replace(/^https?:\/\//, "")}</div>
          </div>
        ))}
      </div>
    </ReadOnly>
  );
}

function esc(s: string) { return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c); }
