import type { Team, Wedstrijd } from "./wedstrijden";

/**
 * Wedstrijdagenda's in iCalendar-vorm (.ics), zoals FotMob ze per ploeg
 * aanbiedt ("Synchroniseren naar kalender"). Daar staan thuis- én
 * uitwedstrijden in, ook beker en Europees. De links staan in de vaardigheid
 * (Beheer > Vaardigheden), zodat je een link kunt vervangen zonder code.
 *
 * Puur: tekst in, wedstrijden uit. Het ophalen staat in `week.ts`.
 */

export interface Agenda {
  team: Team;
  url: string;
}

export const TEAMS: Team[] = ["PSV 1", "Jong PSV", "PSV Vrouwen"];

/** `webcal://` werkt in een agenda-app, maar ophalen gaat via https. */
export function agendaUrl(url: string): string {
  return url.trim().replace(/^webcal:\/\//i, "https://");
}

/** Regels die met een spatie of tab beginnen horen bij de regel ervoor (RFC 5545). */
function ontvouw(ics: string): string[] {
  return ics.replace(/\r\n/g, "\n").replace(/\n[ \t]/g, "").split("\n");
}

function ontsnap(waarde: string): string {
  return waarde.replace(/\\n/gi, " ").replace(/\\([,;\\])/g, "$1").trim();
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

/**
 * DTSTART als dag en tijd in Amsterdam. `20261205T154500Z` (of TZID=UTC) is
 * UTC en wordt omgerekend; anders is het lokale tijd, die we als Nederlandse
 * tijd nemen; `VALUE=DATE:20261205` is een hele dag.
 */
export function leesDtstart(params: string, waarde: string): { dag: string; tijd?: string } | null {
  const m = waarde.trim().match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!m) return null;
  const [, j, mnd, d, u, min, , z] = m;
  if (!u) return { dag: `${j}-${mnd}-${d}` };
  const tz = params.match(/TZID=([^;:]+)/i)?.[1];
  if (z || (tz && /^(utc|gmt|etc\/utc|etc\/gmt)$/i.test(tz))) {
    const datum = new Date(Date.UTC(+j, +mnd - 1, +d, +u, +min));
    const p = Object.fromEntries(AMSTERDAM.formatToParts(datum).map((x) => [x.type, x.value]));
    return { dag: `${p.year}-${p.month}-${p.day}`, tijd: `${p.hour}:${p.minute}` };
  }
  return { dag: `${j}-${mnd}-${d}`, tijd: `${u}:${min}` };
}

/**
 * Een wedstrijdnaam als "Thuis - Uit": "PSV vs Ajax", "PSV v Ajax" en een
 * gespeelde "PSV 2 - 1 Ajax" worden "PSV - Ajax". Een competitie of emoji
 * vooraan of achteraan (tussen haakjes of na een "|") valt eraf.
 */
export function wedstrijdNaam(summary: string): { naam: string; thuis: string; uit: string } | null {
  let s = summary.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "").replace(/\s+/g, " ").trim();
  s = s.replace(/\s*[|·].*$/, "").replace(/\s*\([^)]*\)\s*$/, "").trim();
  const score = s.match(/^(.+?)\s+\d+\s*[-–:]\s*\d+\s+(.+)$/);
  const delen = score ? [score[1], score[2]] : s.split(/\s+(?:vs\.?|v\.?|[-–])\s+/i);
  if (delen.length !== 2 || !delen[0].trim() || !delen[1].trim()) return null;
  const [thuis, uit] = delen.map((x) => x.trim());
  return { naam: `${thuis} - ${uit}`, thuis, uit };
}

function isPsv(naam: string): boolean {
  return /\bpsv\b/i.test(naam);
}

/** De wedstrijden uit één agenda, alleen tussen `van` en `tot`. */
export function leesAgenda(ics: string, team: Team, van: string, tot: string): Wedstrijd[] {
  const uit: Wedstrijd[] = [];
  let event: Record<string, { params: string; waarde: string }> | null = null;
  for (const regel of ontvouw(ics)) {
    if (/^BEGIN:VEVENT/i.test(regel)) event = {};
    else if (/^END:VEVENT/i.test(regel)) {
      const summary = event?.SUMMARY ? ontsnap(event.SUMMARY.waarde) : "";
      const start = event?.DTSTART ? leesDtstart(event.DTSTART.params, event.DTSTART.waarde) : null;
      const naam = summary ? wedstrijdNaam(summary) : null;
      if (start && naam && start.dag >= van && start.dag <= tot) {
        // Thuis als de PSV-ploeg voorop staat; staat PSV nergens, dan de naam zoals hij is.
        const thuis = isPsv(naam.thuis) || !isPsv(naam.uit);
        uit.push({ ...start, team, naam: naam.naam, thuis });
      }
      event = null;
    } else if (event) {
      const m = regel.match(/^([A-Z-]+)((?:;[^:]*)?):(.*)$/i);
      if (m) event[m[1].toUpperCase()] = { params: m[2], waarde: m[3] };
    }
  }
  return uit;
}

/**
 * Wedstrijden uit de agenda's en uit Ringside samen. Per ploeg per dag één
 * wedstrijd: de agenda gaat voor (die heeft ook de uitwedstrijden), Ringside
 * vult aan voor ploegen waarvan de agenda niets gaf.
 */
export function voegSamen(uitAgendas: Wedstrijd[], uitRingside: Wedstrijd[]): Wedstrijd[] {
  const gezien = new Set(uitAgendas.map((w) => `${w.team}|${w.dag}`));
  const samen = [...uitAgendas, ...uitRingside.filter((w) => !gezien.has(`${w.team}|${w.dag}`))];
  return samen.sort((a, b) => a.dag.localeCompare(b.dag) || (a.tijd ?? "").localeCompare(b.tijd ?? "") || TEAMS.indexOf(a.team) - TEAMS.indexOf(b.team));
}

/** "Team: link" per regel, zoals in het beheer. Onbekende ploegen en lege regels vallen af. */
export function agendasUitTekst(tekst: string): Agenda[] {
  const uit: Agenda[] = [];
  for (const regel of tekst.split("\n")) {
    const i = regel.indexOf(": ");
    if (i <= 0) continue;
    const team = TEAMS.find((t) => t.toLowerCase() === regel.slice(0, i).trim().toLowerCase());
    const url = regel.slice(i + 2).trim();
    if (team && url) uit.push({ team, url });
  }
  return uit;
}

export function agendasAlsTekst(agendas: Agenda[]): string {
  return agendas.map((a) => `${a.team}: ${a.url}`).join("\n");
}
