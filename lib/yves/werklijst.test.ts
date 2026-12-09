import { test } from "node:test";
import assert from "node:assert/strict";

import type { Aanbeveling, AanbevelingCijfers } from "./analyse";
import { actieSamenvatting, adsManagerLink, cpaRegel, cpaTrend, isOpen, kanDoorvoeren, linkVoor } from "./werklijst";
import { alVanVandaag } from "./dagelijks";

const cijfers = (extra: Partial<AanbevelingCijfers> = {}): AanbevelingCijfers => ({
  besteed: 400,
  cpa: 4,
  cpaVorige: 5,
  cpaDoel: 6,
  ctr: 1.5,
  frequentie: 2,
  budget: { euro: 50, soort: "dag", niveau: "advertentieset", entityId: "120200000000001" },
  campagneId: "120200000000009",
  ...extra,
});

const rec = (extra: Partial<Aanbeveling> = {}): Aanbeveling => ({
  id: "r1",
  campagne: "Museum",
  advertentieset: "Museum | Nostalgie",
  advertentiesetId: "120200000000001",
  dagenOnline: 14,
  titel: "Verhoog het budget",
  onderbouwing: "",
  wijziging: "Dagbudget van € 50 naar € 60",
  uitvoering: "doorvoeren",
  argumenten: { entity_id: "120200000000001", fields: { daily_budget: 6000 } },
  status: "open",
  cijfers: cijfers(),
  ...extra,
});

test("actieSamenvatting: van → naar in euro's, en andere velden in een paar woorden", () => {
  assert.equal(actieSamenvatting(rec()), "Dagbudget € 50 → € 60");
  assert.equal(
    actieSamenvatting(rec({ argumenten: { entity_id: "120200000000001", fields: { daily_budget: 5750 } } })),
    "Dagbudget € 50 → € 57,50"
  );
  // Budget op de campagne terwijl het oude bedrag bij de set hoort: alleen het nieuwe bedrag.
  assert.equal(
    actieSamenvatting(rec({ argumenten: { entity_id: "120200000000009", fields: { daily_budget: "12000" } } })),
    "Dagbudget naar € 120"
  );
  assert.equal(actieSamenvatting(rec({ argumenten: { entity_id: "1202000000001", fields: '{"status":"PAUSED"}' } })), "Pauzeren");
  assert.equal(
    actieSamenvatting(rec({ argumenten: { entity_id: "120200000000001", fields: { name: "Museum | Samen", end_time: "2026-12-31T23:59:00+0100" } } })),
    'Naam → "Museum | Samen"; Einddatum → 31 december'
  );
  // Niets herkenbaars, of geen argumenten: de omschrijving.
  assert.equal(actieSamenvatting(rec({ argumenten: { entity_id: "120200000000001", fields: { optimization_goal: "X" } } })), "Dagbudget van € 50 naar € 60");
  assert.equal(actieSamenvatting(rec({ argumenten: undefined, uitvoering: "zelf", wijziging: "" })), "Verhoog het budget");
});

test("cpaRegel en cpaTrend: tegenover het doel en de periode daarvoor", () => {
  assert.deepEqual(cpaRegel(cijfers()), { cpa: "€ 4,00", doel: "33% onder doel", toon: "goed" });
  assert.deepEqual(cpaRegel(cijfers({ cpa: 7.5 })), { cpa: "€ 7,50", doel: "25% boven doel", toon: "slecht" });
  assert.deepEqual(cpaRegel(cijfers({ cpaDoel: null })), { cpa: "€ 4,00", doel: "geen doel", toon: "neutraal" });
  assert.deepEqual(cpaRegel(cijfers({ cpa: null })), { cpa: "geen resultaten", doel: null, toon: "slecht" });

  assert.deepEqual(cpaTrend(cijfers()), { pijl: "↓", tekst: "−20%", toon: "goed" });
  assert.deepEqual(cpaTrend(cijfers({ cpa: 6, cpaVorige: 5 })), { pijl: "↑", tekst: "+20%", toon: "slecht" });
  assert.deepEqual(cpaTrend(cijfers({ cpa: 5.1, cpaVorige: 5 })), { pijl: "→", tekst: "gelijk", toon: "neutraal" });
  assert.equal(cpaTrend(cijfers({ cpaVorige: null })), null);
});

test("links naar Ads Manager: het bewerkscherm van het item, gefilterd op de campagne en advertentieset erboven", () => {
  const basis = "https://adsmanager.facebook.com/adsmanager/manage";
  assert.equal(adsManagerLink("campagne", "120200000000009"), `${basis}/campaigns/edit?act=1062594023819316&selected_campaign_ids=120200000000009`);
  assert.equal(
    adsManagerLink("advertentieset", "120200000000001", { campagneId: "120200000000009" }),
    `${basis}/adsets/edit?act=1062594023819316&selected_campaign_ids=120200000000009&selected_adset_ids=120200000000001`
  );
  assert.equal(
    adsManagerLink("advertentie", "120200000000777", { campagneId: "120200000000009", advertentiesetId: "120200000000001" }),
    `${basis}/ads/edit?act=1062594023819316&selected_campaign_ids=120200000000009&selected_adset_ids=120200000000001&selected_ad_ids=120200000000777`
  );
  // Een ongeldig ID van een ouder laat hij weg.
  assert.equal(adsManagerLink("advertentieset", "120200000000001", { campagneId: "onzin" }), `${basis}/adsets/edit?act=1062594023819316&selected_adset_ids=120200000000001`);

  // Een aanbeveling over een advertentie (uit de analyse): de advertentie zelf, met set en campagne.
  assert.equal(
    linkVoor(rec({ itemId: "120200000000777", niveau: "advertentie", campagneId: "120200000000009" })),
    `${basis}/ads/edit?act=1062594023819316&selected_campaign_ids=120200000000009&selected_adset_ids=120200000000001&selected_ad_ids=120200000000777`
  );
  // Een oudere aanbeveling zonder item: de advertentieset, met de campagne uit de cijfers.
  assert.equal(
    linkVoor(rec()),
    `${basis}/adsets/edit?act=1062594023819316&selected_campaign_ids=120200000000009&selected_adset_ids=120200000000001`
  );
  // Een voorstel uit de chat over een campagne.
  assert.equal(
    linkVoor(rec({ cijfers: undefined, advertentiesetId: "", itemId: "120200000000009", niveau: "campagne", argumenten: { entity_id: "120200000000009" } })),
    `${basis}/campaigns/edit?act=1062594023819316&selected_campaign_ids=120200000000009`
  );
  assert.equal(linkVoor(rec({ cijfers: undefined, advertentiesetId: "", argumenten: undefined })), null);
});

test("isOpen en kanDoorvoeren", () => {
  assert.ok(isOpen(rec()) && kanDoorvoeren(rec()));
  assert.ok(isOpen(rec({ status: "mislukt" })) && kanDoorvoeren(rec({ status: "mislukt" })));
  assert.ok(!isOpen(rec({ status: "doorgevoerd" })));
  assert.ok(!kanDoorvoeren(rec({ uitvoering: "zelf", argumenten: undefined })));
});

test("alVanVandaag: een analyse van vandaag van het hele account, in Nederlandse tijd", () => {
  assert.ok(alVanVandaag({ gemaakt: "2026-12-09T05:36:00.000Z", focus: "" }, "2026-12-09"));
  // 23.30 uur UTC op de 8e is al de 9e in Nederland.
  assert.ok(alVanVandaag({ gemaakt: "2026-12-08T23:30:00.000Z", focus: "" }, "2026-12-09"));
  assert.ok(!alVanVandaag({ gemaakt: "2026-12-08T20:00:00.000Z", focus: "" }, "2026-12-09"));
  assert.ok(!alVanVandaag({ gemaakt: "2026-12-09T05:36:00.000Z", focus: "Museum" }, "2026-12-09"));
  assert.ok(!alVanVandaag(null, "2026-12-09"));
});
