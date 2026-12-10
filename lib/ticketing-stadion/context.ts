/**
 * De data van Ticketing Stadion als tekst voor de chat: precies wat op de
 * pagina staat, zodat de antwoorden daarop aansluiten. Puur, zodat het te
 * testen is.
 *
 * De vrije stoelen gaan mee als groepjes per rij (vak, rij, van–tot), zodat
 * vragen als "hoeveel plekken voor twee naast elkaar zijn er nog?" exact te
 * beantwoorden zijn, ook per vak of rij.
 */

import { SEAT_CODE, type SeatMaps } from "../aangrenzende-stoelen/seat-map";
import type { Occupancy } from "../ticketing-herdgang/occupancy";
import type { StadionMatchData, StadionOverview } from "./load";
import type { Recette } from "./recette";
import { soldBy } from "./summary";

/** Een rij vrije stoelen naast elkaar: opeenvolgende nummers, geen trap ertussen. */
export interface FreeRun {
  area: string;
  row: number;
  from: number;
  to: number;
  size: number;
}

export function freeRuns(maps: SeatMaps): FreeRun[] {
  const runs: FreeRun[] = [];
  for (const [area, rows] of Object.entries(maps)) {
    for (const [row, firstSeat, codes] of rows) {
      let start = -1;
      for (let i = 0; i <= codes.length; i++) {
        const free = i < codes.length && (codes[i] === SEAT_CODE.vrij || codes[i] === SEAT_CODE.resale);
        if (free && start < 0) start = i;
        if (!free && start >= 0) {
          runs.push({ area, row, from: firstSeat + start, to: firstSeat + i - 1, size: i - start });
          start = -1;
        }
      }
    }
  }
  return runs;
}

const nl = new Intl.NumberFormat("nl-NL");
const pct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : "–");

function occupancyLine(o: Occupancy): string {
  return `capaciteit ${nl.format(o.capacity)}, verkocht ${nl.format(o.sold)} (${pct(o.sold, o.capacity)}), gereserveerd ${nl.format(o.reserved)}, in de resale ${nl.format(o.resale)}, vrij ${nl.format(o.free)}`;
}

/** Bereikt `n` plekken voor `groupSize` mensen naast elkaar in een groepje van `size`? */
function seatingsFor(size: number, groupSize: number): number {
  return Math.floor(size / groupSize);
}

export function matchContext(
  data: StadionMatchData,
  compared: { name: string; season: string; eventDate: string; perOffset: Record<string, number>; total: number }[]
): string {
  const { match, pace, comparison } = data;
  const runs = freeRuns(data.seatMaps);
  const lines: string[] = [];

  lines.push(
    `WEDSTRIJD: ${match.name ?? "onbekend"}, ${match.eventDate ?? "datum onbekend"} (${data.played ? "GESPEELD: alle cijfers zijn de eindstand" : `${match.daysOut} dagen tot de aftrap`})`
  );
  if (data.played && !data.seatSource) {
    lines.push("Van deze wedstrijd is de eindstand per stoel niet bewaard: bezetting, vrije stoelen en aanbod per vak zijn onbekend (staan hieronder op 0). Alleen de verkoop per dag, de recette en de vergelijking kloppen.");
  }
  lines.push(`Totaal (vakken op de plattegrond, zonder rolstoelvakken, vak MM alleen voor het open deel): ${occupancyLine(match.total)}`);
  if (match.wheelchairTotal?.capacity) {
    lines.push(`Rolstoelvakken (niet in het totaal): ${occupancyLine(match.wheelchairTotal)}`);
  }
  const flex = match.flexArea;
  if (flex) {
    lines.push(
      flex.state === "open"
        ? `Vak MM (normaal deel van het uitvak): OPEN, telt mee met ${flex.capacity} plaatsen; ${flex.sold} verkocht, ${flex.free} vrij${flex.locked ? `, waarvan ${flex.locked} nog niet vrijgegeven (Ticketing geeft MM in tranches vrij)` : ""}.`
        : flex.state === "dicht"
          ? `Vak MM: DICHT, hoort bij het uitvak (${flex.capacity} plaatsen) en telt niet mee in de capaciteit.`
          : "Vak MM staat niet in de stoelenkaart van deze wedstrijd."
    );
  }
  if (match.otherTotal.sold + match.otherTotal.reserved > 0) {
    lines.push(`Niet meegeteld (parkeren en vakken buiten de plattegrond): ${nl.format(match.otherTotal.sold)} verkocht, ${nl.format(match.otherTotal.reserved)} gereserveerd`);
  }
  if (pace) {
    lines.push(`Verkooptempo: vandaag ${nl.format(pace.today)}, laatste 7 dagen ${nl.format(pace.last7Days)}, totaal tot nu volgens de verkoop per dag ${nl.format(pace.toDate)}`);
  }
  if (comparison.sameOpponent) {
    const r = comparison.sameOpponent;
    lines.push(`Vergelijking zelfde tegenstander: ${r.name} (${r.season}, ${r.eventDate}) had op ${match.daysOut} dagen voor de aftrap ${nl.format(r.soldBy)} verkocht, eindstand ${nl.format(r.total)}; deze wedstrijd nu ${nl.format(comparison.soldBy)}`);
  }
  if (comparison.previousSeason) {
    const r = comparison.previousSeason;
    lines.push(`Vergelijking gemiddelde ${r.season}: ${nl.format(r.soldBy)} verkocht op dit moment over ${r.matches} thuiswedstrijden, eindstand gemiddeld ${nl.format(r.total)}; deze wedstrijd nu ${nl.format(comparison.soldBy)}`);
  }

  const sizes = new Map<number, number>();
  for (const run of runs) sizes.set(run.size, (sizes.get(run.size) ?? 0) + 1);
  const pairs = runs.reduce((sum, run) => sum + seatingsFor(run.size, 2), 0);
  lines.push("");
  lines.push("VRIJE STOELEN NAAST ELKAAR (genummerde vakken; vrij of alleen in de resale)");
  lines.push(
    `Groepjes per grootte: ${[...sizes.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([size, count]) => `${count}× ${size}`)
      .join(", ") || "geen"}`
  );
  lines.push(`Groepjes van precies 2 ("tweetjes"): ${sizes.get(2) ?? 0}. Plekken voor 2 mensen naast elkaar als je grotere groepjes opsplitst: ${pairs}.`);

  lines.push("");
  lines.push("PER VAK: capaciteit | verkocht | gereserveerd | resale | vrij | bezetting | groepjes vrije stoelen (rij: stoelen)");
  const runsByArea = new Map<string, FreeRun[]>();
  for (const run of runs) runsByArea.set(run.area, [...(runsByArea.get(run.area) ?? []), run]);
  for (const area of match.areas) {
    const areaRuns = runsByArea.get(area.area) ?? [];
    const groups = areaRuns.length
      ? areaRuns.map((r) => (r.size === 1 ? `r${r.row}:${r.from}` : `r${r.row}:${r.from}-${r.to}`)).join(" ")
      : area.standing
        ? "staanvak"
        : "geen";
    lines.push(
      `${area.area} | ${area.capacity} | ${area.sold} | ${area.reserved} | ${area.resale} | ${area.free} | ${pct(area.sold, area.capacity)}${area.sellable === 0 && area.capacity > 0 ? " (niet te koop)" : ""} | ${groups}`
    );
  }

  lines.push("");
  lines.push(...recetteLines(data.recette));

  const supply = (data.supply ?? []).filter((point) => point.free !== null && point.resale !== null);
  if (supply.length) {
    lines.push("");
    lines.push("AANBOD PER DAG (stand aan het eind van de dag, vandaag = nu; alle vakken samen): datum: vrije verkoop + resale = totaal te koop");
    lines.push(`Vastgelegd sinds ${supply[0].date}; eerdere dagen zijn niet bekend.`);
    lines.push(
      supply
        .map((point) => `${point.date}: ${point.free} + ${point.resale} = ${(point.free ?? 0) + (point.resale ?? 0)}`)
        .join(" | ")
    );
  }

  if (data.sales && match.eventDate) {
    lines.push("");
    lines.push("VERKOOP PER DAG (dagen voor de aftrap: aantal; 0 = wedstrijddag)");
    lines.push(offsetLine(data.sales.perOffset));
  }
  for (const other of compared) {
    lines.push(`Ter vergelijking in de grafiek: ${other.name} (${other.season}, ${other.eventDate}), eindstand ${nl.format(other.total)}, op ${match.daysOut} dagen voor de aftrap ${nl.format(soldBy(other.perOffset, match.daysOut))}`);
    lines.push(offsetLine(other.perOffset));
  }

  lines.push("");
  lines.push(`Stand stoelstatus: ${data.seats.caughtUpAt ?? "onbekend"}; verkoop per dag: ${data.salesStatus.updatedAt ?? "onbekend"}.`);
  if (!data.seats.capacityComplete || !data.seats.reservationComplete) {
    lines.push("Let op: capaciteit en reserveringen worden nog aangevuld; cijfers kunnen afwijken.");
  }
  return lines.join("\n");
}

function offsetLine(perOffset: Record<string, number>): string {
  return Object.entries(perOffset)
    .map(([offset, count]) => [Number(offset), count] as const)
    .filter(([offset, count]) => Number.isFinite(offset) && count > 0)
    .sort((a, b) => b[0] - a[0])
    .map(([offset, count]) => `${offset}:${count}`)
    .join(" ");
}

export function overviewContext(overview: StadionOverview): string {
  const lines: string[] = ["KOMENDE THUISWEDSTRIJDEN VAN PSV IN HET PHILIPS STADION"];
  for (const m of overview.matches) {
    lines.push("");
    lines.push(`${m.name ?? "onbekend"}, ${m.eventDate ?? "datum onbekend"} (${m.daysOut} dagen tot de aftrap)`);
    lines.push(`  ${occupancyLine(m.total)}`);
    if (m.flexArea && m.flexArea.state !== "onbekend") {
      lines.push(`  Vak MM: ${m.flexArea.state === "open" ? `open, ${m.flexArea.capacity} plaatsen (${m.flexArea.sold} verkocht)` : "dicht (bij het uitvak)"}`);
    }
    if (m.pace) lines.push(`  Verkocht vandaag ${m.pace.today}, laatste 7 dagen ${m.pace.last7Days}`);
    const { sameOpponent, previousSeason } = m.comparison;
    if (sameOpponent) {
      lines.push(`  Vorige keer tegen deze tegenstander (${sameOpponent.name}, ${sameOpponent.season}): ${sameOpponent.soldBy} op hetzelfde moment, eindstand ${sameOpponent.total}; nu ${m.comparison.soldBy}`);
    }
    if (previousSeason) {
      lines.push(`  Gemiddelde ${previousSeason.season}: ${previousSeason.soldBy} op hetzelfde moment, eindstand ${previousSeason.total}; nu ${m.comparison.soldBy}`);
    }
    const mostFree = [...m.areas].sort((a, b) => b.free - a.free).slice(0, 8);
    lines.push(`  Vakken met de meeste vrije plaatsen: ${mostFree.map((a) => `${a.area} ${a.free}`).join(", ") || "geen"}`);
  }
  lines.push("");
  lines.push(`Stand stoelstatus: ${overview.seats.caughtUpAt ?? "onbekend"}; verkoop per dag: ${overview.sales.updatedAt ?? "onbekend"}.`);
  return lines.join("\n");
}

const euro = new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR" });

function money(cents: number | null): string {
  return cents === null ? "onbekend" : euro.format(cents / 100);
}

function share(value: number | null): string {
  return value === null ? "onbekend" : `${Math.round(value * 100)}%`;
}

/** De recette in een paar regels, voor de chat. */
export function recetteLines(recette: Recette | null): string[] {
  if (!recette) return ["RECETTE: nog niet bekend (de verkoop per dag wordt opnieuw ingelezen met bedragen)."];
  const { free, resale } = recette;
  return [
    "RECETTE (bedragen incl. btw; vrije verkoop en resale, zonder seizoenkaarten en vrijkaarten)",
    `Recette ${money(recette.recetteCents)}, target ${money(recette.targetCents)}${recette.customTarget ? " (aangepast voor deze wedstrijd)" : ""}, status (target − recette) ${money(recette.statusCents)}.`,
    `Vrije verkoop: ${nl.format(free.sold)} verkocht van ${nl.format(free.offered)} aangeboden (${share(free.soldShare)}), opbrengst ${money(free.revenueCents)}, gem. prijs ${money(free.averageCents)}; nog ${nl.format(free.available)} vrij. Potentie ${money(free.potentialCents)}, xOVV (${share(recette.uptake)} afname) ${money(free.expectedCents)}, voortgang t.o.v. xOVV ${share(free.progressShare)}.`,
    `Resale: ${nl.format(resale.sold)} verkocht, opbrengst ${money(resale.revenueCents)}, gem. prijs ${money(resale.averageCents)}; nu ${nl.format(resale.offered)} aangeboden (waarde ${money(resale.offeredValueCents)}, gem. ${money(resale.offeredAverageCents)}); ${share(resale.soldShare)} van verkocht + aangeboden is verkocht. Minimum resale-target ${money(resale.minimumTargetCents)}, verwacht resale-target ${money(resale.expectedTargetCents)}, tekort ${money(resale.shortfallCents)}.`,
  ];
}

