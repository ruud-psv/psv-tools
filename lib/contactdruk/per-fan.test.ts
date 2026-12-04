import { test } from "node:test";
import assert from "node:assert/strict";

import type { KalenderTaak } from "@/lib/asana/kalender";
import type { Advies } from "./advies";
import { fanDruk, perFanPerDag, zwaarstePerDag } from "./per-fan";

const DAGEN = ["2026-12-01", "2026-12-02"];
const GROEPEN = [
  { naam: "A", uitleg: "" },
  { naam: "B", uitleg: "" },
];
const t = (gid: string, dag: string): KalenderTaak => ({ gid, dag, naam: gid, afgerond: false, velden: [], tags: [], notes: "" });
const TAKEN = [t("1", "2026-12-01"), t("2", "2026-12-01"), t("3", "2026-12-01"), t("4", "2026-12-02")];
const ADVIES: Advies = {
  samenvatting: "",
  mails: [
    { gid: "1", direct: true, doelgroepen: ["A", "B"], zekerheid: "hoog", vast: false, toelichting: "" },
    { gid: "2", direct: true, doelgroepen: ["A"], zekerheid: "hoog", vast: false, toelichting: "" },
    { gid: "3", direct: false, doelgroepen: ["A"], zekerheid: "hoog", vast: false, toelichting: "" },
    { gid: "4", direct: true, doelgroepen: ["B"], zekerheid: "hoog", vast: true, toelichting: "" },
  ],
  overlap: [],
  verschuivingen: [{ gid: "2", van: "2026-12-01", naar: "2026-12-02", reden: "" }],
};

test("perFanPerDag telt alleen direct contact, per doelgroep per dag", () => {
  const m = perFanPerDag(TAKEN, ADVIES, GROEPEN, DAGEN);
  assert.deepEqual(m.get("A")?.get("2026-12-01"), ["1", "2"]);
  assert.deepEqual(m.get("B")?.get("2026-12-01"), ["1"]);
  assert.deepEqual(m.get("B")?.get("2026-12-02"), ["4"]);
});

test("perFanPerDag met voorstel zet verschoven mails op hun nieuwe dag", () => {
  const m = perFanPerDag(TAKEN, ADVIES, GROEPEN, DAGEN, true);
  assert.deepEqual(m.get("A")?.get("2026-12-01"), ["1"]);
  assert.deepEqual(m.get("A")?.get("2026-12-02"), ["2"]);
});

test("zwaarstePerDag en fanDruk", () => {
  const z = zwaarstePerDag(perFanPerDag(TAKEN, ADVIES, GROEPEN, DAGEN), DAGEN);
  assert.deepEqual(z.get("2026-12-01"), { aantal: 2, doelgroepen: ["A"] });
  assert.deepEqual(z.get("2026-12-02"), { aantal: 1, doelgroepen: ["B"] });
  assert.deepEqual([0, 1, 2, 3, 6].map(fanDruk), ["geen", "prima", "veel", "te-veel", "te-veel"]);
});
