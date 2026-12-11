/**
 * De pagina Database > Campagnes als tekst voor de assistent
 * (`database_campagnes` in `lib/assistent/tools.ts`). Puur: de cijfers per
 * campagne zijn de uitkomsten die de pagina opslaat en toont
 * (`analyzeCampaign`), hier alleen gekozen, opgeteld en opgeschreven.
 *
 * Alleen aantallen. De deelnemerslijsten bestaan alleen als hash, en ook
 * wie een campagne heeft toegevoegd komt hier niet in.
 */

import { plat } from "../playable/rapport";
import { isStale, type AcrossCount } from "./analysis";
import { formatPercent } from "./format";
import { dayToIso, isoToDay } from "./index-format";
import type { Campaign, SourceVersion } from "./types";

export const STANDAARD_LIMIET = 50;
export const MAX_LIMIET = 250;
/** Zoveel campagnes zonder uitkomst worden bij naam genoemd. */
const MAX_NIET_GETELD = 20;

const nl = new Intl.NumberFormat("nl-NL");

/* ---------- Koppeling: DMID en Playable-id ---------- */

/**
 * Het DMID-nummer uit de titel of de bestandsnaam, als `DMID26-16872`. De
 * pagina heeft er geen eigen veld voor: het staat er alleen als een collega
 * het in de titel of de bestandsnaam heeft gezet.
 */
export function dmidUit(...teksten: string[]): string | null {
  for (const tekst of teksten) {
    const m = /DMID[\s_-]*(\d{2})[\s_-]*(\d{3,6})(?!\d)/i.exec(tekst);
    if (m) return `DMID${m[1]}-${m[2]}`;
  }
  return null;
}

/**
 * Een Playable-id, alleen als het er met zoveel woorden staat ("Playable
 * 244347", "playable-id_244347"). Een los getal kan ook een datum of een
 * aantal zijn.
 */
export function playableIdUit(...teksten: string[]): string | null {
  for (const tekst of teksten) {
    const m = /playable[\s_-]*(?:id)?[\s_:#-]*(\d{5,7})(?!\d)/i.exec(tekst);
    if (m) return m[1];
  }
  return null;
}

/* ---------- Zoeken en periode ---------- */

/**
 * Zoeken zoals in de Playable-campagnes: hoofdletters, spaties en leestekens
 * tellen niet, dus "Coen Dillen" vindt ook "coendillen" en "16872" vindt
 * "DMID26-16872". Gezocht wordt in de titel en de bestandsnaam (een URL heeft
 * de pagina niet). Meerdere termen, gescheiden door komma's: een campagne
 * telt mee als hij op één ervan past.
 */
export function zoekCampagnes(campagnes: Campaign[], zoek?: string): Campaign[] {
  const termen = (zoek ?? "")
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
  if (termen.length === 0) return campagnes;
  return campagnes.filter((c) => termen.some((term) => past(c, term)));
}

function past(campagne: Campaign, term: string): boolean {
  const velden = [campagne.title, campagne.fileName ?? ""];
  if (velden.some((v) => v.toLowerCase().includes(term.toLowerCase()))) return true;
  const platteTerm = plat(term);
  return platteTerm.length > 0 && velden.some((v) => plat(v).includes(platteTerm));
}

export interface Periode {
  van: string;
  tot: string;
}

function bestaandeDag(dag: string): boolean {
  const n = isoToDay(dag);
  return n >= 0 && dayToIso(n) === dag;
}

/** 1 juli van het seizoen waarin `dag` valt. */
export function seizoensstart(dag: string): string {
  const [jaar, maand] = dag.split("-").map(Number);
  return `${maand >= 7 ? jaar : jaar - 1}-07-01`;
}

/**
 * De periode van deelname. Standaard het lopende seizoen: vanaf 1 juli tot en
 * met vandaag. Alleen `tot`: vanaf 1 juli van het seizoen van `tot`.
 */
export function periodeVoor(invoer: { van?: string; tot?: string }, vandaag: string): Periode | { fout: string } {
  for (const dag of [invoer.van, invoer.tot]) {
    if (dag && !bestaandeDag(dag)) return { fout: `Ongeldige datum: ${dag}. Gebruik JJJJ-MM-DD.` };
  }
  const tot = invoer.tot || vandaag;
  const van = invoer.van || seizoensstart(tot);
  if (van > tot) return { fout: `Ongeldige periode: 'van' (${van}) ligt na 'tot' (${tot}).` };
  return { van, tot };
}

export function leesLimiet(waarde: string | undefined): number {
  const n = Number(waarde);
  if (!waarde || !Number.isFinite(n)) return STANDAARD_LIMIET;
  return Math.min(Math.max(1, Math.floor(n)), MAX_LIMIET);
}

/* ---------- Per campagne ---------- */

export interface CampagneRij {
  campagne: Campaign;
  dmid: string | null;
  playableId: string | null;
  /**
   * Alle deelnames vallen in de periode. Dan zijn de cijfers precies die van
   * de pagina; anders alleen het deel binnen de periode.
   */
  volledig: boolean;
  /** Deelnames inclusief herhaalde; per dag bewaart de pagina die niet, dus alleen bij `volledig`. */
  aanmeldingen: number | null;
  uniek: number;
  nieuw: number;
  bestaand: number;
  onbekend: number;
}

/**
 * De cijfers van één campagne in de periode, uit de opgeslagen uitkomst en de
 * deelnames per dag (dag van de eerste deelname). Null zonder uitkomst, of
 * zonder deelnames in de periode.
 */
export function campagneInPeriode(campagne: Campaign, periode: Periode): CampagneRij | null {
  const analyse = campagne.analysis;
  if (!analyse) return null;
  const dagen = analyse.daily.filter((d) => d.date >= periode.van && d.date <= periode.tot);
  if (dagen.length === 0) return null;

  const koppeling = {
    campagne,
    dmid: dmidUit(campagne.title, campagne.fileName ?? ""),
    playableId: playableIdUit(campagne.title, campagne.fileName ?? ""),
  };
  if (dagen.length === analyse.daily.length) {
    return {
      ...koppeling,
      volledig: true,
      aanmeldingen: campagne.participations,
      uniek: campagne.uniqueParticipants,
      nieuw: analyse.isNew,
      bestaand: analyse.existing,
      onbekend: analyse.unknown,
    };
  }
  const nieuw = dagen.reduce((som, d) => som + d.isNew, 0);
  const bestaand = dagen.reduce((som, d) => som + d.existing, 0);
  const onbekend = dagen.reduce((som, d) => som + d.unknown, 0);
  return { ...koppeling, volledig: false, aanmeldingen: null, uniek: nieuw + bestaand + onbekend, nieuw, bestaand, onbekend };
}

export interface Selectie {
  /** Met deelnames in de periode, nieuwste campagne eerst. */
  rijen: CampagneRij[];
  /** Passen op de zoekterm en lopen in de periode, maar zijn op de pagina nog niet geteld. */
  nietGeteld: Campaign[];
  /** Passen op de zoekterm, maar hebben geen deelnames in de periode. */
  buitenPeriode: Campaign[];
}

export function selecteerCampagnes(campagnes: Campaign[], opties: { zoek?: string; periode: Periode }): Selectie {
  const selectie: Selectie = { rijen: [], nietGeteld: [], buitenPeriode: [] };
  for (const campagne of zoekCampagnes(campagnes, opties.zoek)) {
    const rij = campagneInPeriode(campagne, opties.periode);
    if (rij) selectie.rijen.push(rij);
    else if (!campagne.analysis && campagne.startDate <= opties.periode.tot && campagne.endDate >= opties.periode.van) {
      selectie.nietGeteld.push(campagne);
    } else selectie.buitenPeriode.push(campagne);
  }
  selectie.rijen.sort(
    (a, b) => b.campagne.startDate.localeCompare(a.campagne.startDate) || a.campagne.title.localeCompare(b.campagne.title)
  );
  return selectie;
}

/* ---------- Tekst ---------- */

/** Uit `countAcrossCampaigns`: de rijen samen geteld, zonder iemand dubbel te tellen. */
export interface OverHeen {
  participants: AcrossCount;
  isNew: (AcrossCount & { perCampaign: Record<string, number> }) | null;
  skipped: string[];
}

export interface CampagnesContextInvoer {
  selectie: Selectie;
  /** Alle campagnes op de pagina. */
  totaalOpPagina: number;
  periode: Periode;
  zoek?: string;
  limiet: number;
  activeVersionId: string | null;
  bron: SourceVersion | null;
  /** Bij twee of meer rijen; null als dat niet lukte. */
  overHeen: OverHeen | null;
}

const looptijd = (c: Campaign) => `${c.startDate} t/m ${c.endDate}`;

function letOp(rij: CampagneRij, activeVersionId: string | null): string {
  const c = rij.campagne;
  const punten: string[] = [];
  if (!rij.volledig) {
    punten.push(
      `deels in de periode; hele campagne: ${nl.format(c.participations)} aanmeldingen, ${nl.format(c.uniqueParticipants)} uniek, ${nl.format(c.analysis?.isNew ?? 0)} nieuw`
    );
  }
  if (isStale(c, activeVersionId)) {
    punten.push("verouderd: geteld tegen een oudere SSO-export");
  }
  if (c.analysis?.sourceEndsBeforeCampaign) {
    punten.push(`SSO-export loopt tot ${c.analysis.sourceLastRecordDate}, vóór het einde van de campagne: nieuw te laag, onbekend te hoog`);
  }
  return punten.join("; ");
}

export function campagnesContext(invoer: CampagnesContextInvoer): string {
  const { selectie, periode, zoek, limiet, bron, overHeen, activeVersionId } = invoer;
  const { rijen } = selectie;
  const regels = [
    "DATABASE · CAMPAGNES (zoals de pagina Database > Campagnes)",
    `${zoek ? `Zoekterm: "${zoek}" · ` : ""}deelnames van ${periode.van} tot en met ${periode.tot}`,
    bron
      ? `SSO-export: accounts tot en met ${bron.lastRecordDate}, geüpload ${bron.uploadedAt.slice(0, 10)}, ${nl.format(bron.recordCount)} records.`
      : "Er is nog geen SSO-export geüpload: de pagina kan nog niet tellen wie nieuw is.",
    "Nieuw = SSO-account aangemaakt op of na de startdatum van de campagne (ook na de einddatum); bestaand = ervoor; onbekend = niet in de SSO-export. Per campagne telt elke persoon één keer.",
  ];

  if (rijen.length === 0) {
    regels.push(
      "",
      `Geen campagnes met deelnames in deze periode${zoek ? " die op de zoekterm passen" : ""} (${nl.format(invoer.totaalOpPagina)} campagnes op de pagina).`
    );
    if (selectie.buitenPeriode.length > 0) {
      regels.push(
        "Wel op de zoekterm, maar zonder deelnames in deze periode:",
        ...selectie.buitenPeriode.slice(0, MAX_NIET_GETELD).map((c) => `- ${c.title} (${looptijd(c)})`)
      );
    }
    regels.push(
      "Probeer een ander woord, een deel van het DMID-nummer of een ruimere periode. Staat een campagne niet op de pagina, dan heeft niemand de deelnemerslijst geüpload en zijn er geen cijfers over nieuwe records."
    );
  } else {
    const getoond = rijen.slice(0, limiet);
    regels.push(
      "",
      `${nl.format(rijen.length)} campagnes met deelnames in de periode, van ${nl.format(invoer.totaalOpPagina)} op de pagina; ${nl.format(getoond.length)} in de tabel.`,
      "",
      "naam | DMID | Playable-id | looptijd | aanmeldingen | unieke personen | nieuw | bestaand | onbekend | % nieuw | let op",
      ...getoond.map((r) =>
        [
          r.campagne.title,
          r.dmid ?? "–",
          r.playableId ?? "–",
          looptijd(r.campagne),
          r.aanmeldingen === null ? "–" : nl.format(r.aanmeldingen),
          nl.format(r.uniek),
          nl.format(r.nieuw),
          nl.format(r.bestaand),
          nl.format(r.onbekend),
          formatPercent(r.nieuw, r.uniek),
          letOp(r, activeVersionId),
        ].join(" | ")
      )
    );
    if (rijen.length > getoond.length) {
      regels.push(`En nog ${nl.format(rijen.length - getoond.length)} campagnes; die tellen wel mee in het totaal hieronder.`);
    }
    regels.push("", ...totaalRegels(rijen, overHeen));
  }

  if (selectie.nietGeteld.length > 0) {
    regels.push(
      "",
      `NOG NIET GETELD OP DE PAGINA (${selectie.nietGeteld.length}, niet in het totaal; op de pagina opnieuw analyseren):`,
      ...selectie.nietGeteld.slice(0, MAX_NIET_GETELD).map((c) => `- ${c.title} (${looptijd(c)})`)
    );
  }
  if (rijen.some((r) => !r.dmid || !r.playableId)) {
    regels.push(
      "",
      "DMID en Playable-id: de pagina heeft er geen veld voor; ze staan er alleen als ze in de titel of de bestandsnaam staan. Zoek een ontbrekend Playable-id op het DMID of de naam in Playable."
    );
  }
  return regels.join("\n");
}

function totaalRegels(rijen: CampagneRij[], overHeen: OverHeen | null): string[] {
  const som = (kies: (r: CampagneRij) => number) => rijen.reduce((totaal, r) => totaal + kies(r), 0);
  const nieuw = som((r) => r.nieuw);
  const uniek = som((r) => r.uniek);
  const volledig = rijen.filter((r) => r.volledig);
  const regels = [`TOTAAL OVER ALLE ${nl.format(rijen.length)} GEVONDEN CAMPAGNES`];

  regels.push(
    `Aanmeldingen: ${nl.format(volledig.reduce((t, r) => t + (r.aanmeldingen ?? 0), 0))}` +
      (volledig.length < rijen.length
        ? ` (alleen de ${volledig.length} campagnes die helemaal in de periode vallen; van ${rijen.length - volledig.length === 1 ? "de andere campagne" : `de andere ${rijen.length - volledig.length}`} is het aantal aanmeldingen per dag niet bekend)`
        : "")
  );

  if (rijen.length === 1) {
    regels.push(
      `Unieke personen: ${nl.format(uniek)}. Nieuwe SSO-records: ${nl.format(nieuw)} (${formatPercent(nieuw, uniek)}). Bestaand: ${nl.format(som((r) => r.bestaand))}. Onbekend: ${nl.format(som((r) => r.onbekend))}.`
    );
    return regels;
  }

  if (overHeen) {
    const p = overHeen.participants;
    regels.push(
      `Unieke personen: ${nl.format(p.unique)} over de campagnes samen (${nl.format(p.inMultiple)} deden aan meer dan één campagne mee). Opgeteld per campagne: ${nl.format(uniek)}.`
    );
  } else {
    regels.push(`Unieke personen, opgeteld per campagne: ${nl.format(uniek)}. Iemand die aan twee campagnes meedeed, telt hierin twee keer; ontdubbelen lukte nu niet.`);
  }

  const n = overHeen?.isNew;
  if (n) {
    regels.push(
      `Nieuwe SSO-records: ${nl.format(n.unique)} unieke personen die bij minstens één campagne nieuw zijn (${formatPercent(n.unique, overHeen!.participants.unique)} van de unieke personen). Opgeteld per campagne: ${nl.format(nieuw)}.`,
      n.inMultiple > 0
        ? `Let op: ${nl.format(n.inMultiple)} personen tellen bij meer dan één campagne als nieuw, want nieuw gaat alleen over de aanmaakdatum ten opzichte van de start van elke campagne. Tel de nieuwe records per campagne dus niet op: het antwoord op "hoeveel nieuwe records samen" is ${nl.format(n.unique)}.`
        : "Niemand telt bij meer dan één campagne als nieuw; optellen klopt hier."
    );
    const afwijkend = rijen.filter((r) => n.perCampaign[r.campagne.id] !== undefined && n.perCampaign[r.campagne.id] !== r.nieuw);
    if (afwijkend.length > 0) {
      regels.push(
        `Het ontdubbelde aantal is geteld tegen de huidige SSO-export; bij ${afwijkend.length} campagnes is de uitkomst op de pagina tegen een oudere geteld en wijkt nieuw af (${afwijkend.map((r) => r.campagne.title).join(", ")}). Opnieuw analyseren op de pagina brengt ze gelijk.`
      );
    }
  } else {
    regels.push(
      `Nieuwe SSO-records, opgeteld per campagne: ${nl.format(nieuw)}. Dit kan te hoog zijn: één persoon kan bij meer dan één campagne als nieuw tellen, en ontdubbelen lukte nu niet.`
    );
  }
  if (overHeen && overHeen.skipped.length > 0) {
    const titels = rijen.filter((r) => overHeen.skipped.includes(r.campagne.id)).map((r) => r.campagne.title);
    regels.push(
      `Niet in de ontdubbelde aantallen (deelnemerslijst ontbreekt of is met een oudere versie ingelezen): ${titels.join(", ")}. Die aantallen zijn dus te laag; de opgetelde wel compleet.`
    );
  }
  regels.push(
    `Bestaand, opgeteld per campagne: ${nl.format(som((r) => r.bestaand))}. Onbekend, opgeteld: ${nl.format(som((r) => r.onbekend))}. Ook hierin kan iemand bij meer campagnes tellen.`
  );
  return regels;
}
