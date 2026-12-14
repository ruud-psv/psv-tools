/**
 * Mappen voor templates in Maileon, zonder serverafhankelijkheden: ook voor de
 * pagina in de browser. Zie `template-ontwikkelaar.ts`.
 *
 * In Maileon staan templates onder **Libraries > Saved Templates**. "Saved
 * Templates" is dat onderdeel zelf, geen map: een template staat altijd in een
 * map daarbinnen, zoals Default Folder of "Templates - Mail Builder". Het pad
 * voor de API is `map/naam`. De standaardmap heet in de API altijd
 * "default folder", in welke taal Maileon ook staat.
 */

export const STANDAARD_MAP = "default folder";

/** Hoe Maileon de map laat zien. */
export function mapNaam(map: string): string {
  return map.toLowerCase() === STANDAARD_MAP ? "Default Folder" : map;
}

/**
 * De map zoals de API hem wil: zonder "Saved Templates/" ervoor (het onderdeel,
 * zoals in het kruimelpad van Maileon), zonder schuine strepen aan de randen,
 * en Default Folder als "default folder". Leeg of alleen "Saved Templates":
 * de standaardmap.
 */
export function normaliseerMap(ruw: string): string {
  const delen = ruw
    .split("/")
    .map((d) => d.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  while (delen.length > 0 && /^(libraries|saved templates)$/i.test(delen[0])) delen.shift();
  if (delen.length === 0) return STANDAARD_MAP;
  if (delen[0].toLowerCase() === STANDAARD_MAP) delen[0] = STANDAARD_MAP;
  return delen.join("/");
}

/** De mappen waar templates in staan, met de standaardmap altijd vooraan. */
export function templateMappen(templates: { map: string }[]): string[] {
  const andere = new Map<string, string>();
  for (const t of templates) {
    const map = normaliseerMap(t.map);
    if (map !== STANDAARD_MAP && !andere.has(map.toLowerCase())) andere.set(map.toLowerCase(), map);
  }
  return [STANDAARD_MAP, ...[...andere.values()].sort((a, b) => a.localeCompare(b, "nl"))];
}

/** De map uit `mappen` die bij `map` hoort (hoofdletters tellen niet), of `undefined`. */
export function zoekMap(mappen: string[], map: string): string | undefined {
  const gezocht = normaliseerMap(map).toLowerCase();
  return mappen.find((m) => m.toLowerCase() === gezocht);
}
