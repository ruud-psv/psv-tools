import type { AnalyseResultaat } from "./types";

/**
 * CSV-export in Excel-NL-formaat: puntkomma als scheidingsteken, decimale
 * komma, UTF-8 met BOM. Alleen aggregaten. Puur, zodat de pagina het bestand
 * zelf kan maken.
 */

type Cel = string | number | null | undefined;

const BOM = "﻿";

function cel(waarde: Cel): string {
  if (waarde === null || waarde === undefined || (typeof waarde === "number" && !Number.isFinite(waarde))) return "";
  if (typeof waarde === "number") {
    const afgerond = Math.round(waarde * 10_000) / 10_000;
    return String(afgerond).replace(".", ",");
  }
  return /[;"\n\r]/.test(waarde) ? `"${waarde.replace(/"/g, '""')}"` : waarde;
}

export function csv(kop: string[], rijen: Cel[][]): string {
  return BOM + [kop, ...rijen].map((r) => r.map(cel).join(";")).join("\r\n") + "\r\n";
}

const kLabel = (k: number, max: number) => (k >= max ? `${max}+` : String(k));

export function csvTabelA(r: AnalyseResultaat): string {
  const max = r.instellingen.maxK;
  return csv(
    ["aantal enquetemails ontvangen", "contacten", "ontvangen", "clicks", "gem_ctr_per_contact_pct", "ctr_gepoold_pct"],
    r.tabelA.map((a) => [kLabel(a.nCap, max), a.contacten, a.ontvangen, a.clicks, a.gemCtrPerContactPct, a.ctrGepooldPct])
  );
}

export function csvTabelB(r: AnalyseResultaat): string {
  const { maxK, cohortMin } = r.instellingen;
  return csv(
    [
      "volgnummer enquetemail",
      "ontvangen_alle",
      "ctr_alle_pct",
      "afwijking_pp_alle",
      `ontvangen_cohort${cohortMin}`,
      `ctr_cohort${cohortMin}_pct`,
      `afwijking_pp_cohort${cohortMin}`,
    ],
    r.tabelB.map((b) => [
      kLabel(b.kCap, maxK),
      b.alle.ontvangen,
      b.alle.ctrPct,
      b.alle.afwijkingPp,
      b.cohort?.ontvangen,
      b.cohort?.ctrPct,
      b.cohort?.afwijkingPp,
    ])
  );
}

export function csvTabelB2(r: AnalyseResultaat): string {
  const max = r.instellingen.maxK;
  const { rijen, kolommen, waarden } = r.tabelB2;
  return csv(
    ["totaal ontvangen \\ volgnummer", ...kolommen.map((k) => kLabel(k, max))],
    rijen.map((n, i) => [kLabel(n, max), ...waarden[i]])
  );
}

export function csvTabelD(r: AnalyseResultaat): string {
  const max = r.instellingen.maxK;
  return csv(
    ["volgnummer", "ontvangen", "afmeldingen", "afmeldratio_pct"],
    r.tabelD.map((d) => [kLabel(d.kCap, max), d.ontvangen, d.afmeldingen, d.afmeldratioPct])
  );
}

export function csvRegressie(r: AnalyseResultaat): string {
  const reg = r.regressie;
  const model = (naam: string, m: NonNullable<AnalyseResultaat["regressie"]>["model1"]) => [naam, m?.pp, m?.sePp, m?.laagPp, m?.hoogPp];
  return csv(
    ["model", "effect_pp_per_extra_enquete", "standaardfout_pp", "bi95_laag_pp", "bi95_hoog_pp"],
    reg
      ? [
          model("Model 1: mailing-vaste effecten", reg.model1),
          model("Model 2: contact- en mailing-vaste effecten (headline)", reg.model2),
          ["Restvariantie volgnummer (%)", reg.restvariantie * 100],
          ["Ontvangen enquetemails in de regressie", reg.rijen],
          ["Contacten in de regressie", reg.contacten],
          ["Iteraties model 2", reg.iteraties],
          ["Uitkomst", r.headline.tekst],
        ]
      : [["Uitkomst", r.headline.tekst]]
  );
}

export function csvDekking(r: AnalyseResultaat): string {
  return csv(
    [
      "mailing_id",
      "verzonden",
      "naam",
      "onderwerp",
      "ontvangers_api",
      "ontvangers_met_id",
      "unieke_clickers_incl_anoniem",
      "clickers_met_id",
      "ctr_identificeerbaar_pct",
      "ctr_totaal_pct",
    ],
    r.dekking.perMailing.map((m) => [
      m.mailingId,
      m.scheduleTime,
      m.name,
      m.subject,
      m.recipientsApiCount,
      m.recipientsWithId,
      m.uniqueClickersAll,
      m.clickersWithId,
      m.ctrIdentificeerbaar === null ? null : m.ctrIdentificeerbaar * 100,
      m.ctrTotaal === null ? null : m.ctrTotaal * 100,
    ])
  );
}

export const EXPORTS = [
  { id: "dekking", label: "Dekking per mailing", bestand: "0_dekking_per_mailing.csv", maak: csvDekking },
  { id: "A", label: "Tabel A (naïef)", bestand: "A_per_aantal_ontvangen.csv", maak: csvTabelA },
  { id: "B", label: "Tabel B", bestand: "B_per_volgnummer.csv", maak: csvTabelB },
  { id: "B2", label: "Tabel B2", bestand: "B2_cohortmatrix_ctr_pct.csv", maak: csvTabelB2 },
  { id: "C", label: "Regressie", bestand: "C_regressie.csv", maak: csvRegressie },
  { id: "D", label: "Tabel D", bestand: "D_afmeldingen_per_volgnummer.csv", maak: csvTabelD },
] as const;
