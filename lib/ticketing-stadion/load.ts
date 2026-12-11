/**
 * Het laden van de data van Ticketing Stadion: het overzicht en één
 * wedstrijd. Gedeeld door de pagina's, de openbare deellink en de chat, zodat
 * die allemaal precies dezelfde cijfers zien.
 *
 * Leest alleen wat de crons al hebben klaargezet; er gaat geen verzoek naar
 * Ringside. Geen persoonsgegevens: alleen aantallen en per stoel of hij vrij is.
 */

import { countFreeGroups } from "../aangrenzende-stoelen/neighbors";
import { buildSeatMaps, type SeatMaps } from "../aangrenzende-stoelen/seat-map";
import { todayInAmsterdam, toNeighborInput, type EventSeatState } from "../ringside/seat-state";
import {
  isSeatIngestLocked,
  readArchivedEventSeats,
  readEventSeats,
  readSeatArchiveIndex,
  readSeatIndex,
  readSeatState,
} from "../ringside/seat-store";
import { readMatchSales, readState as readSalesState, type EventSales } from "../ringside/store";
import { totalOf } from "../ringside/sales-series";
import { computeRecette } from "./recette";
import { readRecetteSettings, settingsFor } from "./recette-store";
import { buildStadionSummaryFromIndex, readStadionSummary, readSupplyHistory } from "./store";
import { emptySupplyHistory, supplySeries, type SupplyDays } from "./supply-history";
import {
  comparableMatches,
  compareMatch,
  daysUntil,
  freeSeatsFromMaps,
  gaRows,
  resaleSummary,
  isHomeMatchSales,
  isStadiumStand,
  salesPace,
  summarizeMatch,
} from "./summary";

export const EVENT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export async function loadStadionOverview() {
  const [seatState, salesState, sales, stored, archive] = await Promise.all([
    readSeatState(),
    readSalesState(),
    readMatchSales(),
    readStadionSummary(),
    // Alleen voor de exportknop bij gespeelde wedstrijden; een fout mag het overzicht niet breken.
    readSeatArchiveIndex().catch(() => ({})),
  ]);
  const summary = stored ?? (await buildStadionSummaryFromIndex(await readSeatIndex()));
  const today = todayInAmsterdam();

  const matches = Object.values(summary.matches)
    .map((match) => ({ match, daysOut: daysUntil(match.eventDate, today) }))
    .filter((entry): entry is { match: typeof entry.match; daysOut: number } => entry.daysOut !== null && entry.daysOut >= 0)
    .sort((a, b) => (a.match.eventDate ?? "").localeCompare(b.match.eventDate ?? ""))
    .map(({ match, daysOut }) => {
      const own = sales[match.eventId];
      return {
        eventId: match.eventId,
        name: match.name,
        eventDate: match.eventDate,
        daysOut,
        total: match.total,
        otherTotal: match.otherTotal,
        areas: match.areas,
        wheelchairTotal: match.wheelchairTotal,
        flexArea: match.flexArea,
        pace: own ? salesPace(own.perOffset, daysOut) : null,
        comparison: compareMatch(match, daysOut, sales),
      };
    });

  return {
    matches,
    /** Gespeelde wedstrijden waarvan de eindstand per stoel bewaard is (voor de export). */
    archived: Object.keys(archive),
    summaryAt: summary.generatedAt,
    seats: {
      ready: seatState.manifestsComplete && seatState.salesComplete,
      capacityComplete: seatState.capacityComplete,
      reservationComplete: seatState.reservationComplete,
      caughtUpAt: seatState.caughtUpAt,
      running: isSeatIngestLocked(seatState),
      lastError: seatState.lastError,
    },
    sales: {
      complete: salesState.salesComplete,
      updatedAt: salesState.updatedAt || null,
      lastError: salesState.lastError,
    },
  };
}

export type StadionOverview = Awaited<ReturnType<typeof loadStadionOverview>>;

/**
 * Waar de stoelen van een wedstrijd vandaan komen: de stoelstatus van een
 * komende wedstrijd (`live`), de bewaarde eindstand van een gespeelde
 * (`archief`), of niets (`null`: gespeeld voordat de eindstand bewaard werd).
 */
export type SeatSource = "live" | "archief" | null;

/**
 * Eén thuiswedstrijd, komend of gespeeld, of `null` als hij onbekend is.
 *
 * Van een gespeelde wedstrijd is de eindstand per stoel alleen bewaard vanaf
 * 13 november 2026. Daarvoor is er wel de verkoop per dag: dan heeft de pagina
 * verkoop, recette en vergelijking, maar geen stoelen (`seatSource: null`).
 */
export async function loadStadionMatch(eventId: string) {
  const [liveEvent, seatState, salesState, sales, supplyHistory, recetteSettings] = await Promise.all([
    readEventSeats(eventId),
    readSeatState(),
    readSalesState(),
    readMatchSales(),
    // Een kapot bestand mag de pagina niet breken; dan alleen de stand van nu.
    readSupplyHistory().catch(() => emptySupplyHistory()),
    readRecetteSettings(),
  ]);
  const own = sales[eventId];
  const archived = liveEvent ? null : await readArchivedEventSeats(eventId).catch(() => null);
  const seatSource: SeatSource = liveEvent ? "live" : archived ? "archief" : null;
  if (!seatSource && !(own && isHomeMatchSales(own))) return null;
  // Zonder stoelen een lege stoelstatus: dan staat alles op 0 en verbergt de pagina die delen.
  const event: EventSeatState = liveEvent ??
    archived ?? { eventId, name: own!.name, eventDate: own!.eventDate, seats: {}, tickets: {} };

  const match = summarizeMatch(event);
  const today = todayInAmsterdam();
  const daysLeft = daysUntil(match.eventDate ?? own?.eventDate ?? null, today);
  const played = daysLeft !== null && daysLeft < 0;
  const daysOut = Math.max(daysLeft ?? 0, 0);

  // Vandaag is de stand van nu, net als de cijfers erboven; de cron legt hem
  // pas na zijn volgende run vast. Na de wedstrijd komt er niets meer bij.
  const supplyDays: SupplyDays = {
    ...supplyHistory.matches[eventId]?.days,
    ...(seatSource === "live" && !played ? { [today]: [match.total.free, match.total.resale] } : {}),
  };

  // Alle vakken op de plattegrond, ook die Aangrenzende stoelen uitsluit.
  const { seats, tickets } = toNeighborInput(event);
  const allMaps = buildSeatMaps(seats, tickets, [], { includeExcluded: true });
  const seatMaps: SeatMaps = {};
  for (const [area, rows] of Object.entries(allMaps)) if (isStadiumStand(area)) seatMaps[area] = rows;
  const freeGroups = countFreeGroups(freeSeatsFromMaps(seatMaps));

  return {
    match: { ...match, daysOut },
    /** De wedstrijd is gespeeld: de cijfers zijn de eindstand. */
    played,
    seatSource,
    seatMaps,
    freeGroups,
    /** Vakken met vrije plaatsen en hun inventaris in Ringside; zie `gaRows()`. */
    gaRows: gaRows(event),
    sales: own ? { perOffset: own.perOffset, total: own.total, season: own.season } : null,
    /**
     * Resale als eigen cijfer, los van de bezetting: doorverkocht (uit de
     * verkoop per dag) en nu aangeboden (stoelstatus). Een doorverkoop wisselt
     * alleen van eigenaar en maakt het stadion niet voller.
     */
    resale: resaleSummary(own ? totalOf(own.series.resale) : null, match.total.resale),
    /** Waaruit de vrije verkoop bestaat, per prijssoort; zie `StoredEvent.freeBreakdown`. */
    freeBreakdown: own?.freeBreakdown ?? null,
    /** `null` zolang de verkoop per dag nog geen bedragen heeft. */
    recette: computeRecette(own, match.areas, settingsFor(recetteSettings, eventId)),
    supply: supplySeries(supplyDays, match.eventDate),
    pace: own && !played ? salesPace(own.perOffset, daysOut) : null,
    comparison: compareMatch(match, daysOut, sales),
    comparable: comparableMatches(sales, eventId, match.eventDate ?? own?.eventDate ?? ""),
    seats: {
      capacityComplete: seatState.capacityComplete,
      reservationComplete: seatState.reservationComplete,
      gaComplete: seatState.gaComplete,
      caughtUpAt: seatState.caughtUpAt,
    },
    salesStatus: { complete: salesState.salesComplete, updatedAt: salesState.updatedAt || null },
  };
}

export type StadionMatchData = NonNullable<Awaited<ReturnType<typeof loadStadionMatch>>>;

/** Meer dan drie lijnen naast elkaar wordt onleesbaar. */
export const MAX_COMPARISONS = 3;

/** De verkoop per dag van een paar eerdere thuiswedstrijden, om naast een wedstrijd te leggen. */
export function pickSalesSeries(sales: Record<string, EventSales>, ids: string[]) {
  return ids
    .slice(0, MAX_COMPARISONS)
    .map((id) => sales[id])
    .filter((event): event is EventSales => Boolean(event) && isHomeMatchSales(event))
    .map(({ productId, name, eventDate, season, perOffset, total }) => ({
      productId,
      name,
      eventDate,
      season,
      perOffset,
      total,
    }));
}

/** `?ids=a,b,c` → opgeschoonde ids. */
export function parseIds(value: string | null): string[] {
  return (value ?? "")
    .split(",")
    .map((id) => id.trim().toLowerCase())
    .filter(Boolean)
    .slice(0, MAX_COMPARISONS);
}
