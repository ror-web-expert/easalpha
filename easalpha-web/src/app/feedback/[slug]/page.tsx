"use client";
import { Suspense, useEffect, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { MessageCircle, Star } from "lucide-react";
import { storeAccent } from "@/components/store/storefront-helpers";
import { api, errorMessage } from "@/lib/api";
import type { PublicFeedbackInfo } from "@/lib/types-settings-web";

// The page behind the Customer Feedback QR (Settings > Customer Feedback): /feedback/<business slug>?table=4.
// Google review mode sends the phone straight to Google; Simple feedback shows a short private form; Off says so.

const KINDS = [{ value: "complaint", label: "Complaint" }, { value: "suggestion", label: "Suggestion" }, { value: "compliment", label: "Compliment" }];

export default function PublicFeedbackPage() {
  return <Suspense fallback={<main className="min-h-screen bg-[#f4f6fa]" />}><FeedbackForm /></Suspense>;
}

function FeedbackForm() {
  const { slug } = useParams<{ slug: string }>();
  const params = useSearchParams();
  const table = params.get("table") ?? "";
  const info = useQuery({ queryKey: ["public_feedback", slug], queryFn: () => api<PublicFeedbackInfo>(`/public/feedback/${encodeURIComponent(slug)}`, { auth: "none" }), retry: false });
  const [kind, setKind] = useState("compliment");
  const [rating, setRating] = useState(5);
  const [message, setMessage] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (info.data?.mode === "google" && info.data.google_review_url) window.location.replace(info.data.google_review_url); }, [info.data]);
  const colour = storeAccent(info.data?.theme_color);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim()) return;
    setSending(true); setError(null);
    try {
      await api(`/public/feedback/${encodeURIComponent(slug)}`, { method: "POST", auth: "none", body: { kind, rating, message, name, phone, table } });
      setDone(true);
    } catch (err) { setError(errorMessage(err)); } finally { setSending(false); }
  };
  return (
    <main className="min-h-screen bg-[#f4f6fa] px-4 py-8 text-[#1b1f26]">
      <div className="mx-auto max-w-md rounded-2xl bg-white p-6 shadow-[0_1px_3px_rgba(0,0,0,.08)]">
        {info.isLoading ? <p className="text-center text-sm text-gray-500">Loading</p> : info.isError || !info.data ? (
          <p className="text-center text-sm text-gray-600">This feedback link is not valid.</p>
        ) : (
          <>
            <div className="mb-5 flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-full text-white" style={{ backgroundColor: colour }}><MessageCircle className="h-5 w-5" /></span>
              <div><h1 className="text-lg font-semibold leading-tight">{info.data.business_name}</h1><p className="text-xs text-gray-500">{table ? `Table ${table} · ` : ""}Tell us how it was</p></div>
            </div>
            {info.data.mode === "off" ? <p className="text-sm text-gray-600">Feedback is not open right now. Thank you for visiting.</p>
              : info.data.mode === "google" ? (
                <p className="text-sm text-gray-600">Taking you to Google reviews. {info.data.google_review_url ? <a className="underline" href={info.data.google_review_url}>Tap here if nothing happens.</a> : "The review link is not set yet."}</p>
              ) : done ? (
                <div className="text-center"><div className="text-2xl">Thank you</div><p className="mt-2 text-sm text-gray-600">Your {kind} has reached the team.</p></div>
              ) : (
                <form onSubmit={submit} className="space-y-4">
                  <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Kind">
                    {KINDS.map((k) => <button key={k.value} type="button" role="radio" aria-checked={kind === k.value} onClick={() => setKind(k.value)} className="rounded-xl border px-2 py-2 text-sm font-medium" style={kind === k.value ? { borderColor: colour, color: colour, backgroundColor: `${colour}14` } : undefined}>{k.label}</button>)}
                  </div>
                  <div>
                    <div className="mb-1 text-sm font-medium">Rating</div>
                    <div className="flex gap-1" role="radiogroup" aria-label="Rating">{[1, 2, 3, 4, 5].map((r) => <button key={r} type="button" role="radio" aria-checked={rating === r} aria-label={`${r} star${r === 1 ? "" : "s"}`} onClick={() => setRating(r)} className="p-1"><Star className="h-7 w-7" style={{ fill: r <= rating ? colour : "transparent", color: r <= rating ? colour : "#c5c9d1" }} /></button>)}</div>
                  </div>
                  <label className="block text-sm font-medium">Your message<textarea required value={message} onChange={(e) => setMessage(e.target.value)} rows={4} maxLength={1000} className="mt-1 w-full rounded-xl border px-3 py-2 text-sm" placeholder="What went well, what should we fix?" /></label>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block text-sm font-medium">Name (optional)<input value={name} onChange={(e) => setName(e.target.value)} className="mt-1 w-full rounded-xl border px-3 py-2 text-sm" /></label>
                    <label className="block text-sm font-medium">Phone (optional)<input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" className="mt-1 w-full rounded-xl border px-3 py-2 text-sm" placeholder="03xx" /></label>
                  </div>
                  {error ? <p className="text-sm text-red-600">{error}</p> : null}
                  <button type="submit" disabled={sending || !message.trim()} className="h-11 w-full rounded-full text-sm font-semibold text-white disabled:opacity-50" style={{ backgroundColor: colour }}>{sending ? "Sending" : "Send feedback"}</button>
                  <p className="text-center text-[11px] text-gray-400">Private: only the restaurant team sees this.</p>
                </form>
              )}
          </>
        )}
      </div>
    </main>
  );
}
