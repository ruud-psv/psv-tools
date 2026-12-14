/** De reden van de server bij een fout, zodat je ziet wat er misging. */
export function foutVan(raw: unknown, basis: string): string {
  if (raw && typeof raw === "object") {
    const o = raw as { error?: unknown; details?: unknown };
    const reden = [o.error, typeof o.details === "string" ? o.details : undefined]
      .filter((x): x is string => typeof x === "string" && !!x.trim())
      .join(" ");
    if (reden) return `${basis} (${reden.slice(0, 300)})`;
  }
  return basis;
}
