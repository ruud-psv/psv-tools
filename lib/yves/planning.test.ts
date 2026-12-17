import { test } from "node:test";
import assert from "node:assert/strict";

import {
  aanzetArgumenten,
  actieVan,
  afgehandeld,
  amsterdamTijdstip,
  annuleer,
  controleerMoment,
  isAfgelopen,
  magLiveZetten,
  magUitzetten,
  MAX_POGINGEN,
  momentTekst,
  opschonen,
  pauzeArgumenten,
  plan,
  planningOverzicht,
  teDoen,
  zichtbaar,
  type GeplandeUitzet,
  type PlanningAdvertentie,
} from "./planning";

const NU = new Date("2026-12-16T09:00:00.000Z"); // 10:00 in Nederland

const ad = (id: string, naam = `Advertentie ${id}`): PlanningAdvertentie => ({
  id,
  naam,
  aan: true,
  advertentiesetId: "s1",
  advertentieset: "Museum | Kerstvakantie",
  campagneId: "c1",
  campagne: "PSV | Museum | Conversie | Kerst",
});

let teller = 0;
const nieuwId = () => `id${++teller}`;

test("amsterdamTijdstip: Nederlandse tijd, in de winter en in de zomer", () => {
  assert.equal(amsterdamTijdstip("2026-12-24", "18:00"), "2026-12-24T18:00:00+0100");
  assert.equal(amsterdamTijdstip("2027-07-01", "09:30"), "2027-07-01T09:30:00+0200");
  // Rond de wissel naar zomertijd (29 maart 2026, 02:00 → 03:00).
  assert.equal(amsterdamTijdstip("2026-03-29", "01:59"), "2026-03-29T01:59:00+0100");
  assert.equal(amsterdamTijdstip("2026-03-29", "02:30"), null);
  assert.equal(amsterdamTijdstip("2026-03-29", "03:00"), "2026-03-29T03:00:00+0200");
  // Ongeldig.
  assert.equal(amsterdamTijdstip("2026-02-30", "12:00"), null);
  assert.equal(amsterdamTijdstip("2026-12-24", "24:00"), null);
  assert.equal(amsterdamTijdstip("24-12-2026", "18:00"), null);
});

test("controleerMoment: minstens tien minuten en hoogstens een jaar vooruit", () => {
  assert.equal(controleerMoment("2026-12-24T18:00:00+0100", NU), null);
  assert.match(controleerMoment("2026-12-16T10:05:00+0100", NU) ?? "", /tien minuten/);
  assert.match(controleerMoment("2028-01-01T10:00:00+0100", NU) ?? "", /binnen een jaar/);
  assert.match(controleerMoment("onzin", NU) ?? "", /geen geldig tijdstip/);
});

test("planningOverzicht: per advertentieset de advertenties die aan staan, en die zelf uit staan", () => {
  const sets = planningOverzicht(
    [
      { id: "s1", name: "Museum | Kerstvakantie", end_time: "2026-12-31T23:59:00+0100", campaign: { id: "c1", name: "B" } },
      { id: "s2", name: "Zonder advertenties", campaign: { id: "c1", name: "B" } },
      { id: "s3", name: "Tours", campaign: { id: "c2", name: "A" } },
    ],
    [
      { id: "a2", name: "Video", adset_id: "s1", effective_status: "ACTIVE" },
      { id: "a1", name: "Carrousel", adset_id: "s1", effective_status: "ACTIVE" },
      { id: "a3", name: "Beeld", adset_id: "s3", effective_status: "ACTIVE" },
      { id: "a4", name: "Zonder set" },
      { id: "a5", name: "Afgekeurd", adset_id: "s2", effective_status: "DISAPPROVED" },
      { id: "a6", name: "Aankondiging", adset_id: "s1", status: "PAUSED", effective_status: "PAUSED" },
    ],
    NU
  );
  // s2 heeft alleen een afgekeurde advertentie: weg.
  assert.deepEqual(sets.map((s) => s.id), ["s3", "s1"]);
  // Wat aan staat eerst, dan wat zelf uit staat.
  assert.deepEqual(sets[1].advertenties.map((a) => [a.naam, a.aan]), [
    ["Carrousel", true],
    ["Video", true],
    ["Aankondiging", false],
  ]);
  assert.equal(sets[1].eind, "2026-12-31T23:59:00+0100");
  assert.deepEqual(sets[1].advertenties[0], {
    id: "a1",
    naam: "Carrousel",
    aan: true,
    advertentiesetId: "s1",
    advertentieset: "Museum | Kerstvakantie",
    campagneId: "c1",
    campagne: "B",
  });
});

test("plan: nieuw inplannen, en een bestaand moment vervangen", () => {
  const eerst = plan([], [ad("a1"), ad("a2")], "2026-12-24T18:00:00+0100", "yves@example.test", NU, nieuwId);
  assert.equal(eerst.length, 2);
  assert.ok(eerst.every((g) => g.status === "gepland" && g.op === "2026-12-24T18:00:00+0100"));

  const later = new Date("2026-12-17T09:00:00.000Z");
  const daarna = plan(eerst, [ad("a1")], "2026-12-23T12:00:00+0100", "collega@example.test", later, nieuwId);
  assert.equal(daarna.length, 2);
  const a1 = daarna.find((g) => g.advertentieId === "a1")!;
  assert.equal(a1.id, eerst[0].id);
  assert.equal(a1.op, "2026-12-23T12:00:00+0100");
  assert.equal(a1.door, "collega@example.test");
});

test("annuleer, teDoen en afgehandeld: alleen wat nog gepland staat", () => {
  const items = plan([], [ad("a1"), ad("a2"), ad("a3")], "2026-12-16T09:30:00+0100", "y@example.test", NU, nieuwId);
  items[2] = { ...items[2], op: "2026-12-24T18:00:00+0100" };

  const na = annuleer(items, items[1].id, "c@example.test", NU)!;
  assert.equal(na[1].status, "geannuleerd");
  assert.equal(na[1].geannuleerdDoor, "c@example.test");
  assert.equal(annuleer(na, items[1].id, "c@example.test", NU), null);

  // Om 10:00 is alleen a1 aan de beurt: a2 is geannuleerd, a3 is later.
  assert.deepEqual(teDoen(na, NU).map((g) => g.advertentieId), ["a1"]);

  const klaar = afgehandeld(na, items[0].id, { status: "uitgezet", melding: "Bijgewerkt." }, NU);
  assert.equal(klaar[0].status, "uitgezet");
  assert.equal(klaar[0].afgehandeld, NU.toISOString());
  // Een geannuleerde blijft geannuleerd.
  assert.equal(afgehandeld(klaar, items[1].id, { status: "uitgezet", melding: "" }, NU)[1].status, "geannuleerd");
  assert.deepEqual(teDoen(klaar, NU), []);
});

test("zichtbaar en opschonen: gepland op volgorde, mislukt een week, bewaard twee maanden", () => {
  const basis: GeplandeUitzet = {
    id: "x",
    advertentieId: "a",
    advertentie: "A",
    advertentiesetId: "s",
    advertentieset: "S",
    campagneId: "c",
    campagne: "C",
    op: "2026-12-24T18:00:00+0100",
    door: "y@example.test",
    gemaakt: "2026-12-01T10:00:00.000Z",
    status: "gepland",
  };
  const items: GeplandeUitzet[] = [
    { ...basis, id: "later" },
    { ...basis, id: "eerder", op: "2026-12-20T09:00:00+0100" },
    { ...basis, id: "gisteren", status: "uitgezet", afgehandeld: "2026-12-15T17:00:00.000Z" },
    { ...basis, id: "mislukt", status: "mislukt", afgehandeld: "2026-12-15T18:00:00.000Z" },
    { ...basis, id: "oud", status: "mislukt", afgehandeld: "2026-12-01T17:00:00.000Z" },
    { ...basis, id: "heel-oud", status: "geannuleerd", afgehandeld: "2026-09-01T17:00:00.000Z" },
  ];
  const z = zichtbaar(items, NU);
  assert.deepEqual(z.gepland.map((g) => g.id), ["eerder", "later"]);
  // Alleen wat de afgelopen week mislukte; wat lukte staat in het logboek.
  assert.deepEqual(z.mislukt.map((g) => g.id), ["mislukt"]);
  assert.deepEqual(opschonen(items, NU).map((g) => g.id), ["later", "eerder", "gisteren", "mislukt", "oud"]);
});

test("pauzeArgumenten: alleen pauzeren, langs de harde grens van de knop", () => {
  assert.deepEqual(pauzeArgumenten("120200000000777", null), {
    ok: true,
    argumenten: { entity_id: "120200000000777", fields: { status: "PAUSED" } },
  });
  const tekst = pauzeArgumenten("120200000000777", { properties: { fields: { type: "string" } } });
  assert.ok(tekst.ok);
  if (tekst.ok) assert.equal(tekst.argumenten.fields, '{"status":"PAUSED"}');
  assert.equal(pauzeArgumenten("Video", null).ok, false);
});

test("momentTekst: zoals het Paid Team het leest", () => {
  assert.deepEqual(momentTekst("2026-12-16T18:00:00+0100", NU), { tekst: "vandaag 18:00", binnenkort: true });
  assert.deepEqual(momentTekst("2026-12-17T09:00:00+0100", NU), { tekst: "morgen 09:00", binnenkort: true });
  assert.deepEqual(momentTekst("2026-12-24T18:00:00+0100", NU), { tekst: "24 dec 18:00", binnenkort: false });
  assert.deepEqual(momentTekst("2026-12-10T23:59:00+0100", NU), { tekst: "10 dec 23:59", binnenkort: false });
});

test("magLiveZetten: alleen een advertentie die zelf uit staat, niet is afgekeurd, in een set die aan staat", () => {
  const set = { effective_status: "ACTIVE" };
  assert.equal(magLiveZetten({ status: "PAUSED", effective_status: "PAUSED" }, set, NU), null);
  assert.match(magLiveZetten({ status: "ACTIVE", effective_status: "ACTIVE" }, set, NU) ?? "", /staat al aan/);
  assert.match(magLiveZetten({ status: "PAUSED", effective_status: "DISAPPROVED" }, set, NU) ?? "", /afgekeurd/);
  assert.match(magLiveZetten({ status: "ARCHIVED", effective_status: "ARCHIVED" }, set, NU) ?? "", /gearchiveerd/);
  assert.match(magLiveZetten({ status: "PAUSED", effective_status: "PAUSED" }, { effective_status: "PAUSED" }, NU) ?? "", /advertentieset staat uit/);
  assert.match(magLiveZetten({ status: "PAUSED", effective_status: "PAUSED" }, undefined, NU) ?? "", /advertentieset staat uit/);
  assert.match(magLiveZetten(undefined, set, NU) ?? "", /niet \(meer\) in het account/);
});

test("magUitzetten: als hij aan staat, of eerder live gaat volgens de planning", () => {
  const uit = { status: "PAUSED", effective_status: "PAUSED" };
  assert.equal(magUitzetten({ status: "ACTIVE", effective_status: "ACTIVE" }, "a1", "2026-12-27T09:00:00+0100", []), null);
  assert.match(magUitzetten(uit, "a1", "2026-12-27T09:00:00+0100", []) ?? "", /niet aan en gaat er niet eerder live/);
  const live = plan([], [ad("a1")], "2026-12-20T18:00:00+0100", "y@example.test", NU, nieuwId, "aan");
  assert.equal(magUitzetten(uit, "a1", "2026-12-27T09:00:00+0100", live), null);
  // Uit vóór het live gaan: niet.
  assert.match(magUitzetten(uit, "a1", "2026-12-19T09:00:00+0100", live) ?? "", /niet eerder live/);
});

test("plan met live zetten: een moment om live te gaan en een om uit te gaan naast elkaar", () => {
  let items = plan([], [ad("a1")], "2026-12-20T18:00:00+0100", "y@example.test", NU, nieuwId, "aan");
  items = plan(items, [ad("a1")], "2026-12-27T09:00:00+0100", "y@example.test", NU, nieuwId, "uit");
  assert.deepEqual(items.map((g) => [actieVan(g), g.op]), [
    ["aan", "2026-12-20T18:00:00+0100"],
    ["uit", "2026-12-27T09:00:00+0100"],
  ]);
  // Opnieuw live zetten vervangt alleen het moment om live te gaan.
  items = plan(items, [ad("a1")], "2026-12-21T09:00:00+0100", "y@example.test", NU, nieuwId, "aan");
  assert.equal(items.length, 2);
  assert.equal(items[0].op, "2026-12-21T09:00:00+0100");
  // Oudere planning zonder actie is uitzetten.
  assert.equal(actieVan({}), "uit");
});

test("afgehandeld: live gezet, of na een fout opnieuw tot drie keer", () => {
  const items = plan([], [ad("a1")], "2026-12-16T09:30:00+0100", "y@example.test", NU, nieuwId, "aan");
  const id = items[0].id;
  assert.equal(afgehandeld(items, id, { status: "aangezet", melding: "ACTIVE" }, NU)[0].status, "aangezet");
  let lijst = items;
  for (let i = 1; i < MAX_POGINGEN; i++) {
    lijst = afgehandeld(lijst, id, { status: "fout", melding: "Meta was niet bereikbaar." }, NU);
    assert.equal(lijst[0].status, "gepland");
    assert.equal(lijst[0].pogingen, i);
  }
  lijst = afgehandeld(lijst, id, { status: "fout", melding: "Meta was niet bereikbaar." }, NU);
  assert.equal(lijst[0].status, "mislukt");
});

test("aanzetArgumenten: alleen deze advertentie, met wat Meta vraagt, en niets onbekends", () => {
  const ACCOUNT = "act_1062594023819316";
  assert.deepEqual(aanzetArgumenten("120200000000777", null, ACCOUNT), { ok: true, argumenten: { entity_id: "120200000000777" } });
  assert.deepEqual(
    aanzetArgumenten(
      "120200000000777",
      {
        properties: {
          entity_id: { type: "string" },
          entity_type: { enum: ["CAMPAIGN", "ADSET", "AD"] },
          ad_account_id: { type: "string" },
          publish_as_active: { type: "boolean" },
        },
        required: ["entity_id"],
      },
      ACCOUNT
    ),
    { ok: true, argumenten: { entity_id: "120200000000777", entity_type: "AD", ad_account_id: ACCOUNT } }
  );
  // Iets verplichts dat PSV Tools niet kent: niet.
  const onbekend = aanzetArgumenten("120200000000777", { properties: { entity_id: {}, reden: {} }, required: ["reden"] }, ACCOUNT);
  assert.equal(onbekend.ok, false);
  assert.equal(aanzetArgumenten("120200000000777", { properties: { naam: {} } }, ACCOUNT).ok, false);
  assert.equal(aanzetArgumenten("Video", null, ACCOUNT).ok, false);
});

test("isAfgelopen: einddatum van de advertentieset of van de campagne voorbij", () => {
  assert.equal(isAfgelopen({ end_time: "2026-12-10T23:59:00+0100" }, NU), true);
  assert.equal(isAfgelopen({ campaign: { stop_time: "2026-12-15T23:59:00+0100" } }, NU), true);
  assert.equal(isAfgelopen({ end_time: "2026-12-31T23:59:00+0100", campaign: { stop_time: "2027-01-31T23:59:00+0100" } }, NU), false);
  assert.equal(isAfgelopen({}, NU), false);
  assert.equal(isAfgelopen(undefined, NU), false);
});

test("planningOverzicht en magLiveZetten: afgelopen advertentiesets doen niet mee", () => {
  const sets = planningOverzicht(
    [
      { id: "s1", name: "Loopt", campaign: { id: "c1", name: "A" } },
      { id: "s2", name: "Set voorbij", end_time: "2026-12-10T23:59:00+0100", campaign: { id: "c1", name: "A" } },
      { id: "s3", name: "Campagne voorbij", campaign: { id: "c2", name: "B", stop_time: "2026-12-01T00:00:00+0100" } },
    ],
    ["s1", "s2", "s3"].map((setId, i) => ({ id: `a${i}`, name: `Ad ${i}`, adset_id: setId, effective_status: "ACTIVE" })),
    NU
  );
  assert.deepEqual(sets.map((s) => s.naam), ["Loopt"]);
  assert.match(
    magLiveZetten({ status: "PAUSED", effective_status: "PAUSED" }, { effective_status: "ACTIVE", end_time: "2026-12-10T23:59:00+0100" }, NU) ?? "",
    /advertentieset is afgelopen/
  );
});
