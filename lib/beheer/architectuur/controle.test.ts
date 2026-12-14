import { test } from "node:test";
import assert from "node:assert/strict";

import { controleerAlles, voegSamen, type ControleUitkomst } from "./controle";
import type { Dienst } from "./register";
import { isIngesteld, ontbrekendeSleutels, sleutelStatus, zonderGeheimen } from "./status";

const nu = () => new Date("2026-12-14T02:47:00Z");

function dienst(over: Partial<Dienst>): Dienst {
  return {
    id: "proef",
    naam: "Proef",
    soort: "bron",
    waarvoor: "",
    waarom: "",
    richting: "lezen",
    sleutels: [{ naam: "PROEF_SLEUTEL", verplicht: true }],
    tools: [],
    ...over,
  };
}

test("sleutelStatus telt een groep met * en toont nooit een waarde", () => {
  const env = { GA_PROPERTY_PSV: "123", GA_PROPERTY_FANSTORE: "456", GA_PROPERTY_ACTIES: " " };
  assert.deepEqual(sleutelStatus("GA_PROPERTY_*", env), { naam: "GA_PROPERTY_*", aantal: 2, ingesteld: true });
  assert.deepEqual(sleutelStatus("CRON_SECRET", env), { naam: "CRON_SECRET", aantal: 0, ingesteld: false });
});

test("een dienst is ingesteld als alle verplichte sleutels er zijn", () => {
  const d = dienst({ sleutels: [{ naam: "A", verplicht: true }, { naam: "B" }] });
  assert.equal(isIngesteld(d, { A: "x" }), true);
  assert.equal(isIngesteld(d, { B: "x" }), false);
  assert.deepEqual(ontbrekendeSleutels(d, {}), ["A"]);
});

test("zonderGeheimen haalt de waarde van een sleutel uit een foutmelding", () => {
  const env = { ANTHROPIC_API_KEY: "sk-ant-geheim-1234567890" };
  assert.equal(zonderGeheimen("401: key sk-ant-geheim-1234567890 is ongeldig", env), "401: key ••• is ongeldig");
});

test("voegSamen houdt het laatste succes vast en telt een storing vanaf de eerste fout", () => {
  const ok: ControleUitkomst = { status: "ok", gecontroleerd: "2026-12-12T02:47:00Z" };
  const fout1: ControleUitkomst = { status: "fout", gecontroleerd: "2026-12-13T02:47:00Z", melding: "HTTP 500" };
  const fout2: ControleUitkomst = { status: "fout", gecontroleerd: "2026-12-14T02:47:00Z", melding: "HTTP 502" };

  const na1 = voegSamen(ok);
  assert.equal(na1.laatsteSucces, ok.gecontroleerd);

  const na2 = voegSamen(fout1, na1);
  assert.equal(na2.laatsteSucces, ok.gecontroleerd);
  assert.equal(na2.storingSinds, fout1.gecontroleerd);

  const na3 = voegSamen(fout2, na2);
  assert.equal(na3.storingSinds, fout1.gecontroleerd, "dezelfde storing loopt door");
  assert.equal(na3.laatsteFoutMelding, "HTTP 502");

  const herstel = voegSamen({ status: "ok", gecontroleerd: "2026-12-15T02:47:00Z" }, na3);
  assert.equal(herstel.storingSinds, undefined);
  assert.equal(herstel.laatsteFout, fout2.gecontroleerd);
});

test("controleerAlles: geen sleutel, geen controle, en een dienst zonder controle", async () => {
  const uit = await controleerAlles({}, {}, { nu, diensten: [dienst({ id: "blob" }), dienst({ id: "zonder-controle" })] });
  assert.equal(uit.blob.status, "niet-ingesteld");
  assert.match(uit.blob.melding ?? "", /PROEF_SLEUTEL/);
  assert.equal(uit["zonder-controle"].status, "geen-controle");
});
