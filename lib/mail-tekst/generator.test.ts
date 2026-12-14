import { test } from "node:test";
import assert from "node:assert/strict";

import { leesMail, metCorrecties, schoon, schrijfVraag, zonderEmDash, type MailTekst } from "./generator";

const MAIL: MailTekst = {
  subject_lines: ["Psv wint"],
  preheaders: ["Kom kijken"],
  email_plaintext_main: "Beste fan — kom!",
  email_plaintext_ab_variant: "",
  cta_primary: "Koop tickets",
  cta_secondary: "",
  links_used: [{ label: "Tickets", url: "https://psv.nl" }],
};

test("schrijfVraag: de velden zoals in n8n, met partner bij een partnermailing", () => {
  const nl = schrijfVraag({ category: "mail_nl", doelgroep: "Mijn PSV", exploitatie: "Ticketing", doel_van_de_mail: "Tickets", cta_omschrijving: "Koop", language: "nl" });
  assert.match(nl, /^Doelgroep: Mijn PSV\nExploitatie: Ticketing\nDoel van de mail: Tickets\nCTA omschrijving: Koop\n\nTaal: nl\nOverige input: \(geen\)$/);
  const partner = schrijfVraag({ category: "partner_copy", partner: "Philips", doel_van_de_mail: "x", cta_omschrijving: "y" });
  assert.match(partner, /Partner: Philips/);
  assert.doesNotMatch(partner, /Doelgroep/);
});

test("zonderEmDash: nooit een —", () => {
  assert.equal(zonderEmDash("Beste fan — kom!"), "Beste fan, kom!");
  assert.equal(zonderEmDash("— Kom\nSeizoen 2025—2026"), "Kom\nSeizoen 2025-2026");
  assert.equal(zonderEmDash("Klaar —\nVolgende"), "Klaar\nVolgende");
});

test("leesMail en metCorrecties: links blijven, lege correcties tellen niet", () => {
  const mail = leesMail(JSON.stringify(MAIL))!;
  assert.deepEqual(mail, MAIL);
  assert.equal(leesMail('{"subject_lines":[],"email_plaintext_main":""}'), null);
  const nagelopen = metCorrecties(mail, JSON.stringify({ subject_lines: ["PSV wint"], preheaders: [], email_plaintext_main: "", cta_primary: "Koop tickets" }))!;
  assert.deepEqual(nagelopen.subject_lines, ["PSV wint"]);
  assert.deepEqual(nagelopen.preheaders, ["Kom kijken"]);
  assert.equal(nagelopen.email_plaintext_main, "Beste fan — kom!");
  assert.deepEqual(nagelopen.links_used, MAIL.links_used);
  assert.equal(schoon(nagelopen).email_plaintext_main, "Beste fan, kom!");
  assert.equal(metCorrecties(mail, "geen json"), null);
});
