/**
 * Tijden op een kaart, volgens Het Rood-Witte Boekje: "dinsdag 8 december,
 * 21.00 uur", altijd in Nederlandse tijd. Het jaartal alleen als het niet dit
 * jaar is.
 */

const TZ = "Europe/Amsterdam";

function delen(datum: Date): Record<string, string> {
  const fmt = new Intl.DateTimeFormat("nl-NL", {
    timeZone: TZ,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  return Object.fromEntries(fmt.formatToParts(datum).map((p) => [p.type, p.value]));
}

export function formatMoment(datum: Date, nu: Date = new Date()): string {
  const p = delen(datum);
  const jaar = p.year !== delen(nu).year ? ` ${p.year}` : "";
  return `${p.weekday} ${p.day} ${p.month}${jaar}, ${p.hour}.${p.minute} uur`;
}

/** Hoeveel minuten Amsterdam voorloopt op UTC op dit moment (60 of 120). */
function offsetMinuten(utcMs: number): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: TZ,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    })
      .formatToParts(new Date(utcMs))
      .map((x) => [x.type, x.value])
  );
  const alsUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
  return Math.round((alsUtc - Math.floor(utcMs / 60_000) * 60_000) / 60_000);
}

/**
 * "JJJJ-MM-DD UU:MM[:SS]" in Nederlandse tijd naar een Date, of null.
 * Zo geeft Maileon het verzendmoment.
 */
export function vanAmsterdam(lokaal: string): Date | null {
  const m = lokaal.trim().match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return null;
  const [, j, mnd, d, u, min, s] = m;
  const alsUtc = Date.UTC(+j, +mnd - 1, +d, +u, +min, +(s ?? 0));
  // Twee keer: rond de wisseling van zomer- naar wintertijd klopt de eerste schatting niet altijd.
  let t = alsUtc - offsetMinuten(alsUtc) * 60_000;
  t = alsUtc - offsetMinuten(t) * 60_000;
  return new Date(t);
}
