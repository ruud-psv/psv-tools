/** Getallen en tijden in het Nederlands voor de enquêtemoeheid-pagina. */

export function getal(n: number | null | undefined): string {
  return n === null || n === undefined || !Number.isFinite(n) ? "–" : n.toLocaleString("nl-NL");
}

export function decimaal(n: number | null | undefined, decimalen = 1): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "–";
  return n.toLocaleString("nl-NL", { minimumFractionDigits: decimalen, maximumFractionDigits: decimalen }).replace("-", "−");
}

export function procent(n: number | null | undefined, decimalen = 1): string {
  return n === null || n === undefined || !Number.isFinite(n) ? "–" : `${decimaal(n, decimalen)}%`;
}

/** Een aandeel (0–1) als procent. */
export function aandeel(n: number | null | undefined, decimalen = 1): string {
  return n === null || n === undefined ? "–" : procent(n * 100, decimalen);
}

export function pp(n: number | null | undefined, decimalen = 2): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "–";
  return `${n > 0 ? "+" : ""}${decimaal(n, decimalen)} pp`;
}

export function kLabel(k: number, max: number): string {
  return k >= max ? `${max}+` : String(k);
}

export function tijdstip(iso: string | null | undefined): string {
  if (!iso) return "–";
  return new Date(iso).toLocaleString("nl-NL", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function datum(iso: string | null | undefined): string {
  if (!iso) return "–";
  return new Date(iso).toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric" });
}

/** "2025-01-10 10:00:00" → "10 jan. 2025". */
export function verzenddatum(scheduleTime: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(scheduleTime);
  if (!m) return "–";
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).toLocaleDateString("nl-NL", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** Fetch met de foutmelding van de server als die er is. */
export async function vraag<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: "no-store", ...init, headers: { "Content-Type": "application/json", ...init?.headers } });
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok) throw new Error(data?.error || `Er ging iets mis (${res.status}).`);
  return data as T;
}

export function download(bestandsnaam: string, inhoud: string, type = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([inhoud], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = bestandsnaam;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
