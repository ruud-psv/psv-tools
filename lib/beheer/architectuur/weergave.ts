/**
 * Kleine hulpjes voor Beheer > Architectuur: bytes, cron-schema's en groei in
 * gewone taal. Zonder afhankelijkheden, voor de browser en de tests.
 */

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const eenheden = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(eenheden.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const waarde = bytes / 1024 ** i;
  return `${waarde.toLocaleString("nl-NL", { maximumFractionDigits: waarde < 10 && i > 0 ? 1 : 0 })} ${eenheden[i]}`;
}

function tweeCijfers(n: number): string {
  return String(n).padStart(2, "0");
}

/** Een cron-expressie (UTC) als zin: "Elke 15 minuten", "Elke dag om 03.23 uur (UTC)". */
export function cronTekst(schema: string): string {
  if (schema === "handmatig") return "Met de hand";
  const delen = schema.trim().split(/\s+/);
  if (delen.length !== 5) return schema;
  const [min, uur, dag, maand, weekdag] = delen;
  const elkeDag = dag === "*" && maand === "*" && weekdag === "*";
  if (!elkeDag) return schema;
  const stap = (veld: string) => /^\*\/(\d+)$/.exec(veld)?.[1];
  if (stap(min) && uur === "*") return `Elke ${stap(min)} minuten`;
  if (/^\d+$/.test(min) && uur === "*") return min === "0" ? "Elk uur" : `Elk uur om :${tweeCijfers(Number(min))}`;
  if (/^\d+$/.test(min) && stap(uur)) return `Elke ${stap(uur)} uur`;
  if (/^\d+$/.test(min) && /^\d+$/.test(uur)) return `Elke dag om ${tweeCijfers(Number(uur))}.${tweeCijfers(Number(min))} uur (UTC)`;
  return schema;
}

/** Het verschil tussen twee groottes als tekst met teken: "+1,2 MB", "−300 KB", "gelijk". */
export function groeiTekst(nu: number, eerder: number | undefined): string | null {
  if (eerder === undefined) return null;
  const verschil = nu - eerder;
  if (verschil === 0) return "gelijk";
  return `${verschil > 0 ? "+" : "−"}${formatBytes(Math.abs(verschil))}`;
}

export function formatMoment(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "—";
  return d.toLocaleString("nl-NL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Amsterdam" });
}
