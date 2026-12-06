"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";

const BREED = 1920;
const HOOG = 1080;

interface Blok {
  nummer: string;
  titel: string;
  tekst: string;
  toekomst?: boolean;
}

const BLOKKEN: Blok[] = [
  {
    nummer: "01",
    titel: "Databronnen",
    tekst:
      "Ringside, Maileon, Meta, Google Analytics, Playable en meer zijn rechtstreeks gekoppeld. Zo werk je altijd met actuele cijfers, met de bron erbij.",
  },
  {
    nummer: "02",
    titel: "Combineren",
    tekst:
      "Bronnen samen weten meer dan elk apart, zoals Ringside met Maileon. Zo zie je wat een mail echt aan kaartverkoop opleverde.",
  },
  {
    nummer: "03",
    titel: "Dashboards",
    tekst: "Ticketing, Paid Ads, Fans en meer in één oogopslag. Iedereen kijkt naar dezelfde cijfers.",
  },
  {
    nummer: "04",
    titel: "Assistent",
    tekst:
      "Stel een open vraag in gewone taal. De assistent zoekt zelf in alle bronnen en laat zien hoe hij aan zijn antwoord komt.",
  },
  {
    nummer: "05",
    titel: "Maken",
    tekst:
      "Maak van je antwoord een rapport of slide deck in PSV-stijl. Schaaf het bij in de chat en deel het met een link.",
  },
  {
    nummer: "06",
    titel: "Agents",
    tekst: "Tools signaleert zelf wat er speelt en stuurt je een advies. Taken zet hij voor je klaar, jij keurt goed.",
    toekomst: true,
  },
];

/**
 * De plaat op 1920 × 1080, geschaald zodat hij precies in de ruimte naast de
 * zijbalk past. Je loopt de blokken één voor één door met de pijltjes rechtsonder
 * of met de pijltoetsen (ook spatie en Page Up/Down, zoals een presenter); de
 * blokken die nog komen staan wazig en vaag in beeld. Het oog laat alles meteen
 * zien, en verbergt daarna weer alles op stap 1 na.
 */
export function DemoPlaat() {
  const vak = useRef<HTMLDivElement>(null);
  const [schaal, setSchaal] = useState(0);
  /** Hoeveel blokken er in beeld zijn (1 t/m 6). */
  const [stap, setStap] = useState(1);
  const totaal = BLOKKEN.length;

  useEffect(() => {
    const el = vak.current;
    if (!el) return;
    const zet = () => setSchaal(Math.min(el.clientWidth / BREED, el.clientHeight / HOOG));
    zet();
    const kijker = new ResizeObserver(zet);
    kijker.observe(el);
    return () => kijker.disconnect();
  }, []);

  const verder = useCallback(() => setStap((s) => Math.min(totaal, s + 1)), [totaal]);
  const terug = useCallback(() => setStap((s) => Math.max(1, s - 1)), []);

  useEffect(() => {
    function onToets(e: KeyboardEvent) {
      const doel = e.target as HTMLElement | null;
      if (doel?.closest("input, textarea, select, [contenteditable]")) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (["ArrowRight", "ArrowDown", "PageDown", " "].includes(e.key)) {
        e.preventDefault();
        verder();
      } else if (["ArrowLeft", "ArrowUp", "PageUp"].includes(e.key)) {
        e.preventDefault();
        terug();
      }
    }
    window.addEventListener("keydown", onToets);
    return () => window.removeEventListener("keydown", onToets);
  }, [verder, terug]);

  const alles = stap === totaal;
  const knop =
    "flex h-11 items-center justify-center gap-2 rounded-sm border border-psv-gray-08 bg-psv-white text-psv-gray-11 transition-colors hover:border-psv-red-primary hover:text-psv-red-primary disabled:pointer-events-none disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-psv-red-primary";

  return (
    <div ref={vak} className="relative h-full w-full overflow-hidden bg-psv-white">
      <div
        className={cn("absolute left-1/2 top-1/2 bg-psv-white font-text text-psv-gray-11", schaal === 0 && "invisible")}
        style={{ width: BREED, height: HOOG, transform: `translate(-50%, -50%) scale(${schaal || 1})`, padding: "80px 104px 136px" }}
      >
        <div className="grid h-full grid-cols-3 grid-rows-2 gap-x-[72px] gap-y-14">
          {BLOKKEN.map((b, i) => {
            const zichtbaar = i < stap;
            return (
              <section
                key={b.nummer}
                aria-hidden={!zichtbaar}
                className={cn(
                  "flex min-w-0 flex-col gap-4 transition-[opacity,filter,transform] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
                  b.toekomst ? "-mx-7 border-[3px] border-dashed border-psv-gray-10 px-7 pt-7" : "border-t-[3px] border-psv-black pt-7",
                  zichtbaar ? "opacity-100 blur-0" : "translate-y-3 opacity-20 blur-[18px]",
                  i === 0 && "animate-binnenkomen motion-reduce:animate-none"
                )}
              >
                <div className="flex items-baseline gap-6">
                  <span className={cn("font-heading text-[112px] leading-[0.85]", b.toekomst ? "text-psv-gray-10" : "text-psv-red-primary")}>
                    {b.nummer}
                  </span>
                  <h2 className={cn("m-0 font-heading text-[64px] uppercase leading-[0.9]", b.toekomst ? "text-psv-gray-10" : "text-psv-black")}>
                    {b.titel}
                  </h2>
                  {b.toekomst && (
                    <span className="ml-auto self-center bg-psv-black px-3.5 py-2 font-heading text-[26px] uppercase tracking-wide text-psv-white">
                      Binnenkort
                    </span>
                  )}
                </div>
                <p className={cn("m-0 text-[32px] leading-[1.35]", b.toekomst ? "text-psv-gray-10" : "text-psv-gray-11")}>{b.tekst}</p>
              </section>
            );
          })}
        </div>
      </div>

      {/* De bediening: niet meegeschaald, zodat hij op elk scherm even groot is. */}
      <nav aria-label="Stappen" className="absolute bottom-4 right-4 z-10 flex items-center gap-2 sm:bottom-6 sm:right-6">
        <button
          type="button"
          onClick={() => setStap(alles ? 1 : totaal)}
          aria-label={alles ? "Weer verbergen, op stap 1 na" : "Alles tonen"}
          title={alles ? "Weer verbergen, op stap 1 na" : "Alles tonen"}
          className={cn(knop, "w-11")}
        >
          {alles ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
        </button>
        <span className="min-w-[3.5rem] text-center font-heading text-sm uppercase tracking-wide text-psv-gray-10" aria-live="polite">
          {stap} / {totaal}
        </span>
        <button type="button" onClick={terug} disabled={stap === 1} aria-label="Vorige stap" className={cn(knop, "w-11")}>
          <ChevronLeft className="h-5 w-5" />
        </button>
        <button type="button" onClick={verder} disabled={alles} aria-label="Volgende stap" className={cn(knop, "w-11")}>
          <ChevronRight className="h-5 w-5" />
        </button>
      </nav>
    </div>
  );
}
