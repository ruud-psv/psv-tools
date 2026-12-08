"use client";

import { Download } from "lucide-react";

import { Button } from "@/components/ui/button";
import { EXPORTS } from "@/lib/enquete-moeheid/export";
import type { AnalyseResultaat } from "@/lib/enquete-moeheid/types";
import { Grafieken } from "./grafieken";
import { aandeel, decimaal, download, getal, kLabel, pp, procent, tijdstip, verzenddatum } from "./opmaak";

/**
 * De uitkomst van stap 3: eerst de dekking (rood bij een waarschuwing), dan
 * de headline uit model 2, de grafieken, de tabellen en de export. Alles
 * aggregaten; de pagina krijgt nooit contact-ID's.
 */

const TH = "px-2 py-1.5 text-left font-heading text-xs uppercase tracking-wide text-muted-foreground";
const TD = "px-2 py-1.5 tabular-nums";

function Dekkingsbanner({ r }: { r: AnalyseResultaat }) {
  const d = r.dekking;
  if (d.ratio === null) {
    return (
      <div className="alert alert--warning">
        <p className="font-bold">Dekking onbekend</p>
        <p className="text-sm">
          Maileon gaf geen totaal aantal ontvangers of unieke clickers voor de opgehaalde mailings. Kijk bij de API-proef of
          de tel-endpoints werken.
        </p>
      </div>
    );
  }
  const regel = (
    <p className="text-sm">
      Ontvangers met een contact-ID: <b>{aandeel(d.ontvangersMetId)}</b> van {getal(d.totaalOntvangers)} · unieke clickers
      met een contact-ID: <b>{aandeel(d.clickersMetId)}</b> van {getal(d.totaalClickers)} · CTR identificeerbaar / CTR totaal:{" "}
      <b>{decimaal(d.ratio, 2)}</b>
    </p>
  );
  if (d.waarschuwing) {
    return (
      <div className="alert alert--error">
        <p className="font-bold">Let op: clicks zijn veel vaker anoniem dan ontvangers</p>
        {regel}
        <p className="mt-2 text-sm">
          Waarschijnlijk worden clicks alleen per persoon getrackt voor contacten met tracking-toestemming (bijvoorbeeld DOI+).
          De uitkomst geldt dan alleen voor die groep. Upload hieronder een export van die contact-ID&apos;s en analyseer opnieuw.
        </p>
      </div>
    );
  }
  return (
    <div className="alert alert--info">
      <p className="font-bold">Dekking</p>
      {regel}
    </div>
  );
}

function Populatie({ r }: { r: AnalyseResultaat }) {
  const p = r.populatie;
  return (
    <div className="space-y-2 text-sm text-muted-foreground">
      <p>
        Analysepopulatie: <b className="text-foreground">{getal(p.contacten)}</b> contacten,{" "}
        <b className="text-foreground">{getal(p.ontvangen)}</b> ontvangen enquêtemails, {getal(p.mailings)} mailings.
        {r.instellingen.afmeldersUitsluiten ? ` ${getal(p.afmeldersUitgesloten)} afmelders uitgesloten.` : " Afmelders tellen mee."}
        {p.mediaanDagenTussen !== null && ` Mediaan ${getal(p.mediaanDagenTussen)} dagen tussen twee enquêtemails.`}
      </p>
      {p.tracking && (
        <p>
          Beperkt tot de tracking-contacten: {getal(p.tracking.na)} van {getal(p.tracking.voor)} contacten.
        </p>
      )}
      {p.mailingsZonderData > 0 && (
        <p className="alert alert--warning mb-0">
          {p.mailingsZonderData} aangevinkte {p.mailingsZonderData === 1 ? "mailing is" : "mailings zijn"} nog niet opgehaald en
          {p.mailingsZonderData === 1 ? " telt" : " tellen"} niet mee.
        </p>
      )}
    </div>
  );
}

function Headline({ r }: { r: AnalyseResultaat }) {
  const reg = r.regressie;
  const soort = r.headline.soort;
  const tag =
    soort === "daling"
      ? { tekst: "Moeheid", klasse: "tag" }
      : soort === "stijging"
        ? { tekst: "Stijging", klasse: "tag tag--black" }
        : soort === "geen-effect"
          ? { tekst: "Geen significant effect", klasse: "tag tag--black" }
          : { tekst: "Niet te bepalen", klasse: "tag tag--gold" };
  return (
    <div className="space-y-3 border-l-4 border-psv-red-primary bg-psv-offWhite p-5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="label">Uitkomst · model 2</span>
        <span className={tag.klasse}>{tag.tekst}</span>
      </div>
      <p className="font-sans text-xl font-bold leading-snug sm:text-2xl">{r.headline.tekst}</p>
      {reg && (
        <ul className="space-y-1 text-sm text-muted-foreground">
          <li>
            Model 2 vergelijkt dezelfde persoon met zichzelf (contact- en mailing-vaste effecten) en is de strengste toets.
          </li>
          {reg.model1 && (
            <li>
              Model 1, alleen mailing-vaste effecten: {pp(reg.model1.pp)} (95%-BI {decimaal(reg.model1.laagPp, 2)} tot{" "}
              {decimaal(reg.model1.hoogPp, 2)}). Gevoelig voor het type contact: wie veel enquêtes krijgt, is een ander soort contact.
            </li>
          )}
          <li>
            Basis: {getal(reg.rijen)} ontvangen enquêtemails van {getal(reg.contacten)} contacten met 2 of meer enquêtemails ·
            restvariantie volgnummer {procent(reg.restvariantie * 100)}
            {reg.restvariantie < 0.02 ? " (onder de 2%: niet betrouwbaar)" : ""} · {getal(reg.iteraties)} iteraties
          </li>
        </ul>
      )}
    </div>
  );
}

function Tabel({ kop, rijen }: { kop: string[]; rijen: (string | number)[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-max border-collapse text-sm">
        <thead>
          <tr className="border-b border-border">
            {kop.map((k, i) => (
              <th key={k} className={`${TH} ${i > 0 ? "text-right" : ""}`}>
                {k}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rijen.map((rij, i) => (
            <tr key={i} className="border-b border-border/60">
              {rij.map((c, j) => (
                <td key={j} className={`${TD} ${j > 0 ? "text-right" : ""}`}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Uitklap({ titel, tag, children }: { titel: string; tag?: string; children: React.ReactNode }) {
  return (
    <details className="accordion">
      <summary>
        <span className="flex flex-wrap items-center gap-2">
          {titel}
          {tag && <span className="tag tag--gold text-xs">{tag}</span>}
        </span>
      </summary>
      <div className="accordion__content space-y-3 text-sm">{children}</div>
    </details>
  );
}

export function Resultaat({ r }: { r: AnalyseResultaat }) {
  const { maxK, cohortMin } = r.instellingen;
  return (
    <div className="space-y-6">
      <p className="text-xs text-muted-foreground">
        Berekend op {tijdstip(r.berekendOp)} in {decimaal(r.duurMs / 1000, 1)} s · cohort ≥ {cohortMin} · max. volgnummer {maxK} ·
        afmelders {r.instellingen.afmeldersUitsluiten ? "uitgesloten" : "meegenomen"}
      </p>
      <Dekkingsbanner r={r} />
      <Headline r={r} />
      <Populatie r={r} />
      <Grafieken resultaat={r} />

      <div>
        <Uitklap titel="A. Click rate naar totaal ontvangen" tag="Naïef / vertekend">
          <p className="text-muted-foreground">
            Vergelijkt verschillende mensen: wie veel enquêtes krijgt is meestal betrokkener en klikt van nature vaker, en wie afhaakt
            krijgt geen latere enquêtes meer. Deze tabel kan moeheid daardoor maskeren. Alleen ter vergelijking.
          </p>
          <Tabel
            kop={["Aantal ontvangen", "Contacten", "Ontvangen", "Clicks", "Gem. CTR per contact", "CTR gepoold"]}
            rijen={r.tabelA.map((a) => [
              kLabel(a.nCap, maxK),
              getal(a.contacten),
              getal(a.ontvangen),
              getal(a.clicks),
              procent(a.gemCtrPerContactPct, 2),
              procent(a.ctrGepooldPct, 2),
            ])}
          />
        </Uitklap>
        <Uitklap titel="B. Per volgnummer">
          <p className="text-muted-foreground">
            De 1e, 2e, 3e … enquêtemail van dezelfde persoon. Cohort = contacten met minstens {cohortMin} enquêtemails, alleen hun
            eerste {cohortMin}: op elk punt dezelfde mensen. Afwijking = klik t.o.v. het gemiddelde van die mailing.
          </p>
          <Tabel
            kop={["Volgnummer", "Ontvangen (alle)", "CTR (alle)", "Afwijking (alle)", "Ontvangen (cohort)", "CTR (cohort)", "Afwijking (cohort)"]}
            rijen={r.tabelB.map((b) => [
              kLabel(b.kCap, maxK),
              getal(b.alle.ontvangen),
              procent(b.alle.ctrPct, 2),
              pp(b.alle.afwijkingPp),
              b.cohort ? getal(b.cohort.ontvangen) : "–",
              b.cohort ? procent(b.cohort.ctrPct, 2) : "–",
              b.cohort ? pp(b.cohort.afwijkingPp) : "–",
            ])}
          />
        </Uitklap>
        <Uitklap titel="B2. Cohortmatrix">
          <p className="text-muted-foreground">Click rate in %. Rij = totaal ontvangen enquêtemails, kolom = volgnummer.</p>
          <Tabel
            kop={["Totaal \\ volgnr.", ...r.tabelB2.kolommen.map((k) => kLabel(k, maxK))]}
            rijen={r.tabelB2.rijen.map((n, i) => [kLabel(n, maxK), ...r.tabelB2.waarden[i].map((v) => (v === null ? "" : decimaal(v, 1)))])}
          />
        </Uitklap>
        <Uitklap titel="C. Regressie">
          {r.regressie ? (
            <>
              <p className="text-muted-foreground">
                Lineair kansmodel: klik (0/1) op het volgnummer, alleen contacten met 2 of meer enquêtemails. Standaardfouten
                geclusterd per contact. Effect = verandering in click-kans per extra eerder ontvangen enquêtemail.
              </p>
              <Tabel
                kop={["Model", "Effect", "Standaardfout", "95%-BI"]}
                rijen={(
                  [
                    ["1: mailing-vaste effecten", r.regressie.model1],
                    ["2: contact- en mailing-vaste effecten", r.regressie.model2],
                  ] as const
                ).map(([naam, m]) => [
                  naam,
                  m ? pp(m.pp) : "niet te schatten",
                  m ? `${decimaal(m.sePp, 2)} pp` : "–",
                  m ? `${decimaal(m.laagPp, 2)} tot ${decimaal(m.hoogPp, 2)}` : "–",
                ])}
              />
            </>
          ) : (
            <p>{r.headline.tekst}</p>
          )}
        </Uitklap>
        <Uitklap titel="D. Afmeldratio per volgnummer">
          <p className="text-muted-foreground">
            Moeheid kan zich ook als afmelding uiten. Op de volledige populatie, vóór het uitsluiten van afmelders.
          </p>
          <Tabel
            kop={["Volgnummer", "Ontvangen", "Afmeldingen", "Afmeldratio"]}
            rijen={r.tabelD.map((d) => [kLabel(d.kCap, maxK), getal(d.ontvangen), getal(d.afmeldingen), procent(d.afmeldratioPct, 2)])}
          />
        </Uitklap>
        <Uitklap titel="Dekking per mailing">
          <Tabel
            kop={["Mailing", "Verzonden", "Ontvangers", "Met ID", "Clickers (alle)", "Met ID", "CTR identificeerbaar", "CTR totaal"]}
            rijen={r.dekking.perMailing.map((m) => [
              `${m.mailingId} · ${m.name}`,
              verzenddatum(m.scheduleTime),
              m.opgehaald ? getal(m.recipientsApiCount) : "niet opgehaald",
              getal(m.recipientsWithId),
              getal(m.uniqueClickersAll),
              getal(m.clickersWithId),
              aandeel(m.ctrIdentificeerbaar, 2),
              aandeel(m.ctrTotaal, 2),
            ])}
          />
        </Uitklap>
      </div>

      <div className="space-y-2">
        <p className="label">Exporteren (CSV voor Excel)</p>
        <div className="flex flex-wrap gap-2">
          {EXPORTS.map((e) => (
            <Button key={e.id} variant="outline" size="sm" onClick={() => download(e.bestand, e.maak(r))}>
              <Download /> {e.label}
            </Button>
          ))}
        </div>
      </div>
    </div>
  );
}
