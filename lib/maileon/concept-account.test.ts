import { test } from "node:test";
import assert from "node:assert/strict";

import { accountConfig, conceptAccount } from "./concept-account";
import { MaileonConfigError } from "./rapport";

test("account: PSV Business komt in PSV Operational, de rest in PSV", () => {
  assert.equal(conceptAccount("business"), "operational");
  assert.equal(conceptAccount("kaartverkoop"), "psv");
  assert.equal(conceptAccount("partnerships"), "psv");
  assert.equal(conceptAccount("prematch"), "psv");
  // Een mail zonder template (uit de Mail Builder zelf): PSV, zoals altijd.
  assert.equal(conceptAccount(undefined), "psv");
});

test("account: de sleutel van het account, of een fout met de naam van de sleutel", () => {
  const env = { MAILEON_API_KEY: " psv-sleutel ", MAILEON_API_KEY_OPERATIONAL: "operational-sleutel" };
  assert.deepEqual(accountConfig("psv", env), { apiKey: "psv-sleutel" });
  assert.deepEqual(accountConfig("operational", env), { apiKey: "operational-sleutel" });
  assert.throws(
    () => accountConfig("operational", { MAILEON_API_KEY: "psv-sleutel" }),
    (err: unknown) => err instanceof MaileonConfigError && /MAILEON_API_KEY_OPERATIONAL/.test(err.message) && /PSV Operational/.test(err.message)
  );
});
