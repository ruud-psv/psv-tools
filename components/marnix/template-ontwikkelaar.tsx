"use client";

import { useEffect, useState } from "react";
import { AlertCircle, Check, Download, ExternalLink, Loader2, Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MAILEON_ACCOUNTS, type MaileonAccountId } from "@/lib/maileon/accounts";
import { STANDAARD_MAP, mapNaam } from "@/lib/maileon/template-map";

/**
 * Template-ontwikkelaar: een template voor de nieuwe editor van Maileon maken
 * uit de laatste mails van een reeks (zoals "PSV Business - Nieuwsbrief"), en
 * dat onder Saved Templates van het juiste account zetten of als zip downloaden.
 * Server: `app/api/marnix/maileon-template-ontwikkelaar`, logica:
 * `lib/maileon/template-ontwikkelaar.ts`.
 */

/* Dezelfde grenzen als `lib/maileon/template-ontwikkelaar.ts`; die module draait alleen op de server. */
const MIN_MAILS = 2;
const MAX_MAILS = 10;
const STANDAARD_AANTAL = 6;
const API = "/api/marnix/maileon-template-ontwikkelaar";

const SELECT_KLASSEN =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50";

interface ReeksMailing {
  id: number;
  naam: string;
  verzonden: string;
}

interface Telling {
  blokken: number;
  vast: number;
  aangepast: number;
}

interface Uitkomst {
  soort: "maileon" | "zip";
  pad: string;
  account: string;
  voorbeeldUrl?: string | null;
  telling?: Telling;
  overgeslagen: { id: number; reden: string }[];
  hulpconcept?: number;
}

function datum(verzonden: string): string {
  const [dag] = verzonden.split(" ");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dag ?? "")) return verzonden || "onbekend";
  const [j, m, d] = dag.split("-").map(Number);
  return new Date(j, m - 1, d).toLocaleDateString("nl-NL", { day: "numeric", month: "short", year: "numeric" });
}

/** "TEMPLATE - PSV Business - Nieuwsbrief" uit de zoekterm. */
function naamVoorstel(zoek: string): string {
  const kaal = zoek.replace(/\s+/g, " ").trim();
  return kaal ? `TEMPLATE - ${kaal}` : "";
}

async function foutUit(res: Response): Promise<string> {
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  return data.error ?? `Er ging iets mis (${res.status}).`;
}

export function TemplateOntwikkelaar() {
  const [account, setAccount] = useState<MaileonAccountId>("psv");
  const [zoek, setZoek] = useState("");
  const [aantal, setAantal] = useState(STANDAARD_AANTAL);
  const [mailings, setMailings] = useState<ReeksMailing[] | null>(null);
  const [gekozen, setGekozen] = useState<Set<number>>(new Set());
  const [basisId, setBasisId] = useState<number | null>(null);
  const [naam, setNaam] = useState("");
  const [map, setMap] = useState(STANDAARD_MAP);
  // De mappen onder Saved Templates van het account; null zolang ze laden.
  const [mappen, setMappen] = useState<string[] | null>(null);
  const [mappenFout, setMappenFout] = useState<string | null>(null);
  const [zoeken, setZoeken] = useState(false);
  const [bezig, setBezig] = useState<"maileon" | "zip" | null>(null);
  const [fout, setFout] = useState<string | null>(null);
  const [uitkomst, setUitkomst] = useState<Uitkomst | null>(null);

  const accountNaam = MAILEON_ACCOUNTS.find((a) => a.id === account)?.naam ?? account;

  useEffect(() => {
    let weg = false;
    setMappen(null);
    setMappenFout(null);
    setMap(STANDAARD_MAP);
    fetch(`${API}?${new URLSearchParams({ account, mappen: "1" })}`)
      .then(async (res) => {
        if (!res.ok) throw new Error(await foutUit(res));
        return (await res.json()) as { mappen: string[] };
      })
      .then((data) => {
        if (!weg) setMappen(data.mappen);
      })
      .catch((err: unknown) => {
        if (weg) return;
        setMappen([STANDAARD_MAP]);
        setMappenFout(`De mappen konden niet worden geladen (${err instanceof Error ? err.message : "onbekende fout"}); Default Folder kan altijd.`);
      });
    return () => {
      weg = true;
    };
  }, [account]);

  async function zoekMails() {
    setZoeken(true);
    setFout(null);
    setUitkomst(null);
    try {
      const res = await fetch(`${API}?${new URLSearchParams({ account, zoek, aantal: String(aantal) })}`);
      if (!res.ok) throw new Error(await foutUit(res));
      const data = (await res.json()) as { mailings: ReeksMailing[] };
      setMailings(data.mailings);
      setGekozen(new Set(data.mailings.map((m) => m.id)));
      setBasisId(data.mailings[0]?.id ?? null);
      if (!naam.trim()) setNaam(naamVoorstel(zoek));
    } catch (err) {
      setMailings(null);
      setFout(err instanceof Error ? err.message : "Zoeken lukte niet.");
    } finally {
      setZoeken(false);
    }
  }

  function wissel(id: number) {
    const nieuw = new Set(gekozen);
    if (nieuw.has(id)) nieuw.delete(id);
    else nieuw.add(id);
    setGekozen(nieuw);
    // Gaat de mail voor de opbouw eruit, dan de nieuwste die nog mee is.
    if (basisId === null || !nieuw.has(basisId)) setBasisId((mailings ?? []).find((m) => nieuw.has(m.id))?.id ?? null);
  }

  // De volgorde van de lijst (nieuwste eerst).
  const ids = (mailings ?? []).filter((m) => gekozen.has(m.id)).map((m) => m.id);
  const problemen = [
    ids.length < MIN_MAILS && `Kies minstens ${MIN_MAILS} mails om naast elkaar te zetten.`,
    !basisId && "Kies de mail voor de opbouw.",
    naam.trim().length < 3 && "Geef het template een naam.",
    !map.trim() && "Kies een map onder Saved Templates.",
  ].filter((p): p is string => !!p);

  async function maak(actie: "maileon" | "zip") {
    setBezig(actie);
    setFout(null);
    setUitkomst(null);
    try {
      const res = await fetch(API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ account, mailingIds: ids, basisId, naam, map, actie }),
      });
      if (!res.ok) throw new Error(await foutUit(res));
      if (actie === "zip") {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${naam.trim()}.zip`;
        a.click();
        URL.revokeObjectURL(url);
        const lees = <T,>(kop: string, standaard: T): T => {
          try {
            return JSON.parse(res.headers.get(kop) ?? "") as T;
          } catch {
            return standaard;
          }
        };
        setUitkomst({
          soort: "zip",
          pad: `${naam.trim()}.zip`,
          account: accountNaam,
          telling: lees<Telling | undefined>("X-Template-Telling", undefined),
          overgeslagen: lees("X-Template-Overgeslagen", []),
        });
      } else {
        setUitkomst({ soort: "maileon", ...((await res.json()) as Omit<Uitkomst, "soort">) });
      }
    } catch (err) {
      setFout(err instanceof Error ? err.message : "Het template maken lukte niet.");
    } finally {
      setBezig(null);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Template maken uit eerdere mails</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <p className="text-sm text-muted-foreground">
          Zet de laatste mails van een reeks naast elkaar, zoals de maandelijkse PSV Business Update. Wat in de meeste mails
          hetzelfde is, blijft staan: logo, aanhef, kopjes, ondertekening, sponsorbalk en footer. Wat elke keer anders is, wordt
          voorbeeldtekst zoals in de andere templates: Titel hier, Lorem ipsum en CALL TO ACTION. De opbouw komt van één mail, standaard de nieuwste. Het template werkt in
          de nieuwe editor van Maileon, met blokken die je kunt verslepen.
        </p>

        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_6rem]">
          <div className="space-y-2">
            <Label htmlFor="to-account">Account</Label>
            <select
              id="to-account"
              className={SELECT_KLASSEN}
              value={account}
              onChange={(e) => {
                setAccount(e.target.value as MaileonAccountId);
                setMailings(null);
                setUitkomst(null);
              }}
            >
              {MAILEON_ACCOUNTS.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.naam}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="to-zoek">Naam van de mails bevat</Label>
            <Input id="to-zoek" value={zoek} onChange={(e) => setZoek(e.target.value)} placeholder="PSV Business - Nieuwsbrief" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="to-aantal">Aantal</Label>
            <Input
              id="to-aantal"
              type="number"
              min={MIN_MAILS}
              max={MAX_MAILS}
              value={aantal}
              onChange={(e) => setAantal(Math.min(MAX_MAILS, Math.max(MIN_MAILS, Number(e.target.value) || STANDAARD_AANTAL)))}
            />
          </div>
        </div>
        <Button type="button" variant="outline" onClick={zoekMails} disabled={zoeken || zoek.trim().length < 3}>
          {zoeken ? <Loader2 className="animate-spin" /> : <Search />}
          Mails zoeken
        </Button>

        {mailings && mailings.length === 0 && (
          <div className="alert alert--warning mb-0">
            Geen verstuurde mails in {accountNaam} met &ldquo;{zoek}&rdquo; in de naam.
          </div>
        )}

        {mailings && mailings.length > 0 && (
          <div className="space-y-2">
            <p className="text-sm">
              <span className="font-bold">{ids.length}</span> van {mailings.length} mails naast elkaar. Kies met het rondje de mail
              voor de opbouw.
            </p>
            <div className="overflow-x-auto rounded-md border border-border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-left">
                  <tr>
                    <th className="w-10 px-3 py-2 font-heading text-xs uppercase tracking-wide">Mee</th>
                    <th className="w-16 px-3 py-2 font-heading text-xs uppercase tracking-wide">Opbouw</th>
                    <th className="px-3 py-2 font-heading text-xs uppercase tracking-wide">Mail</th>
                    <th className="w-32 px-3 py-2 font-heading text-xs uppercase tracking-wide">Verstuurd</th>
                  </tr>
                </thead>
                <tbody>
                  {mailings.map((m) => (
                    <tr key={m.id} className="border-t border-border">
                      <td className="px-3 py-2">
                        <input
                          type="checkbox"
                          aria-label={`${m.naam} meenemen`}
                          checked={gekozen.has(m.id)}
                          onChange={() => wissel(m.id)}
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="radio"
                          name="to-basis"
                          aria-label={`Opbouw van ${m.naam}`}
                          checked={basisId === m.id}
                          disabled={!gekozen.has(m.id)}
                          onChange={() => setBasisId(m.id)}
                        />
                      </td>
                      <td className="px-3 py-2">
                        {m.naam}
                        <span className="ml-2 text-xs text-muted-foreground">#{m.id}</span>
                      </td>
                      <td className="px-3 py-2 text-muted-foreground">{datum(m.verzonden)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {mailings && mailings.length > 0 && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="to-map">Map onder Saved Templates</Label>
                <select id="to-map" className={SELECT_KLASSEN} value={map} onChange={(e) => setMap(e.target.value)} disabled={!mappen}>
                  {(mappen ?? [STANDAARD_MAP]).map((m) => (
                    <option key={m} value={m}>
                      {mapNaam(m)}
                    </option>
                  ))}
                </select>
                {mappenFout && <p className="text-xs text-muted-foreground">{mappenFout}</p>}
              </div>
              <div className="space-y-2">
                <Label htmlFor="to-naam">Naam van het template</Label>
                <Input id="to-naam" value={naam} onChange={(e) => setNaam(e.target.value)} placeholder="TEMPLATE - PSV Business - Business-update" />
              </div>
            </div>

            {problemen.length > 0 && (
              <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
                {problemen.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            )}

            <div className="flex flex-col gap-2 sm:flex-row">
              <Button type="button" onClick={() => maak("maileon")} disabled={!!bezig || problemen.length > 0}>
                {bezig === "maileon" ? <Loader2 className="animate-spin" /> : <Check />}
                In {accountNaam} zetten
              </Button>
              <Button type="button" variant="outline" onClick={() => maak("zip")} disabled={!!bezig || problemen.length > 0}>
                {bezig === "zip" ? <Loader2 className="animate-spin" /> : <Download />}
                Download als zip
              </Button>
            </div>
          </>
        )}

        {fout && (
          <div className="alert alert--error mb-0">
            <p className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{fout}</span>
            </p>
          </div>
        )}

        {uitkomst && (
          <div className="alert alert--success mb-0 space-y-2">
            <p>
              <span className="font-bold">{uitkomst.soort === "maileon" ? "Template staat in Maileon." : "Zip gedownload."}</span>{" "}
              {uitkomst.soort === "maileon"
                ? `In ${uitkomst.account}: Saved Templates > ${uitkomst.pad.split("/").map(mapNaam).join(" > ")}.`
                : `${uitkomst.pad}: importeer hem in de nieuwe editor van ${uitkomst.account} en sla hem daar op als template.`}
            </p>
            {uitkomst.telling && (
              <p className="text-sm">
                {uitkomst.telling.blokken} blokken: {uitkomst.telling.vast} zoals in de mails, {uitkomst.telling.aangepast} met
                voorbeeldtekst of een voorbeeldbeeld.
              </p>
            )}
            {uitkomst.overgeslagen.length > 0 && (
              <p className="text-sm">
                Niet meegenomen: {uitkomst.overgeslagen.map((o) => `mailing ${o.id} (${o.reden})`).join(", ")}.
              </p>
            )}
            {uitkomst.hulpconcept && (
              <p className="text-sm">
                Het hulpconcept (mailing {uitkomst.hulpconcept}) kon PSV Tools niet weghalen. Verwijder het in Maileon.
              </p>
            )}
            {uitkomst.voorbeeldUrl && (
              <Button type="button" size="sm" variant="outline" asChild>
                <a href={uitkomst.voorbeeldUrl} target="_blank" rel="noopener noreferrer">
                  <ExternalLink />
                  Voorbeeld bekijken
                </a>
              </Button>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
