import { NextRequest, NextResponse } from "next/server";

import { leesTijd } from "@/lib/enquete-moeheid/codering";
import { enqueteMaileon, enqueteSleutel } from "@/lib/enquete-moeheid/maileon";
import { foutAntwoord } from "@/lib/enquete-moeheid/server";
import type { ProefUitkomst } from "@/lib/enquete-moeheid/types";
import { xmlStructuur } from "@/lib/enquete-moeheid/xml";
import { MaileonFout } from "@/lib/maileon/rapport";
import { alleenAdmins } from "@/lib/marnix/toegang";

/**
 * API-proef: één echte aanroep per endpoint voor een bekende mailing, om de
 * werkelijke XML-structuur vast te leggen. De waarden worden vervangen door
 * hun soort (‹getal›, ‹e-mail›, …): er gaan geen contactgegevens naar de pagina.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function GET(req: NextRequest) {
  const sessie = await alleenAdmins(req);
  if ("error" in sessie) return sessie.error;
  const id = Number(req.nextUrl.searchParams.get("mailingId"));
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Geef een mailing-ID." }, { status: 400 });

  let api;
  try {
    api = enqueteMaileon(enqueteSleutel(), { maxPogingen: 3 });
  } catch (err) {
    return foutAntwoord(err, "De proef");
  }
  const m = String(id);
  const klein: [string, string][] = [["page_index", "1"], ["page_size", "2"]];
  const velden: [string, string][] = ["name", "type", "state", "scheduleTime"].map((v) => ["fields", v]);
  const sinds = String(leesTijd(new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10)));
  const proeven: { naam: string; pad: string; params: [string, string][] }[] = [
    { naam: "Mailings op status", pad: "/mailings/filter/states", params: [["states", "done"], ["states", "archived"], ...velden, ...klein] },
    { naam: "Mailings op onderwerp", pad: "/mailings/filter/subject", params: [["subject", "enquête"], ["subjectOp", "contains"], ...velden, ...klein] },
    { naam: "Onderwerp (contents)", pad: `/mailings/${m}/contents/subject`, params: [] },
    { naam: "Onderwerp (kort pad)", pad: `/mailings/${m}/subject`, params: [] },
    { naam: "Aantal ontvangers", pad: "/reports/recipients/count", params: [["mailing_id", m]] },
    { naam: "Ontvangers", pad: "/reports/recipients", params: [["mailing_id", m], ...klein] },
    { naam: "Unieke clickers (met ID)", pad: "/reports/clicks/unique", params: [["mailing_id", m], ["exclude_anonymous_clicks", "true"], ...klein] },
    { naam: "Unieke clickers, telling incl. anoniem", pad: "/reports/clicks/unique/count", params: [["mailing_id", m], ["exclude_anonymous_clicks", "false"]] },
    { naam: "Afmeldingen van de mailing", pad: "/reports/unsubscriptions", params: [["mailing_id", m], ...klein] },
    { naam: "Afmeldingen afgelopen week", pad: "/reports/unsubscriptions", params: [["from_date", sinds], ...klein] },
  ];

  const uitkomsten: ProefUitkomst[] = [];
  for (const p of proeven) {
    const params = new URLSearchParams(p.params).toString();
    try {
      const a = await api.get(p.pad, p.params);
      uitkomsten.push({ naam: p.naam, pad: p.pad, params, status: a.status, paginas: a.paginas, items: a.items, structuur: xmlStructuur(a.xml), fout: null });
    } catch (err) {
      uitkomsten.push({
        naam: p.naam,
        pad: p.pad,
        params,
        status: err instanceof MaileonFout ? err.status : null,
        paginas: null,
        items: null,
        structuur: null,
        fout: err instanceof Error ? err.message : String(err),
      });
    }
  }
  return NextResponse.json({ mailingId: id, uitkomsten, verzoeken: api.telling().verzoeken });
}
