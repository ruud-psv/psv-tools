"use client";

import { Fragment, useEffect, useState } from "react";
import { BookOpen, Check, ChevronRight, Database, Loader2, Plug, Wand2, X, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { GesprekStap, StapSoort } from "@/lib/kennisbank-gesprekken";
import {
  duurTekst,
  laterGelukt,
  meldingVoorMens,
  NIETS_GEVONDEN,
  overzichtTekst,
  overzichtVan,
  perRonde,
  SOORT_LABEL,
  soortVan,
} from "@/lib/assistent/stappen";

/**
 * De zoekstappen onder een antwoord van de assistent: wat hij heeft opgezocht,
 * waar, met welke invoer en wat het opleverde, per ronde. Terwijl de assistent
 * zoekt staat het blok open en komen de stappen erbij; zodra het antwoord
 * binnenkomt klapt het in tot één regel. De regels staan in `lib/assistent/stappen.ts`.
 */

const SOORT_STIJL: Record<StapSoort, { icoon: LucideIcon; klasse: string }> = {
  pagina: { icoon: Database, klasse: "border border-border text-muted-foreground" },
  extern: { icoon: Plug, klasse: "bg-psv-neutralDark text-psv-white" },
  vaardigheid: { icoon: BookOpen, klasse: "bg-psv-gold text-psv-black" },
  actie: { icoon: Wand2, klasse: "border border-psv-red-primary text-psv-red-primary" },
};

function SoortLabel({ soort }: { soort: StapSoort }) {
  const { icoon: Icoon, klasse } = SOORT_STIJL[soort];
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-sm px-1.5 py-px font-heading text-[10px] uppercase leading-4 tracking-wide", klasse)}>
      <Icoon className="h-3 w-3" aria-hidden />
      {SOORT_LABEL[soort]}
    </span>
  );
}

function Status({ stap }: { stap: GesprekStap }) {
  if (stap.bezig) return <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-muted-foreground" aria-label="bezig" />;
  if (stap.ok) return <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" aria-label="gelukt" />;
  return <X className="mt-0.5 h-3.5 w-3.5 shrink-0 text-error" aria-label="mislukt" />;
}

/** Waar en wat: "Google Analytics · Rapport"; bij een vaardigheid alleen de naam. */
function titelVan(stap: GesprekStap): string {
  // Oudere stappen hebben alleen het label.
  if (!stap.soort) return stap.label;
  if (stap.soort === "vaardigheid") return stap.wat ?? stap.bron ?? stap.label;
  return [stap.bron, stap.wat].filter(Boolean).join(" · ") || stap.label;
}

function StapRegel({ stap, laterGoed }: { stap: GesprekStap; laterGoed: boolean }) {
  const velden = stap.velden ?? [];
  const nieuw = !!stap.soort;
  const leeg = stap.ok && stap.uitkomst === NIETS_GEVONDEN;
  return (
    <li className="flex gap-2">
      <Status stap={stap} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {nieuw && <SoortLabel soort={soortVan(stap)} />}
          <span className="text-foreground">{titelVan(stap)}</span>
          {nieuw && (
            <span className={cn("ml-auto whitespace-nowrap", leeg && "text-warning", !stap.ok && !stap.bezig && "text-error")}>
              {stap.bezig ? "bezig…" : stap.ok ? stap.uitkomst : "Mislukt"}
              {!stap.bezig && stap.ms !== undefined && <span className="text-muted-foreground"> · {duurTekst(stap.ms)}</span>}
            </span>
          )}
        </div>
        {velden.length > 0 && (
          <p className="mt-0.5 break-words leading-snug">
            {velden.map((v, i) => (
              <Fragment key={i}>
                {i > 0 && " · "}
                <span className="text-foreground/70">{v.naam}:</span> {v.waarde}
              </Fragment>
            ))}
          </p>
        )}
        {!nieuw && <code className="mt-0.5 block break-all font-mono text-[11px] leading-snug">{stap.invoer}</code>}
        {stap.melding && <p className="mt-0.5 text-error">{meldingVoorMens(stap.melding)}</p>}
        {laterGoed && <p className="mt-0.5">Bij een volgende poging wel gelukt.</p>}
        {nieuw && (
          <details className="mt-1">
            <summary className="w-fit cursor-pointer select-none hover:text-foreground">Technische details</summary>
            <code className="mt-1 block whitespace-pre-wrap break-all rounded-sm bg-muted px-2 py-1 font-mono text-[11px] leading-snug">
              {stap.label}
              {"\n"}
              {stap.invoer}
            </code>
          </details>
        )}
      </div>
    </li>
  );
}

export function Zoekstappen({
  stappen,
  vasteVaardigheden = [],
  live = false,
}: {
  stappen: GesprekStap[];
  /** Vaardigheden die bij elke vraag gelden ("moet"), op naam. */
  vasteVaardigheden?: string[];
  /** De assistent is nog aan het zoeken: het blok staat open. */
  live?: boolean;
}) {
  const [open, setOpen] = useState(live);
  // Open zolang er gezocht wordt, dicht zodra het antwoord komt; daarna kiest de collega.
  useEffect(() => setOpen(live), [live]);

  const rondes = perRonde(stappen);
  const zoekt = stappen.some((s) => s.bezig);
  const samenvatting = overzichtTekst(overzichtVan(stappen, vasteVaardigheden));
  const meerdereRondes = rondes.length > 1;

  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)} className="group text-xs text-muted-foreground">
      <summary className="flex cursor-pointer select-none list-none flex-wrap items-center gap-x-2 gap-y-0.5 hover:text-foreground [&::-webkit-details-marker]:hidden">
        <ChevronRight className="h-3.5 w-3.5 shrink-0 transition-transform group-open:rotate-90" aria-hidden />
        <span className="font-heading uppercase tracking-wide">Zoekstappen</span>
        <span>{zoekt ? "bezig met zoeken…" : samenvatting}</span>
      </summary>

      <div className="mt-2 space-y-3 border-l border-border pl-3">
        {vasteVaardigheden.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <SoortLabel soort="vaardigheid" />
            <span>
              Altijd gevolgd: <span className="text-foreground">{vasteVaardigheden.join(", ")}</span>
            </span>
          </div>
        )}
        {rondes.map((r) => (
          <section key={r.ronde ?? "los"} className="space-y-1.5">
            {r.ronde !== null && (meerdereRondes || r.stappen.length > 1 || r.waarom) && (
              <h4 className="font-heading text-[11px] uppercase tracking-wide text-muted-foreground">
                Stap {r.ronde}
                {r.stappen.length > 1 && ` · ${r.stappen.length} tegelijk`}
              </h4>
            )}
            {r.waarom && <p className="leading-snug text-foreground/80">{r.waarom}</p>}
            <ol className="space-y-2">
              {r.stappen.map(({ stap, index }) => (
                <StapRegel key={stap.id ?? index} stap={stap} laterGoed={laterGelukt(stappen, index) !== null} />
              ))}
            </ol>
          </section>
        ))}
      </div>
    </details>
  );
}
