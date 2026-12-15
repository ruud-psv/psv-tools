import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";

import { SAML } from "@node-saml/node-saml";
import { SignedXml } from "xml-crypto";

import { getSamlOptions } from "./saml-config";
import { fullNameFromProfile } from "./saml-name";

/**
 * De login met Microsoft Entra, zonder Microsoft: een nep-IdP met een eigen
 * certificaat ondertekent een response zoals Entra die stuurt (alleen de
 * assertion ondertekend). De echte instellingen uit `getSamlOptions` moeten
 * die accepteren, en elke vervalsing weigeren. Zo kan een upgrade van
 * node-saml of xml-crypto de login niet ongemerkt breken of openzetten.
 */

const DATA = new URL("./saml-testdata/", import.meta.url).pathname;
const lees = (f: string) => readFileSync(DATA + f, "utf8");
const CALLBACK = "https://tools.psv.nl/saml/acs";
const ISSUER = "https://tools.psv.nl";
const IDP = "https://sts.windows.net/test-tenant/";

process.env.SAML_ENTRY_POINT = "https://login.microsoftonline.com/test-tenant/saml2";
process.env.SAML_ISSUER = ISSUER;
process.env.SAML_CALLBACK_URL = CALLBACK;
process.env.SAML_CERT = lees("idp.crt");

const iso = (ms: number) => new Date(Date.now() + ms).toISOString();

function assertion(id: string, email: string, { verlooptOver = 300_000 } = {}) {
  return (
    `<Assertion xmlns="urn:oasis:names:tc:SAML:2.0:assertion" ID="${id}" IssueInstant="${iso(0)}" Version="2.0"><Issuer>${IDP}</Issuer>` +
    `<Subject><NameID Format="urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress">${email}</NameID>` +
    `<SubjectConfirmation Method="urn:oasis:names:tc:SAML:2.0:cm:bearer"><SubjectConfirmationData NotOnOrAfter="${iso(verlooptOver)}" Recipient="${CALLBACK}"/></SubjectConfirmation></Subject>` +
    `<Conditions NotBefore="${iso(-60_000)}" NotOnOrAfter="${iso(verlooptOver)}"><AudienceRestriction><Audience>${ISSUER}</Audience></AudienceRestriction></Conditions>` +
    `<AttributeStatement><Attribute Name="http://schemas.xmlsoap.org/ws/2005/05/identity/claims/givenname"><AttributeValue>Test</AttributeValue></Attribute>` +
    `<Attribute Name="http://schemas.xmlsoap.org/ws/2005/05/identity/claims/surname"><AttributeValue>Collega</AttributeValue></Attribute></AttributeStatement>` +
    `<AuthnStatement AuthnInstant="${iso(0)}" SessionIndex="_s1"><AuthnContext><AuthnContextClassRef>urn:oasis:names:tc:SAML:2.0:ac:classes:Password</AuthnContextClassRef></AuthnContext></AuthnStatement></Assertion>`
  );
}

function onderteken(xml: string, id: string, sleutel: "idp" | "ander") {
  const sig = new SignedXml({
    privateKey: lees(`${sleutel}.key`),
    canonicalizationAlgorithm: "http://www.w3.org/2001/10/xml-exc-c14n#",
    signatureAlgorithm: "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256",
  });
  sig.addReference({
    xpath: `//*[@ID='${id}']`,
    transforms: ["http://www.w3.org/2000/09/xmldsig#enveloped-signature", "http://www.w3.org/2001/10/xml-exc-c14n#"],
    digestAlgorithm: "http://www.w3.org/2001/04/xmlenc#sha256",
  });
  sig.computeSignature(xml, { location: { reference: `//*[@ID='${id}']/*[local-name()='Issuer']`, action: "after" } });
  return sig.getSignedXml();
}

const response = (binnen: string) =>
  Buffer.from(
    `<samlp:Response xmlns:samlp="urn:oasis:names:tc:SAML:2.0:protocol" ID="_r1" Version="2.0" IssueInstant="${iso(0)}" Destination="${CALLBACK}">` +
      `<Issuer xmlns="urn:oasis:names:tc:SAML:2.0:assertion">${IDP}</Issuer><samlp:Status><samlp:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:Success"/></samlp:Status>` +
      `${binnen}</samlp:Response>`
  ).toString("base64");

const goed = () => onderteken(assertion("_a1", "collega@psv.nl"), "_a1", "idp");

async function login(samlResponse: string) {
  const saml = new SAML(await getSamlOptions());
  const { profile } = await saml.validatePostResponseAsync({ SAMLResponse: samlResponse });
  return profile as Record<string, unknown>;
}

test("een response zoals Entra hem stuurt, logt in met e-mail en naam", async () => {
  const p = await login(response(goed()));
  assert.equal(p.nameID, "collega@psv.nl");
  assert.equal(fullNameFromProfile(p), "Test Collega");
});

test("het loginverzoek naar Microsoft", async () => {
  const saml = new SAML(await getSamlOptions());
  const url = new URL(await saml.getAuthorizeUrlAsync("", "", {}));
  assert.equal(url.origin + url.pathname, "https://login.microsoftonline.com/test-tenant/saml2");
  const xml = inflateRawSync(Buffer.from(url.searchParams.get("SAMLRequest")!, "base64")).toString();
  assert.match(xml, /AssertionConsumerServiceURL="https:\/\/tools\.psv\.nl\/saml\/acs"/);
  assert.match(xml, /<saml:Issuer[^>]*>https:\/\/tools\.psv\.nl<\/saml:Issuer>/);
  assert.match(xml, /Format="urn:oasis:names:tc:SAML:1\.1:nameid-format:emailAddress"/);
  assert.doesNotMatch(xml, /RequestedAuthnContext/);
});

const AANVALLEN: [string, () => string][] = [
  ["e-mailadres veranderd na het ondertekenen", () => response(goed().replace("collega@psv.nl", "admin@psv.nl"))],
  ["geen handtekening", () => response(assertion("_a2", "admin@psv.nl"))],
  ["ondertekend met een ander certificaat", () => response(onderteken(assertion("_a3", "admin@psv.nl"), "_a3", "ander"))],
  ["een extra assertion vóór de echte (signature wrapping)", () => response(assertion("_a4", "admin@psv.nl") + goed())],
  [
    "de echte assertion verstopt in een vervalste",
    () => response(assertion("_a5", "admin@psv.nl").replace("</Assertion>", `<Advice>${goed()}</Advice></Assertion>`)),
  ],
  ["verlopen assertion", () => response(onderteken(assertion("_a6", "collega@psv.nl", { verlooptOver: -120_000 }), "_a6", "idp"))],
];

for (const [naam, maak] of AANVALLEN) {
  test(`geweigerd: ${naam}`, async () => {
    await assert.rejects(login(maak()));
  });
}
