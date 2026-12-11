import assert from "node:assert/strict";
import { test } from "node:test";

import { LINK_DAGEN, leesVoorbeeldToken, maakVoorbeeldToken } from "./voorbeeld-link";

const secret = "ab".repeat(32);
const nu = new Date("2026-12-08T09:00:00Z");

test("voorbeeldlink: token geeft account en mailing terug", () => {
  const token = maakVoorbeeldToken({ account: "business", mailingId: 12345 }, { nu, secret });
  assert.deepEqual(leesVoorbeeldToken(token, { nu, secret }), { ok: true, doel: { account: "business", mailingId: 12345 } });
});

test("voorbeeldlink: aangepast of met een ander geheim ondertekend token telt niet", () => {
  const token = maakVoorbeeldToken({ account: "psv", mailingId: 1 }, { nu, secret });
  const [payload, handtekening] = token.split(".");
  const ander = Buffer.from(JSON.stringify({ a: "psv", m: 2, x: 9_999_999_999 })).toString("base64url");
  assert.deepEqual(leesVoorbeeldToken(`${ander}.${handtekening}`, { nu, secret }), { ok: false, reden: "ongeldig" });
  assert.deepEqual(leesVoorbeeldToken(token, { nu, secret: "cd".repeat(32) }), { ok: false, reden: "ongeldig" });
  assert.deepEqual(leesVoorbeeldToken(payload, { nu, secret }), { ok: false, reden: "ongeldig" });
  assert.deepEqual(leesVoorbeeldToken("", { nu, secret }), { ok: false, reden: "ongeldig" });
});

test("voorbeeldlink: verloopt na de termijn", () => {
  const token = maakVoorbeeldToken({ account: "psv", mailingId: 1 }, { nu, secret });
  const vlakVoor = new Date(nu.getTime() + (LINK_DAGEN * 86_400 - 60) * 1000);
  const erna = new Date(nu.getTime() + (LINK_DAGEN * 86_400 + 60) * 1000);
  assert.equal(leesVoorbeeldToken(token, { nu: vlakVoor, secret }).ok, true);
  assert.deepEqual(leesVoorbeeldToken(token, { nu: erna, secret }), { ok: false, reden: "verlopen" });
});

test("voorbeeldlink: zonder geheim geen link", () => {
  assert.throws(() => maakVoorbeeldToken({ account: "psv", mailingId: 1 }, { nu, secret: "" }));
});
