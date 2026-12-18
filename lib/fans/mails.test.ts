import { test } from "node:test";
import assert from "node:assert/strict";
import { DOELEN, type SeizoenDoelen } from "./doelen";
import type { Klik, MaileonKlikken } from "./maileon";
import {
  AUTOMATISCH,
  OVERIG,
  eersteKlikken,
  exploitatieVan,
  grensVoor,
  leesStand,
  mailInfoPerId,
  mailInfoUitMaileon,
  mailOverzicht,
  mailsRun,
  maakRecords,
  perPlek,
  voegRecordsSamen,
  type MailInfo,
} from "./mails";
import { MaileonFout } from "../maileon/rapport";
import { leesCijfers, periodeBereik, werkCijfersBij, type CijferBron } from "./mails-cijfers";
import { fansRun } from "./run";
import { geheugenOpslag } from "./store";

// Een kort seizoen, zodat de eerste vulling een handvol dagen is.
const KORT: SeizoenDoelen[] = [{ ...DOELEN[0], start: "2026-10-30" }];

/** Per dag de klikken: [sso, mailing, moment]. */
const KLIKKEN: Record<string, [string, number | null, number | null][]> = {
  "2026-10-30": [
    ["a", 1, 10],
    ["b", 1, 20],
    ["b", 2, 5],
  ],
  "2026-10-31": [
    ["b", 2, 30],
    ["c", 3, 1],
    ["c", 2, 2],
  ],
  "2026-11-01": [
    ["c", 3, 7],
    ["d", 2, 8],
  ],
  // Zonder moment: dan de mail met het laagste ID.
  "2026-11-02": [
    ["d", 4, 9],
    ["e", 4, null],
    ["e", 1, null],
  ],
  "2026-11-03": [["f", 4, 3]],
};

function nepMaileon(gelezen: string[] = [], klikken = KLIKKEN): MaileonKlikken {
  const opDag = async (dag: string): Promise<Klik[]> => (klikken[dag] ?? []).map(([sso, mailing, moment]) => ({ sso, mailing, moment }));
  return {
    async klikkersOpDag(dag) {
      return (await opDag(dag)).map((k) => k.sso);
    },
    async klikkenOpDag(dag) {
      gelezen.push(dag);
      return opDag(dag);
    },
    endpoint: () => "/reports/clicks/unique",
  };
}

/** De telling op 2 november om 22.30 uur, en de mails de nacht erna om 05.40 uur. */
async function naEersteNacht() {
  const opslag = geheugenOpslag();
  await fansRun({ opslag, maileon: nepMaileon(), mijnpsv: null, nu: new Date("2026-11-02T21:30:00Z"), budgetMs: 60_000, doelen: KORT });
  const gelezen: string[] = [];
  const verslag = await mailsRun({
    opslag,
    maileon: nepMaileon(gelezen),
    mailInfo: async () =>
      new Map<number, MailInfo>([
        [1, { naam: "2026.10.30 PSV 1 - Pre-match Ajax - DMID26-1", type: "regular", verzonden: "2026-10-30 09:00:00" }],
        [2, { naam: "2026.10.29 FANstore - Uitshirt - DMID26-2", type: "regular", verzonden: "2026-10-29 10:00:00" }],
        [4, { naam: "Welkom bij MijnPSV", type: "trigger", verzonden: null }],
      ]),
    nu: new Date("2026-11-03T04:40:00Z"),
    budgetMs: 60_000,
    doelen: KORT,
  });
  return { opslag, verslag, gelezen };
}

test("eerste klik en bereik per mail, per maand en over het seizoen", async () => {
  const { opslag, verslag, gelezen } = await naEersteNacht();
  // Tot en met gisteren (2 november), die de telling de avond ervoor al las.
  assert.deepEqual(gelezen, ["2026-10-30", "2026-10-31", "2026-11-01", "2026-11-02"]);
  assert.equal(verslag.tot, "2026-11-02");
  assert.equal(verslag.klaar, true);

  const stand = (await leesStand(opslag, "2026-27"))!;
  // Oktober: a op mail 1, b eerst op mail 2 (om 5, voor 1 om 20), c eerst op mail 3.
  assert.deepEqual(stand.perioden["2026-10"].eersteKlik, { "1": 1, "2": 1, "3": 1 });
  assert.deepEqual(stand.perioden["2026-10"].bereik, { "1": 2, "2": 2, "3": 1 });
  // November: c en d zijn nieuw in de maand; e klikte zonder moment op 4 en 1: de laagste.
  assert.deepEqual(stand.perioden["2026-11"].eersteKlik, { "3": 1, "2": 1, "1": 1 });
  assert.deepEqual(stand.perioden["2026-11"].bereik, { "3": 1, "2": 1, "4": 2, "1": 1 });
  // Seizoen: elke fan één keer, bij de eerste mail van het seizoen. c telt in november niet opnieuw.
  assert.deepEqual(stand.perioden.seizoen.eersteKlik, { "1": 2, "2": 2, "3": 1 });
  assert.deepEqual(stand.perioden.seizoen.bereik, { "1": 3, "2": 3, "3": 1, "4": 2 });

  // Mail 3 staat niet in de lijst van Maileon: die houdt geen naam.
  assert.deepEqual(Object.keys(stand.mails).sort(), ["1", "2", "4"]);

  // Geen SSO-id's in de opslag.
  for (const [pad, bytes] of opslag.inhoud) {
    if (pad.includes("/mails/")) assert.ok(!/"[a-f]"/.test(bytes.toString("latin1")), `${pad} bevat een SSO-id`);
  }
});

test("een volgende run leest alleen nieuwe dagen, en de dag die de telling nog open had telt goed", async () => {
  const { opslag } = await naEersteNacht();

  // Dezelfde nacht nog een keer: niets nieuws.
  const nogEens: string[] = [];
  const v = await mailsRun({ opslag, maileon: nepMaileon(nogEens), nu: new Date("2026-11-03T05:00:00Z"), budgetMs: 60_000, doelen: KORT });
  assert.deepEqual([nogEens, v.dagen, v.klaar], [[], [], true]);

  // De telling op 3 november, dan de mails de nacht erna: alleen 3 november.
  await fansRun({ opslag, maileon: nepMaileon(), mijnpsv: null, nu: new Date("2026-11-03T21:30:00Z"), budgetMs: 60_000, doelen: KORT });
  const gelezen: string[] = [];
  await mailsRun({ opslag, maileon: nepMaileon(gelezen), nu: new Date("2026-11-04T04:40:00Z"), budgetMs: 60_000, doelen: KORT });
  assert.deepEqual(gelezen, ["2026-11-03"]);
  const stand = (await leesStand(opslag, "2026-27"))!;
  assert.equal(stand.perioden["2026-11"].eersteKlik["4"], 1);
  assert.equal(stand.perioden["2026-11"].bereik["4"], 3);
  assert.equal(stand.perioden.seizoen.eersteKlik["4"], 1);
  const fans = Object.values(stand.perioden.seizoen.eersteKlik).reduce((s, n) => s + n, 0);
  assert.equal(fans, 6, "de som van de eerste klikken is het aantal fans");
});

test("niet verder dan de telling: zonder telling niets, en een dag verder dan de telling wacht", async () => {
  const leeg = geheugenOpslag();
  const v = await mailsRun({ opslag: leeg, maileon: nepMaileon(), nu: new Date("2026-11-03T04:40:00Z"), budgetMs: 60_000, doelen: KORT });
  assert.equal(v.dagen.length, 0);
  assert.match(v.reden ?? "", /nog niet ingelezen/);

  const opslag = geheugenOpslag();
  // De telling las tot en met 31 oktober (1 november open); een week later wacht de rest.
  await fansRun({ opslag, maileon: nepMaileon(), mijnpsv: null, nu: new Date("2026-11-01T21:30:00Z"), budgetMs: 60_000, doelen: KORT });
  const gelezen: string[] = [];
  await mailsRun({ opslag, maileon: nepMaileon(gelezen), nu: new Date("2026-11-08T04:40:00Z"), budgetMs: 60_000, doelen: KORT });
  assert.deepEqual(gelezen, ["2026-10-30", "2026-10-31", "2026-11-01"]);
});

test("op budget stoppen, en klikken zonder mail zijn een fout", async () => {
  const opslag = geheugenOpslag();
  await fansRun({ opslag, maileon: nepMaileon(), mijnpsv: null, nu: new Date("2026-11-02T21:30:00Z"), budgetMs: 60_000, doelen: KORT });
  const v = await mailsRun({ opslag, maileon: nepMaileon(), nu: new Date("2026-11-03T04:40:00Z"), budgetMs: -1, doelen: KORT });
  assert.deepEqual([v.dagen, v.klaar], [[], false]);

  const zonder = { "2026-10-30": [["a", null, null]] } as typeof KLIKKEN;
  await assert.rejects(
    mailsRun({ opslag, maileon: nepMaileon([], zonder), nu: new Date("2026-11-03T04:40:00Z"), budgetMs: 60_000, doelen: KORT }),
    /geen mail mee/
  );
  const stand = await leesStand(opslag, "2026-27");
  assert.deepEqual([stand?.tot, stand?.index, stand?.perioden], [null, [], {}], "na een fout geen halve stand");
});

test("tussendoor bewaren: na een fout blijven de dagen ervoor staan, en de volgende run maakt het af", async () => {
  const opslag = geheugenOpslag();
  await fansRun({ opslag, maileon: nepMaileon(), mijnpsv: null, nu: new Date("2026-11-02T21:30:00Z"), budgetMs: 60_000, doelen: KORT });

  // Maileon valt uit op 1 november; na elke dag bewaren.
  const haperend = nepMaileon();
  const echt = haperend.klikkenOpDag;
  haperend.klikkenOpDag = async (dag) => {
    if (dag === "2026-11-01") throw new Error("Maileon antwoordt niet");
    return echt(dag);
  };
  const nu = new Date("2026-11-03T04:40:00Z");
  await assert.rejects(mailsRun({ opslag, maileon: haperend, nu, budgetMs: 60_000, doelen: KORT, bewaarElkeMs: 0 }), /antwoordt niet/);
  const half = (await leesStand(opslag, "2026-27"))!;
  assert.equal(half.tot, "2026-10-31");
  assert.deepEqual(half.perioden["2026-10"].bereik, { "1": 2, "2": 2, "3": 1 });
  assert.equal(half.perioden["2026-11"], undefined);

  // De volgende run begint bij 1 november en komt op hetzelfde uit als in één keer.
  const gelezen: string[] = [];
  const v = await mailsRun({ opslag, maileon: nepMaileon(gelezen), nu, budgetMs: 60_000, doelen: KORT, bewaarElkeMs: 0 });
  assert.deepEqual([gelezen, v.tot, v.klaar], [["2026-11-01", "2026-11-02"], "2026-11-02", true]);
  const stand = (await leesStand(opslag, "2026-27"))!;
  assert.deepEqual(stand.perioden["2026-10"].eersteKlik, { "1": 1, "2": 1, "3": 1 });
  assert.deepEqual(stand.perioden["2026-11"].eersteKlik, { "3": 1, "2": 1, "1": 1 });
  assert.deepEqual(stand.perioden["2026-11"].bereik, { "3": 1, "2": 1, "4": 2, "1": 1 });
  assert.deepEqual(stand.perioden.seizoen.eersteKlik, { "1": 2, "2": 2, "3": 1 });
  assert.deepEqual(stand.perioden.seizoen.bereik, { "1": 3, "2": 3, "3": 1, "4": 2 });
});

test("de grens: de dag na de telling, uiterlijk gisteren en het eind van het seizoen", () => {
  assert.equal(grensVoor("2026-11-01", "2026-11-08", "2027-06-30"), "2026-11-02");
  assert.equal(grensVoor("2026-11-08", "2026-11-08", "2027-06-30"), "2026-11-07");
  assert.equal(grensVoor("2027-07-02", "2027-07-03", "2027-06-30"), "2027-06-30");
});

test("de eerste klik van een dag: het vroegste moment, anders het laagste mailing-ID", () => {
  const k = (sso: string, mailing: number | null, moment: number | null): Klik => ({ sso, mailing, moment });
  const uit = eersteKlikken([k("a", 5, 30), k("a", 7, 10), k("b", 9, null), k("b", 3, null), k("c", null, 1), k("c", 8, 50)]);
  assert.deepEqual([...uit].sort(), [
    ["a", 7],
    ["b", 3],
    ["c", 8],
  ]);
});

test("records: per fan en mail één keer, samenvoegen ontdubbelt, en per plek tellen", () => {
  const a = maakRecords([
    ["x", 0],
    ["x", 0],
    ["x", 1],
    ["y", 1],
  ]);
  assert.equal(a.count, 3);
  const b = maakRecords([
    ["y", 1],
    ["z", 2],
  ]);
  const samen = voegRecordsSamen(a, b);
  assert.equal(samen.count, 4);
  assert.deepEqual([...perPlek(samen)].sort(), [
    [0, 1],
    [1, 2],
    [2, 1],
  ]);
});

test("exploitatie uit de naam, en het overzicht voor de pagina", async () => {
  assert.equal(exploitatieVan("2026.05.03 PSV Vrouwen - Kampioenschap - Mail personeel - DMID26-11566", "regular"), "PSV Vrouwen");
  assert.equal(exploitatieVan("Welkom bij MijnPSV", "trigger"), AUTOMATISCH);
  assert.equal(exploitatieVan("Losse test", "regular"), OVERIG);
  // Uit het echte overzicht: streepje na de datum, maand van één cijfer, streepje zonder spatie ervoor, dubbel woord.
  assert.equal(exploitatieVan("2026.08.29 - PSV Kaartverkoop - Scenario eerst thuis - SCC Regulier - DMID26-17428", "regular"), "PSV Kaartverkoop");
  assert.equal(exploitatieVan("2026.8.25 PSV Partner - EuroJackpot - Nieuwe mouwponsor Campagne - DMID26-17633", "regular"), "PSV Partner");
  assert.equal(exploitatieVan("2026.07.16 FC PSV O16 Laatste info- Vlaggenparade PSV - Villarreal", "regular"), "FC PSV O16 Laatste info");
  assert.equal(exploitatieVan("2026.01.15 PSV PSV Play - Shopping Cart Abandonment Email", "trigger"), "PSV Play");
  assert.equal(exploitatieVan("2026.08.05 PSV Vrouwen - Pre-match - PSVSFK - DMID26-14819", "regular"), "PSV Vrouwen");
  assert.equal(exploitatieVan("2025.06.27 - PSV - Nieuwe Member PSV Plus", "trigger"), "PSV");
  assert.equal(exploitatieVan("Welkomstcampagne mail 1 - 0-6 jaar niet-lid - zonder SSO", "trigger"), AUTOMATISCH);

  const { opslag } = await naEersteNacht();
  const o = mailOverzicht(await leesStand(opslag, "2026-27"), "2026-27");
  assert.deepEqual(o.perioden.map((p) => p.sleutel), ["seizoen", "2026-11", "2026-10"]);
  const seizoen = o.perioden[0];
  assert.equal(seizoen.fans, 5);
  // Eerst op eerste klik, dan op bereik.
  assert.deepEqual(seizoen.mails.map((m) => [m.id, m.eersteKlik, m.bereik]), [
    [1, 2, 3],
    [2, 2, 3],
    [3, 1, 1],
    [4, 0, 2],
  ]);
  assert.deepEqual(seizoen.mails.map((m) => m.naam), ["2026.10.30 PSV 1 - Pre-match Ajax - DMID26-1", "2026.10.29 FANstore - Uitshirt - DMID26-2", "Mail 3", "Welkom bij MijnPSV"]);
  assert.deepEqual(seizoen.mails.map((m) => m.soort), ["campagne", "campagne", "campagne", "automatisch"]);
  assert.deepEqual(seizoen.mails.map((m) => m.exploitatie), ["PSV 1", "FANstore", OVERIG, AUTOMATISCH]);
  // Zonder cijfers uit Maileon: geen ontvangers.
  assert.deepEqual(seizoen.mails.map((m) => [m.ontvangers, m.klikPct, m.perDuizend]), [
    [null, null, null],
    [null, null, null],
    [null, null, null],
    [null, null, null],
  ]);
  assert.equal(o.cijfersBijgewerkt, null);
  assert.deepEqual(mailOverzicht(null, "2026-27").perioden, []);
});

test("ontvangers en klikken: campagnes in totaal, automatische mails per periode", async () => {
  const { opslag } = await naEersteNacht();
  const stand = (await leesStand(opslag, "2026-27"))!;
  const seizoen = KORT[0];
  assert.deepEqual(periodeBereik("seizoen", seizoen, "2026-11-02"), { van: "2026-10-30", tot: "2026-11-02" });
  assert.deepEqual(periodeBereik("2026-10", seizoen, "2026-11-02"), { van: "2026-10-30", tot: "2026-10-31" });
  assert.deepEqual(periodeBereik("2026-11", seizoen, "2026-11-02"), { van: "2026-11-01", tot: "2026-11-02" });

  const vragen: string[] = [];
  let kapot = true;
  const bron: CijferBron = {
    async campagnes(ids) {
      vragen.push(`campagnes ${ids.join(",")}`);
      // Mail 3 kent Maileon niet.
      return new Map([
        [1, { ontvangers: 1000, kliks: 50 }],
        [2, { ontvangers: 400, kliks: 4 }],
      ]);
    },
    async inPeriode(id, van, tot) {
      vragen.push(`${id} ${van} ${tot}`);
      if (kapot && van === "2026-11-01") throw new Error("Maileon antwoordt niet");
      return van === "2026-10-30" ? { ontvangers: 200, kliks: 20 } : { ontvangers: 80, kliks: 8 };
    },
  };
  const nu = new Date("2026-11-03T04:40:00Z");
  const eerste = await werkCijfersBij({ opslag, stand, bron, nu, deadline: Date.now() + 60_000, doelen: KORT });
  // Oktober telt mee als periode, ook zonder automatische mails: dan hoeft hij niet opnieuw.
  assert.deepEqual([eerste.klaar, eerste.perioden, eerste.fout], [true, 3, "Maileon antwoordt niet"]);
  // Mail 4 is de enige automatische mail; in oktober klikte niemand erop.
  assert.deepEqual(vragen.sort(), ["4 2026-10-30 2026-11-02", "4 2026-11-01 2026-11-02", "campagnes 1,2,3"]);

  const o = mailOverzicht(stand, "2026-27", await leesCijfers(opslag, "2026-27"));
  const rij = (sleutel: string, id: number) => o.perioden.find((p) => p.sleutel === sleutel)!.mails.find((m) => m.id === id)!;
  // Campagne 1: 50 van 1.000 klikten (5%), 2 eerste klikken per 1.000 ontvangers.
  assert.deepEqual([rij("seizoen", 1).ontvangers, rij("seizoen", 1).klikPct, rij("seizoen", 1).perDuizend], [1000, 5, 2]);
  assert.equal(rij("2026-10", 1).ontvangers, 1000, "een campagne heeft in elke periode zijn totaal");
  assert.deepEqual([rij("seizoen", 3).ontvangers, rij("seizoen", 3).klikPct], [null, null]);
  assert.deepEqual([rij("seizoen", 4).ontvangers, rij("seizoen", 4).klikPct, rij("seizoen", 4).perDuizend], [200, 10, 0]);
  // November mislukte: nog geen cijfers.
  assert.equal(rij("2026-11", 4).ontvangers, null);
  assert.equal(o.cijfersBijgewerkt, nu.toISOString());

  // Dezelfde dag nog eens: campagnes opnieuw, van de automatische mails alleen wat ontbrak.
  vragen.length = 0;
  kapot = false;
  await werkCijfersBij({ opslag, stand, bron, nu, deadline: Date.now() + 60_000, doelen: KORT });
  assert.deepEqual(vragen.sort(), ["4 2026-11-01 2026-11-02", "campagnes 1,2,3"]);
  const o2 = mailOverzicht(stand, "2026-27", await leesCijfers(opslag, "2026-27"));
  assert.equal(o2.perioden.find((p) => p.sleutel === "2026-11")!.mails.find((m) => m.id === 4)!.ontvangers, 80);

  // Een dag later (de stand is verder): de lopende perioden opnieuw, de afgesloten maand niet.
  vragen.length = 0;
  await werkCijfersBij({ opslag, stand: { ...stand, tot: "2026-11-03" }, bron, nu, deadline: Date.now() + 60_000, doelen: KORT });
  assert.deepEqual(vragen.sort(), ["4 2026-10-30 2026-11-03", "4 2026-11-01 2026-11-03", "campagnes 1,2,3"]);

  // Is de tijd op, dan stopt hij met de perioden en is hij niet klaar.
  const laat = await werkCijfersBij({ opslag, stand: { ...stand, tot: "2026-11-04" }, bron, nu, deadline: Date.now() - 1, doelen: KORT });
  assert.deepEqual([laat.klaar, laat.perioden], [false, 0]);
});

test("namen uit Maileon: campagnes vanaf een dag en de automatische mails", async () => {
  const vragen: [string, [string, string][]][] = [];
  const mailing = (id: number, naam: string, type: string, tijd = "") =>
    `<mailing><id>${id}</id><fields><field><name>name</name><value>${naam}</value></field><field><name>type</name><value>${type}</value></field><field><name>state</name><value>done</value></field><field><name>scheduleTime</name><value>${tijd}</value></field></fields></mailing>`;
  const get = async (pad: string, params: [string, string][]) => {
    vragen.push([pad, params]);
    return pad === "/mailings/filter/types"
      ? `<mailings>${mailing(9, "Welkom", "trigger")}</mailings>`
      : `<mailings>${mailing(1, "2026.11.01 PSV 1 - Pre-match", "regular", "2026-11-01 09:00:00")}</mailings>`;
  };
  const info = await mailInfoUitMaileon(get, "2026-05-01");
  assert.deepEqual(info.get(1), { naam: "2026.11.01 PSV 1 - Pre-match", type: "regular", verzonden: "2026-11-01 09:00:00" });
  assert.deepEqual(info.get(9), { naam: "Welkom", type: "trigger", verzonden: null });
  assert.ok(vragen.some(([pad, p]) => pad === "/mailings/filter/scheduletime" && p.some(([k, v]) => k === "scheduleTime" && v === "2026-05-01 00:00:00")));
});

test("namen van oudere mails: per mail, en een mail die niet meer bestaat niet elke run opnieuw", async () => {
  const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const get = async (pad: string) => {
    if (pad === "/mailings/3/name") return `${xml}<name><![CDATA[2025.03.01 PSV FANstore - Oud & nieuw]]></name>`;
    if (pad === "/mailings/3/type") return `${xml}<type>regular</type>`;
    if (pad === "/mailings/4/name") return `${xml}<name>Welkom</name>`;
    if (pad === "/mailings/4/type") throw new MaileonFout("Kapot", 500);
    throw new MaileonFout("Not found", 404);
  };
  assert.deepEqual(await mailInfoPerId(get, 3), { naam: "2025.03.01 PSV FANstore - Oud & nieuw", type: "regular", verzonden: null });
  assert.deepEqual(await mailInfoPerId(get, 4), { naam: "Welkom", type: "", verzonden: null });
  assert.equal(await mailInfoPerId(get, 5), null);

  // In een run: mail 3 staat niet in de lijst van Maileon en krijgt zijn naam per mail.
  const opslag = geheugenOpslag();
  await fansRun({ opslag, maileon: nepMaileon(), mijnpsv: null, nu: new Date("2026-11-02T21:30:00Z"), budgetMs: 60_000, doelen: KORT });
  const gevraagd: number[] = [];
  const mailNaam = async (id: number) => {
    gevraagd.push(id);
    return id === 3 ? { naam: "2025.03.01 PSV FANstore - Oud", type: "regular", verzonden: null } : null;
  };
  const mailInfo = async () => new Map<number, MailInfo>([[1, { naam: "2026.10.30 PSV 1 - Pre-match", type: "regular", verzonden: null }]]);
  const nu = new Date("2026-11-03T04:40:00Z");
  await mailsRun({ opslag, maileon: nepMaileon(), mailInfo, mailNaam, nu, budgetMs: 60_000, doelen: KORT });
  assert.deepEqual(gevraagd.sort(), [2, 3, 4]);
  const o = mailOverzicht(await leesStand(opslag, "2026-27"), "2026-27");
  const rijen = new Map(o.perioden[0].mails.map((m) => [m.id, m]));
  assert.equal(rijen.get(3)?.exploitatie, "PSV FANstore");
  assert.equal(rijen.get(2)?.naam, "Mail 2");

  // De volgende run vraagt niets meer: mail 2 en 4 bestaan niet, en dat staat in de stand.
  gevraagd.length = 0;
  await mailsRun({ opslag, maileon: nepMaileon(), mailInfo, mailNaam, nu, budgetMs: 60_000, doelen: KORT });
  assert.deepEqual(gevraagd, []);
});
