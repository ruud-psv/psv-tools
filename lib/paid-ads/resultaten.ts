import type { PaidPhase } from "@/lib/paid-ads/types";

/**
 * Eigen resultaten per exploitatie en fase, zoals het Paid Team ze afsprak.
 * Waar een definitie staat, telt de Meta-koppeling
 * (`lib/paid-ads/connectors/meta.ts`) die aangepaste conversie als resultaat,
 * in plaats van de standaard (aankopen, leads, aanmeldingen). Dat geldt voor
 * het Paid Ads-dashboard en voor de assistent op `/yves/paid-ads`; die toetst
 * daarbij ook aan het CPA-doel van de definitie. Pure module: ook in de
 * browser te gebruiken. Zie `docs/naamconventie-paid-ads.md`.
 */

export interface ResultaatDefinitie {
  /** Zoals het dashboard de exploitatie noemt (`resolveBusinessUnit`). */
  exploitatie: string;
  fase: PaidPhase;
  /** De naam van de aangepaste conversie in Meta. */
  naam: string;
  omschrijving: string;
  /** De pixelgebeurtenis waarop de aangepaste conversie draait. */
  gebeurtenis: string;
  /** De regel van de aangepaste conversie, in woorden. */
  regel: string;
  /** Euro per resultaat. */
  cpaDoel: number;
  /** Ter vergelijking, zoals het Paid Team het opgaf. */
  referentie?: { tot: string; besteed: number; gebeurtenissen: number };
}

export const RESULTAAT_DEFINITIES: ResultaatDefinitie[] = [
  {
    exploitatie: "Museum & Tours",
    fase: "conversie",
    naam: "Tours | bestel nu",
    omschrijving: "Bestel nu knop",
    gebeurtenis: "InitiateCheckout",
    regel: 'URL bevat "detail/stadiontour-1"',
    cpaDoel: 4,
    referentie: { tot: "2026-12-15", besteed: 2400, gebeurtenissen: 1044 },
  },
];

/** Pixelgebeurtenis → de actietypes in Insights, voor als de aangepaste conversie niet te vinden is. */
const GEBEURTENIS_ACTIES: Record<string, string[]> = {
  InitiateCheckout: ["offsite_conversion.fb_pixel_initiate_checkout", "initiate_checkout", "omni_initiated_checkout"],
};

export function definitieVoor(
  exploitatie: string,
  fase: PaidPhase,
  definities: ResultaatDefinitie[] = RESULTAAT_DEFINITIES
): ResultaatDefinitie | null {
  return definities.find((d) => d.exploitatie === exploitatie && d.fase === fase) ?? null;
}

function normaal(tekst: string): string {
  return tekst.replace(/\s+/g, " ").trim().toLowerCase();
}

/** De aangepaste conversie met deze naam (hoofdletters en spaties maken niet uit), niet gearchiveerd. */
export function zoekConversie<T extends { id: string; name?: string; is_archived?: boolean }>(lijst: T[], naam: string): T | null {
  return lijst.find((c) => !c.is_archived && normaal(c.name ?? "") === normaal(naam)) ?? null;
}

/**
 * Welke actietypes als resultaat tellen: de aangepaste conversie als hij
 * gevonden is, anders alle gebeurtenissen van dat type (breder dan de regel).
 */
export function actieTypes(def: ResultaatDefinitie, conversieId: string | null): { acties: string[]; precies: boolean } {
  if (conversieId) return { acties: [`offsite_conversion.custom.${conversieId}`], precies: true };
  return { acties: GEBEURTENIS_ACTIES[def.gebeurtenis] ?? [], precies: false };
}

/** "16 december 2026" voor "2026-12-16". */
export function datumTekst(dag: string): string {
  return new Date(`${dag}T12:00:00Z`).toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

const euro = (n: number, decimalen: number) =>
  `€ ${new Intl.NumberFormat("nl-NL", { minimumFractionDigits: decimalen, maximumFractionDigits: decimalen }).format(n)}`;

/** De definitie in één zin, voor het model. */
export function definitieTekst(def: ResultaatDefinitie): string {
  const delen = [
    `Voor ${def.fase}campagnes van ${def.exploitatie} is het resultaat de aangepaste conversie "${def.naam}" (${def.omschrijving}; gebeurtenis ${def.gebeurtenis}, ${def.regel}).`,
    `De CPA is de kosten per "${def.naam}", met een doel van ${euro(def.cpaDoel, 2)}.`,
  ];
  if (def.referentie) {
    const { tot, besteed, gebeurtenissen } = def.referentie;
    const datum = new Date(`${tot}T12:00:00Z`).toLocaleDateString("nl-NL", { day: "numeric", month: "long", timeZone: "UTC" });
    delen.push(
      `Ter vergelijking, opgegeven door het Paid Team: tot en met ${datum} ${euro(besteed, 0)} uitgegeven, ${new Intl.NumberFormat("nl-NL").format(gebeurtenissen)} gebeurtenissen, CPA ${euro(besteed / gebeurtenissen, 2)}.`
    );
  }
  return delen.join(" ");
}

/** Alle definities, voor de instructie van de chat en de analyse. */
export function definitiesTekst(definities: ResultaatDefinitie[] = RESULTAAT_DEFINITIES): string {
  return definities.map(definitieTekst).join("\n");
}
