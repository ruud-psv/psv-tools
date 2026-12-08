import { MAILEON_ACCOUNTS, sleutelVoor } from "../../maileon/accounts";
import { voorbeeldIdVoorMailing } from "../../maileon/concept-opslag";
import { maileonGet } from "../../maileon/dm-performance";
import type { NotifyStore } from "../store";
import type { NotificationSource } from "../types";
import { maileonSource, type MaileonBronState } from "./maileon";

/**
 * Alle bronnen die `/api/cron/notify` elke run nagaat. Een nieuwe bron: een
 * bestand in deze map met een `NotificationSource`, en hier toevoegen.
 * Zie `docs/meldingen.md`.
 */
export function registeredSources(opties: { store: NotifyStore; basisUrl: string; env?: Record<string, string | undefined> }): NotificationSource[] {
  const env = opties.env ?? process.env;
  const sources: NotificationSource[] = [];

  const accounts = MAILEON_ACCOUNTS.flatMap((a) => {
    const sleutel = sleutelVoor(a.id, env);
    return sleutel ? [{ id: a.id, naam: a.naam, get: maileonGet(sleutel) }] : [];
  });
  if (accounts.length) {
    sources.push(
      maileonSource({
        accounts,
        voorbeeldIdVoor: voorbeeldIdVoorMailing,
        basisUrl: opties.basisUrl,
        leesState: () => opties.store.getSourceState<MaileonBronState>("maileon"),
        bewaarState: (s) => opties.store.saveSourceState("maileon", s),
      })
    );
  }

  return sources;
}
