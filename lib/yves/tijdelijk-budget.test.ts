import { test } from "node:test";
import assert from "node:assert/strict";

import {
  annuleerBudget,
  beslisTerugzetten,
  budgetAanDeBeurt,
  budgetArgumenten,
  controleerBedrag,
  controleerPeriode,
  eigenBudget,
  huidigBudget,
  euroUitCenten,
  MAX_POGINGEN,
  naTerugzetten,
  naVerhogen,
  opschonenBudgetten,
  overlapt,
  periodeKort,
  periodeTekst,
  zichtbareBudgetten,
  type TijdelijkBudget,
} from "./tijdelijk-budget";

const NU = new Date("2026-12-16T09:00:00.000Z"); // 10:00 in Nederland

const budget = (extra: Partial<TijdelijkBudget> = {}): TijdelijkBudget => ({
  id: "b1",
  advertentiesetId: "120200000000001",
  advertentieset: "Museum | Kerstvakantie",
  campagneId: "c1",
  campagne: "PSV | Museum | Conversie | Kerst",
  budget: 10000,
  van: "2026-12-20T09:00:00+0100",
  tot: "2026-12-24T23:59:00+0100",
  door: "yves@example.test",
  gemaakt: "2026-12-16T09:00:00.000Z",
  status: "gepland",
  ...extra,
});

test("eigenBudget: een dag- of looptijdbudget op de advertentieset zelf, niet op de campagne", () => {
  assert.deepEqual(eigenBudget({ daily_budget: "5000" }), { soort: "dag", centen: 5000 });
  assert.deepEqual(eigenBudget({ daily_budget: "0", lifetime_budget: "150000" }), { soort: "looptijd", centen: 150000 });
  assert.match((eigenBudget({ campaign: { daily_budget: "10000" } }) as { reden: string }).reden, /op de campagne/);
  assert.equal(huidigBudget({ daily_budget: "5000" }, "dag"), 5000);
  assert.equal(huidigBudget({ daily_budget: "5000" }, "looptijd"), null);
});

test("controleerPeriode: vanaf nu, minstens een uur, hoogstens drie maanden", () => {
  assert.equal(controleerPeriode("2026-12-20T09:00:00+0100", "2026-12-24T23:59:00+0100", NU), null);
  // "Nu" mag een paar minuten geleden zijn.
  assert.equal(controleerPeriode("2026-12-16T09:58:00+0100", "2026-12-17T09:00:00+0100", NU), null);
  assert.match(controleerPeriode("2026-12-15T09:00:00+0100", "2026-12-17T09:00:00+0100", NU) ?? "", /verleden/);
  assert.match(controleerPeriode("2026-12-20T09:00:00+0100", "2026-12-20T09:30:00+0100", NU) ?? "", /minstens een uur/);
  assert.match(controleerPeriode("2026-12-20T09:00:00+0100", "2027-04-01T09:00:00+0200", NU) ?? "", /drie maanden/);
  assert.match(controleerPeriode("onzin", "2026-12-24T23:59:00+0100", NU) ?? "", /bestaand begin en eind/);
});

test("controleerBedrag: minstens € 1, anders dan nu, en geen tikfout", () => {
  assert.equal(controleerBedrag(10000, 5000), null);
  assert.match(controleerBedrag(50, 5000) ?? "", /minstens € 1/);
  assert.match(controleerBedrag(5000, 5000) ?? "", /al het dagbudget \(€ 50\)/);
  // Verlagen mag ook.
  assert.equal(controleerBedrag(2500, 5000), null);
  assert.match(controleerBedrag(500000, 5000) ?? "", /Meer dan 10 keer het huidige dagbudget \(€ 50\)/);
});

test("overlapt: alleen met een tijdelijk budget dat gepland staat of loopt, op dezelfde advertentieset", () => {
  const lijst = [budget(), budget({ id: "b2", status: "teruggezet", van: "2026-12-26T09:00:00+0100", tot: "2026-12-28T09:00:00+0100" })];
  assert.equal(overlapt(lijst, "120200000000001", "2026-12-24T09:00:00+0100", "2026-12-26T09:00:00+0100")?.id, "b1");
  assert.equal(overlapt(lijst, "120200000000001", "2026-12-25T09:00:00+0100", "2026-12-27T09:00:00+0100"), null);
  assert.equal(overlapt(lijst, "120200000000009", "2026-12-21T09:00:00+0100", "2026-12-22T09:00:00+0100"), null);
});

test("budgetAanDeBeurt: verhogen als het begin voorbij is, terugzetten als het eind voorbij is", () => {
  const lijst = [
    budget({ id: "nog-niet" }),
    budget({ id: "begint", van: "2026-12-16T09:55:00+0100" }),
    budget({ id: "loopt", status: "verhoogd", oorspronkelijk: 5000, van: "2026-12-10T09:00:00+0100", tot: "2026-12-20T09:00:00+0100" }),
    budget({ id: "klaar", status: "verhoogd", oorspronkelijk: 5000, van: "2026-12-10T09:00:00+0100", tot: "2026-12-16T09:30:00+0100" }),
  ];
  const beurt = budgetAanDeBeurt(lijst, NU);
  assert.deepEqual(beurt.verhogen.map((b) => b.id), ["begint"]);
  assert.deepEqual(beurt.terugzetten.map((b) => b.id), ["klaar"]);
});

test("naVerhogen: het oorspronkelijke budget onthouden, en opnieuw proberen bij een fout", () => {
  const verhoogd = naVerhogen([budget()], "b1", { status: "verhoogd", melding: "Bijgewerkt.", oorspronkelijk: 5000 }, NU)!;
  assert.equal(verhoogd[0].status, "verhoogd");
  assert.equal(verhoogd[0].oorspronkelijk, 5000);

  let lijst = [budget()];
  for (let i = 1; i < MAX_POGINGEN; i++) {
    lijst = naVerhogen(lijst, "b1", { status: "fout", melding: "Meta was niet bereikbaar." }, NU)!;
    assert.equal(lijst[0].status, "gepland");
    assert.equal(lijst[0].pogingen, i);
  }
  lijst = naVerhogen(lijst, "b1", { status: "fout", melding: "Meta was niet bereikbaar." }, NU)!;
  assert.equal(lijst[0].status, "mislukt");

  assert.equal(naVerhogen([budget()], "b1", { status: "mislukt", melding: "Looptijdbudget." }, NU)![0].status, "mislukt");
  assert.equal(naVerhogen([budget()], "b1", { status: "overgeslagen", melding: "Voorbij." }, NU)![0].status, "overgeslagen");
  // Alleen vanuit gepland.
  assert.equal(naVerhogen([budget({ status: "geannuleerd" })], "b1", { status: "verhoogd", melding: "", oorspronkelijk: 1 }, NU), null);
});

test("beslisTerugzetten: terug naar het oorspronkelijke budget, niet als iemand het zelf aanpaste", () => {
  const b = budget({ status: "verhoogd", oorspronkelijk: 5000 });
  assert.deepEqual(beslisTerugzetten(b, 10000), { naar: 5000 });
  assert.match((beslisTerugzetten(b, 8000) as { reden: string }).reden, /intussen aangepast naar € 80; dat blijft staan/);
  assert.match((beslisTerugzetten(budget({ status: "verhoogd" }), 10000) as { reden: string }).reden, /onbekend/);
});

test("naTerugzetten: klaar, overgeslagen, of na drie fouten mislukt met wat je zelf moet doen", () => {
  const b = budget({ status: "verhoogd", oorspronkelijk: 5000 });
  assert.equal(naTerugzetten([b], "b1", { status: "teruggezet", melding: "Bijgewerkt." }, NU)![0].status, "teruggezet");
  assert.equal(naTerugzetten([b], "b1", { status: "overgeslagen", melding: "Aangepast." }, NU)![0].status, "overgeslagen");

  let lijst = [b];
  for (let i = 0; i < MAX_POGINGEN; i++) lijst = naTerugzetten(lijst, "b1", { status: "fout", melding: "Time-out." }, NU)!;
  assert.equal(lijst[0].status, "mislukt");
  assert.match(lijst[0].melding ?? "", /Zet het dagbudget zelf terug naar € 50 in Ads Manager/);
});

test("annuleerBudget: gepland gaat niet door; lopend gaat bij de volgende ronde terug", () => {
  assert.equal(annuleerBudget([budget()], "b1", "c@example.test", NU)![0].status, "geannuleerd");
  const lopend = annuleerBudget([budget({ status: "verhoogd", oorspronkelijk: 5000 })], "b1", "c@example.test", NU)!;
  assert.equal(lopend[0].status, "verhoogd");
  assert.equal(lopend[0].tot, NU.toISOString());
  assert.deepEqual(budgetAanDeBeurt(lopend, NU).terugzetten.map((x) => x.id), ["b1"]);
  assert.equal(annuleerBudget([budget({ status: "teruggezet" })], "b1", "c@example.test", NU), null);
});

test("zichtbareBudgetten en opschonen", () => {
  const lijst = [
    budget({ id: "later", van: "2026-12-27T09:00:00+0100", tot: "2026-12-28T09:00:00+0100" }),
    budget({ id: "loopt", status: "verhoogd" }),
    budget({ id: "gisteren", status: "teruggezet", afgehandeld: "2026-12-15T23:00:00.000Z" }),
    budget({ id: "mislukt", status: "mislukt", afgehandeld: "2026-12-15T23:30:00.000Z" }),
    budget({ id: "oud", status: "teruggezet", afgehandeld: "2026-09-01T23:00:00.000Z" }),
  ];
  const z = zichtbareBudgetten(lijst, NU);
  assert.deepEqual(z.lopend.map((b) => b.id), ["loopt", "later"]);
  // Alleen wat mislukte; wat lukte staat in het logboek.
  assert.deepEqual(z.mislukt.map((b) => b.id), ["mislukt"]);
  assert.deepEqual(opschonenBudgetten(lijst, NU).map((b) => b.id), ["later", "loopt", "gisteren", "mislukt"]);
});

test("budgetArgumenten: dagbudget in centen, langs de harde grens van de knop", () => {
  assert.deepEqual(budgetArgumenten("120200000000001", 10000, null), {
    ok: true,
    argumenten: { entity_id: "120200000000001", fields: { daily_budget: 10000 } },
  });
  const tekst = budgetArgumenten("120200000000001", 10000, { properties: { fields: { type: "string" } } });
  assert.ok(tekst.ok);
  if (tekst.ok) assert.equal(tekst.argumenten.fields, '{"daily_budget":10000}');
});

test("teksten: bedragen en periode zoals het Paid Team ze leest", () => {
  assert.equal(euroUitCenten(5000), "€ 50");
  assert.equal(euroUitCenten(5250), "€ 52,50");
  assert.equal(periodeTekst(budget(), 5000), "€ 50 → € 100 per dag, 20 december 09:00 t/m 24 december 23:59");
  assert.equal(periodeKort(budget()), "20 dec 09:00 – 24 dec 23:59");
  assert.equal(periodeTekst(budget({ oorspronkelijk: 4000 }), 5000), "€ 40 → € 100 per dag, 20 december 09:00 t/m 24 december 23:59");
});

test("looptijdbudget: bedrag, terugzetten en de argumenten voor Meta", () => {
  assert.match(controleerBedrag(150000, 150000, "looptijd") ?? "", /al het looptijdbudget \(€ 1\.500\)/);
  assert.equal(controleerBedrag(200000, 150000, "looptijd"), null);

  const b = budget({ soort: "looptijd", budget: 200000, status: "verhoogd", oorspronkelijk: 150000 });
  assert.deepEqual(beslisTerugzetten(b, 200000, 90000), { naar: 150000 });
  // Al meer uitgegeven dan het oude totaal: niet terug, dat zou de set stilleggen.
  assert.match(
    (beslisTerugzetten(b, 200000, 160000) as { reden: string }).reden,
    /al € 1\.600 uitgegeven, meer dan het oude looptijdbudget van € 1\.500/
  );
  assert.match((beslisTerugzetten(b, 180000) as { reden: string }).reden, /looptijdbudget is intussen aangepast naar € 1\.800/);

  assert.deepEqual(budgetArgumenten("120200000000001", 200000, null, "looptijd"), {
    ok: true,
    argumenten: { entity_id: "120200000000001", fields: { lifetime_budget: 200000 } },
  });
  assert.equal(
    periodeTekst(b),
    "€ 1.500 → € 2.000 looptijdbudget, 20 december 09:00 t/m 24 december 23:59"
  );
});
