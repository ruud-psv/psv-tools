import { metLimiet } from "../maileon/dm-performance";
import { decodeerMailing, deltaDecodeer, type RuweMailing } from "./codering";
import type { JobStaat, MailingsBestand } from "./ophalen";
import { PADEN, type Opslag } from "./opslag";
import type { AnalyseInvoer, MailingData } from "./types";

/** Opgeslagen afmeldingen en tracking-lijst: contact-ID's oplopend, als delta. */
export interface OpgeslagenIds {
  v: 1;
  ids: number[];
}

export interface TrackingBestand extends OpgeslagenIds {
  aantal: number;
  geuploadOp: string;
  bestandsnaam: string;
  overgeslagen: number;
}

/**
 * Leest de ruwe data van de aangevinkte, opgehaalde mailings uit de opslag en
 * zet die klaar voor `analyseer`. Blijft op de server.
 */
export async function laadAnalyseInvoer(opslag: Opslag, bestand: MailingsBestand, staat: JobStaat): Promise<AnalyseInvoer> {
  const gekozen = bestand.mailings.filter((m) => m.include);
  const opgehaald = gekozen.filter((m) => staat.klaar[String(m.mailingId)]);
  const data = (
    await metLimiet(opgehaald, 6, async (m): Promise<MailingData | null> => {
      const ruw = await opslag.leesGz<RuweMailing>(PADEN.mailing(m.mailingId));
      return ruw ? decodeerMailing(ruw) : null;
    })
  ).filter((d): d is MailingData => d !== null);
  const metIds = new Set(data.map((d) => d.mailingId));

  const afmeldingen = await opslag.leesGz<OpgeslagenIds>(PADEN.afmeldingenTotaal);
  const tracking = await opslag.leesGz<TrackingBestand>(PADEN.tracking);

  return {
    mailings: gekozen.map(({ mailingId, scheduleTime, name, subject }) => ({ mailingId, scheduleTime, name, subject })),
    data,
    metas: gekozen.filter((m) => metIds.has(m.mailingId)).map((m) => staat.klaar[String(m.mailingId)]),
    unsubsAll: afmeldingen ? deltaDecodeer(afmeldingen.ids) : [],
    tracking: tracking ? new Set(deltaDecodeer(tracking.ids)) : null,
  };
}
