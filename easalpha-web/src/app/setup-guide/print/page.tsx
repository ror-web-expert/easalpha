import type { Metadata } from "next";
import "./print.css";
import { GuideSectionBlock, SETUP_SECTIONS } from "@/components/site/setup-guide-content";

// Bare version of the setup guide for the PDF (scripts/setup-guide-pdf.mjs prints this page). Not indexed, no chrome.

export const metadata: Metadata = { title: "EasAlpha setup guide", robots: { index: false, follow: false } };

export default function SetupGuidePrintPage() {
  return (
    <main className="mx-auto max-w-3xl bg-white px-10 py-10 text-slate-800">
      <header className="border-b-4 border-[#FF7A1A] pb-6">
        <p className="text-sm font-bold uppercase tracking-widest text-[#FF7A1A]">EasAlpha</p>
        <h1 className="mt-1 text-4xl font-extrabold text-[#0B1F3A]">Setup guide</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-slate-600">
          Everything a new restaurant does on day one, in order: a few short steps per screen, with a picture of each.
          Sign in at <span className="font-semibold text-[#0B1F3A]">easalpha.com/login</span>. Stuck? Use the Need help? chat on any admin screen.
        </p>
        <ol className="mt-5 grid list-none grid-cols-2 gap-x-8 gap-y-1 text-sm text-[#0B1F3A]">
          {SETUP_SECTIONS.map((s, i) => (
            <li key={s.id}><span className="font-bold text-[#FF7A1A]">{i + 1}.</span> {s.title}</li>
          ))}
        </ol>
      </header>
      {SETUP_SECTIONS.map((s, i) => <GuideSectionBlock key={s.id} s={s} n={i + 1} print />)}
      <footer className="mt-10 border-t border-[#E6EBF2] pt-4 text-sm text-slate-500">
        easalpha.com · the live version of this guide, with links into every screen: easalpha.com/setup-guide
      </footer>
    </main>
  );
}
