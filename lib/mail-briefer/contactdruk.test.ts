import { test } from "node:test";
import assert from "node:assert/strict";

import type { KalenderTaak } from "@/lib/asana/kalender";
import type { MailAnalyse } from "@/lib/contactdruk/advies";

import { checkDruk } from "./contactdruk";

const DAGEN = ["2027-02-08", "2027-02-09", "2027-02-10", "2027-02-11", "2027-02-12", "2027-02-13", "2027-02-14"];
const DOELGROEPEN = [
  { naam: "Seizoenkaarthouders", uitleg: "" },
  { naam: "Brede fanbase", uitleg: "" },
];

function taak(gid: string, dag: string): KalenderTaak {
  return { gid, naam: `Mail ${gid}`, dag, afgerond: false, velden: [], tags: [], notes: "" };
}

function mail(gid: string, doelgroepen: string[], direct = true): MailAnalyse {
  return { gid, direct, doelgroepen, zekerheid: "hoog", vast: false, toelichting: "" };
}

const TAKEN = [taak("1", "2027-02-09"), taak("2", "2027-02-09"), taak("3", "2027-02-10"), taak("4", "2027-02-09")];
const ADVIES = {
  mails: [mail("1", ["Brede fanbase"]), mail("2", ["Brede fanbase", "Seizoenkaarthouders"]), mail("3", ["Brede fanbase"]), mail("4", ["Seizoenkaarthouders"], false)],
  verschuivingen: [],
};

test("telt de mails op de dag per gekozen doelgroep, met deze mail erbij", () => {
  const check = checkDruk({ taken: TAKEN, advies: ADVIES, doelgroepen: DOELGROEPEN, gekozen: ["Brede fanbase"], dag: "2027-02-09", dagen: DAGEN, vandaag: "2027-02-08", wedstrijden: [] });
  assert.equal(check.aantal, 3);
  assert.equal(check.druk, "te-veel");
  assert.deepEqual(check.perDoelgroep, [{ doelgroep: "Brede fanbase", aantal: 2, mails: ["Mail 1", "Mail 2"] }]);
  // Geen direct contact (taak 4) telt niet mee.
  const seizoen = checkDruk({ taken: TAKEN, advies: ADVIES, doelgroepen: DOELGROEPEN, gekozen: ["Seizoenkaarthouders"], dag: "2027-02-09", dagen: DAGEN, vandaag: "2027-02-08", wedstrijden: [] });
  assert.equal(seizoen.aantal, 2);
  assert.equal(seizoen.druk, "veel");
});

test("rustige dagen: minder druk, niet in het verleden, dichtbij eerst, met de wedstrijden", () => {
  const check = checkDruk({
    taken: TAKEN,
    advies: ADVIES,
    doelgroepen: DOELGROEPEN,
    gekozen: ["Brede fanbase", "Seizoenkaarthouders"],
    dag: "2027-02-09",
    dagen: DAGEN,
    vandaag: "2027-02-09",
    wedstrijden: [{ dag: "2027-02-11", team: "PSV 1", naam: "PSV - Ajax", thuis: true, tijd: "20:00" }],
  });
  assert.equal(check.aantal, 3);
  // Maandag ligt in het verleden; woensdag heeft al een mail (2), donderdag en vrijdag zijn leeg (1).
  assert.deepEqual(
    check.rustig.map((d) => [d.dag, d.aantal]),
    [["2027-02-11", 1], ["2027-02-12", 1], ["2027-02-13", 1]]
  );
  assert.deepEqual(check.rustig[0].wedstrijden, ["PSV - Ajax (20.00 uur)"]);
});

test("al rustig: geen voorstel; onbekende doelgroep telt niet mee", () => {
  const check = checkDruk({ taken: TAKEN, advies: ADVIES, doelgroepen: DOELGROEPEN, gekozen: ["Brede fanbase", "Iets anders"], dag: "2027-02-12", dagen: DAGEN, vandaag: "2027-02-08", wedstrijden: [] });
  assert.equal(check.aantal, 1);
  assert.equal(check.druk, "prima");
  assert.deepEqual(check.rustig, []);
  assert.deepEqual(check.onbekend, ["Iets anders"]);
});
