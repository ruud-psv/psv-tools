import { test } from "node:test";
import assert from "node:assert/strict";

import { STANDAARD, doelgroepenAlsTekst, doelgroepenUitTekst, leesVaardigheid, teltMee } from "./vaardigheid";

test("teltMee: Paid Social telt niet, ongeacht hoofdletters", () => {
  assert.equal(teltMee("ALGEMEEN MKT | Beleef de kerstvakantie bij PSV | Paid Social", STANDAARD.nietMeetellen), false);
  assert.equal(teltMee("MKT | Kerst | paid social", ["Paid Social"]), false);
  assert.equal(teltMee("ALGEMEEN MKT | Beleef de kerstvakantie bij PSV | E-mail", STANDAARD.nietMeetellen), true);
  assert.equal(teltMee("iets", ["", "  "]), true);
});

test("doelgroepen heen en terug als tekst", () => {
  const tekst = doelgroepenAlsTekst(STANDAARD.doelgroepen);
  assert.deepEqual(doelgroepenUitTekst(tekst), STANDAARD.doelgroepen);
  assert.deepEqual(doelgroepenUitTekst("Alleen naam\n\n  Met: uitleg: en dubbele punt "), [
    { naam: "Alleen naam", uitleg: "" },
    { naam: "Met", uitleg: "uitleg: en dubbele punt" },
  ]);
});

test("leesVaardigheid controleert de invoer uit Beheer", () => {
  assert.ok("fout" in leesVaardigheid({ werkwijze: "", doelgroepen: [{ naam: "A" }] }));
  assert.ok("fout" in leesVaardigheid({ werkwijze: "x", doelgroepen: [] }));
  assert.ok("fout" in leesVaardigheid({ werkwijze: "x", doelgroepen: [{ naam: "A" }, { naam: "a" }] }));
  const ok = leesVaardigheid({ werkwijze: " x ", doelgroepen: [{ naam: " A ", uitleg: " u " }, { naam: "" }], nietMeetellen: ["Paid Social", " ", "Paid Social", 3] });
  assert.deepEqual(ok, { vaardigheid: { werkwijze: "x", doelgroepen: [{ naam: "A", uitleg: "u" }], nietMeetellen: ["Paid Social"], agendas: [] } });
  const basis = { werkwijze: "x", doelgroepen: [{ naam: "A" }] };
  assert.ok("fout" in leesVaardigheid({ ...basis, agendas: [{ team: "PSV 1", url: "geen link" }] }));
  assert.ok("fout" in leesVaardigheid({ ...basis, agendas: [{ team: "PSV 1", url: "https://a" }, { team: "PSV 1", url: "https://b" }] }));
  const metAgenda = leesVaardigheid({ ...basis, agendas: [{ team: "PSV Vrouwen", url: " webcal://x.nl/v.ics " }, { team: "Onbekend", url: "https://x" }] });
  assert.ok("vaardigheid" in metAgenda && metAgenda.vaardigheid.agendas.length === 1);
  assert.ok(!("fout" in leesVaardigheid(STANDAARD)));
});
