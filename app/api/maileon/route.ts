import { NextRequest, NextResponse } from "next/server";

import {
  accountNaam,
  accountsVoor,
  leesAccountKeuze,
  leesSoort,
  sleutelNaam,
  sleutelVoor,
  type MaileonAccountId,
} from "@/lib/maileon/accounts";
import { dmVoorAccount, maileonGet, sorteer, totalen, type AccountUitkomst } from "@/lib/maileon/dm-performance";

/**
 * De cijfers voor DM Performance, de deellink en de rapportage.
 *
 * - `from`, `to`: JJJJ-MM-DD.
 * - `account`: psv (standaard), operational, business, campaigns of totaal.
 * - `soort`: campagnes (standaard) of triggers.
 * - `vers=1`: niet uit de cache.
 *
 * Logica: `lib/maileon/dm-performance.ts`; accounts en sleutels: `lib/maileon/accounts.ts`.
 */

// Triggers vragen per mailing een paar tellingen op; dat kan even duren.
export const maxDuration = 60;

const DAG = /^\d{4}-\d{2}-\d{2}$/;

/** Kort onthouden, zodat wisselen tussen tabbladen niet steeds alles opnieuw ophaalt. */
const CACHE_MS = { campagnes: 60_000, triggers: 5 * 60_000 } as const;
const cache = new Map<string, { at: number; uitkomst: AccountUitkomst }>();

/** De sleutel van een account staat (nog) niet in Vercel. */
class NietIngesteld extends Error {}

async function voorAccount(
  id: MaileonAccountId,
  soort: "campagnes" | "triggers",
  van: string,
  tot: string,
  vers: boolean
): Promise<AccountUitkomst> {
  const sleutel = sleutelVoor(id);
  if (!sleutel) {
    console.error(`[maileon] ${sleutelNaam(id)} niet geconfigureerd.`);
    throw new NietIngesteld(`De koppeling met ${accountNaam(id)} is nog niet ingesteld.`);
  }
  const key = `${id}|${soort}|${van}|${tot}`;
  const bewaard = cache.get(key);
  if (!vers && bewaard && Date.now() - bewaard.at < CACHE_MS[soort]) return bewaard.uitkomst;

  const uitkomst = await dmVoorAccount(maileonGet(sleutel), { id, naam: accountNaam(id) }, soort, van, tot);
  cache.set(key, { at: Date.now(), uitkomst });
  return uitkomst;
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const from = params.get("from");
  const to = params.get("to");
  const keuze = leesAccountKeuze(params.get("account"));
  const soort = leesSoort(params.get("soort"));
  const vers = params.get("vers") === "1";

  if (!from || !to || !DAG.test(from) || !DAG.test(to)) {
    return NextResponse.json({ error: "Parameters 'from' en 'to' zijn vereist (YYYY-MM-DD)" }, { status: 400 });
  }
  if (!keuze) return NextResponse.json({ error: "Onbekend account." }, { status: 400 });
  if (!soort) return NextResponse.json({ error: "Onbekende soort." }, { status: 400 });

  const ids = accountsVoor(keuze);
  const uitkomsten = await Promise.all(
    ids.map(async (id) => {
      try {
        return { id, uitkomst: await voorAccount(id, soort, from, to, vers), fout: null };
      } catch (err) {
        console.error(`[maileon] ${accountNaam(id)} ophalen mislukt:`, err);
        const fout = err instanceof NietIngesteld ? err.message : `Maileon-gegevens van ${accountNaam(id)} ophalen mislukt.`;
        return { id, uitkomst: null, fout };
      }
    })
  );

  const gelukt = uitkomsten.filter((u) => u.uitkomst);
  if (gelukt.length === 0) {
    const fout = uitkomsten.length === 1 ? uitkomsten[0].fout : "Maileon data ophalen mislukt";
    return NextResponse.json({ error: fout }, { status: 502 });
  }

  const mailings = sorteer(
    gelukt.flatMap((u) => u.uitkomst!.mailings),
    soort
  );

  return NextResponse.json({
    mailings,
    totals: totalen(mailings),
    accounts: uitkomsten.map((u) => ({
      id: u.id,
      naam: accountNaam(u.id),
      ...(u.uitkomst ? { totals: totalen(u.uitkomst.mailings), overgeslagen: u.uitkomst.overgeslagen } : {}),
      ...(u.fout ? { fout: u.fout } : {}),
    })),
    fetchedAt: new Date().toISOString(),
  });
}
