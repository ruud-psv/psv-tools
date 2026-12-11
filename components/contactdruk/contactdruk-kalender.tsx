"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowRight, ChevronLeft, ChevronRight, ExternalLink, Loader2, Lock, RefreshCw, Settings, Sparkles, X } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { maandagVan, plusDagen, weekdag, type KalenderTaak } from "@/lib/asana/kalender";
import type { Advies, MailAnalyse } from "@/lib/contactdruk/advies";
import { FAN_GRENZEN, fanDruk, perFanPerDag, zwaarstePerDag, type FanDruk } from "@/lib/contactdruk/per-fan";
import type { Doelgroep } from "@/lib/contactdruk/instellingen";
import { ContactdrukInstellingenPaneel } from "./contactdruk-instellingen";
import type { Wedstrijd } from "@/lib/contactdruk/wedstrijden";
import { cn } from "@/lib/utils";
import { track } from "@/lib/gebruik/client";

/* ---------- Opmaak ---------- */

const MAANDEN = ["januari", "februari", "maart", "april", "mei", "juni", "juli", "augustus", "september", "oktober", "november", "december"];
const DAGEN = ["maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag", "zondag"];
const DAGEN_KORT = ["ma", "di", "wo", "do", "vr", "za", "zo"];

/** Kleur van een cel in "mails per fan per dag", uit de PSV-statuskleuren. */
const CEL: Record<FanDruk, string> = {
  geen: "text-muted-foreground/50",
  prima: "bg-success-bg text-success",
  veel: "bg-warning-bg text-warning",
  "te-veel": "bg-error text-white",
};

const TEAM_KLEUR: Record<Wedstrijd["team"], string> = {
  "PSV 1": "bg-psv-red-primary text-white",
  "Jong PSV": "bg-psv-neutralDark text-white",
  "PSV Vrouwen": "bg-psv-gold text-white",
};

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

/** "PSV - Telstar" voor PSV 1; bij Jong PSV en de Vrouwen staat de ploeg al in de naam. */
function wedstrijdKort(w: Wedstrijd): string {
  return w.naam.replace(/\s*[-–]\s*/, " - ");
}

/* ---------- Data ---------- */

interface Week {
  maandag: string;
  taken: KalenderTaak[];
  wedstrijden: Wedstrijd[];
  doelgroepen: Doelgroep[];
  opgehaaldOm: string;
}

interface AdviesAntwoord {
  maandag: string;
  advies: Advies;
  gemaaktOp: string;
}

async function vraag<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: "no-store", ...init });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `Mislukt (${res.status})`);
  return json as T;
}

/* ---------- Pagina ---------- */

export function ContactdrukKalender({ isAdmin = false }: { isAdmin?: boolean }) {
  const vandaag = vandaagAmsterdam();
  const [maandag, setMaandag] = useState(maandagVan(vandaag));
  const [week, setWeek] = useState<Week | null>(null);
  const [fout, setFout] = useState<string | null>(null);
  const [laden, setLaden] = useState(true);
  const [adviezen, setAdviezen] = useState<Record<string, AdviesAntwoord>>({});
  const [adviesLaden, setAdviesLaden] = useState(false);
  const [adviesFout, setAdviesFout] = useState<string | null>(null);
  const [voorstel, setVoorstel] = useState(false);
  const [cel, setCel] = useState<{ groep: string; dag: string } | null>(null);
  const [open, setOpen] = useState<KalenderTaak | null>(null);
  const [instellingen, setInstellingen] = useState(false);

  const haalAdvies = useCallback(async (m: string, opnieuw = false) => {
    setAdviesLaden(true);
    setAdviesFout(null);
    try {
      const json = await vraag<AdviesAntwoord>("/api/contactdruk/advies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ week: m, opnieuw }),
      });
      setAdviezen((a) => ({ ...a, [json.maandag]: json }));
    } catch (err) {
      setAdviesFout(err instanceof Error ? err.message : String(err));
    } finally {
      setAdviesLaden(false);
    }
  }, []);

  const laad = useCallback(async () => {
    setLaden(true);
    setFout(null);
    try {
      const json = await vraag<Week>(`/api/contactdruk?week=${maandag}`);
      setWeek(json);
      // Het advies meteen erbij: een bewaard advies komt direct terug, anders leest Claude de week.
      if (json.taken.length) void haalAdvies(maandag);
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    } finally {
      setLaden(false);
    }
  }, [maandag, haalAdvies]);

  useEffect(() => {
    setVoorstel(false);
    setCel(null);
    setAdviesFout(null);
    void laad();
  }, [laad]);

  const data = week?.maandag === maandag ? week : null;
  const taken = useMemo(() => data?.taken ?? [], [data]);
  const doelgroepen = useMemo(() => data?.doelgroepen ?? [], [data]);
  const advies = adviezen[maandag]?.advies ?? null;
  const dagen = useMemo(() => Array.from({ length: 7 }, (_, i) => plusDagen(maandag, i)), [maandag]);

  const analyseVan = useMemo(() => new Map((advies?.mails ?? []).map((m) => [m.gid, m])), [advies]);
  const verschuifVan = useMemo(() => new Map((advies?.verschuivingen ?? []).map((v) => [v.gid, v])), [advies]);
  const matrix = useMemo(
    () => (advies ? perFanPerDag(taken, advies, doelgroepen, dagen, voorstel) : null),
    [advies, taken, doelgroepen, dagen, voorstel]
  );
  const zwaarste = useMemo(() => (matrix ? zwaarstePerDag(matrix, dagen) : null), [matrix, dagen]);
  const opGid = useMemo(() => new Map(taken.map((t) => [t.gid, t])), [taken]);
  const wedstrijdenOp = (dag: string) => (data?.wedstrijden ?? []).filter((w) => w.dag === dag);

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
        {advies && advies.verschuivingen.length > 0 && (
          <div className="flex border border-border">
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
                {v ? "Met voorstel" : "Huidige planning"}
              </button>
            ))}
          </div>
        )}
        <button type="button" className="btn btn--ghost btn--medium ml-auto inline-flex items-center gap-2" onClick={() => void laad()} disabled={laden}>
          {laden ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          Vernieuwen
        </button>
        {isAdmin && (
          <button
            type="button"
            className="btn btn--ghost btn--medium inline-flex items-center gap-2"
            onClick={() => setInstellingen((v) => !v)}
            aria-expanded={instellingen}
          >
            <Settings className="h-4 w-4" />
            Instellingen
          </button>
        )}
      </div>

      {isAdmin && instellingen && (
        <ContactdrukInstellingenPaneel onSluit={() => setInstellingen(false)} onOpgeslagen={() => void laad()} />
      )}

      {fout && (
        <div className="alert alert--error flex items-start gap-2">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{fout}</span>
        </div>
      )}
      {!data && laden && (
        <div className="flex items-center gap-2 text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Taken uit Asana ophalen…
        </div>
      )}

      {data && (
        <>
          {/* 1. Mails per fan per dag */}
          <Card>
            <CardContent className="p-0">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-5 pb-3 pt-5">
                <h2 className="text-xl">Mails per fan per dag</h2>
                <p className="text-sm text-muted-foreground">
                  Hoeveel mails één fan uit elke doelgroep op een dag krijgt. 1 is prima, {FAN_GRENZEN.veel} is veel, {FAN_GRENZEN.teVeel} of meer is
                  te veel. Klik op een getal voor de mails.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] table-fixed border-collapse text-sm">
                  <thead>
                    <tr className="border-y border-border bg-muted">
                      <th className="w-48 px-3 py-2 text-left" />
                      {dagen.map((dag) => (
                        <th key={dag} className={cn("px-2 py-2 text-left", dag === vandaag && "text-psv-red-primary")}>
                          <span className="font-heading text-sm uppercase">
                            {DAGEN_KORT[weekdag(dag)]} {kortDatum(dag)}
                          </span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b border-border align-top">
                      <th className="label px-3 py-2 text-left text-muted-foreground">Wedstrijden</th>
                      {dagen.map((dag) => (
                        <td key={dag} className="px-2 py-2">
                          <div className="flex flex-col gap-1">
                            {wedstrijdenOp(dag).map((w) => (
                              <span key={w.naam} className={cn("rounded-sm px-1.5 py-0.5 text-[11px] leading-tight", TEAM_KLEUR[w.team])} title={`${w.team}, ${w.thuis ? "thuis" : "uit"}`}>
                                {w.tijd && <b className="mr-1 tabular-nums">{w.tijd}</b>}
                                {wedstrijdKort(w)}
                              </span>
                            ))}
                          </div>
                        </td>
                      ))}
                    </tr>
                    {!matrix && (
                      <tr>
                        <td colSpan={8} className="px-3 py-6 text-center text-sm text-muted-foreground">
                          {adviesLaden ? (
                            <span className="inline-flex items-center gap-2">
                              <Loader2 className="h-4 w-4 animate-spin" /> Claude leest de briefings van {taken.length} taken en bepaalt per mail de
                              doelgroep… Dit duurt meestal een halve minuut.
                            </span>
                          ) : adviesFout ? (
                            <span className="text-error">{adviesFout}</span>
                          ) : taken.length === 0 ? (
                            "Geen taken deze week."
                          ) : null}
                        </td>
                      </tr>
                    )}
                    {matrix &&
                      doelgroepen.map((g) => (
                        <tr key={g.naam} className="border-b border-border">
                          <th className="px-3 py-1.5 text-left font-normal" title={g.uitleg}>
                            {g.naam}
                          </th>
                          {dagen.map((dag) => {
                            const n = matrix.get(g.naam)?.get(dag)?.length ?? 0;
                            const gekozen = cel?.groep === g.naam && cel.dag === dag;
                            return (
                              <td key={dag} className="px-1 py-1">
                                <button
                                  type="button"
                                  disabled={n === 0}
                                  onClick={() => setCel(gekozen ? null : { groep: g.naam, dag })}
                                  className={cn(
                                    "h-9 w-full rounded-sm font-heading text-lg tabular-nums",
                                    CEL[fanDruk(n)],
                                    gekozen && "ring-2 ring-psv-neutralDark ring-offset-1"
                                  )}
                                >
                                  {n || "·"}
                                </button>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    {matrix && zwaarste && (
                      <tr className="bg-muted/50">
                        <th className="label px-3 py-2 text-left">Zwaarst belaste fan</th>
                        {dagen.map((dag) => {
                          const z = zwaarste.get(dag)!;
                          return (
                            <td key={dag} className="px-2 py-2" title={z.doelgroepen.join(", ")}>
                              <span className="font-heading text-lg tabular-nums">{z.aantal}</span>
                              {z.aantal > 0 && <span className="ml-1 text-[11px] text-muted-foreground">{z.doelgroepen.length === 1 ? z.doelgroepen[0] : `${z.doelgroepen.length} groepen`}</span>}
                            </td>
                          );
                        })}
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {cel && matrix && (
                <div className="border-t border-border bg-muted/30 px-5 py-3">
                  <div className="mb-2 flex items-center gap-2">
                    <h3 className="text-base">
                      {cel.groep} · {DAGEN[weekdag(cel.dag)]} {kortDatum(cel.dag)}
                    </h3>
                    <button type="button" onClick={() => setCel(null)} aria-label="Sluiten" className="ml-auto text-muted-foreground">
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <ol className="space-y-1 text-sm">
                    {(matrix.get(cel.groep)?.get(cel.dag) ?? []).map((gid) => {
                      const t = opGid.get(gid);
                      const a = analyseVan.get(gid);
                      if (!t) return null;
                      return (
                        <li key={gid}>
                          <button type="button" onClick={() => { setOpen(t); track("taak_geopend"); }} className="text-left hover:underline">
                            {t.naam}
                          </button>
                          {a?.vast && (
                            <span className="ml-2 inline-flex items-center gap-0.5 text-xs text-muted-foreground">
                              <Lock className="h-3 w-3" /> {a.toelichting || "dag ligt vast"}
                            </span>
                          )}
                          {voorstel && verschuifVan.get(gid) && <span className="ml-2 text-xs font-bold text-psv-red-primary">verplaatst</span>}
                        </li>
                      );
                    })}
                  </ol>
                </div>
              )}
              {matrix && (
                <p className="px-5 py-3 text-xs text-muted-foreground">
                  Een schatting van Claude op basis van de briefings, geen telling van echte ontvangers. Een fan kan in meer doelgroepen zitten.
                  Alleen direct contact telt: mails, pushberichten en pop-ups.
                </p>
              )}
            </CardContent>
          </Card>

          {/* 2. Advies */}
          {(advies || adviesLaden) && (
            <AdviesBlok
              advies={advies}
              gemaaktOp={adviezen[maandag]?.gemaaktOp}
              laden={adviesLaden}
              naam={(gid) => opGid.get(gid)?.naam ?? gid}
              onOpnieuw={() => void haalAdvies(maandag, true)}
            />
          )}

          {/* 3. Alle taken per dag */}
          <div>
            <h2 className="mb-2 text-xl">Alle taken per dag</h2>
            <div className="grid grid-cols-1 border-l border-t border-border sm:grid-cols-2 lg:grid-cols-7">
              {dagen.map((dag) => {
                const items = taken
                  .filter((t) => t.dag === dag || (voorstel && verschuifVan.get(t.gid)?.naar === dag))
                  .map((t) => ({ taak: t, analyse: analyseVan.get(t.gid), status: !voorstel || !verschuifVan.has(t.gid) ? "gewoon" : t.dag === dag ? "weg" : "erbij" }) as const)
                  .sort((a, b) => Number(a.analyse?.direct === false) - Number(b.analyse?.direct === false));
                const direct = items.filter((x) => x.status !== "weg" && x.analyse?.direct !== false).length;
                return (
                  <section key={dag} className={cn("flex min-h-32 flex-col border-b border-r border-border", weekdag(dag) >= 5 && "bg-muted/40")}>
                    <header className={cn("flex items-center justify-between gap-2 border-b border-border px-3 py-2", dag === vandaag && "bg-psv-red-primary text-white")}>
                      <h3 className="text-base">
                        {DAGEN_KORT[weekdag(dag)]} {kortDatum(dag)}
                      </h3>
                      {direct > 0 && <span className="text-xs tabular-nums">{aantalMails(direct)}</span>}
                    </header>
                    {wedstrijdenOp(dag).length > 0 && (
                      <div className="flex flex-col gap-1 border-b border-border px-2 py-1.5">
                        {wedstrijdenOp(dag).map((w) => (
                          <span key={w.naam} className={cn("rounded-sm px-1.5 py-0.5 text-[11px] leading-tight", TEAM_KLEUR[w.team])}>
                            {w.tijd && <b className="mr-1 tabular-nums">{w.tijd}</b>}
                            {wedstrijdKort(w)}
                          </span>
                        ))}
                      </div>
                    )}
                    <ol className="flex-1 divide-y divide-border">
                      {items.map(({ taak, analyse, status }) => (
                        <TaakRegel
                          key={`${taak.gid}-${status}`}
                          taak={taak}
                          analyse={analyse}
                          status={status}
                          naar={verschuifVan.get(taak.gid)?.naar}
                          onOpen={() => { setOpen(taak); track("taak_geopend"); }}
                        />
                      ))}
                    </ol>
                  </section>
                );
              })}
            </div>
          </div>
        </>
      )}

      {open && <Details taak={open} analyse={analyseVan.get(open.gid)} onSluit={() => setOpen(null)} />}
    </div>
  );
}

/* ---------- Eén taak in de week ---------- */

function TaakRegel({
  taak,
  analyse,
  status,
  naar,
  onOpen,
}: {
  taak: KalenderTaak;
  analyse?: MailAnalyse;
  status: "gewoon" | "weg" | "erbij";
  naar?: string;
  onOpen: () => void;
}) {
  const geenContact = analyse?.direct === false;
  return (
    <li className={cn(status === "weg" && "opacity-40", status === "erbij" && "m-1 border border-dashed border-psv-red-primary", geenContact && "opacity-50")}>
      <button type="button" onClick={onOpen} className="block w-full px-3 py-2 text-left hover:bg-muted/60">
        <span className={cn("block break-words text-sm leading-snug", status === "weg" && "line-through")}>{taak.naam}</span>
        {(analyse || status !== "gewoon") && (
          <span className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-muted-foreground">
            {status === "weg" && naar && (
              <span className="inline-flex items-center gap-0.5 font-bold text-psv-red-primary">
                <ArrowRight className="h-3 w-3" /> naar {DAGEN[weekdag(naar)]}
              </span>
            )}
            {status === "erbij" && <span className="font-bold text-psv-red-primary">verplaatst van {DAGEN[weekdag(taak.dag)]}</span>}
            {geenContact && <span>geen direct contact</span>}
            {analyse?.direct && analyse.vast && <Lock className="h-3 w-3" aria-label="Dag ligt vast" />}
            {analyse?.direct && (analyse.doelgroepen.length ? analyse.doelgroepen.join(", ") : "kleine groep")}
            {analyse?.direct && analyse.zekerheid === "laag" && " (?)"}
          </span>
        )}
      </button>
    </li>
  );
}

/* ---------- Advies ---------- */

function AdviesBlok({
  advies,
  gemaaktOp,
  laden,
  naam,
  onOpnieuw,
}: {
  advies: Advies | null;
  gemaaktOp?: string;
  laden: boolean;
  naam: (gid: string) => string;
  onOpnieuw: () => void;
}) {
  return (
    <Card>
      <CardContent className="space-y-4 p-5">
        <div className="flex flex-wrap items-center gap-3">
          <Sparkles className="h-5 w-5 text-psv-red-primary" />
          <h2 className="text-xl">Advies</h2>
          {gemaaktOp && (
            <span className="text-xs text-muted-foreground">
              gemaakt {new Date(gemaaktOp).toLocaleString("nl-NL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
            </span>
          )}
          <button type="button" className="btn btn--ghost btn--medium ml-auto inline-flex items-center gap-2" onClick={onOpnieuw} disabled={laden}>
            {laden ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            Opnieuw analyseren
          </button>
        </div>
        {advies && (
          <>
            {advies.samenvatting && <p className="lead max-w-4xl text-base">{advies.samenvatting}</p>}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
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
              <div>
                <h3 className="label mb-2 text-muted-foreground">Waarschijnlijk dezelfde fans</h3>
                {advies.overlap.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Geen overlap gevonden die ertoe doet.</p>
                ) : (
                  <ol className="space-y-2">
                    {advies.overlap.map((o, i) => (
                      <li key={i} className="border-l-4 border-warning p-2 text-sm">
                        <div className="mb-0.5 font-bold">{o.doelgroep}</div>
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
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

/* ---------- Details ---------- */

function Details({ taak, analyse, onSluit }: { taak: KalenderTaak; analyse?: MailAnalyse; onSluit: () => void }) {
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
        <p className="mb-1 text-sm text-muted-foreground">
          {DAGEN[weekdag(taak.dag)]} {kortDatum(taak.dag)}
          {taak.tijd && `, ${taak.tijd}`}
        </p>
        {analyse && (
          <p className="mb-4 text-sm">
            {analyse.direct ? (analyse.doelgroepen.length ? analyse.doelgroepen.join(", ") : "Kleine groep") : "Geen direct contact"}
            {analyse.direct && analyse.vast && " · dag ligt vast"}
            {analyse.toelichting && <span className="text-muted-foreground"> · {analyse.toelichting}</span>}
          </p>
        )}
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
