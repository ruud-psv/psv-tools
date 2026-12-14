/**
 * De tabbladen van Beheer en het lezen van `?tab=`. Los van de component,
 * zodat de pagina (server) en de tabbladen (browser) dezelfde lijst gebruiken.
 */

export type BeheerTab = "gebruikers" | "gebruik" | "assistent" | "mcp" | "modellen" | "crons" | "meldingen" | "architectuur";

const TABBLADEN: readonly BeheerTab[] = ["gebruikers", "gebruik", "assistent", "mcp", "modellen", "crons", "meldingen", "architectuur"];

export function leesBeheerTab(tab?: string): BeheerTab {
  // De vaardigheden staan onder Assistent; een oude link naar ?tab=vaardigheden komt daar ook uit.
  if (tab === "vaardigheden") return "assistent";
  return TABBLADEN.find((t) => t === tab) ?? "gebruikers";
}
