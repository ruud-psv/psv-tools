import { test } from "node:test";
import assert from "node:assert/strict";

import { footerNaam, leesCategorieen, leesExploitaties, leesPreferences, optInsUitMaileon } from "./opties";

test("leesExploitaties: alleen opties die aan staan, zonder dubbele", () => {
  const ruw = { enum_options: [{ name: "MKT" }, { name: "TICKETING", enabled: true }, { name: "OUD", enabled: false }, { name: " MKT " }, { name: 3 }] };
  assert.deepEqual(leesExploitaties(ruw), ["MKT", "TICKETING"]);
  assert.deepEqual(leesExploitaties(null), []);
});

const CATEGORIEEN = `<?xml version="1.0" encoding="UTF-8"?>
<preference_categories>
  <preference_category><name>Email</name><description>E-mail</description></preference_category>
  <preference_category><name>Push</name></preference_category>
</preference_categories>`;

const EMAIL = `<preferences>
  <preference><name>Ticketing</name><description><![CDATA[PSV Kaartverkoop thuiswedstrijden]]></description><category>Email</category></preference>
  <preference><name>FANstore</name><description></description><category>Email</category></preference>
</preferences>`;

test("opt-ins uit Maileon: alle groepen, op naam", async () => {
  assert.deepEqual(leesCategorieen(CATEGORIEEN), ["Email", "Push"]);
  assert.deepEqual(leesPreferences(EMAIL, "Email")[0], { naam: "Ticketing", categorie: "Email", omschrijving: "PSV Kaartverkoop thuiswedstrijden" });

  const gevraagd: string[] = [];
  const optIns = await optInsUitMaileon(async (pad) => {
    gevraagd.push(pad);
    if (pad === "/contacts/preference_categories") return CATEGORIEEN;
    if (pad.endsWith("/Email/preferences")) return EMAIL;
    return "<preferences><preference><name>App</name></preference></preferences>";
  });
  assert.deepEqual(gevraagd, ["/contacts/preference_categories", "/contacts/preference_categories/Email/preferences", "/contacts/preference_categories/Push/preferences"]);
  assert.deepEqual(optIns.map((o) => `${o.categorie}/${o.naam}`), ["Push/App", "Email/FANstore", "Email/Ticketing"]);
});

test("footerNaam: de omschrijving, anders de naam", () => {
  assert.equal(footerNaam({ naam: "Ticketing", omschrijving: "PSV Kaartverkoop thuiswedstrijden" }), "PSV Kaartverkoop thuiswedstrijden");
  assert.equal(footerNaam({ naam: "FANstore", omschrijving: " " }), "FANstore");
});
