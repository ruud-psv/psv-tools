/**
 * Dagen en uren in Nederlandse tijd. Een dag in de cijfers loopt van 00.00 tot
 * 00.00 uur in Eindhoven, niet in UTC.
 */

const FORMAAT = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Amsterdam",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  hourCycle: "h23",
});

/** De dag (JJJJ-MM-DD) en het uur (00–23) van een moment, in Nederlandse tijd. */
export function dagEnUur(moment: Date): { dag: string; uur: string } {
  const delen = Object.fromEntries(FORMAAT.formatToParts(moment).map((p) => [p.type, p.value]));
  return { dag: `${delen.year}-${delen.month}-${delen.day}`, uur: delen.hour.padStart(2, "0") };
}

const DAG = /^\d{4}-\d{2}-\d{2}$/;

export function isDag(waarde: string): boolean {
  return DAG.test(waarde) && Number.isFinite(Date.parse(`${waarde}T00:00:00Z`));
}

/** `dag` plus `n` kalenderdagen (`n` mag negatief zijn). */
export function dagPlus(dag: string, n: number): string {
  const d = new Date(`${dag}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Aantal dagen van `van` tot `tot` (positief als `tot` later is). */
export function dagenTussen(van: string, tot: string): number {
  return Math.round((Date.parse(`${tot}T00:00:00Z`) - Date.parse(`${van}T00:00:00Z`)) / 86_400_000);
}

/** De dagen van `van` tot en met `tot`, oplopend. */
export function dagenVanTot(van: string, tot: string): string[] {
  const uit: string[] = [];
  for (let d = van; d <= tot; d = dagPlus(d, 1)) uit.push(d);
  return uit;
}
