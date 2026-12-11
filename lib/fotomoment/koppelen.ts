/**
 * Foto's aan codes koppelen. De fotograaf fotografeert eerst het kaartje en
 * daarna de foto's van dat gezin. Leg je alle foto's op volgorde van
 * opname, dan hoort elke foto bij het laatste kaartje ervoor.
 *
 * Alles hier is puur (geen DOM, geen opslag), zodat het te testen is. De
 * pagina in PSV Tools leest de bestanden, zoekt QR-codes, leest de code van
 * het kaartje (OCR) en roept dit aan; wat de collega met de hand aanpast
 * (`rol`, `code`, `bevestigd`) gaat mee.
 *
 * Een code die Tools zelf las, is een voorstel: elk kaartje met zo'n code
 * moet de collega bevestigen voordat het online kan.
 */

import { normaliseerCode } from "./code";

export type Rol = "kaartje" | "foto" | "overslaan";

export interface Opname {
  id: string;
  naam: string;
  /** Opnamemoment uit EXIF, in ms; `null` als dat ontbreekt. */
  tijd: number | null;
  /** Code uit de QR-code op de foto, al genormaliseerd; `null` als er geen is gevonden. */
  qr: string | null;
  /** Er staat een QR-code op zonder eigen code (een algemene link): ook dan is het een kaartje. */
  kaartjeQr?: boolean;
  /** Code die de tekstherkenning op het kaartje las, al vergeleken met de lijst. */
  ocr?: { code: string; gelezen: string; afstand: number } | null;
  /** De collega heeft de gelezen code gecontroleerd. */
  bevestigd?: boolean;
  /** Met de hand gekozen rol; anders volgt die uit de QR-code. */
  rol?: Rol;
  /** Met de hand ingevulde code bij een kaartje. */
  code?: string;
}

export interface Groep {
  /** Id van de opname van het kaartje. */
  kaartje: string;
  /** Genormaliseerde code, of `null` als er (nog) geen geldige is. */
  code: string | null;
  /** Waar de code vandaan komt: met de hand getypt, uit de QR-code of gelezen door de OCR. */
  bron: "hand" | "qr" | "ocr" | null;
  /** Bij een gelezen code: heeft de collega hem gecontroleerd? */
  bevestigd: boolean;
  fotos: string[];
  meldingen: Melding[];
}

export interface Melding {
  soort: "fout" | "controleer" | "info";
  tekst: string;
}

export interface Indeling {
  groepen: Groep[];
  /** Foto's vóór het eerste kaartje: horen bij niemand. */
  zonderKaartje: string[];
  overgeslagen: string[];
  /** Hoeveel opnames geen tijd hadden; dan is de volgorde die van de bestandsnaam. */
  zonderTijd: number;
}

/** Zoveel foto's per kaartje is normaal; daarboven is misschien een kaartje gemist. */
export const VEEL_FOTOS = 8;
/** Een gat van meer dan zoveel tussen twee foto's van één gezin is verdacht. */
export const GROOT_GAT_MS = 3 * 60 * 1000;

export function rolVan(o: Opname): Rol {
  return o.rol ?? (o.qr || o.kaartjeQr || o.ocr ? "kaartje" : "foto");
}

/** Een met de hand ingevulde code gaat voor; is die (nog) ongeldig, dan is er geen code. */
export function codeVan(o: Opname): string | null {
  if (o.code !== undefined) return normaliseerCode(o.code);
  return o.qr ?? o.ocr?.code ?? null;
}

export function bronVan(o: Opname): Groep["bron"] {
  if (o.code !== undefined) return o.code.trim() ? "hand" : null;
  return o.qr ? "qr" : o.ocr ? "ocr" : null;
}

const naamVergelijker = new Intl.Collator("nl", { numeric: true, sensitivity: "base" });

/**
 * Op volgorde van opname, met de bestandsnaam als tiebreaker (camera's
 * nummeren hun bestanden, en in een burst hebben foto's soms dezelfde
 * seconde). Heeft niet elke foto een tijd, dan alleen op bestandsnaam:
 * een mix van beide geeft een onvoorspelbare volgorde.
 */
export function sorteer(opnames: Opname[]): Opname[] {
  const allemaalTijd = opnames.every((o) => o.tijd !== null);
  return [...opnames].sort((a, b) => {
    if (allemaalTijd && a.tijd !== b.tijd) return (a.tijd as number) - (b.tijd as number);
    return naamVergelijker.compare(a.naam, b.naam);
  });
}

export function deelIn(gesorteerd: Opname[], geldigeCodes: ReadonlySet<string>): Indeling {
  const groepen: Groep[] = [];
  const zonderKaartje: string[] = [];
  const overgeslagen: string[] = [];
  const tijden = new Map(gesorteerd.map((o) => [o.id, o.tijd]));

  for (const o of gesorteerd) {
    const rol = rolVan(o);
    if (rol === "overslaan") {
      overgeslagen.push(o.id);
    } else if (rol === "kaartje") {
      groepen.push({ kaartje: o.id, code: codeVan(o), bron: bronVan(o), bevestigd: !!o.bevestigd, fotos: [], meldingen: [] });
    } else if (groepen.length === 0) {
      zonderKaartje.push(o.id);
    } else {
      groepen[groepen.length - 1].fotos.push(o.id);
    }
  }

  const perCode = new Map<string, number>();
  for (const g of groepen) if (g.code) perCode.set(g.code, (perCode.get(g.code) ?? 0) + 1);

  for (const g of groepen) {
    if (!g.code) {
      g.meldingen.push({ soort: "fout", tekst: "Geen code herkend. Typ de code van het kaartje over." });
    } else if (!geldigeCodes.has(g.code)) {
      g.meldingen.push({ soort: "fout", tekst: "Deze code hoort niet bij dit event. Klopt de code?" });
    }
    if (g.fotos.length === 0) {
      g.meldingen.push({ soort: "info", tekst: "Geen foto's na dit kaartje; wordt overgeslagen." });
    }
    if (g.fotos.length > VEEL_FOTOS) {
      g.meldingen.push({
        soort: "controleer",
        tekst: `${g.fotos.length} foto's bij één kaartje. Staat er een kaartje tussen dat niet is herkend?`,
      });
    }
    const reeks = [g.kaartje, ...g.fotos].map((id) => tijden.get(id) ?? null);
    for (let i = 1; i < reeks.length; i++) {
      const a = reeks[i - 1];
      const b = reeks[i];
      if (a !== null && b !== null && b - a > GROOT_GAT_MS) {
        g.meldingen.push({
          soort: "controleer",
          tekst: `Meer dan ${Math.round(GROOT_GAT_MS / 60000)} minuten tussen twee foto's. Hoort alles bij dit gezin?`,
        });
        break;
      }
    }
    if (g.code && (perCode.get(g.code) ?? 0) > 1) {
      g.meldingen.push({
        soort: "info",
        tekst: "Deze code staat vaker in de map. De foto's komen samen onder deze code.",
      });
    }
  }

  return {
    groepen,
    zonderKaartje,
    overgeslagen,
    zonderTijd: gesorteerd.filter((o) => o.tijd === null).length,
  };
}

/** Wat er geüpload wordt: per geldige (en zo nodig bevestigde) code de foto's, in volgorde. Kaartjes zelf gaan nooit mee. */
export function koppelingen(indeling: Indeling, geldigeCodes: ReadonlySet<string>): Map<string, string[]> {
  const uit = new Map<string, string[]>();
  for (const g of indeling.groepen) {
    if (!g.code || !geldigeCodes.has(g.code) || g.fotos.length === 0) continue;
    // Een gelezen code gaat pas mee als de collega hem heeft bevestigd.
    if (g.bron === "ocr" && !g.bevestigd) continue;
    uit.set(g.code, [...(uit.get(g.code) ?? []), ...g.fotos]);
  }
  return uit;
}

/**
 * Kaartjes waarvan Tools de code las en die de collega nog niet heeft
 * bevestigd. Zolang er zo een is (met foto's erna), gaat er niets online.
 */
export function teBevestigen(indeling: Indeling): Groep[] {
  return indeling.groepen.filter((g) => g.bron === "ocr" && !g.bevestigd && g.fotos.length > 0);
}

/** Of de indeling klaar is om te uploaden: geen enkele groep met een fout. */
export function heeftFouten(indeling: Indeling): boolean {
  return indeling.groepen.some((g) => g.meldingen.some((m) => m.soort === "fout") && g.fotos.length > 0);
}
