/**
 * De woordenlijst van de taalcontrole: namen in de schrijfwijze van PSV, en
 * de clubs voor de wedstrijdaanduiding (`PSV - Vitesse`).
 *
 * **Eigenaar: Brand & Design.** De bron is Het Rood-Witte Boekje
 * (`packages/psv-branding/tekst/rood-witte-boekje.md`), aangevuld waar het
 * boekje achterloopt (Eurojackpot KNVB Beker). Een wijziging loopt via een
 * ontwikkelaar; `regels.test.ts` controleert de lijst.
 *
 * Hoe de regels de lijst gebruiken (`regels.ts`):
 *
 * - Een naam wordt alleen als los woord herkend, ongeacht hoofdletters:
 *   "Fanstore" en "fanstore" worden "FANstore". Een naam die helemaal in
 *   hoofdletters staat (een knop of kop) blijft staan.
 * - Met `ook` geef je andere schrijfwijzen op die ook naar `goed` gaan.
 * - Zet alleen namen op de lijst die nooit iets anders betekenen. "Jong PSV"
 *   staat er bijvoorbeeld niet op, want "een jong PSV-team" is geen naam.
 */

export interface Eigennaam {
  goed: string;
  /** Andere schrijfwijzen, naast verschillen in hoofdletters. */
  ook?: string[];
}

export const EIGENNAMEN: Eigennaam[] = [
  { goed: "PSV" },
  { goed: "PSV'er", ook: ["PSVer", "PSV-er"] },
  { goed: "PSV'ers", ook: ["PSVers", "PSV-ers"] },
  { goed: "PSV Vrouwen" },
  { goed: "PSV Play" },
  { goed: "FANstore", ook: ["fan store"] },
  { goed: "FANdesk" },
  { goed: "FANclub" },
  { goed: "Phoxy Club" },
  { goed: "Club Card" },
  { goed: "Seizoen Club Card" },
  { goed: "Soccer School" },
  { goed: "Philips Stadion" },
  { goed: "Eredivisie" },
  { goed: "Eurojackpot" },
  { goed: "KNVB Beker", ook: ["KNVB-beker"] },
  { goed: "Champions League" },
  { goed: "Europa League" },
  { goed: "Conference League" },
];

/**
 * Clubs voor de wedstrijdaanduiding: tussen twee namen van deze lijst komt een
 * kort streepje met spaties (`PSV-Vitesse` en `PSV – Vitesse` worden
 * `PSV - Vitesse`). Een tegenstander die hier niet staat, blijft zoals hij is.
 */
export const CLUBS: string[] = [
  // PSV
  "PSV",
  "PSV Vrouwen",
  "Jong PSV",
  // Eredivisie en Keuken Kampioen Divisie
  "Ajax",
  "Jong Ajax",
  "AZ",
  "Jong AZ",
  "Feyenoord",
  "FC Twente",
  "Twente",
  "FC Utrecht",
  "Jong FC Utrecht",
  "Utrecht",
  "sc Heerenveen",
  "Heerenveen",
  "NEC",
  "Go Ahead Eagles",
  "Sparta Rotterdam",
  "Sparta",
  "Fortuna Sittard",
  "PEC Zwolle",
  "Heracles Almelo",
  "Heracles",
  "NAC Breda",
  "Willem II",
  "FC Groningen",
  "Groningen",
  "RKC Waalwijk",
  "Almere City FC",
  "Almere City",
  "Telstar",
  "Excelsior",
  "FC Volendam",
  "Volendam",
  "Vitesse",
  "FC Eindhoven",
  "Roda JC",
  "De Graafschap",
  "ADO Den Haag",
  "SC Cambuur",
  "Cambuur",
  "FC Den Bosch",
  "Helmond Sport",
  "MVV Maastricht",
  "MVV",
  "VVV-Venlo",
  "TOP Oss",
  "FC Dordrecht",
  "FC Emmen",
  // Europa
  "Real Madrid",
];
