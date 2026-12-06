"use client";

import { useEffect, useRef, useState } from "react";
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

/** De plaat op 1920 × 1080, geschaald zodat hij precies in de ruimte naast de zijbalk past. */
export function DemoPlaat() {
  const vak = useRef<HTMLDivElement>(null);
  const [schaal, setSchaal] = useState(0);

  useEffect(() => {
    const el = vak.current;
    if (!el) return;
    const zet = () => setSchaal(Math.min(el.clientWidth / BREED, el.clientHeight / HOOG));
    zet();
    const kijker = new ResizeObserver(zet);
    kijker.observe(el);
    return () => kijker.disconnect();
  }, []);

  return (
    <div ref={vak} className="relative h-full w-full overflow-hidden bg-psv-white">
      <div
        className={cn("absolute left-1/2 top-1/2 bg-psv-white font-text text-psv-gray-11", schaal === 0 && "invisible")}
        style={{ width: BREED, height: HOOG, transform: `translate(-50%, -50%) scale(${schaal || 1})`, padding: "88px 104px" }}
      >
        <div className="grid h-full grid-cols-3 grid-rows-2 gap-x-[72px] gap-y-14">
          {BLOKKEN.map((b) => (
            <section
              key={b.nummer}
              className={cn(
                "flex min-w-0 flex-col gap-4",
                b.toekomst ? "-mx-7 border-[3px] border-dashed border-psv-gray-10 px-7 pt-7" : "border-t-[3px] border-psv-black pt-7"
              )}
            >
              <div className="flex items-baseline gap-6">
                <span className={cn("font-heading text-[112px] leading-[0.85]", b.toekomst ? "text-psv-gray-10" : "text-psv-red-primary")}>
                  {b.nummer}
                </span>
                <h2
                  className={cn(
                    "m-0 font-heading text-[64px] uppercase leading-[0.9]",
                    b.toekomst ? "text-psv-gray-10" : "text-psv-black"
                  )}
                >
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
          ))}
        </div>
      </div>
    </div>
  );
}
