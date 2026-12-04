/**
 * Spraak in de assistent: praten in plaats van typen en een antwoord laten
 * voorlezen, allebei via Replicate (`lib/replicate/spraak.ts`).
 *
 * Hier alleen wat server en browser delen: de grenzen en het omzetten van een
 * antwoord naar tekst die prettig klinkt. De aanroepen zelf staan in
 * `app/api/assistent/spraak` en `app/api/assistent/voorlezen`.
 */

/** Zo lang mag één opname duren; daarna stopt de microfoon vanzelf. */
export const MAX_OPNAME_SECONDEN = 120;

/** Grootste opname die de server aanneemt (Vercel neemt hooguit 4,5 MB per verzoek aan; 2 minuten WAV is 3,8 MB). */
export const MAX_OPNAME_BYTES = 4 * 1024 * 1024;

/** Zoveel tekens gaan er hooguit in één keer naar het stemmodel; met een kleiner stuk begint het voorlezen sneller. */
export const MAX_VOORLEES_TEKENS = 4000;

/** Het eerste stuk kort, zodat je snel iets hoort; de rest wordt intussen al opgehaald. */
const EERSTE_STUK = 300;
const VOLGEND_STUK = 1500;

/**
 * Een antwoord van de assistent als tekst om voor te lezen: zonder vet,
 * links, opsommingstekens en tabeltekens, die alleen op het scherm iets
 * betekenen. Een link wordt de tekst van de link; een losse url valt weg.
 */
export function spreekbareTekst(antwoord: string): string {
  const regels: string[] = [];
  for (const ruw of antwoord.split("\n")) {
    let regel = ruw.trim();
    if (!regel) continue;
    // Tabellen: de scheidingsregel weg, de cellen als een opsomming.
    if (/^\|?[\s:|-]+\|[\s:|-]*$/.test(regel)) continue;
    if (regel.startsWith("|")) {
      regel = regel
        .replace(/^\||\|$/g, "")
        .split("|")
        .map((c) => c.trim())
        .filter(Boolean)
        .join(", ");
    }
    regel = regel
      .replace(/^#{1,6}\s+/, "")
      .replace(/^[-*•]\s+/, "")
      .replace(/^(\d+)[.)]\s+/, "$1. ")
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, "$1")
      .replace(/https?:\/\/[^\s)]*[^\s).,;:!?]/g, "")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/__([^_]+)__/g, "$1")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/\s+([.,;:!?])/g, "$1")
      .replace(/\s{2,}/g, " ")
      .trim();
    if (!regel) continue;
    // Een regel zonder leesteken aan het eind (kopje, opsomming) krijgt een punt, voor een korte pauze.
    regels.push(/[.!?:;]$/.test(regel) ? regel : `${regel}.`);
  }
  return regels.join("\n");
}

/**
 * Knipt de tekst in stukken om na elkaar voor te lezen, op het eind van een
 * zin of regel. Het eerste stuk is kort, zodat het voorlezen snel begint.
 */
export function voorleesStukken(tekst: string): string[] {
  const zinnen = tekst.match(/[^.!?\n]+(?:[.!?]+|\n|$)\s*/g) ?? [];
  const stukken: string[] = [];
  let huidig = "";
  for (const zin of zinnen) {
    const max = stukken.length === 0 ? EERSTE_STUK : VOLGEND_STUK;
    if (huidig && (huidig + zin).length > max) {
      stukken.push(huidig.trim());
      huidig = "";
    }
    // Een zin die zelf te lang is, op een spatie afknippen.
    let rest = zin;
    while (rest.length > MAX_VOORLEES_TEKENS) {
      const knip = rest.lastIndexOf(" ", MAX_VOORLEES_TEKENS) > 0 ? rest.lastIndexOf(" ", MAX_VOORLEES_TEKENS) : MAX_VOORLEES_TEKENS;
      stukken.push(rest.slice(0, knip).trim());
      rest = rest.slice(knip);
    }
    huidig += rest;
  }
  if (huidig.trim()) stukken.push(huidig.trim());
  return stukken.filter(Boolean);
}
