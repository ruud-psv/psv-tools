import { categorizeProduct, matchSubCategory } from "@/lib/ringside/ticket-events";

/**
 * De wedstrijden van PSV 1, Jong PSV en PSV Vrouwen in een week, voor de rij
 * bovenaan Contactdruk en als context voor het advies (een pre-match-mail
 * hoort bij een wedstrijd en ligt dan vast).
 *
 * Bron: de producten uit Ringside (ticketverkoop). Daar staan de
 * thuiswedstrijden in, en uitwedstrijden waarvoor PSV zelf tickets verkoopt.
 * Een uitwedstrijd zonder kaartverkoop via PSV ontbreekt dus.
 *
 * Puur: de producten komen van `readKnownProducts()`.
 */

export type Team = "PSV 1" | "Jong PSV" | "PSV Vrouwen";

export interface Wedstrijd {
  dag: string;
  /** UU:MM, als het tijdstip bekend is. */
  tijd?: string;
  team: Team;
  naam: string;
  thuis: boolean;
}

const AMSTERDAM = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Amsterdam",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Dag en tijd uit een Ringside-datum: lokale tijd, met of zonder offset; in UTC ("Z") omgerekend. */
export function dagEnTijd(eventDate: string): { dag: string; tijd?: string } | null {
  const d = eventDate.trim();
  if (/Z$/i.test(d)) {
    const datum = new Date(d);
    if (Number.isNaN(datum.getTime())) return null;
    const p = Object.fromEntries(AMSTERDAM.formatToParts(datum).map((x) => [x.type, x.value]));
    return { dag: `${p.year}-${p.month}-${p.day}`, tijd: `${p.hour}:${p.minute}` };
  }
  const m = d.match(/^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/);
  if (!m) return null;
  return { dag: m[1], ...(m[2] && m[2] !== "00:00" && { tijd: m[2] }) };
}

function teamVan(naam: string): Team {
  const sub = matchSubCategory(naam);
  return sub === "Jong PSV" ? "Jong PSV" : sub === "PSV Vrouwen" ? "PSV Vrouwen" : "PSV 1";
}

/** Thuis als de PSV-ploeg voorop staat. */
function isThuis(naam: string, team: Team): boolean {
  const n = naam.trim().toLowerCase();
  if (team === "Jong PSV") return n.startsWith("jong psv");
  if (team === "PSV Vrouwen") return n.startsWith("psv vrouwen");
  return /^psv\s*[-–]/.test(n);
}

export function wedstrijdenUit(producten: { name: string; eventDate: string }[], van: string, tot: string): Wedstrijd[] {
  const gezien = new Set<string>();
  const uit: Wedstrijd[] = [];
  for (const p of producten) {
    const naam = (p.name ?? "").trim();
    if (!naam || categorizeProduct(null, naam) !== "Wedstrijden") continue;
    const moment = dagEnTijd(p.eventDate ?? "");
    if (!moment || moment.dag < van || moment.dag > tot) continue;
    // Eén wedstrijd kan meerdere producten hebben (losse kaart, parkeren…): op naam en dag ontdubbelen.
    const sleutel = `${moment.dag}|${naam.toLowerCase()}`;
    if (gezien.has(sleutel)) continue;
    gezien.add(sleutel);
    const team = teamVan(naam);
    uit.push({ ...moment, team, naam, thuis: isThuis(naam, team) });
  }
  return uit.sort((a, b) => a.dag.localeCompare(b.dag) || (a.tijd ?? "").localeCompare(b.tijd ?? ""));
}
