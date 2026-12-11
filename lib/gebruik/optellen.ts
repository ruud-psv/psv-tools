import { dagEnUur } from "./tijd";
import type { EventTotaal, GebruikEvent, Totaal, ToolTotaal } from "./types";

/**
 * Ruwe events optellen tot een uur- of dagtotaal, en totalen samenvoegen. Puur:
 * dezelfde events geven altijd hetzelfde totaal. Daarom kan de cron een uur
 * gewoon opnieuw optellen als er een late batch bij is gekomen.
 */

export const PAGINA_BEKEKEN = "pagina_bekeken";

export function leegTotaal(): Totaal {
  return { gebruikers: [], tools: {}, uren: Array.from({ length: 24 }, () => 0) };
}

function leegTool(): ToolTotaal {
  return { weergaven: 0, gebruikers: [], events: {}, paden: {} };
}

function uniek(...lijsten: string[][]): string[] {
  return [...new Set(lijsten.flat())].sort();
}

/** Tijdens het optellen: sets in plaats van gesorteerde lijsten. */
interface Werk {
  gebruikers: Set<string>;
  tools: Map<string, { weergaven: number; gebruikers: Set<string>; paden: Map<string, number>; events: Map<string, { aantal: number; gebruikers: Set<string>; eig: Map<string, Map<string, number>> }> }>;
  uren: number[];
}

function nieuwWerk(): Werk {
  return { gebruikers: new Set(), tools: new Map(), uren: Array.from({ length: 24 }, () => 0) };
}

function telEvent(werk: Werk, e: GebruikEvent): void {
  const uur = Number(dagEnUur(new Date(e.ts)).uur);
  if (Number.isInteger(uur) && uur >= 0 && uur < 24) werk.uren[uur] += 1;
  if (e.gebruiker) werk.gebruikers.add(e.gebruiker);

  let tool = werk.tools.get(e.tool);
  if (!tool) {
    tool = { weergaven: 0, gebruikers: new Set(), paden: new Map(), events: new Map() };
    werk.tools.set(e.tool, tool);
  }
  if (e.gebruiker) tool.gebruikers.add(e.gebruiker);

  if (e.naam === PAGINA_BEKEKEN) {
    tool.weergaven += 1;
    tool.paden.set(e.pad, (tool.paden.get(e.pad) ?? 0) + 1);
    return;
  }

  let ev = tool.events.get(e.naam);
  if (!ev) {
    ev = { aantal: 0, gebruikers: new Set(), eig: new Map() };
    tool.events.set(e.naam, ev);
  }
  ev.aantal += 1;
  if (e.gebruiker) ev.gebruikers.add(e.gebruiker);
  for (const [sleutel, waarde] of Object.entries(e.eig ?? {})) {
    let waarden = ev.eig.get(sleutel);
    if (!waarden) {
      waarden = new Map();
      ev.eig.set(sleutel, waarden);
    }
    waarden.set(waarde, (waarden.get(waarde) ?? 0) + 1);
  }
}

function vergelijk(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function sorteerObject<T, U = T>(map: Map<string, T>, waarde?: (v: T) => U): Record<string, U> {
  const f = waarde ?? ((v: T) => v as unknown as U);
  return Object.fromEntries([...map.entries()].sort(([a], [b]) => vergelijk(a, b)).map(([k, v]) => [k, f(v)]));
}

function sorteerRecord<T>(record: Record<string, T>): Record<string, T> {
  return Object.fromEntries(Object.entries(record).sort(([a], [b]) => vergelijk(a, b)));
}

function naarTotaal(werk: Werk): Totaal {
  return {
    gebruikers: [...werk.gebruikers].sort(),
    uren: werk.uren,
    tools: sorteerObject(werk.tools, (t) => ({
      weergaven: t.weergaven,
      gebruikers: [...t.gebruikers].sort(),
      paden: sorteerObject(t.paden),
      events: sorteerObject(t.events, (ev) => ({
        aantal: ev.aantal,
        gebruikers: [...ev.gebruikers].sort(),
        eig: sorteerObject(ev.eig, (w) => sorteerObject(w)),
      })),
    })),
  };
}

export function telOp(events: GebruikEvent[]): Totaal {
  const werk = nieuwWerk();
  for (const e of events) telEvent(werk, e);
  return naarTotaal(werk);
}

function voegTellingenSamen(a: Record<string, number>, b: Record<string, number>): Record<string, number> {
  const uit: Record<string, number> = { ...a };
  for (const [k, v] of Object.entries(b)) uit[k] = (uit[k] ?? 0) + v;
  return sorteerRecord(uit);
}

function voegEventSamen(a: EventTotaal | undefined, b: EventTotaal): EventTotaal {
  if (!a) return structuredClone(b);
  const eig: Record<string, Record<string, number>> = { ...a.eig };
  for (const [k, w] of Object.entries(b.eig)) eig[k] = voegTellingenSamen(eig[k] ?? {}, w);
  return { aantal: a.aantal + b.aantal, gebruikers: uniek(a.gebruikers, b.gebruikers), eig: sorteerRecord(eig) };
}

function voegToolSamen(a: ToolTotaal | undefined, b: ToolTotaal): ToolTotaal {
  const basis = a ?? leegTool();
  const events: Record<string, EventTotaal> = { ...basis.events };
  for (const [naam, ev] of Object.entries(b.events)) events[naam] = voegEventSamen(events[naam], ev);
  return {
    weergaven: basis.weergaven + b.weergaven,
    gebruikers: uniek(basis.gebruikers, b.gebruikers),
    paden: voegTellingenSamen(basis.paden, b.paden),
    events: sorteerRecord(events),
  };
}

/** Twee totalen samen, bijvoorbeeld de uren van een dag of de dagen van een periode. */
export function voegSamen(a: Totaal, b: Totaal): Totaal {
  const tools: Record<string, ToolTotaal> = { ...a.tools };
  for (const [tool, t] of Object.entries(b.tools)) tools[tool] = voegToolSamen(tools[tool], t);
  return {
    gebruikers: uniek(a.gebruikers, b.gebruikers),
    tools: sorteerRecord(tools),
    uren: a.uren.map((n, i) => n + (b.uren[i] ?? 0)),
  };
}

export function voegAllesSamen(totalen: Totaal[]): Totaal {
  return totalen.reduce(voegSamen, leegTotaal());
}
