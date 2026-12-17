import type { Template } from "@/lib/mail-builder/html";

import { accountNaam, sleutelNaam, sleutelVoor, type MaileonAccountId } from "./accounts";
import { MaileonConfigError } from "./rapport";

/**
 * In welk Maileon-account een concept uit Asana komt. Standaard het
 * PSV-account; mails op het template PSV Business gaan naar PSV Operational,
 * waar de lijsten van de Business-leden staan en ook de Business-nieuwsbrief
 * vandaan gaat.
 *
 * Het template zelf leest PSV Tools altijd uit het PSV-account (map
 * "Templates - Mail Builder", dezelfde als de Mail Briefer); alleen de
 * mailing komt in het account van hieronder.
 */
const PER_TEMPLATE: Partial<Record<Template, MaileonAccountId>> = {
  business: "operational",
};

/** Het account waar het concept voor dit template in komt. */
export function conceptAccount(template: Template | undefined): MaileonAccountId {
  return (template && PER_TEMPLATE[template]) || "psv";
}

/** De sleutel van het account; zonder sleutel in Vercel een `MaileonConfigError` met de naam erin. */
export function accountConfig(account: MaileonAccountId, env: Record<string, string | undefined> = process.env): { apiKey: string } {
  const apiKey = sleutelVoor(account, env);
  if (!apiKey) throw new MaileonConfigError(`Maileon-configuratie ontbreekt: ${sleutelNaam(account)} (account ${accountNaam(account)}).`);
  return { apiKey };
}
