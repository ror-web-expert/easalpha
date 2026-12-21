import type { Metadata } from "next";
import Link from "next/link";
import { Download } from "lucide-react";
import { SiteShell } from "@/components/site/shell";
import { Container, CtaBand, PageHero } from "@/components/site/sections";
import { JsonLd } from "@/components/site/json-ld";
import { breadcrumbs } from "@/lib/schema";
import { pageMetadata } from "@/components/site/seo";
import { TRIAL_DAYS } from "@/components/site/site-helpers";
import { GuideSectionBlock, SETUP_SECTIONS } from "@/components/site/setup-guide-content";

// The client setup guide: every configuration screen in first-day order, short steps with a screenshot each.
// Shared with clients by link or as the PDF next to it (public/setup-guide.pdf, scripts/setup-guide-pdf.mjs).

export const metadata: Metadata = pageMetadata({
  title: "EasAlpha setup guide - every screen, step by step",
  description: "Set up EasAlpha in an afternoon: store and logo, menu, tax, payments, staff PINs, tables, tills and printer, khata, inventory, WhatsApp and online ordering. Short steps with a screenshot for every screen.",
  path: "/setup-guide",
});

export default function SetupGuidePage() {
  return (
    <SiteShell>
      <JsonLd data={[breadcrumbs("Setup guide", "/setup-guide")]} />
      <PageHero crumb="Setup guide" eyebrow="Setup guide" title="Set up EasAlpha, screen by screen"
        text="Everything a new restaurant does on day one, in order. Each part is a few short steps with a picture of the screen - no reading around it.">
        <div className="mt-6 flex flex-wrap gap-3">
          <a href="/setup-guide.pdf" download className="inline-flex items-center gap-2 rounded-full bg-[#FF7A1A] px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-orange-500/25 transition hover:bg-[#E0640C]">
            <Download className="h-4 w-4" /> Download as PDF
          </a>
          <Link href="/contact" className="inline-flex items-center rounded-full border border-[#E6EBF2] bg-white px-6 py-3 text-sm font-semibold text-[#0B1F3A] transition hover:border-[#FF7A1A]">
            We set it up for you - book a call
          </Link>
        </div>
      </PageHero>
      <Container className="py-14 lg:py-20">
        <nav aria-label="Sections" className="rounded-[20px] border border-[#E6EBF2] bg-white p-6 shadow-[0_10px_30px_-20px_rgba(11,31,58,0.35)]">
          <p className="text-sm font-semibold uppercase tracking-wide text-slate-500">On this page</p>
          <ol className="mt-3 grid list-none gap-x-6 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-3">
            {SETUP_SECTIONS.map((s, i) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className="group inline-flex items-baseline gap-2 text-[15px] text-[#0B1F3A]">
                  <span className="font-bold text-[#FF7A1A]">{i + 1}.</span>
                  <span className="group-hover:underline">{s.title}</span>
                </a>
              </li>
            ))}
          </ol>
        </nav>
        <div className="mx-auto max-w-3xl divide-y divide-[#E6EBF2]">
          {SETUP_SECTIONS.map((s, i) => <GuideSectionBlock key={s.id} s={s} n={i + 1} />)}
        </div>
      </Container>
      <CtaBand title="Stuck on a step?" text={`Use the Need help? chat on any admin screen, or book a call and we set it up with you. New accounts try everything free for ${TRIAL_DAYS} days.`} secondary={{ href: "/contact", label: "Book a call" }} />
    </SiteShell>
  );
}
