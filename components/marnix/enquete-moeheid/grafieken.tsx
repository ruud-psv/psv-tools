"use client";

import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import tokens from "@psv/branding/tokens/tokens.json";

import type { AnalyseResultaat } from "@/lib/enquete-moeheid/types";
import { decimaal, getal, kLabel } from "./opmaak";

/**
 * De twee grafieken van de uitkomst: click rate per volgnummer, en de
 * afwijking van het mailinggemiddelde per volgnummer. Telkens een lijn voor
 * alle contacten en een voor het cohort (dezelfde mensen op elk punt).
 *
 * Kleur volgt de huisstijl (PSV-rood en donkergrijs, zoals de andere
 * grafieken). De lijnen verschillen ook in vorm (doorgetrokken met rondjes,
 * gestreept met vierkantjes) en staan in de legenda en de tabellen, zodat
 * niets aan kleur alleen hangt.
 */

const ALLE = tokens.color.red.primary;
const COHORT = tokens.color.gray["11"];
const AS = tokens.color.gray["10"];
const RASTER = tokens.color.gray["07"];

interface Punt {
  k: string;
  alle: number | null;
  cohort: number | null;
  alleN: number;
  cohortN: number | null;
}

function Legenda({ cohortMin }: { cohortMin: number }) {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1 text-xs">
      <li className="flex items-center gap-1.5">
        <svg width="22" height="10" aria-hidden>
          <line x1="0" y1="5" x2="22" y2="5" stroke={ALLE} strokeWidth="2" />
          <circle cx="11" cy="5" r="3.5" fill={ALLE} />
        </svg>
        Alle contacten
      </li>
      <li className="flex items-center gap-1.5">
        <svg width="22" height="10" aria-hidden>
          <line x1="0" y1="5" x2="22" y2="5" stroke={COHORT} strokeWidth="2" strokeDasharray="4 3" />
          <rect x="7.5" y="1.5" width="7" height="7" fill={COHORT} />
        </svg>
        Cohort: contacten met ≥ {cohortMin} enquêtemails, hun eerste {cohortMin}
      </li>
    </ul>
  );
}

function Vierkant(props: { cx?: number; cy?: number }) {
  if (props.cx === undefined || props.cy === undefined) return null;
  return <rect x={props.cx - 4} y={props.cy - 4} width={8} height={8} fill={COHORT} stroke={tokens.color.white} strokeWidth={2} />;
}

function Uitleg({ active, payload, eenheid }: { active?: boolean; payload?: { payload: Punt }[]; eenheid: "pct" | "pp" }) {
  const p = active ? payload?.[0]?.payload : undefined;
  if (!p) return null;
  const waarde = (v: number | null) => (v === null ? "–" : eenheid === "pct" ? `${decimaal(v, 1)}%` : `${v > 0 ? "+" : ""}${decimaal(v, 2)} pp`);
  return (
    <div className="rounded-md border border-border bg-popover px-3 py-2 text-xs shadow-md">
      <p className="font-heading uppercase tracking-wide">Volgnummer {p.k}</p>
      <p className="mt-1 flex items-center gap-1.5">
        <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: ALLE }} />
        <span className="text-muted-foreground">Alle contacten:</span>
        <span className="font-bold tabular-nums">{waarde(p.alle)}</span>
        <span className="text-muted-foreground">({getal(p.alleN)} mails)</span>
      </p>
      {p.cohort !== null && (
        <p className="mt-1 flex items-center gap-1.5">
          <span className="h-2 w-2 shrink-0" style={{ background: COHORT }} />
          <span className="text-muted-foreground">Cohort:</span>
          <span className="font-bold tabular-nums">{waarde(p.cohort)}</span>
          <span className="text-muted-foreground">({getal(p.cohortN)} mails)</span>
        </p>
      )}
    </div>
  );
}

function Grafiek({ punten, eenheid, titel, uitleg, cohortMin }: { punten: Punt[]; eenheid: "pct" | "pp"; titel: string; uitleg: string; cohortMin: number }) {
  return (
    <figure className="space-y-3">
      <figcaption>
        <h4 className="font-heading text-lg uppercase">{titel}</h4>
        <p className="text-xs text-muted-foreground sm:min-h-[2lh]">{uitleg}</p>
      </figcaption>
      <Legenda cohortMin={cohortMin} />
      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={punten} margin={{ top: 8, right: 12, bottom: 18, left: 0 }}>
            <CartesianGrid stroke={RASTER} vertical={false} />
            <XAxis
              dataKey="k"
              tick={{ fontSize: 12, fill: AS }}
              tickLine={false}
              axisLine={{ stroke: tokens.color.gray["08"] }}
              label={{ value: "volgnummer enquêtemail", position: "insideBottom", offset: -10, fontSize: 12, fill: AS }}
            />
            <YAxis
              tick={{ fontSize: 12, fill: AS }}
              tickLine={false}
              axisLine={false}
              width={52}
              tickFormatter={(v: number) => (eenheid === "pct" ? `${decimaal(v, 0)}%` : decimaal(v, 1))}
            />
            {eenheid === "pp" && <ReferenceLine y={0} stroke={tokens.color.gray["09"]} />}
            <Tooltip content={<Uitleg eenheid={eenheid} />} cursor={{ stroke: tokens.color.gray["08"] }} />
            <Line type="linear" dataKey="alle" stroke={ALLE} strokeWidth={2} dot={{ r: 4, fill: ALLE, stroke: tokens.color.white, strokeWidth: 2 }} activeDot={{ r: 6 }} isAnimationActive={false} />
            <Line
              type="linear"
              dataKey="cohort"
              stroke={COHORT}
              strokeWidth={2}
              strokeDasharray="5 4"
              dot={<Vierkant />}
              activeDot={{ r: 6, fill: COHORT }}
              connectNulls={false}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}

export function Grafieken({ resultaat }: { resultaat: AnalyseResultaat }) {
  const { maxK, cohortMin } = resultaat.instellingen;
  const basis = resultaat.tabelB.map((b) => ({ k: kLabel(b.kCap, maxK), alleN: b.alle.ontvangen, cohortN: b.cohort?.ontvangen ?? null }));
  const ctr: Punt[] = resultaat.tabelB.map((b, i) => ({ ...basis[i], alle: b.alle.ctrPct, cohort: b.cohort?.ctrPct ?? null }));
  const afwijking: Punt[] = resultaat.tabelB.map((b, i) => ({ ...basis[i], alle: b.alle.afwijkingPp, cohort: b.cohort?.afwijkingPp ?? null }));
  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <Grafiek
        punten={ctr}
        eenheid="pct"
        titel="Click rate per volgnummer"
        uitleg="De 1e, 2e, 3e … enquêtemail van dezelfde persoon. Tabel B."
        cohortMin={cohortMin}
      />
      <Grafiek
        punten={afwijking}
        eenheid="pp"
        titel="Afwijking van het mailinggemiddelde"
        uitleg="Klik t.o.v. het gemiddelde van die mailing, in procentpunt: corrigeert voor saaie of leuke enquêtes."
        cohortMin={cohortMin}
      />
    </div>
  );
}
