import { NIEUW } from "@/lib/nieuw";

import { EVENTS, EVENTS_PER_TOOL, eventLabel, isEventNaam, waardeNaam } from "./events";
import { PAGINA_BEKEKEN, voegAllesSamen } from "./optellen";
import { ALLE_TOOLS, toolNaam } from "./pad";
import { dagenTussen, dagenVanTot, dagPlus } from "./tijd";
import type { DagTotaal, GebruikersRegister, Totaal, ToolTotaal } from "./types";

/**
 * Het rapport van Beheer > Gebruik, uit de dagtotalen en het register. Puur,
 * zodat het zonder opslag te testen is. Alleen totalen: er gaat nooit een
 * pseudoniem naar de browser.
 */

export const PERIODES = [7, 30, 90] as const;
export type Periode = (typeof PERIODES)[number];
/** Zoveel dagen leest Beheer in: genoeg voor 90 dagen plus de vorige periode, en voor retentie na 12 weken. */
export const VENSTER_DAGEN = 180;
export const RETENTIE_WEKEN = [1, 4, 12] as const;

/** Events die een signaal zijn, geen handeling in een tool. */
const SIGNALEN = new Set(["toegang_geweigerd", "fout_getoond", "nieuw_geklikt", "deellink_bekeken"]);

export interface KpiWaarde {
  nu: number;
  vorige: number;
}

export interface EventRij {
  naam: string;
  /** In gewone taal, zoals "copy gegenereerd". */
  label: string;
  omschrijving: string;
  aantal: number;
  gebruikers: number;
  /** Per eigenschap de waarden met hun aantal, met namen in gewone taal. */
  eig: Record<string, { waarde: string; naam: string; aantal: number }[]>;
}

export interface ToolRij {
  tool: string;
  naam: string;
  soort: "tool" | "plek" | "deellink";
  weergaven: number;
  weergavenVorige: number;
  gebruikers: number;
  gebruikersVorige: number;
  /** Alles wat iemand in de tool deed (geen paginaweergaven of signalen). */
  acties: number;
  actiesVorige: number;
  /** Voor het eerst op deze tool in de periode. */
  nieuw: number;
  /** In de periode actief en al eerder op deze tool. */
  terugkerend: number;
  /** Laatste dag met gebruik in de laatste 180 dagen. */
  laatstGebruikt: string | null;
  /** Al 90 dagen gemeten en in die tijd niet gebruikt. */
  zonderGebruik90: boolean;
  /** Events die de tool kan versturen maar die in de periode niet gebeurden (labels). */
  nietGebeurd: string[];
  /** De acties van de tool, meest gedaan eerst; zonder signalen. */
  events: EventRij[];
  paden: { pad: string; aantal: number }[];
}

export interface Signaal {
  tool: string;
  naam: string;
  aantal: number;
}

export interface Rapport {
  vandaag: string;
  periode: { van: string; tot: string; dagen: Periode };
  vorige: { van: string; tot: string };
  /** De eerste dag met cijfers, of `null` als er nog niets is gemeten. */
  metenSinds: string | null;
  kpi: {
    actief: KpiWaarde;
    gemiddeldPerDag: KpiWaarde;
    weergaven: KpiWaarde;
    acties: KpiWaarde;
    nieuw: KpiWaarde;
  };
  trend: { dag: string; actief: number; weergaven: number; acties: number }[];
  /** Events per uur van de dag (Nederlandse tijd) in de periode. */
  uren: number[];
  tools: ToolRij[];
  signalen: {
    toegangGeweigerd: Signaal[];
    fouten: Signaal[];
    deellinks: Signaal[];
    nieuwGeklikt: { melding: string; titel: string; aantal: number }[];
  };
  retentie: { week: number; cohort: number; terug: number }[];
}

/** Alles wat iemand in een tool deed: elk event behalve paginaweergaven en signalen. */
function actiesVan(t: ToolTotaal | undefined): number {
  if (!t) return 0;
  return Object.entries(t.events).reduce((som, [naam, ev]) => som + (isSignaal(naam) ? 0 : ev.aantal), 0);
}

function totaalActies(totaal: Totaal): number {
  return Object.values(totaal.tools).reduce((som, t) => som + actiesVan(t), 0);
}

function heeftGebruik(t: ToolTotaal | undefined): boolean {
  return Boolean(t && (t.weergaven > 0 || Object.keys(t.events).length > 0));
}

function soortVan(tool: string): ToolRij["soort"] {
  if (ALLE_TOOLS.some((t) => t.href === tool)) return "tool";
  return tool.startsWith("/share/") ? "deellink" : "plek";
}

function signalen(totaal: Totaal, naam: string): Signaal[] {
  return Object.entries(totaal.tools)
    .map(([tool, t]) => ({ tool, naam: toolNaam(tool), aantal: t.events[naam]?.aantal ?? 0 }))
    .filter((s) => s.aantal > 0)
    .sort((a, b) => b.aantal - a.aantal);
}

export function maakRapport({
  dagen,
  register,
  periode,
  vandaag,
  metenSinds,
}: {
  dagen: Map<string, DagTotaal>;
  register: GebruikersRegister;
  periode: Periode;
  vandaag: string;
  metenSinds: string | null;
}): Rapport {
  const van = dagPlus(vandaag, -(periode - 1));
  const vorigeTot = dagPlus(van, -1);
  const vorigeVan = dagPlus(vorigeTot, -(periode - 1));
  const periodeDagen = dagenVanTot(van, vandaag);
  const vorigeDagen = dagenVanTot(vorigeVan, vorigeTot);
  const dag = (d: string) => dagen.get(d);

  const nu = voegAllesSamen(periodeDagen.map(dag).filter((d): d is DagTotaal => Boolean(d)));
  const vorig = voegAllesSamen(vorigeDagen.map(dag).filter((d): d is DagTotaal => Boolean(d)));

  const weergaven = (t: Totaal) => Object.values(t.tools).reduce((som, x) => som + x.weergaven, 0);
  const gemiddeld = (lijst: string[]) =>
    lijst.length === 0 ? 0 : Math.round((lijst.reduce((som, d) => som + (dag(d)?.gebruikers.length ?? 0), 0) / lijst.length) * 10) / 10;
  const nieuwIn = (a: string, b: string) => Object.values(register).filter((h) => h.eerste >= a && h.eerste <= b).length;

  // Laatste gebruik per tool, over het hele venster.
  const laatst = new Map<string, string>();
  const venster = [...dagen.keys()].sort();
  for (const d of venster) {
    for (const [tool, t] of Object.entries(dagen.get(d)!.tools)) if (heeftGebruik(t)) laatst.set(tool, d);
  }
  const negentigGemeten = metenSinds !== null && dagenTussen(metenSinds, vandaag) >= 89;
  const grens90 = dagPlus(vandaag, -89);

  const toolSleutels = new Set<string>([...ALLE_TOOLS.map((t) => t.href), ...Object.keys(nu.tools), ...Object.keys(vorig.tools)]);
  const tools: ToolRij[] = [...toolSleutels].map((tool) => {
    const t = nu.tools[tool];
    const v = vorig.tools[tool];
    const gebruikersNu = t?.gebruikers ?? [];
    const nieuw = gebruikersNu.filter((g) => (register[g]?.tools[tool] ?? "") >= van).length;
    const terugkerend = gebruikersNu.filter((g) => {
      const eerste = register[g]?.tools[tool];
      return eerste !== undefined && eerste < van;
    }).length;
    const events: EventRij[] = Object.entries(t?.events ?? {})
      .filter(([naam]) => !isSignaal(naam))
      .map(([naam, ev]) => ({
        naam,
        label: eventLabel(naam),
        omschrijving: isEventNaam(naam) ? EVENTS[naam].omschrijving : "Onbekend event",
        aantal: ev.aantal,
        gebruikers: ev.gebruikers.length,
        eig: Object.fromEntries(
          Object.entries(ev.eig).map(([sleutel, waarden]) => [
            sleutel,
            Object.entries(waarden)
              .map(([waarde, aantal]) => ({ waarde, naam: waardeNaam(naam, sleutel, waarde), aantal }))
              .sort((a, b) => b.aantal - a.aantal),
          ])
        ),
      }))
      .sort((a, b) => b.aantal - a.aantal || a.naam.localeCompare(b.naam));
    const laatstGebruikt = laatst.get(tool) ?? null;
    const soort = soortVan(tool);
    return {
      tool,
      naam: toolNaam(tool),
      soort,
      weergaven: t?.weergaven ?? 0,
      weergavenVorige: v?.weergaven ?? 0,
      gebruikers: gebruikersNu.length,
      gebruikersVorige: v?.gebruikers.length ?? 0,
      acties: actiesVan(t),
      actiesVorige: actiesVan(v),
      nieuw,
      terugkerend,
      laatstGebruikt,
      zonderGebruik90: soort === "tool" && negentigGemeten && (laatstGebruikt === null || laatstGebruikt < grens90),
      nietGebeurd: (EVENTS_PER_TOOL[tool] ?? []).filter((naam) => !t?.events[naam]).map(eventLabel),
      events,
      paden: Object.entries(t?.paden ?? {})
        .map(([pad, aantal]) => ({ pad, aantal }))
        .sort((a, b) => b.aantal - a.aantal),
    };
  });
  tools.sort((a, b) => b.weergaven - a.weergaven || b.gebruikers - a.gebruikers || a.naam.localeCompare(b.naam, "nl"));

  // Retentie: van wie in het venster voor het eerst kwam, wie kwam terug in week 1, 4 en 12?
  const actiefOp = new Map(venster.map((d) => [d, new Set(dagen.get(d)!.gebruikers)]));
  const vensterStart = dagPlus(vandaag, -(VENSTER_DAGEN - 1));
  const retentie = RETENTIE_WEKEN.map((week) => {
    let cohort = 0;
    let terug = 0;
    for (const [g, h] of Object.entries(register)) {
      if (h.eerste < vensterStart) continue;
      const start = dagPlus(h.eerste, 7 * week);
      const eind = dagPlus(start, 6);
      if (eind >= vandaag) continue;
      cohort += 1;
      if (dagenVanTot(start, eind).some((d) => actiefOp.get(d)?.has(g))) terug += 1;
    }
    return { week, cohort, terug };
  });

  const nieuwGeklikt = Object.values(nu.tools)
    .flatMap((t) => Object.entries(t.events.nieuw_geklikt?.eig.melding ?? {}))
    .reduce((acc, [melding, aantal]) => acc.set(melding, (acc.get(melding) ?? 0) + aantal), new Map<string, number>());

  return {
    vandaag,
    periode: { van, tot: vandaag, dagen: periode },
    vorige: { van: vorigeVan, tot: vorigeTot },
    metenSinds,
    kpi: {
      actief: { nu: nu.gebruikers.length, vorige: vorig.gebruikers.length },
      gemiddeldPerDag: { nu: gemiddeld(periodeDagen), vorige: gemiddeld(vorigeDagen) },
      weergaven: { nu: weergaven(nu), vorige: weergaven(vorig) },
      acties: { nu: totaalActies(nu), vorige: totaalActies(vorig) },
      nieuw: { nu: nieuwIn(van, vandaag), vorige: nieuwIn(vorigeVan, vorigeTot) },
    },
    trend: periodeDagen.map((d) => {
      const t = dag(d);
      return {
        dag: d,
        actief: t?.gebruikers.length ?? 0,
        weergaven: t ? weergaven(t) : 0,
        acties: t ? totaalActies(t) : 0,
      };
    }),
    uren: nu.uren,
    tools,
    signalen: {
      toegangGeweigerd: signalen(nu, "toegang_geweigerd"),
      fouten: signalen(nu, "fout_getoond"),
      deellinks: signalen(nu, "deellink_bekeken"),
      nieuwGeklikt: [...nieuwGeklikt.entries()]
        .map(([melding, aantal]) => ({ melding, titel: NIEUW.find((i) => i.id === melding)?.titel ?? melding, aantal }))
        .sort((a, b) => b.aantal - a.aantal),
    },
    retentie,
  };
}

/** Events die geen handeling in een tool zijn (voor de tabel per tool). */
export function isSignaal(naam: string): boolean {
  return SIGNALEN.has(naam) || naam === PAGINA_BEKEKEN;
}
