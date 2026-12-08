import type { BeeldOpslag } from "@/lib/bunny/opslag";

import type { MailOpzet, Punt } from "./brief";
import type { AsanaApi, AsanaBijlage } from "./client";

/**
 * Beelden uit de bijlagen van een Asana-taak, op Bunny, in de mail. Welk beeld
 * waar komt, volgt uit de naam van de bijlage:
 *
 * - `header.jpg`: de header (alle templates);
 * - `blok-1.jpg`, `blok-2.jpg`, …: het beeld van pre-match-blok 1, 2, …;
 * - `video-1.jpg`, `video-2.jpg`, …: het beeld van video-item 1, 2, … (PSV Play).
 *
 * Hoofdletters maken niet uit; na het nummer mag nog tekst staan
 * (`header - black friday.png`). Is er geen `header.jpg`, dan wordt de
 * nieuwste andere afbeelding de header: B&D zet het ontwerp als bijlage bij
 * de taak of bij de subtaak "Vormgeving Compleet", of de aanvrager plakt het
 * in de beschrijving. Niet als header: het beeld in de rij "Beeld" van de
 * Creative Brief (de foto voor B&D, `fotosVoorBd`) en ruwe foto's (camera,
 * persbureau). Een beeld komt op Bunny onder
 * `mail-builder/asana/<taak>/<bijlage>-<naam>`: steeds hetzelfde pad voor
 * dezelfde bijlage. Wat niet lukt of niet past, wordt een "let op"; het
 * concept gaat dan door met het beeld van het template.
 */

export type BeeldPlek = { soort: "header" } | { soort: "blok"; n: number } | { soort: "video"; n: number };

export const NAAMGEVING = "header.jpg, blok-1.jpg (Pre-match) of video-1.jpg (PSV Play)";

/** Gezet door `briefNaarMail` als de brief een link naar een header heeft. */
export const HEADER_LINK_PUNT =
  "Er staat een link naar een header in de brief; die gebruikt PSV Tools niet. Voeg het beeld toe als bijlage met de naam header.jpg; nu staat de standaardheader van het template erin.";

const GEEN_HEADER_PUNT =
  "Geen header gevonden: de standaardheader van het template staat erin. Zet het ontwerp als bijlage bij de taak (of bij de subtaak Vormgeving Compleet), of noem het beeld header.jpg.";

/** Namen van ruwe foto's (persbureau, camera): geen ontwerp, dus nooit vanzelf de header. */
const RUWE_FOTO = /^(\d{6}PZ\d+|IMG[_-]?\d+|DSC[_-]?\d+|_MG_\d+)/i;

/**
 * De header als er geen `header.jpg` is: de nieuwste afbeelding zonder vaste
 * naam die in Asana zelf staat, niet in de rij "Beeld" van de brief staat en geen ruwe foto is.
 */
export function kiesHeader(bijlagen: AsanaBijlage[], beeldenInBrief: string[] = []): AsanaBijlage | null {
  const afbeeldingen = bijlagen.filter((b) => b.isAfbeelding);
  if (afbeeldingen.some((b) => plekVoorBijlage(b.naam)?.soort === "header")) return null;
  const kandidaten = afbeeldingen.filter(
    (b) => !plekVoorBijlage(b.naam) && b.host === "asana" && !beeldenInBrief.includes(b.gid) && !RUWE_FOTO.test(b.naam.trim())
  );
  // Asana geeft bijlagen op volgorde van toevoegen; bij gelijke tijd telt de laatste.
  return kandidaten.reduce<AsanaBijlage | null>((nieuwste, b) => (!nieuwste || (b.aangemaakt ?? "") >= (nieuwste.aangemaakt ?? "") ? b : nieuwste), null);
}

export function plekVoorBijlage(naam: string): BeeldPlek | null {
  const basis = naam
    .toLowerCase()
    .replace(/\.(jpe?g|png|gif|webp)$/, "")
    .trim();
  if (/^header\b/.test(basis)) return { soort: "header" };
  const blok = basis.match(/^blok[\s_-]*(\d{1,2})\b/);
  if (blok && Number(blok[1]) > 0) return { soort: "blok", n: Number(blok[1]) };
  const video = basis.match(/^video[\s_-]*(\d{1,2})\b/);
  if (video && Number(video[1]) > 0) return { soort: "video", n: Number(video[1]) };
  return null;
}

/** De afbeeldingen onder de bijlagen, als vaste tekst: verandert als er een beeld bij komt of af gaat. */
export function beeldenSleutel(bijlagen: AsanaBijlage[]): string {
  return bijlagen
    .filter((b) => b.isAfbeelding)
    .map((b) => `${b.gid}:${b.naam}`)
    .sort()
    .join("\n");
}

function plaats(opzet: MailOpzet, plek: BeeldPlek, url: string): void {
  if (plek.soort === "header") {
    opzet.heroPreviewUrl = url;
  } else if (plek.soort === "blok") {
    opzet.prematchBlocks![plek.n - 1].imageUrl = url;
  } else {
    const beelden = opzet.psvplayVideoBeelden ?? [];
    beelden[plek.n - 1] = url;
    opzet.psvplayVideoBeelden = beelden;
  }
}

/** Waarom een beeld niet in dit template past, of `null` als het past. */
function pastNiet(opzet: MailOpzet, plek: BeeldPlek, naam: string): string | null {
  if (plek.soort === "blok") {
    if (!opzet.prematchBlocks) return `Bijlage "${naam}": een beeld per blok is er alleen bij Pre-match.`;
    if (!opzet.prematchBlocks[plek.n - 1]) return `Bijlage "${naam}": de mail heeft geen blok ${plek.n}.`;
  }
  if (plek.soort === "video" && opzet.template !== "psvplay") return `Bijlage "${naam}": videobeelden zijn er alleen bij PSV Play.`;
  return null;
}

/**
 * Haalt de afbeeldingen uit de bijlagen op, zet ze op Bunny en in de opzet,
 * en zet in `punten` wat opvalt. Zonder opzet (geen mail) wordt er niets
 * geüpload.
 */
export async function zetBeelden(o: {
  asana: AsanaApi;
  opslag: BeeldOpslag | null;
  taakGid: string;
  bijlagen: AsanaBijlage[];
  opzet: MailOpzet | null;
  punten: Punt[];
  /** Bijlagen (ID) in de rij "Beeld" van de Creative Brief (de foto voor B&D): nooit de header. */
  beeldenInBrief?: string[];
}): Promise<void> {
  const letOp = (tekst: string) => o.punten.push({ soort: "let-op", tekst });
  let header = false;
  const gekozen = kiesHeader(o.bijlagen, o.beeldenInBrief);

  for (const bijlage of o.bijlagen.filter((b) => b.isAfbeelding)) {
    // Andere beelden zonder vaste naam (de foto voor B&D, oudere versies) blijven buiten de mail.
    const plek: BeeldPlek | null = plekVoorBijlage(bijlage.naam) ?? (bijlage === gekozen ? { soort: "header" } : null);
    if (!plek || !o.opzet) continue;
    const reden = pastNiet(o.opzet, plek, bijlage.naam);
    if (reden) {
      letOp(reden);
      continue;
    }
    if (bijlage.host !== "asana") {
      letOp(`Bijlage "${bijlage.naam}" staat niet in Asana zelf (maar in ${bijlage.host}). Voeg het bestand zelf toe als bijlage.`);
      continue;
    }
    if (!o.opslag) {
      letOp(`Bijlage "${bijlage.naam}": Bunny is niet ingesteld, het beeld is niet geplaatst.`);
      continue;
    }
    try {
      const bestand = await o.asana.downloadBijlage(bijlage.gid);
      const url = await o.opslag.upload(`mail-builder/asana/${o.taakGid}/${bijlage.gid}-${bijlage.naam}`, bestand.data, bestand.contentType);
      plaats(o.opzet, plek, url);
      if (plek.soort === "header") header = true;
      if (bijlage === gekozen) {
        const waar = bijlage.bron === "vormgeving" ? "bij de subtaak Vormgeving" : "bij de taak";
        letOp(`Header: "${bijlage.naam}", de nieuwste afbeelding ${waar}. Niet de goede? Noem het juiste beeld header.jpg.`);
      }
    } catch (err) {
      letOp(`Bijlage "${bijlage.naam}" kon niet worden geplaatst: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  if (!o.opzet) return;
  if (header) {
    // De header staat erin; de melding over een header-link in de brief klopt dan niet meer.
    const i = o.punten.findIndex((p) => p.tekst === HEADER_LINK_PUNT);
    if (i >= 0) o.punten.splice(i, 1);
  } else if (!o.punten.some((p) => p.tekst === HEADER_LINK_PUNT) && !o.opzet.template.startsWith("prematch")) {
    // Bij Pre-match meldt de Mail Builder-controle de ontbrekende header al.
    letOp(GEEN_HEADER_PUNT);
  }
}
