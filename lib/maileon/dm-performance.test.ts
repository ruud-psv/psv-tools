import { test } from "node:test";
import assert from "node:assert/strict";

import { ACCOUNT_KEUZES, accountsVoor, leesAccountKeuze, leesSoort, sleutelVoor } from "./accounts";
import { dmVoorAccount, leesAantal, metLimiet, middernacht, periodeMs, sorteer, totalen, type MaileonGet } from "./dm-performance";
import { MaileonFout } from "./rapport";

const PSV = { id: "psv", naam: "PSV" } as const;

const mailingXml = (id: number, naam: string, status: string, type: string, verzonden = "") =>
  `<mailing><id>${id}</id><fields><field><name>name</name><value><![CDATA[${naam}]]></value></field><field><name>state</name><value>${status}</value></field><field><name>type</name><value>${type}</value></field>${verzonden ? `<field><name>scheduleTime</name><value>${verzonden}</value></field>` : ""}</fields></mailing>`;

const lijst = (...mailings: string[]) => `<?xml version="1.0"?><mailings>${mailings.join("")}</mailings>`;

/** Een nep-Maileon die elk verzoek onthoudt. */
function nepMaileon(antwoord: (pad: string, params: URLSearchParams) => string) {
  const verzoeken: { pad: string; params: URLSearchParams }[] = [];
  const get: MaileonGet = async (pad, params) => {
    const p = new URLSearchParams(params);
    verzoeken.push({ pad, params: p });
    return antwoord(pad, p);
  };
  return { get, verzoeken };
}

test("accounts: keuze uit het verzoek, standaard PSV, en de sleutels", () => {
  assert.deepEqual(ACCOUNT_KEUZES.map((a) => a.naam), ["Totaal", "PSV", "PSV Operational", "PSV Business", "PSV Campaigns"]);
  assert.equal(leesAccountKeuze(null), "psv");
  assert.equal(leesAccountKeuze("business"), "business");
  assert.equal(leesAccountKeuze("totaal"), "totaal");
  assert.equal(leesAccountKeuze("onbekend"), null);
  assert.deepEqual(accountsVoor("totaal"), ["psv", "operational", "business", "campaigns"]);
  assert.deepEqual(accountsVoor("campaigns"), ["campaigns"]);
  assert.equal(leesSoort(null), "campagnes");
  assert.equal(leesSoort("triggers"), "triggers");
  assert.equal(leesSoort("alles"), null);
  const env = { MAILEON_API_KEY: "a", MAILEON_API_KEY_OPERATIONAL: " b ", MAILEON_API_KEY_BUSINESS: "" };
  assert.equal(sleutelVoor("psv", env), "a");
  assert.equal(sleutelVoor("operational", env), "b");
  assert.equal(sleutelVoor("business", env), null);
  assert.equal(sleutelVoor("campaigns", env), null);
});

test("leesAantal: <count> of alleen het getal", () => {
  assert.equal(leesAantal('<?xml version="1.0"?><count>1234</count>'), 1234);
  assert.equal(leesAantal("42"), 42);
  assert.throws(() => leesAantal("<fout/>"), MaileonFout);
});

test("periode: middernacht in Nederland, tot en met de laatste dag", () => {
  // Wintertijd: UTC+1.
  assert.equal(new Date(middernacht("2026-01-15")).toISOString(), "2026-01-14T23:00:00.000Z");
  // Zomertijd: UTC+2.
  assert.equal(new Date(middernacht("2026-07-01")).toISOString(), "2026-06-30T22:00:00.000Z");
  const p = periodeMs("2026-03-01", "2026-03-31");
  assert.equal(new Date(p.van).toISOString(), "2026-02-28T23:00:00.000Z");
  // Op 29 maart gaat de klok vooruit, dus 1 april begint om 22:00 UTC.
  assert.equal(new Date(p.tot).toISOString(), "2026-03-31T22:00:00.000Z");
});

test("metLimiet: houdt de volgorde en nooit meer dan de limiet tegelijk", async () => {
  let bezig = 0;
  let hoogste = 0;
  const uit = await metLimiet([5, 1, 3, 2, 4], 2, async (n) => {
    bezig++;
    hoogste = Math.max(hoogste, bezig);
    await new Promise((r) => setTimeout(r, n));
    bezig--;
    return n * 10;
  });
  assert.deepEqual(uit, [50, 10, 30, 20, 40]);
  assert.equal(hoogste, 2);
});

test("campagnes: alleen verstuurd in de periode, zonder triggers, met de samenvattingen", async () => {
  const { get, verzoeken } = nepMaileon((pad) => {
    if (pad === "/mailings/filter/scheduletime")
      return lijst(
        mailingXml(1, "Nieuwsbrief", "done", "regular", "2026-10-02 10:00:00"),
        mailingXml(2, "Wachtlijst", "archived", "regular", "2026-10-20 09:30:00"),
        mailingXml(3, "Gepland", "scheduled", "regular", "2026-10-25 08:00:00"),
        mailingXml(4, "Na de periode", "done", "regular", "2026-11-02 08:00:00"),
        mailingXml(5, "Oude triggerversie", "archived", "trigger", "2026-10-03 08:00:00")
      );
    if (pad === "/reports/mailing_summaries")
      return "<mailing_summaries><mailing_summary><mailing_id>1</mailing_id><recipients>1000</recipients><opens>600</opens><opens_unique>400</opens_unique><clicks>80</clicks><clicks_unique>50</clicks_unique><bounces>10</bounces><unsubscriptions>2</unsubscriptions></mailing_summary></mailing_summaries>";
    throw new Error(pad);
  });
  const { mailings, overgeslagen } = await dmVoorAccount(get, PSV, "campagnes", "2026-10-01", "2026-10-31");
  assert.equal(overgeslagen, 0);
  assert.deepEqual(mailings.map((m) => m.id), [1, 2]);
  assert.equal(mailings[0].account, "psv");
  assert.equal(mailings[0].openRate, 40);
  assert.equal(mailings[0].clickToOpenRate, 12.5);
  // Mailing 2 heeft geen samenvatting: nullen.
  assert.equal(mailings[1].recipients, 0);
  assert.equal(verzoeken[0].params.get("scheduleTime"), "2026-10-01 00:00:00");
  assert.deepEqual(verzoeken[1].params.getAll("mailing_id"), ["1", "2"]);
});

test("triggers: cijfers van de periode, alleen wie ontvangers had", async () => {
  const cijfers: Record<string, Record<number, number>> = {
    "/reports/recipients/count": { 10: 500, 11: 0, 12: 200 },
    "/reports/opens/count": { 10: 400, 12: 100 },
    "/reports/opens/unique/count": { 10: 300, 12: 80 },
    "/reports/clicks/count": { 10: 90, 12: 20 },
    "/reports/clicks/unique/count": { 10: 60, 12: 10 },
    "/reports/bounces/count": { 10: 5, 12: 0 },
    "/reports/unsubscriptions/count": { 10: 1, 12: 0 },
  };
  const { get, verzoeken } = nepMaileon((pad, params) => {
    if (pad === "/mailings/filter/types")
      return lijst(
        mailingXml(10, "Welkomstflow mail 1", "released", "trigger"),
        mailingXml(11, "Verjaardag", "released", "trigger"),
        mailingXml(12, "Bevestig je aanmelding", "released", "doi")
      );
    const id = Number(params.get("mailing_id"));
    return `<count>${cijfers[pad][id]}</count>`;
  });
  const { mailings, overgeslagen } = await dmVoorAccount(get, PSV, "triggers", "2026-11-01", "2026-11-30");
  assert.equal(overgeslagen, 0);
  assert.deepEqual(mailings.map((m) => m.id), [10, 12]);
  const welkom = mailings[0];
  assert.equal(welkom.recipients, 500);
  assert.equal(welkom.uniqueOpens, 300);
  assert.equal(welkom.openRate, 60);
  assert.equal(welkom.clickRate, 12);
  assert.equal(welkom.scheduleTime, "");
  assert.equal(mailings[1].type, "doi");

  const lijstVerzoek = verzoeken.find((v) => v.pad === "/mailings/filter/types")!;
  assert.deepEqual(lijstVerzoek.params.getAll("types"), ["trigger", "doi"]);
  const tel = verzoeken.find((v) => v.pad === "/reports/recipients/count")!;
  assert.equal(tel.params.get("from_date"), String(periodeMs("2026-11-01", "2026-11-30").van));
  assert.equal(tel.params.get("to_date"), String(periodeMs("2026-11-01", "2026-11-30").tot));
  // Voor de trigger zonder ontvangers geen verdere tellingen.
  assert.ok(!verzoeken.some((v) => v.pad !== "/reports/recipients/count" && v.params.get("mailing_id") === "11"));
});

test("triggers: een trigger die niet lukt wordt overgeslagen, lukt niets dan een fout", async () => {
  const deels = nepMaileon((pad, params) => {
    if (pad === "/mailings/filter/types") return lijst(mailingXml(1, "A", "released", "trigger"), mailingXml(2, "B", "released", "trigger"));
    if (params.get("mailing_id") === "2" && pad === "/reports/clicks/count") throw new MaileonFout("kapot", 500);
    return "<count>10</count>";
  });
  const uit = await dmVoorAccount(deels.get, PSV, "triggers", "2026-11-01", "2026-11-30");
  assert.deepEqual(uit.mailings.map((m) => m.id), [1]);
  assert.equal(uit.overgeslagen, 1);

  const niets = nepMaileon((pad) => {
    if (pad === "/mailings/filter/types") return lijst(mailingXml(1, "A", "released", "trigger"));
    throw new MaileonFout("geen rechten", 403);
  });
  await assert.rejects(dmVoorAccount(niets.get, PSV, "triggers", "2026-11-01", "2026-11-30"), /geen rechten/);
});

test("totalen en sorteren", () => {
  const m = (id: number, recipients: number, uniqueOpens: number, scheduleTime: string) => ({
    id, account: "psv" as const, accountNaam: "PSV", name: `M${id}`, state: "done", type: "regular", scheduleTime,
    recipients, opens: uniqueOpens, uniqueOpens, clicks: 0, uniqueClicks: 0, bounces: 0, unsubscriptions: 0,
    openRate: 0, clickRate: 0, bounceRate: 0, unsubscribeRate: 0, clickToOpenRate: 0,
  });
  const mailings = [m(1, 100, 50, "2026-10-01 08:00:00"), m(2, 300, 30, "2026-10-05 08:00:00")];
  const t = totalen(mailings);
  assert.equal(t.mailings, 2);
  assert.equal(t.recipients, 400);
  assert.equal(t.avgOpenRate, 20);
  assert.deepEqual(sorteer(mailings, "campagnes").map((x) => x.id), [2, 1]);
  assert.deepEqual(sorteer(mailings, "triggers").map((x) => x.id), [2, 1]);
  assert.deepEqual(sorteer([mailings[1], mailings[0]], "triggers").map((x) => x.id), [2, 1]);
});
