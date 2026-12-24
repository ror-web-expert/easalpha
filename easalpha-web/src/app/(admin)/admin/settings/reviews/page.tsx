"use client";
import { useState } from "react";
import { Star, Trash2, Pencil, RefreshCw } from "lucide-react";
import type { Review, ReviewsPage } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { formatDateTime } from "@/lib/dates";
import { titleCase } from "@/lib/utils";
import { usePagedList, useDebounced } from "@/lib/hooks";
import { api } from "@/lib/api";
import { Cards, DateRangePicker, FilterBar, LoadMore, PageHeader, SearchInput } from "@/components/admin/page";
import { useAction, useRemove } from "@/components/admin/crud";
import { averageRatingLabel, RATING_WORDS, ratingVariant, ratingWord } from "@/components/admin/marketing-helpers";
import { Badge, Button, Checkbox, ConfirmDialog, Dialog, EmptyRow, Field, Loading, Select, SummaryCard, Table, TBody, TD, TH, THead, TR, Tabs, Textarea, orderTypeVariant } from "@/components/ui";

// ARFAPOS Customer Reviews (24 Dec 2026): cards Total Reviews | Reviewed | Avg Rating | 5-Star | 1-Star; tabs All /
// Tablet / Website Reviews; Search | Rating | Order type; Refresh; CUSTOMER | ORDER | TYPE | SOURCE | RATING | COMMENT |
// DATE. EasAlpha extras after: Pending (unrated) filter, date range, order total, Rate and Remove. POS and QR reviews
// show under All Reviews.

type SourceTab = "" | "tablet" | "website";

export default function ReviewsPage() {
  const [rating, setRating] = useState("");
  const [source, setSource] = useState<SourceTab>("");
  const [orderType, setOrderType] = useState("");
  const [pending, setPending] = useState(false);
  const [search, setSearch] = useState("");
  const dq = useDebounced(search, 300);
  const [range, setRange] = useState({ from: "", to: "" });
  const list = usePagedList<Review>(["reviews"], "/reviews", { rating, source, order_type: orderType, pending: pending ? "true" : "", q: dq || undefined, from: range.from, to: range.to });
  const summary = (list.data?.pages[0] as ReviewsPage | undefined)?.summary;
  const [rate, setRate] = useState<{ review: Review; rating: string; comment: string } | null>(null);
  const [removing, setRemoving] = useState<Review | null>(null);
  const rateM = useAction<{ id: string; rating: number; comment: string }>(["reviews"], ({ id, ...body }) => api(`/reviews/${id}/rate`, { method: "PATCH", body }), "Review rated");
  const remove = useRemove(["reviews"], (id) => `/reviews/${id}`, "Review removed");
  return (
    <>
      <PageHeader icon={Star} title="Customer Reviews" description="Ratings and comments from tablet and website, each tied to an order. A review without a rating is Pending until someone rates it."
        actions={<Button variant="secondary" onClick={() => list.refetch()} loading={list.isFetching && !list.isFetchingNextPage}><RefreshCw className="h-4 w-4" /> Refresh</Button>} />
      <Cards>
        <SummaryCard label="Total Reviews" value={summary?.total ?? 0} sub={`${summary?.pending ?? 0} pending`} />
        <SummaryCard label="Reviewed" value={summary?.rated ?? 0} sub="Carry a rating" tone="primary" />
        <SummaryCard label="Avg Rating" value={averageRatingLabel(summary?.average)} sub={summary?.rated ? `across ${summary.rated} rated` : "Nobody has rated yet"} tone="info" />
        <SummaryCard label="5-Star" value={summary?.five_star ?? 0} tone="success" />
        <SummaryCard label="1-Star" value={summary?.one_star ?? 0} tone="danger" />
      </Cards>
      <Tabs value={source} onChange={setSource} className="mb-4" items={[{ value: "", label: "All Reviews" }, { value: "tablet", label: "Tablet Reviews" }, { value: "website", label: "Website Reviews" }]} />
      <FilterBar>
        <SearchInput value={search} onChange={setSearch} placeholder="Search customer or comment" />
        <Select className="w-auto" value={rating} onChange={(e) => setRating(e.target.value)} aria-label="Rating"><option value="">Rating: any</option>{[5, 4, 3, 2, 1].map((r) => <option key={r} value={r}>{r} - {RATING_WORDS[r]}</option>)}</Select>
        <Select className="w-auto" value={orderType} onChange={(e) => setOrderType(e.target.value)} aria-label="Order type"><option value="">Order type: any</option><option value="dine_in">Dine-in</option><option value="takeaway">Takeaway</option><option value="delivery">Delivery</option><option value="walk_in">Walk-in</option><option value="online">Online</option></Select>
        <Checkbox label="Pending (unrated) only" checked={pending} onChange={(e) => setPending(e.target.checked)} />
        <DateRangePicker value={range} onChange={setRange} />
      </FilterBar>
      {list.isLoading ? <Loading /> : (
        <Table>
          <THead><tr><TH>CUSTOMER</TH><TH>ORDER</TH><TH>TYPE</TH><TH>SOURCE</TH><TH>RATING</TH><TH>COMMENT</TH><TH>DATE</TH><TH right>ORDER TOTAL</TH><TH right></TH></tr></THead>
          <TBody>
            {list.rows.length ? list.rows.map((r) => (
              <TR key={r.id}>
                <TD>{r.customer_name ?? <span className="text-fg-muted">Guest</span>}</TD>
                <TD className="font-mono text-xs">{r.order_label ?? "-"}</TD>
                <TD>{r.order_type ? <Badge variant={orderTypeVariant(r.order_type)}>{titleCase(r.order_type)}</Badge> : "-"}</TD>
                <TD className="text-fg-secondary">{titleCase(r.source)}</TD>
                <TD><Badge variant={ratingVariant(r.rating)}>{r.rating ? `${r.rating} ` : ""}{r.rating_word ?? ratingWord(r.rating)}</Badge></TD>
                <TD className="max-w-xs truncate text-fg-secondary" title={r.comment ?? undefined}>{r.comment ?? "-"}</TD>
                <TD className="text-fg-secondary">{formatDateTime(r.created_at)}</TD>
                <TD right>{r.order_total_minor != null ? formatMoney(r.order_total_minor) : "-"}</TD>
                <TD right className="whitespace-nowrap">
                  {r.pending ? <Button size="sm" variant="soft" onClick={() => setRate({ review: r, rating: "5", comment: r.comment ?? "" })}><Pencil className="h-4 w-4" /> Rate</Button> : null}
                  <Button variant="ghost" size="icon-sm" aria-label="Remove" onClick={() => setRemoving(r)}><Trash2 className="h-4 w-4 text-danger" /></Button>
                </TD>
              </TR>
            )) : <EmptyRow colSpan={9}>No reviews match these filters.</EmptyRow>}
          </TBody>
        </Table>
      )}
      <LoadMore cursor={list.nextCursor} onLoad={() => list.fetchNextPage()} loading={list.isFetchingNextPage} />
      <Dialog open={!!rate} onClose={() => setRate(null)} title="Rate this review" description={rate ? `Order ${rate.review.order_label ?? "-"}${rate.review.customer_name ? ` · ${rate.review.customer_name}` : ""}` : undefined} size="sm"
        footer={<><Button variant="secondary" onClick={() => setRate(null)}>Cancel</Button><Button loading={rateM.isPending} onClick={() => rate && rateM.mutate({ id: rate.review.id, rating: Number(rate.rating), comment: rate.comment }, { onSuccess: () => setRate(null) })}>Save rating</Button></>}>
        {rate ? (
          <div className="space-y-3">
            <Field label="Rating"><Select value={rate.rating} onChange={(e) => setRate({ ...rate, rating: e.target.value })}>{[5, 4, 3, 2, 1].map((r) => <option key={r} value={r}>{r} - {RATING_WORDS[r]}</option>)}</Select></Field>
            <Field label="Comment"><Textarea value={rate.comment} onChange={(e) => setRate({ ...rate, comment: e.target.value })} placeholder="What the customer said" /></Field>
          </div>
        ) : null}
      </Dialog>
      <ConfirmDialog open={!!removing} onClose={() => setRemoving(null)} title="Remove this review?" description="It disappears from the totals and the storefront." confirmLabel="Remove" destructive loading={remove.isPending}
        onConfirm={() => removing && remove.mutate(removing.id, { onSuccess: () => setRemoving(null) })} />
    </>
  );
}
