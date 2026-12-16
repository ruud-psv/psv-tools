import { test } from "node:test";
import assert from "node:assert/strict";

import { briefNaarMail } from "./brief";
import { FLASH_SALE } from "./brief.fixtures";
import { builderPunten, mailUitOpzet } from "./mail";

test("builderPunten: een knop zonder link houdt het concept niet tegen", () => {
  const u = briefNaarMail({ ...FLASH_SALE, notes: `Template: PSV Kaartverkoop\n${FLASH_SALE.notes}` }, { test: true, vandaag: "2026-12-01" });
  const mail = mailUitOpzet(u.opzet!);
  // De Mail Builder vindt de knop zonder link wel, maar de brief meldt hem al als "let op".
  assert.ok(mail.problemen.some((p) => /knop: link ontbreekt/.test(p)));
  const punten = [...u.punten, ...builderPunten(mail.problemen)];
  assert.ok(!punten.some((p) => p.soort === "nodig" && /knop/i.test(p.tekst)));
  assert.ok(punten.some((p) => p.soort === "let-op" && /Knop "SHOP NU" heeft nog geen link/.test(p.tekst)));
});

test("builderPunten: andere problemen blijven nodig, beelden een let op", () => {
  const punten = builderPunten(["Blok 1 knop: link ontbreekt", "Mailnaam ontbreekt", "Header: afbeelding ontbreekt"]);
  assert.deepEqual(
    punten.map((p) => p.soort),
    ["nodig", "let-op"]
  );
});
