import type { PaidPhase } from "@/lib/paid-ads/types";

/**
 * CPA-doelen per team binnen een exploitatie, zoals het Paid Team ze afsprak.
 * Voor Kaartverkoop (Ticketing) verschilt het doel per team. Het team staat in
 * de naam van de campagne of de advertentieset; zonder team geldt de regel
 * zonder herkenning (PSV 1).
 *
 * Deze doelen gaan in de assistent op `/yves/paid-ads` voor het CPA-doel van
 * de exploitatie uit het dashboard. Een eigen resultaat met een eigen doel
 * (`./resultaten.ts`) gaat hier weer voor. Pure module.
 */

export interface CpaTeamDoel {
  /** Zoals het dashboard de exploitatie noemt (`resolveBusinessUnit`). */
  exploitatie: string;
  fase: PaidPhase;
  team: string;
  /** Woorden in de naam (kleine letters, zonder leestekens); leeg = de rest. */
  herkenning: string[];
  /** Euro per resultaat. */
  cpaDoel: number;
}

/** Specifiek eerst; de regel zonder herkenning als laatste. */
export const CPA_TEAM_DOELEN: CpaTeamDoel[] = [
  { exploitatie: "Ticketing", fase: "conversie", team: "PSV Vrouwen", herkenning: ["vrouwen"], cpaDoel: 2.11 },
  { exploitatie: "Ticketing", fase: "conversie", team: "Jong PSV", herkenning: ["jong psv", "jongpsv"], cpaDoel: 1.53 },
  { exploitatie: "Ticketing", fase: "conversie", team: "PSV 1", herkenning: [], cpaDoel: 3.19 },
];

function normaal(tekst: string): string {
  return ` ${tekst.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;
}

/** Het team en zijn CPA-doel voor deze campagne en advertentieset, of `null` als er geen afspraak is. */
export function teamDoelVoor(
  exploitatie: string,
  fase: PaidPhase,
  namen: string[],
  doelen: CpaTeamDoel[] = CPA_TEAM_DOELEN
): CpaTeamDoel | null {
  const tekst = normaal(namen.join(" "));
  const kandidaten = doelen.filter((d) => d.exploitatie === exploitatie && d.fase === fase);
  return (
    kandidaten.find((d) => d.herkenning.some((w) => tekst.includes(` ${w} `))) ??
    kandidaten.find((d) => d.herkenning.length === 0) ??
    null
  );
}

const euro = (n: number) =>
  `€ ${new Intl.NumberFormat("nl-NL", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)}`;

/** De afspraken in woorden, voor de instructies van de analyse en de chat. */
export function teamDoelenTekst(doelen: CpaTeamDoel[] = CPA_TEAM_DOELEN): string {
  const groepen = new Map<string, CpaTeamDoel[]>();
  for (const d of doelen) groepen.set(`${d.exploitatie}|${d.fase}`, [...(groepen.get(`${d.exploitatie}|${d.fase}`) ?? []), d]);
  return [...groepen.values()]
    .map((g) => {
      const rest = g.find((d) => d.herkenning.length === 0);
      const herkend = g.filter((d) => d.herkenning.length > 0);
      return (
        `${g[0].fase[0].toUpperCase()}${g[0].fase.slice(1)}campagnes van ${g[0].exploitatie} (Kaartverkoop) hebben een CPA-doel per team: ` +
        g.map((d) => `${d.team} ${euro(d.cpaDoel)}`).join(", ") +
        `. Het team staat in de naam van de campagne of advertentieset (${herkend.map((d) => `"${d.herkenning[0]}" is ${d.team}`).join(", ")})` +
        (rest ? `; anders ${rest.team}.` : ".")
      );
    })
    .join("\n");
}
