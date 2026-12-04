"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowRight, ChevronLeft, ChevronRight, ExternalLink, Loader2, Lock, RefreshCw, Sparkles, X } from "lucide-react";
import { Badge } from "@/components/paid-ads/shared";
import { Card, CardContent } from "@/components/ui/card";
import { DRUK_GRENZEN, drukVan, maandagVan, plusDagen, weekdag, type Druk, type KalenderTaak } from "@/lib/asana/kalender";
import type { Advies } from "@/lib/contactdruk/advies";
import type { Tone } from "@/lib/paid-ads/derive";
import { cn } from "@/lib/utils";

/* ---------- Opmaak ---------- */

const MAANDEN = ["januari", "februari", "maart", "april", "mei", "juni", "juli", "augustus", "september", "oktober", "november", "december"];
const DAGEN = ["maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag", "zondag"];
const DAGEN_KORT = ["ma", "di", "wo", "do", "vr", "za", "zo"];

const DRUK_TONE: Record<Druk, Tone> = { geen: "neutral", rustig: "good", druk: "warn", "heel-druk": "bad" };

function vandaagAmsterdam(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Amsterdam" }).format(new Date());
}

function kortDatum(dag: string): string {
  return `${Number(dag.slice(8, 10))} ${MAANDEN[Number(dag.slice(5, 7)) - 1].slice(0, 3)}`;
}

function weekTekst(maandag: string): string {
  const zondag = plusDagen(maandag, 6);
  return `${kortDatum(maandag)} – ${kortDatum(zondag)} ${zondag.slice(0, 4)}`;
}

/** ISO-weeknummer. */
function weeknummer(maandag: string): number {
  const d = new Date(`${plusDagen(maandag, 3)}T12:00:00Z`);
  const jan1 = new Date(Date.UTC(d.getUTCFullYear(), 0, 1, 12));
  return Math.floor((d.getTime() - jan1.getTime()) / 86400000 / 7) + 1;
}

function aantalMails(n: number): string {
  return `${n} ${n === 1 ? "mail" : "mails"}`;
}

/* ---------- Data ---------- */

interface Week {
  maandag: string;
  taken: KalenderTaak[];
  opgehaaldOm: string;
}

function useWeek(maandag: string) {
  const [data, setData] = useState<Week | null>(null);
  const [fout, setFout] = useState<string | null>(null);
  const [laden, setLaden] = useState(true);

  const laad = useCallback(async () => {
    setLaden(true);
    setFout(null);
    try {
      const res = await fetch(`/api/contactdruk?week=${maandag}`, { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Laden mislukt (${res.status})`);
      setData(json as Week);
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    } finally {
      setLaden(false);
    }
  }, [maandag]);

  useEffect(() => {
    void laad();
  }, [laad]);

  return { data: data?.maandag === maandag ? data : null, fout, laden, laad };
}

/* ---------- Pagina ---------- */

export function ContactdrukKalender() {
  const vandaag = vandaagAmsterdam();
  const [maandag, setMaandag] = useState(maandagVan(vandaag));
  const { data, fout, laden, laad } = useWeek(maandag);
  const [adviezen, setAdviezen] = useState<Record<string, Advies>>({});
  const [adviesLaden, setAdviesLaden] = useState(false);
  const [adviesFout, setAdviesFout] = useState<string | null>(null);
  const [voorstel, setVoorstel] = useState(false);
  const [uitgelicht, setUitgelicht] = useState<number | null>(null);
  const [open, setOpen] = useState<KalenderTaak | null>(null);

  const advies = adviezen[maandag] ?? null;
  const taken = useMemo(() => data?.taken ?? [], [data]);

  useEffect(() => {
    setVoorstel(false);
    setAdviesFout(null);
    setUitgelicht(null);
  }, [maandag]);

  async function vraagAdvies() {
    setAdviesLaden(true);
    setAdviesFout(null);
    try {
      const res = await fetch("/api/contactdruk/advies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ week: maandag }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Advies mislukt (${res.status})`);
      setAdviezen((a) => ({ ...a, [json.maandag]: json.advies as Advies }));
      setVoorstel(false);
    } catch (err) {
      setAdviesFout(err instanceof Error ? err.message : String(err));
    } finally {
      setAdviesLaden(false);
    }
  }

  const doelgroepVan = useMemo(() => new Map((advies?.mails ?? []).map((m) => [m.gid, m])), [advies]);
  const overlapVan = useMemo(() => {
    const kaart = new Map<string, number[]>();
    (advies?.overlap ?? []).forEach((o, i) => o.gids.forEach((g) => kaart.set(g, [...(kaart.get(g) ?? []), i])));
    return kaart;
  }, [advies]);
  const verschuifVan = useMemo(() => new Map((advies?.verschuivingen ?? []).map((v) => [v.gid, v])), [advies]);

  const dagen = useMemo(() => Array.from({ length: 7 }, (_, i) => plusDagen(maandag, i)), [maandag]);
  const opDag = useMemo(() => {
    const kaart = new Map<string, { taak: KalenderTaak; status: "gewoon" | "weg" | "erbij" }[]>(dagen.map((d) => [d, []]));
    for (const taak of taken) {
      const v = voorstel ? verschuifVan.get(taak.gid) : undefined;
      kaart.get(taak.dag)?.push({ taak, status: v ? "weg" : "gewoon" });
      if (v) kaart.get(v.naar)?.push({ taak, status: "erbij" });
    }
    return kaart;
  }, [dagen, taken, voorstel, verschuifVan]);
  const telling = (d: string) => (opDag.get(d) ?? []).filter((x) => x.status !== "weg").length;

  const totaal = taken.length;
  const drukste = dagen.reduce((a, b) => (telling(b) > telling(a) ? b : a), dagen[0]);

  return (
    <div className="space-y-5">
      {/* Bediening */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1">
          <button type="button" className="btn btn--ghost btn--medium px-2" onClick={() => setMaandag(plusDagen(maandag, -7))} aria-label="Vorige week">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <div className="min-w-[14rem] text-center">
            <div className="label text-muted-foreground">Week {weeknummer(maandag)}</div>
            <h2 className="text-2xl">{weekTekst(maandag)}</h2>
          </div>
          <button type="button" className="btn btn--ghost btn--medium px-2" onClick={() => setMaandag(plusDagen(maandag, 7))} aria-label="Volgende week">
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        {maandag !== maandagVan(vandaag) && (
          <button type="button" className="btn btn--outlined btn--medium" onClick={() => setMaandag(maandagVan(vandaag))}>
            Deze week
          </button>
        )}
        {data && (
          <p className="text-sm text-muted-foreground">
            {aantalMails(totaal)} deze week
            {totaal > 0 && (
              <>
                {" "}
                · drukste dag {DAGEN[weekdag(drukste)]} ({telling(drukste)})
              </>
            )}
          </p>
        )}
        <button type="button" className="btn btn--ghost btn--medium ml-auto inline-flex items-center gap-2" onClick={() => void laad()} disabled={laden}>
          {laden ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          Vernieuwen
        </button>
      </div>

      {fout && (
        <div className="alert alert--error flex items-start gap-2">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{fout}</span>
        </div>
      )}

      {/* Advies */}
      {data && (
        <AdviesBlok
          advies={advies}
          taken={taken}
          laden={adviesLaden}
          fout={adviesFout}
          voorstel={voorstel}
          setVoorstel={setVoorstel}
          uitgelicht={uitgelicht}
          setUitgelicht={setUitgelicht}
          onVraag={() => void vraagAdvies()}
        />
      )}

      {!data && laden && (
        <div className="flex items-center gap-2 text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Taken uit Asana ophalen…
        </div>
      )}

      {/* De week */}
      {data && (
        <div className="grid grid-cols-1 border-l border-t border-border sm:grid-cols-2 lg:grid-cols-7">
          {dagen.map((dag) => {
            const items = opDag.get(dag) ?? [];
            const n = telling(dag);
            const druk = drukVan(n);
            return (
              <section key={dag} className={cn("flex min-h-40 flex-col border-b border-r border-border", weekdag(dag) >= 5 && "bg-muted/40")}>
                <header className={cn("flex items-center justify-between gap-2 border-b border-border px-3 py-2", dag === vandaag && "bg-psv-red-primary text-white")}>
                  <h3 className="text-base">
                    {DAGEN_KORT[weekdag(dag)]} {kortDatum(dag)}
                  </h3>
                  {n > 0 && <Badge tone={DRUK_TONE[druk]}>{aantalMails(n)}</Badge>}
                </header>
                <ol className="flex-1 divide-y divide-border">
                  {items.map(({ taak, status }) => (
                    <Mail
                      key={`${taak.gid}-${status}`}
                      taak={taak}
                      status={status}
                      doelgroep={doelgroepVan.get(taak.gid)}
                      overlap={overlapVan.get(taak.gid) ?? []}
                      verschuiving={verschuifVan.get(taak.gid)}
                      uitgelicht={uitgelicht}
                      setUitgelicht={setUitgelicht}
                      onOpen={() => setOpen(taak)}
                    />
                  ))}
                </ol>
              </section>
            );
          })}
        </div>
      )}

      {data && (
        <p className="text-xs text-muted-foreground">
          Een dag is druk vanaf {DRUK_GRENZEN.druk} mails en heel druk vanaf {DRUK_GRENZEN.heelDruk}. Opgehaald om{" "}
          {new Date(data.opgehaaldOm).toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" })}.
        </p>
      )}

      {open && <Details taak={open} doelgroep={doelgroepVan.get(open.gid)} onSluit={() => setOpen(null)} />}
    </div>
  );
}

/* ---------- Eén mail in de week ---------- */

function Mail({
  taak,
  status,
  doelgroep,
  overlap,
  verschuiving,
  uitgelicht,
  setUitgelicht,
  onOpen,
}: {
  taak: KalenderTaak;
  status: "gewoon" | "weg" | "erbij";
  doelgroep?: Advies["mails"][number];
  overlap: number[];
  verschuiving?: Advies["verschuivingen"][number];
  uitgelicht: number | null;
  setUitgelicht: (i: number | null) => void;
  onOpen: () => void;
}) {
  const licht = uitgelicht !== null && overlap.includes(uitgelicht);
  return (
    <li
      className={cn(
        "transition-colors",
        status === "weg" && "opacity-40",
        status === "erbij" && "m-1 border border-dashed border-psv-red-primary",
        licht && "bg-warning-bg"
      )}
    >
      <button type="button" onClick={onOpen} className="block w-full px-3 py-2 text-left hover:bg-muted/60">
        <span className={cn("block break-words text-sm leading-snug", status === "weg" && "line-through")}>{taak.naam}</span>
        {(doelgroep || overlap.length > 0 || status !== "gewoon") && (
          <span className="mt-1 flex flex-wrap items-center gap-1 text-[11px] text-muted-foreground">
            {status === "weg" && verschuiving && (
              <span className="inline-flex items-center gap-0.5 font-bold text-psv-red-primary">
                <ArrowRight className="h-3 w-3" /> naar {DAGEN[weekdag(verschuiving.naar)]}
              </span>
            )}
            {status === "erbij" && verschuiving && <span className="font-bold text-psv-red-primary">verplaatst van {DAGEN[weekdag(verschuiving.van)]}</span>}
            {doelgroep && (
              <span className="inline-flex items-center gap-0.5" title={`Zekerheid: ${doelgroep.zekerheid}${doelgroep.vast ? " · dag ligt vast" : ""}`}>
                {doelgroep.vast && <Lock className="h-3 w-3" aria-label="Dag ligt vast" />}
                {doelgroep.doelgroep}
                {doelgroep.zekerheid === "laag" && " (?)"}
              </span>
            )}
            {overlap.map((i) => (
              <span
                key={i}
                onMouseEnter={() => setUitgelicht(i)}
                onMouseLeave={() => setUitgelicht(null)}
                className="rounded-sm bg-warning-bg px-1 font-bold text-warning"
              >
                overlap {i + 1}
              </span>
            ))}
          </span>
        )}
      </button>
    </li>
  );
}

/* ---------- Advies ---------- */

function AdviesBlok({
  advies,
  taken,
  laden,
  fout,
  voorstel,
  setVoorstel,
  uitgelicht,
  setUitgelicht,
  onVraag,
}: {
  advies: Advies | null;
  taken: KalenderTaak[];
  laden: boolean;
  fout: string | null;
  voorstel: boolean;
  setVoorstel: (v: boolean) => void;
  uitgelicht: number | null;
  setUitgelicht: (i: number | null) => void;
  onVraag: () => void;
}) {
  const naam = (gid: string) => taken.find((t) => t.gid === gid)?.naam ?? gid;

  return (
    <Card>
      <CardContent className="space-y-4 p-5">
        <div className="flex flex-wrap items-center gap-3">
          <Sparkles className="h-5 w-5 text-psv-red-primary" />
          <h2 className="text-xl">Advies voor deze week</h2>
          <button type="button" className="btn btn--medium inline-flex items-center gap-2" onClick={onVraag} disabled={laden || taken.length === 0}>
            {laden && <Loader2 className="h-4 w-4 animate-spin" />}
            {advies ? "Opnieuw analyseren" : "Analyseer de doelgroepen"}
          </button>
          {advies && advies.verschuivingen.length > 0 && (
            <div className="ml-auto flex border border-border">
              {[false, true].map((v) => (
                <button
                  key={String(v)}
                  type="button"
                  onClick={() => setVoorstel(v)}
                  className={cn(
                    "px-3 py-1.5 font-heading text-sm uppercase tracking-wide",
                    voorstel === v ? "bg-psv-red-primary text-white" : "text-muted-foreground hover:bg-muted"
                  )}
                >
                  {v ? "Voorstel" : "Huidige planning"}
                </button>
              ))}
            </div>
          )}
        </div>

        {!advies && !laden && !fout && (
          <p className="text-sm text-muted-foreground">
            Claude leest van elke mail de titel en de briefing, schat welke fans hem krijgen en zoekt mails die bij dezelfde fans dicht op elkaar
            vallen. Daarna krijg je een voorstel om ze beter over de week te verdelen. Er verandert niets in Asana.
          </p>
        )}
        {laden && <p className="text-sm text-muted-foreground">Claude leest de briefings van {aantalMails(taken.length)}… Dit duurt meestal een halve minuut.</p>}
        {fout && (
          <div className="alert alert--error flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{fout}</span>
          </div>
        )}

        {advies && (
          <>
            {advies.samenvatting && <p className="lead max-w-4xl text-base">{advies.samenvatting}</p>}
            <div className="grid gap-5 lg:grid-cols-2">
              <div>
                <h3 className="label mb-2 text-muted-foreground">Waarschijnlijk dezelfde fans</h3>
                {advies.overlap.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Geen overlap gevonden die ertoe doet.</p>
                ) : (
                  <ol className="space-y-2">
                    {advies.overlap.map((o, i) => (
                      <li
                        key={i}
                        onMouseEnter={() => setUitgelicht(i)}
                        onMouseLeave={() => setUitgelicht(null)}
                        className={cn("border-l-4 border-warning p-2 text-sm transition-colors", uitgelicht === i && "bg-warning-bg")}
                      >
                        <div className="mb-0.5 font-bold">
                          <span className="mr-1.5 rounded-sm bg-warning-bg px-1 text-xs text-warning">overlap {i + 1}</span>
                          {o.doelgroep}
                        </div>
                        <ul className="mb-1 list-disc pl-5 text-xs text-muted-foreground">
                          {o.gids.map((g) => (
                            <li key={g}>{naam(g)}</li>
                          ))}
                        </ul>
                        <p>{o.uitleg}</p>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
              <div>
                <h3 className="label mb-2 text-muted-foreground">Voorstel om te verschuiven</h3>
                {advies.verschuivingen.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Geen verschuivingen nodig, of de mails liggen vast.</p>
                ) : (
                  <ol className="space-y-2">
                    {advies.verschuivingen.map((v) => (
                      <li key={v.gid} className="border-l-4 border-psv-red-primary p-2 text-sm">
                        <div className="font-bold">{naam(v.gid)}</div>
                        <div className="my-0.5 inline-flex items-center gap-1 text-xs">
                          {DAGEN[weekdag(v.van)]} {kortDatum(v.van)} <ArrowRight className="h-3 w-3" /> {DAGEN[weekdag(v.naar)]} {kortDatum(v.naar)}
                        </div>
                        <p>{v.reden}</p>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Een schatting op basis van de briefings, geen telling van echte ontvangers. Een slotje betekent dat de dag vastligt; (?) dat de
              doelgroep uit de titel is afgeleid.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}

/* ---------- Details ---------- */

function Details({ taak, doelgroep, onSluit }: { taak: KalenderTaak; doelgroep?: Advies["mails"][number]; onSluit: () => void }) {
  useEffect(() => {
    const opEsc = (e: KeyboardEvent) => e.key === "Escape" && onSluit();
    window.addEventListener("keydown", opEsc);
    return () => window.removeEventListener("keydown", opEsc);
  }, [onSluit]);

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-psv-neutralDark/60 p-4" onClick={onSluit}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={taak.naam}
        className="max-h-[85vh] w-full max-w-2xl overflow-y-auto border-t-4 border-t-psv-red-primary bg-card p-5 shadow-psv-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-2 flex items-start gap-3">
          <h3 className="flex-1 break-words font-sans text-lg font-bold normal-case">{taak.naam}</h3>
          <button type="button" onClick={onSluit} aria-label="Sluiten" className="text-muted-foreground hover:text-foreground">
            <X className="h-5 w-5" />
          </button>
        </div>
        <p className="mb-4 text-sm text-muted-foreground">
          {DAGEN[weekdag(taak.dag)]} {kortDatum(taak.dag)}
          {taak.tijd && `, ${taak.tijd}`}
          {doelgroep && ` · ${doelgroep.doelgroep}${doelgroep.vast ? " · dag ligt vast" : ""}`}
        </p>
        <p className="mb-4 whitespace-pre-line text-sm">{taak.notes || "Geen beschrijving."}</p>
        {taak.url && (
          <a href={taak.url} target="_blank" rel="noopener noreferrer" className="btn btn--medium inline-flex items-center gap-2">
            Open in Asana <ExternalLink className="h-4 w-4" />
          </a>
        )}
      </div>
    </div>
  );
}
