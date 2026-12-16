import { MAILEON_ACCOUNTS, sleutelVoor } from "../../maileon/accounts";
import { maileonGet } from "../../maileon/dm-performance";
import { maakVoorbeeldToken } from "../../maileon/voorbeeld-link";
import type { NotifyStore } from "../store";
import type { NotificationSource } from "../types";
import { leesLaatsteAnalyse } from "../../yves/opslag";
import { blobArchitectuurStore } from "../../beheer/architectuur/store";
import { architectuurSource } from "./architectuur";
import { maileonSource, type MaileonBronState } from "./maileon";
import { paidAdsSource } from "./paid-ads";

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
        voorbeeldUrl: (account, mailingId) => {
          try {
            return `${opties.basisUrl}/share/maileon/${maakVoorbeeldToken({ account, mailingId }, { secret: env.SESSION_SECRET })}`;
          } catch (err) {
            // Zonder SESSION_SECRET mist alleen de knop.
            console.warn("[notify/maileon] geen voorbeeldlink:", err instanceof Error ? err.message : err);
            return null;
          }
        },
        leesState: () => opties.store.getSourceState<MaileonBronState>("maileon"),
        bewaarState: (s) => opties.store.saveSourceState("maileon", s),
      })
    );
  }

  // De analyse van elke ochtend op /yves/paid-ads; alleen als de assistent daar is ingesteld.
  if (env.META_MCP_TOKEN?.trim()) {
    sources.push(paidAdsSource({ leesAnalyse: leesLaatsteAnalyse, basisUrl: opties.basisUrl }));
  }

  // Een koppeling die bij de nachtelijke controle van Beheer > Architectuur faalde,
  // of een ernstig lek in een npm-pakket dat live draait.
  if (env.BLOB_READ_WRITE_TOKEN?.trim()) {
    const store = blobArchitectuurStore();
    sources.push(
      architectuurSource({
        leesControle: () => store.leesControle(),
        leesPakketten: () => store.leesPakketten(),
        basisUrl: opties.basisUrl,
      })
    );
  }

  return sources;
}
