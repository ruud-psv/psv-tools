import { test } from "node:test";
import assert from "node:assert/strict";

import { MaileonFout } from "../maileon/rapport";
import { TijdOp, enqueteMaileon, enqueteSleutel, retryAfterMs, zonderEmail } from "./maileon";
import { controleerZoekInvoer, inPeriode, leesTrefwoorden, matcht, zoekMailings, zoekvarianten } from "./zoeken";
import { leesRapportPagina, leesTekst, xmlStructuur } from "./xml";

/* ---------- XML ---------- */

const ontvangersXml = `<?xml version="1.0" encoding="UTF-8"?>
<recipients>
  <recipient><timestamp>2025-03-01 10:00:02.0</timestamp><contact><id>123</id><email>jan@example.com</email><external_id/></contact><mailing_id>9</mailing_id></recipient>
  <recipient><timestamp>2025-03-01 10:00:05.0</timestamp><contact anonymous="true"><id>456</id><email>piet@example.com</email></contact><mailing_id>9</mailing_id></recipient>
  <recipient><timestamp>2025-03-01 10:00:07.0</timestamp><contact anonymous="true"><email/></contact><mailing_id>9</mailing_id></recipient>
  <recipient><timestamp>2025-03-01 10:00:09.0</timestamp><mailing_id>9</mailing_id></recipient>
</recipients>`;

test("rapportpagina: contact-ID, anonymous-vlag en tijd; geen e-mailadressen", () => {
  const regels = leesRapportPagina(ontvangersXml);
  assert.deepEqual(regels, [
    { contactId: 123, anoniem: false, tijd: "2025-03-01 10:00:02.0" },
    { contactId: 456, anoniem: true, tijd: "2025-03-01 10:00:05.0" },
    { contactId: null, anoniem: true, tijd: "2025-03-01 10:00:07.0" },
    { contactId: null, anoniem: true, tijd: "2025-03-01 10:00:09.0" },
  ]);
  assert.ok(!JSON.stringify(regels).includes("@"));
});

test("rapportpagina: lege lijst en andere namen voor de regels", () => {
  assert.deepEqual(leesRapportPagina(`<?xml version="1.0"?><unique_clicks/>`), []);
  assert.deepEqual(leesRapportPagina(`<unique_clicks></unique_clicks>`), []);
  assert.deepEqual(
    leesRapportPagina(`<unique_clicks><unique_click><contact><id>7</id></contact><count>3</count></unique_click></unique_clicks>`),
    [{ contactId: 7, anoniem: false, tijd: "" }]
  );
});

test("onderwerp en tekst uit een antwoord", () => {
  assert.equal(leesTekst(`<?xml version="1.0"?><subject><![CDATA[Doe mee aan ons onderzoek &amp; win]]></subject>`), "Doe mee aan ons onderzoek &amp; win");
  assert.equal(leesTekst(`<subject>Onderzoek &amp; win</subject>`), "Onderzoek & win");
  assert.equal(leesTekst(`<subject>Jouw mening over de &quot;Enquête&quot;</subject>`), 'Jouw mening over de "Enquête"');
  assert.equal(leesTekst(`Kale tekst`), "Kale tekst");
  assert.equal(leesTekst(`<subject/>`), "");
});

test("structuur voor de API-proef: waarden vervangen, e-mail onzichtbaar, eerste regel", () => {
  const s = xmlStructuur(ontvangersXml);
  assert.ok(!s.includes("jan@example.com") && !s.includes("123"), s);
  assert.match(s, /<id>‹getal›<\/id>/);
  assert.match(s, /<email>‹e-mail›<\/email>/);
  assert.match(s, /<timestamp>‹datum\/tijd›<\/timestamp>/);
  assert.match(s, /4 × <recipient>/);
  assert.match(xmlStructuur(`<contact anonymous="true"><id>1</id></contact>`), /<contact anonymous="true">/);
  assert.equal(xmlStructuur(`<count>12</count>`), "<count>‹getal›</count>");
});

/* ---------- Client ---------- */

function antwoord(status: number, body: string, headers: Record<string, string> = {}): Response {
  return new Response(body, { status, headers });
}

test("sleutel: eigen enquête-sleutel gaat voor, anders die van het PSV-account", () => {
  assert.equal(enqueteSleutel({ MAILEON_API_KEY: "a", MAILEON_API_KEY_ENQUETE: " b " }), "b");
  assert.equal(enqueteSleutel({ MAILEON_API_KEY: "a" }), "a");
  assert.throws(() => enqueteSleutel({}), /Maileon-sleutel/);
});

test("client: 429 met Retry-After, daarna gelukt; sleutel als Basic-header, niet in de URL", async () => {
  const wachttijden: number[] = [];
  const verzoeken: { url: string; auth: string | null }[] = [];
  let n = 0;
  const api = enqueteMaileon("geheim", {
    slaap: async (ms) => void wachttijden.push(ms),
    doeFetch: (async (url: URL, init: RequestInit) => {
      verzoeken.push({ url: url.toString(), auth: new Headers(init.headers).get("Authorization") });
      n++;
      if (n === 1) return antwoord(429, "", { "Retry-After": "5" });
      if (n === 2) return antwoord(503, "<error><message>druk</message></error>");
      return antwoord(200, "<count>3</count>", { "X-Pages": "4" });
    }) as typeof fetch,
  });
  const a = await api.get("/reports/recipients/count", [["mailing_id", "9"]]);
  assert.equal(a.xml, "<count>3</count>");
  assert.equal(a.paginas, 4);
  assert.deepEqual(wachttijden, [5000, 2000]);
  assert.equal(verzoeken[0].auth, `Basic ${Buffer.from("geheim").toString("base64")}`);
  assert.ok(verzoeken.every((v) => !v.url.includes("geheim")));
  assert.deepEqual(api.telling(), { verzoeken: 3, opnieuw: 2, teVeel: 1 });
});

test("client: stopt na zeven pogingen, en eerder als de deadline het wachten niet toelaat", async () => {
  let n = 0;
  const api = enqueteMaileon("k", {
    slaap: async () => {},
    doeFetch: (async () => {
      n++;
      return antwoord(429, "");
    }) as typeof fetch,
  });
  await assert.rejects(api.get("/x", []), (err: unknown) => err instanceof MaileonFout && /7 pogingen/.test(err.message));
  assert.equal(n, 7);

  let tijd = 1000;
  const metDeadline = enqueteMaileon("k", {
    nu: () => tijd,
    slaap: async (ms) => void (tijd += ms),
    doeFetch: (async () => antwoord(503, "")) as typeof fetch,
  });
  await assert.rejects(metDeadline.get("/x", [], { deadline: 1000 + 5000 }), TijdOp);
});

test("client: 401 en 404 meteen als fout, zonder opnieuw te proberen", async () => {
  let n = 0;
  const api = enqueteMaileon("k", {
    slaap: async () => {},
    doeFetch: (async () => {
      n++;
      return n === 1 ? antwoord(401, "") : antwoord(404, "<error><message>Not found</message></error>");
    }) as typeof fetch,
  });
  await assert.rejects(api.get("/x", []), /401 Unauthorized/);
  await assert.rejects(api.get("/y", []), (err: unknown) => err instanceof MaileonFout && err.status === 404);
  assert.equal(n, 2);
});

test("client: geen e-mailadres in de foutmelding", async () => {
  const api = enqueteMaileon("k", {
    slaap: async () => {},
    doeFetch: (async () => antwoord(400, "<error><message>Contact jan.de.vries+test@psv.nl not valid</message></error>")) as typeof fetch,
  });
  await assert.rejects(api.get("/x", []), (err: unknown) => {
    assert.ok(err instanceof MaileonFout);
    assert.ok(!err.message.includes("@"), err.message);
    assert.match(err.message, /Contact ‹e-mail› not valid/);
    return true;
  });
  assert.equal(zonderEmail("a@b.nl, c@d.com"), "‹e-mail›, ‹e-mail›");
  assert.equal(zonderEmail("geen adres hier"), "geen adres hier");
});

test("Retry-After als seconden of als datum", () => {
  assert.equal(retryAfterMs("3"), 3000);
  assert.equal(retryAfterMs(new Date(10_000).toUTCString(), 4000), 6000);
  assert.equal(retryAfterMs(null), 0);
});

/* ---------- Zoeken ---------- */

test("trefwoorden: accent- en hoofdletterongevoelig", () => {
  assert.ok(matcht("Grote PSV-Enquête 2025", ["enquete"]));
  assert.ok(matcht("ONDERZOEK naar jouw beleving", ["onderzoek"]));
  assert.ok(!matcht("Nieuwsbrief december", ["enquete", "onderzoek"]));
  assert.deepEqual(leesTrefwoorden("Enquête, onderzoek;vragenlijst\nab"), ["enquete", "onderzoek", "vragenlijst"]);
  assert.deepEqual(leesTrefwoorden(""), ["enquete", "onderzoek"]);
  assert.deepEqual(zoekvarianten("enquete").sort(), ["ENQUETE", "ENQUÊTE", "Enquete", "Enquête", "enquete", "enquête"].sort());
});

test("periode: start en einddatum tellen allebei mee; zonder datum altijd", () => {
  const p = { startDatum: "2024-07-01", eindDatum: "2025-06-30" };
  assert.ok(inPeriode("2024-07-01 00:00:00", p));
  assert.ok(inPeriode("2025-06-30 23:59:00", p));
  assert.ok(!inPeriode("2025-07-01 00:00:00", p));
  assert.ok(!inPeriode("2024-06-30 23:00:00", p));
  assert.ok(inPeriode("", p));
  assert.equal(typeof controleerZoekInvoer({ startDatum: "2024-13-01" }), "string");
  assert.equal(typeof controleerZoekInvoer({ startDatum: "2024-07-01", eindDatum: "2024-01-01" }), "string");
  assert.deepEqual(controleerZoekInvoer({ startDatum: "2024-07-01", eindDatum: "", trefwoorden: "enquete" }), {
    startDatum: "2024-07-01",
    eindDatum: null,
    trefwoorden: ["enquete"],
  });
});

const mailingXml = (id: number, naam: string, state: string, tijd: string, type = "regular") =>
  `<mailing><id>${id}</id><fields><field><name>name</name><value><![CDATA[${naam}]]></value></field><field><name>type</name><value>${type}</value></field><field><name>state</name><value>${state}</value></field><field><name>scheduleTime</name>${tijd ? `<value>${tijd}</value>` : `<value nil="true"/>`}</field></fields></mailing>`;

test("zoeken: naam lokaal, onderwerp via de API en lokaal gecontroleerd, eerdere keuzes blijven", async () => {
  const onderwerpen: Record<number, string> = {
    1: "Doe mee",
    2: "Jouw mening telt: de grote Enquête",
    3: "Nieuws: onderzoek stadionuitbreiding",
    4: "Nieuwsbrief",
    5: "Vul de vragenlijst in",
    6: "Oude enquête",
  };
  const fakeApi = {
    telling: () => ({ verzoeken: 0, opnieuw: 0, teVeel: 0 }),
    async get(pad: string, params: [string, string][]) {
      const p = new URLSearchParams(params);
      if (pad === "/mailings/filter/states") {
        assert.deepEqual(p.getAll("states"), ["done", "archiving", "archived"]);
        return {
          status: 200,
          paginas: 1,
          items: null,
          xml: `<mailings>${[
            mailingXml(1, "2025.01.10 Enquête seizoenkaarthouders", "done", "2025-01-10 10:00:00"),
            mailingXml(2, "2025.02.01 Ledenmail", "archived", "2025-02-01 10:00:00"),
            mailingXml(3, "2025.03.01 Nieuwsbrief", "done", "2025-03-01 10:00:00"),
            mailingXml(4, "2025.04.01 Nieuwsbrief", "done", "2025-04-01 10:00:00"),
            mailingXml(5, "Trigger: onderzoek na wedstrijd", "done", "", "trigger"),
            mailingXml(6, "2023.01.01 Enquête oud", "done", "2023-01-01 10:00:00"),
          ].join("")}</mailings>`,
        };
      }
      if (pad === "/mailings/filter/subject") {
        const term = normaliseerTerm(p.get("subject")!);
        const hits = Object.entries(onderwerpen).filter(([, s]) => normaliseerTerm(s).includes(term));
        return { status: 200, paginas: 1, items: null, xml: `<mailings>${hits.map(([id]) => `<mailing><id>${id}</id></mailing>`).join("")}</mailings>` };
      }
      const onderwerp = /^\/mailings\/(\d+)\/contents\/subject$/.exec(pad);
      if (onderwerp) return { status: 200, paginas: null, items: null, xml: `<subject><![CDATA[${onderwerpen[Number(onderwerp[1])]}]]></subject>` };
      if (pad === "/reports/recipients/count") return { status: 200, paginas: null, items: null, xml: `<count>${Number(p.get("mailing_id")) * 100}</count>` };
      throw new Error(`onverwacht ${pad}`);
    },
  };
  const uit = await zoekMailings(fakeApi, { startDatum: "2024-07-01", eindDatum: null, trefwoorden: ["enquete", "onderzoek"] }, [
    { mailingId: 3, include: false } as never,
  ]);
  assert.deepEqual(
    uit.mailings.map((m) => [m.mailingId, m.matchName, m.matchSubject, m.include, m.datumOnbekend, m.recipients]),
    [
      [1, true, false, true, false, 100],
      [2, false, true, true, false, 200],
      [3, false, true, false, false, 300],
      [5, true, false, true, true, 500],
    ]
  );
  assert.equal(uit.verstuurd, 6);
  assert.deepEqual(uit.meldingen, []);
});

function normaliseerTerm(t: string): string {
  return t.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

test("zoeken: werkt het onderwerp-filter niet, dan alleen op naam, met een melding", async () => {
  const fakeApi = {
    telling: () => ({ verzoeken: 0, opnieuw: 0, teVeel: 0 }),
    async get(pad: string) {
      if (pad === "/mailings/filter/states")
        return { status: 200, paginas: 1, items: null, xml: `<mailings>${mailingXml(1, "Enquête", "done", "2025-01-10 10:00:00")}</mailings>` };
      if (pad === "/mailings/filter/subject") throw new MaileonFout("400 bij /mailings/filter/subject: onbekend", 400);
      if (pad.endsWith("/subject")) return { status: 200, paginas: null, items: null, xml: "<subject>Doe mee</subject>" };
      throw new MaileonFout("kapot", 500);
    },
  };
  const uit = await zoekMailings(fakeApi, { startDatum: "2024-07-01", eindDatum: null, trefwoorden: ["enquete"] });
  assert.equal(uit.mailings.length, 1);
  assert.equal(uit.mailings[0].recipients, null);
  assert.equal(uit.meldingen.length, 2);
  assert.match(uit.meldingen[0], /Alleen op naam/);
});
