import { test } from "node:test";
import assert from "node:assert/strict";

import { AFZENDER_EMAIL, afzenderLetOp, afzenderVoor } from "./afzender";

test("afzender: naam en antwoordadres per template, altijd van hetzelfde adres", () => {
  assert.deepEqual(afzenderVoor("kaartverkoop"), { naam: "PSV Kaartverkoop", email: AFZENDER_EMAIL, antwoord: "kaartverkoop@psv.nl" });
  assert.equal(afzenderVoor("fanstore")?.antwoord, "fanstore@psv.nl");
  assert.equal(afzenderVoor("soccerschool")?.antwoord, "soccerschool@psv.nl");
  assert.equal(afzenderVoor("tours")?.antwoord, "tours@psv.nl");
  assert.equal(afzenderVoor("business")?.antwoord, "business@psv.nl");
  for (const t of ["partnerships", "prematch", "prematchvrouwen", "psvplay", "enquete"] as const) {
    assert.equal(afzenderVoor(t)?.antwoord, "fandesk@psv.nl", t);
  }
});

test("afzender: FANclub (Phoxy, FC PSV) volgt later", () => {
  for (const t of ["phoxy", "fcpsvo12", "fcpsvo16"] as const) assert.equal(afzenderVoor(t), null, t);
});

test("afzender: wat er in Asana komt", () => {
  const a = afzenderVoor("kaartverkoop");
  assert.deepEqual(afzenderLetOp("PSV Kaartverkoop", a, { nieuw: true }), []);
  // Bijwerken raakt de afzender niet: dan ook geen melding.
  assert.deepEqual(afzenderLetOp("Phoxy Club", null, { nieuw: false }), []);
  assert.match(afzenderLetOp("Phoxy Club", null, { nieuw: true })[0], /zet de afzender voor Phoxy Club nog niet/);
  const fout = afzenderLetOp("PSV Kaartverkoop", a, { nieuw: true, afzenderFout: "invalid sender" })[0];
  assert.match(fout, /invalid sender/);
  assert.match(fout, /"PSV Kaartverkoop" \(email@newsletter\.psv\.nl\), antwoorden naar kaartverkoop@psv\.nl/);
});
