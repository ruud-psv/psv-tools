import { test } from "node:test";
import assert from "node:assert/strict";

import { architectuurSource, TOPIC_STORING } from "./architectuur";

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
