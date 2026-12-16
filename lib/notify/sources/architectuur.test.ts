import { test } from "node:test";
import assert from "node:assert/strict";

import { architectuurSource, TOPIC_LEK, TOPIC_STORING } from "./architectuur";

const nu = () => new Date("2026-12-14T08:00:00Z");

test("een storing geeft één melding met een vaste dedupeKey", async () => {
  const bron = architectuurSource({
    basisUrl: "https://tools.psv.nl",
    now: nu,
    leesControle: async () => ({
      maileon: { status: "fout", gecontroleerd: "2026-12-14T02:47:00Z", melding: "HTTP 401", storingSinds: "2026-12-13T02:47:00Z" },
      blob: { status: "ok", gecontroleerd: "2026-12-14T02:47:00Z" },
      asana: { status: "niet-ingesteld", gecontroleerd: "2026-12-14T02:47:00Z" },
    }),
  });
  const meldingen = await bron.detect();
  assert.equal(meldingen.length, 1);
  assert.equal(meldingen[0].topic, TOPIC_STORING);
  assert.equal(meldingen[0].title, "Koppeling met Maileon werkt niet");
  assert.equal(meldingen[0].dedupeKey, "architectuur:storing:maileon:2026-12-13T02:47:00Z");
  assert.equal(meldingen[0].actions[0].url, "https://tools.psv.nl/dashboard/beheer?tab=architectuur");
});

test("een oude controle meldt niets meer", async () => {
  const bron = architectuurSource({
    basisUrl: "https://tools.psv.nl",
    now: nu,
    leesControle: async () => ({
      maileon: { status: "fout", gecontroleerd: "2026-12-10T02:47:00Z", storingSinds: "2026-12-10T02:47:00Z" },
    }),
  });
  assert.deepEqual(await bron.detect(), []);
});

test("ernstige lekken die live draaien geven één melding, die pas verandert als de set verandert", async () => {
  const lek = (id: number, ernst: "kritiek" | "hoog" | "matig", productie = true) => ({
    id,
    naam: `pakket-${id}`,
    versie: "1.0.0",
    ernst,
    titel: "Lek",
    url: "https://example.org",
    bereik: "<2.0.0",
    productie,
    direct: true,
    via: [],
  });
  const rapport = (lekken: ReturnType<typeof lek>[]) => ({
    gecontroleerd: "2026-12-14T02:47:00Z",
    totaal: { geinstalleerd: 10, productie: 5 },
    direct: [],
    lekken,
    extern: [],
    fouten: [],
  });
  const bron = (lekken: ReturnType<typeof lek>[]) =>
    architectuurSource({ basisUrl: "https://tools.psv.nl", now: nu, leesControle: async () => ({}), leesPakketten: async () => rapport(lekken) });

  const [m] = await (bron([lek(1, "kritiek"), lek(2, "hoog"), lek(3, "matig"), lek(4, "kritiek", false)])).detect();
  assert.equal(m.topic, TOPIC_LEK);
  assert.equal(m.severity, "error");
  assert.equal(m.title, "2 ernstige lekken in pakketten die live draaien");

  const [zelfde] = await bron([lek(2, "hoog"), lek(1, "kritiek")]).detect();
  assert.equal(zelfde.dedupeKey, m.dedupeKey);
  const [anders] = await bron([lek(1, "kritiek")]).detect();
  assert.notEqual(anders.dedupeKey, m.dedupeKey);

  assert.deepEqual(await bron([lek(3, "matig")]).detect(), []);
});
