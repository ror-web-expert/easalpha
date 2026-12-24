"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { BrowserFrame, type Shot } from "./sections";

export type Slide = { label: string; title: string; text: string; shot: Shot };

const MS = 5500;

/** The product slider on the home page: one screen at a time, a tab per screen, arrows, and a bar that fills until the
 *  next slide. It moves by itself, stops while the pointer or focus is on it, and stays still for reduced motion. */
export function Showcase({ slides }: { slides: Slide[] }) {
  const [at, setAt] = useState(0);
  const [held, setHeld] = useState(false);
  const [still, setStill] = useState(false);
  useEffect(() => {
    const q = window.matchMedia("(prefers-reduced-motion: reduce)");
    const set = () => setStill(q.matches);
    set();
    q.addEventListener("change", set);
    return () => q.removeEventListener("change", set);
  }, []);
  const moving = !held && !still;
  useEffect(() => {
    if (!moving) return;
    const t = setTimeout(() => setAt((i) => (i + 1) % slides.length), MS);
    return () => clearTimeout(t);
  }, [at, moving, slides.length]);
  const go = (d: number) => setAt((i) => (i + d + slides.length) % slides.length);
  const cur = slides[at];

  return (
    <div onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
      <div role="tablist" aria-label="Screens" className="mx-auto flex max-w-full gap-2 overflow-x-auto pb-2 sm:justify-center">
        {slides.map((s, i) => (
          <button key={s.label} type="button" role="tab" aria-selected={i === at} onClick={() => setAt(i)}
            className={cn("relative min-h-11 shrink-0 overflow-hidden rounded-full border px-5 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B1F3A]",
              i === at ? "border-[#0B1F3A] bg-[#0B1F3A] text-white shadow-lg [--heading-color:#fff]" : "border-slate-300 bg-white text-[#0B1F3A] hover:border-[#0B1F3A]")}>
            {s.label}
            {i === at && moving ? <span key={at} aria-hidden style={{ animationDuration: `${MS}ms` }} className="absolute inset-x-0 bottom-0 h-[3px] origin-left animate-[showcase-fill_linear_forwards] bg-[#FF7A1A]" /> : null}
          </button>
        ))}
      </div>

      <div className="relative mx-auto mt-8 max-w-4xl">
        <div className="grid">
          {slides.map((s, i) => (
            <div key={s.label} role="tabpanel" aria-label={s.label} aria-hidden={i !== at}
              className={cn("col-start-1 row-start-1 transition-[opacity,transform] duration-700 ease-out", i === at ? "opacity-100" : "pointer-events-none translate-x-6 scale-[0.98] opacity-0")}>
              <BrowserFrame shot={s.shot} sizes="(max-width: 1024px) 100vw, 896px" />
            </div>
          ))}
        </div>
        <button type="button" aria-label="Previous screen" onClick={() => go(-1)} className="absolute -left-3 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full border border-slate-200 bg-white text-[#0B1F3A] shadow-lg transition hover:scale-110 lg:-left-16"><ChevronLeft className="h-5 w-5" /></button>
        <button type="button" aria-label="Next screen" onClick={() => go(1)} className="absolute -right-3 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full border border-slate-200 bg-white text-[#0B1F3A] shadow-lg transition hover:scale-110 lg:-right-16"><ChevronRight className="h-5 w-5" /></button>
      </div>

      <div aria-live="polite" className="mx-auto mt-8 max-w-2xl text-center">
        <h3 className="text-2xl font-extrabold tracking-[-0.02em] text-[#0B1F3A]">{cur.title}</h3>
        <p className="mt-2 text-[17px] leading-[1.6] text-slate-600">{cur.text}</p>
      </div>
    </div>
  );
}
