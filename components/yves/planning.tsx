"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Ban, ChevronDown, Clock, ExternalLink, Loader2, Play, RefreshCw, Wallet, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  actieVan,
  amsterdamTijdstip,
  momentTekst,
  tijdKort,
  tijdstip,
  type GeplandeUitzet,
  type PlanActie,
  type PlanningAdvertentie,
  type PlanningSet,
} from "@/lib/yves/planning";
import { euroUitCenten, soortNaam, soortVan, type TijdelijkBudget } from "@/lib/yves/tijdelijk-budget";
import { adsManagerLink } from "@/lib/yves/werklijst";
import { cn } from "@/lib/utils";

import { BudgetFormulier, BudgetRegel, budgetKort, type BudgetStand } from "./tijdelijk-budget";

type Stand =
  | { status: "laden" }
  | { status: "fout"; fout: string }
  | { status: "klaar"; sets: PlanningSet[]; gepland: GeplandeUitzet[]; mislukt: GeplandeUitzet[]; budgetten: BudgetStand };

const GEEN_BUDGETTEN: BudgetStand = { lopend: [], mislukt: [] };

const BUDGET_NIET: Record<PlanningSet["budgetSoort"], string> = {
  dag: "",
  looptijd: "",
  campagne: "Het budget staat op de campagne: een tijdelijk budget kan alleen met een budget op de advertentieset.",
};

/** Zoveel advertenties noemt het bevestigingsvenster bij naam. */
const MAX_IN_VENSTER = 12;

/**
 * De planning: advertenties op een vast moment uitzetten (vink ze aan, kies
 * datum en tijd), en per advertentieset het budget tijdelijk aanpassen. PSV
 * Tools voert het op het moment zelf uit. Weer aanzetten doet het Paid Team
 * zelf in Ads Manager.
 */
export function Planning() {
  const [stand, setStand] = useState<Stand>({ status: "laden" });
  const [laadt, setLaadt] = useState(false);
  const [gekozen, setGekozen] = useState<Set<string>>(new Set());
  const [datum, setDatum] = useState("");
  const [tijd, setTijd] = useState("18:00");
  const [bezig, setBezig] = useState(false);
  const [bericht, setBericht] = useState<{ goed: boolean; tekst: string } | null>(null);
  const [budgetOpen, setBudgetOpen] = useState<string | null>(null);
  /** Gekozen actie; `null` = vanzelf: live zetten als alles wat gekozen is uit staat. */
  const [actieKeuze, setActieKeuze] = useState<PlanActie | null>(null);
  /** Advertentiesets waarvan de advertenties die uit staan zichtbaar zijn. */
  const [uitOpen, setUitOpen] = useState<Set<string>>(new Set());
  /** Is de lijst met advertentiesets die niet live staan uitgeklapt? */
  const [nietLiveOpen, setNietLiveOpen] = useState(false);

  const haalOp = useCallback(async () => {
    setLaadt(true);
    try {
      const res = await fetch("/api/yves/paid-ads/planning", { cache: "no-store" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "De advertenties konden niet worden opgehaald.");
      setStand({
        status: "klaar",
        sets: body.sets ?? [],
        gepland: body.gepland ?? [],
        mislukt: body.mislukt ?? [],
        budgetten: body.budgetten ?? GEEN_BUDGETTEN,
      });
    } catch (err) {
      setStand({ status: "fout", fout: err instanceof Error ? err.message : "De advertenties konden niet worden opgehaald." });
    } finally {
      setLaadt(false);
    }
  }, []);

  useEffect(() => {
    haalOp();
  }, [haalOp]);

  const nu = new Date();
  const sets = stand.status === "klaar" ? stand.sets : [];
  const gepland = stand.status === "klaar" ? stand.gepland : [];
  const mislukt = stand.status === "klaar" ? stand.mislukt : [];
  const budgetten = stand.status === "klaar" ? stand.budgetten : GEEN_BUDGETTEN;
  const geplandPer = useMemo(() => {
    const m = new Map<string, GeplandeUitzet[]>();
    for (const g of gepland) m.set(g.advertentieId, [...(m.get(g.advertentieId) ?? []), g]);
    return m;
  }, [gepland]);
  const budgetPer = useMemo(() => {
    const m = new Map<string, TijdelijkBudget[]>();
    for (const b of budgetten.lopend) m.set(b.advertentiesetId, [...(m.get(b.advertentiesetId) ?? []), b]);
    return m;
  }, [budgetten]);

  // Live: minstens één advertentie staat aan. De rest staat ingeklapt.
  const liveSets = sets.filter((s) => s.advertenties.some((a) => a.aan));
  const nietLive = sets.filter((s) => !s.advertenties.some((a) => a.aan));
  const alleAds = useMemo(() => new Map(sets.flatMap((s) => s.advertenties.map((a) => [a.id, a] as const))), [sets]);
  const keuze = [...gekozen].map((id) => alleAds.get(id)).filter((a): a is PlanningAdvertentie => Boolean(a));
  const op = datum ? amsterdamTijdstip(datum, tijd) : null;
  const actie: PlanActie = actieKeuze ?? (keuze.length > 0 && keuze.every((a) => !a.aan) ? "aan" : "uit");
  const alGepland = keuze.filter((a) => (geplandPer.get(a.id) ?? []).some((g) => actieVan(g) === actie)).length;
  const ingepland = gepland.length + budgetten.lopend.length;
  const misluktAantal = mislukt.length + budgetten.mislukt.length;

  function zet(ids: string[], aan: boolean) {
    setGekozen((g) => {
      const n = new Set(g);
      for (const id of ids) {
        if (aan) n.add(id);
        else n.delete(id);
      }
      return n;
    });
  }

  function verwerk(body: { gepland?: GeplandeUitzet[]; mislukt?: GeplandeUitzet[]; budgetten?: BudgetStand }) {
    setStand((s) =>
      s.status === "klaar"
        ? { ...s, gepland: body.gepland ?? s.gepland, mislukt: body.mislukt ?? s.mislukt, budgetten: body.budgetten ?? s.budgetten }
        : s
    );
  }

  async function verstuur(url: string, method: "POST" | "DELETE", data: unknown, foutTekst: string) {
    setBezig(true);
    setBericht(null);
    try {
      const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || foutTekst);
      verwerk(body);
      return body;
    } catch (err) {
      setBericht({ goed: false, tekst: err instanceof Error ? err.message : foutTekst });
      return null;
    } finally {
      setBezig(false);
    }
  }

  function wisSelectie() {
    setGekozen(new Set());
    setActieKeuze(null);
  }

  async function plan() {
    if (!op || !keuze.length) return;
    const t = tijdstip(op);
    const wanneer = t === null ? op : tijdKort(t);
    const werkwoord = actie === "aan" ? "live zetten" : "uitzetten";
    const regels = keuze.slice(0, MAX_IN_VENSTER).map((a) => `- ${a.naam} (${a.advertentieset})`);
    if (keuze.length > MAX_IN_VENSTER) regels.push(`- en nog ${keuze.length - MAX_IN_VENSTER}`);
    const tekst = [
      keuze.length === 1 ? `Deze advertentie ${werkwoord} op ${wanneer}?` : `Deze ${keuze.length} advertenties ${werkwoord} op ${wanneer}?`,
      ...regels,
      ...(actie === "aan"
        ? ["Ze gaan dan live en geven geld uit, ook als niemand meekijkt. PSV Tools kijkt vlak ervoor of ze nog uit staan, niet zijn afgekeurd en hun advertentieset aan staat."]
        : []),
      ...(alGepland ? [`${alGepland} ${alGepland === 1 ? "had" : "hadden"} al een moment; dat wordt vervangen.`] : []),
    ].join("\n");
    if (!window.confirm(tekst)) return;
    const body = await verstuur(
      "/api/yves/paid-ads/planning",
      "POST",
      { advertenties: keuze.map((a) => a.id), datum, tijd, actie },
      "Inplannen lukte niet."
    );
    if (!body) return;
    wisSelectie();
    const overgeslagen: string[] = body.overgeslagen ?? [];
    setBericht({
      goed: true,
      tekst:
        `${body.ingepland} ${body.ingepland === 1 ? "advertentie gaat" : "advertenties gaan"} ${actie === "aan" ? "live" : "uit"} op ${wanneer}.` +
        (overgeslagen.length ? ` Niet ingepland: ${overgeslagen.join("; ")}.` : ""),
    });
  }

  function annuleerBudget(b: TijdelijkBudget) {
    if (b.status === "verhoogd" && !window.confirm(`Het ${soortNaam(soortVan(b))} van ${b.advertentieset} nu terugzetten naar ${euroUitCenten(b.oorspronkelijk ?? 0)}?`)) {
      return;
    }
    verstuur("/api/yves/paid-ads/planning/budget", "DELETE", { id: b.id }, "Annuleren lukte niet.");
  }

  /** Eén advertentieset met zijn advertenties. */
  function setRegel(s: PlanningSet) {
    // Het vinkje van de set kiest de advertenties die aan staan.
    const ids = s.advertenties.filter((a) => a.aan).map((a) => a.id);
    const alles = ids.length > 0 && ids.every((id) => gekozen.has(id));
    const uitAds = s.advertenties.filter((a) => !a.aan);
    // Staat er niets aan (onder "Niet live"), dan meteen alles laten zien.
    const toonUit = ids.length === 0 || uitOpen.has(s.id) || uitAds.some((a) => gekozen.has(a.id) || geplandPer.has(a.id));
    const tijdelijk = budgetPer.get(s.id) ?? [];
    const budgetNiet = BUDGET_NIET[s.budgetSoort];
    return (
      <li key={s.id} className="border-b border-border last:border-0">
        <div className="grid grid-cols-[1rem_minmax(0,1fr)_auto_2rem] items-center gap-x-2 bg-muted/40 px-4 py-1.5 sm:px-5">
          <input
            type="checkbox"
            aria-label={`Alle advertenties van ${s.naam} die aan staan selecteren`}
            checked={alles}
            onChange={() => zet(ids, !alles)}
            disabled={bezig || ids.length === 0}
            className="h-4 w-4 accent-[hsl(var(--primary))]"
          />
          <span className="min-w-0 truncate text-sm">
            <span className="font-bold">{s.naam}</span>
            <span className="text-xs text-muted-foreground">
              {s.dagbudget !== null && ` · ${euroUitCenten(s.dagbudget)}/dag`}
              {s.looptijdbudget !== null && ` · ${euroUitCenten(s.looptijdbudget)} looptijd`}
              {tijdelijk.map((b) => (
                <span key={b.id} className="text-warning">
                  {" "}
                  · {budgetKort(b, nu)}
                </span>
              ))}
              <span className="hidden md:inline"> · {s.campagne}</span>
            </span>
          </span>
          <Button
            size="sm"
            variant="ghost"
            className="h-8"
            onClick={() => setBudgetOpen(budgetOpen === s.id ? null : s.id)}
            disabled={Boolean(budgetNiet) || bezig}
            title={budgetNiet || "Budget tijdelijk verhogen of verlagen"}
            aria-expanded={budgetOpen === s.id}
          >
            <Wallet />
            <span className="sr-only sm:not-sr-only">Budget</span>
          </Button>
          <a
            href={adsManagerLink("advertentieset", s.id, { campagneId: s.campagneId || undefined })}
            target="_blank"
            rel="noopener noreferrer"
            title="Advertentieset openen in Ads Manager"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <ExternalLink className="h-4 w-4" />
          </a>
        </div>
        {budgetOpen === s.id && (
          <BudgetFormulier
            set={s}
            onSluit={() => setBudgetOpen(null)}
            onKlaar={(body, tekst) => {
              verwerk(body);
              setBudgetOpen(null);
              setBericht({ goed: true, tekst });
            }}
          />
        )}
        <ul>
          {s.advertenties
            .filter((a) => a.aan || toonUit)
            .map((a) => (
              <li key={a.id} className="flex items-center gap-2 border-t border-border/60 py-1.5 pl-8 pr-4 text-sm sm:pl-10 sm:pr-5">
                <input
                  type="checkbox"
                  aria-label={`${a.naam} selecteren`}
                  checked={gekozen.has(a.id)}
                  onChange={() => zet([a.id], !gekozen.has(a.id))}
                  disabled={bezig}
                  className="h-4 w-4 shrink-0 accent-[hsl(var(--primary))]"
                />
                <span className={cn("min-w-0 flex-1 truncate", !a.aan && "text-muted-foreground")}>
                  {a.naam}
                  {!a.aan && <span className="text-xs"> · staat uit</span>}
                </span>
                {(geplandPer.get(a.id) ?? []).map((g) => {
                  const m = momentTekst(g.op, nu);
                  const live = actieVan(g) === "aan";
                  return (
                    <span
                      key={g.id}
                      className={cn(
                        "flex shrink-0 items-center gap-1 text-xs",
                        m.binnenkort ? "text-warning" : live ? "text-success" : "text-muted-foreground"
                      )}
                    >
                      {live ? <Play className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
                      {live ? "live" : "uit"} {m.tekst}
                    </span>
                  );
                })}
              </li>
            ))}
          {uitAds.length > 0 && !toonUit && (
            <li className="border-t border-border/60 py-1 pl-8 pr-4 sm:pl-10 sm:pr-5">
              <button
                type="button"
                onClick={() => setUitOpen((o) => new Set(o).add(s.id))}
                className="text-xs text-muted-foreground hover:text-foreground hover:underline"
              >
                + {uitAds.length} {uitAds.length === 1 ? "advertentie die uit staat" : "advertenties die uit staan"}
              </button>
            </li>
          )}
        </ul>
      </li>
    );
  }

  return (
    <section className="rounded-md border border-border bg-card">
      <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
        <div className="min-w-0">
          <h2 className="font-heading text-lg uppercase leading-tight">Planning</h2>
          <p className="text-xs text-muted-foreground">
            Advertenties op een moment uit- of live zetten en het budget tijdelijk aanpassen. Nederlandse tijd.
          </p>
        </div>
        <button
          type="button"
          onClick={haalOp}
          disabled={laadt || bezig}
          title="Vernieuwen"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-50"
        >
          <RefreshCw className={cn("h-4 w-4", laadt && "animate-spin")} />
        </button>
      </div>

      {stand.status === "fout" && <div className="alert alert--error mx-4 mb-3 text-sm sm:mx-5">{stand.fout}</div>}
      {stand.status === "laden" && (
        <p className="flex items-center gap-2 px-4 pb-4 text-sm text-muted-foreground sm:px-5">
          <Loader2 className="h-4 w-4 animate-spin" /> Advertenties ophalen bij Meta…
        </p>
      )}
      {bericht && (
        <p className={cn("mx-4 mb-3 text-sm sm:mx-5", bericht.goed ? "text-success" : "text-error")}>{bericht.tekst}</p>
      )}

      {stand.status === "klaar" && (
        <>
          {(ingepland > 0 || misluktAantal > 0) && (
            <div className="border-t border-border px-4 py-2 sm:px-5">
              <h3 className="font-heading text-xs uppercase tracking-wide text-muted-foreground">Ingepland</h3>
              <ul className="divide-y divide-border">
                {mislukt.map((g) => (
                  <li key={g.id} className="flex items-start gap-2 py-1.5 text-sm text-error">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      {g.advertentie}: {actieVan(g) === "aan" ? "live zetten" : "uitzetten"} mislukt
                      {g.melding ? ` (${g.melding})` : ""}. Doe het zelf in Ads Manager.
                    </span>
                  </li>
                ))}
                {budgetten.mislukt.map((b) => (
                  <li key={b.id} className="flex items-start gap-2 py-1.5 text-sm text-error">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      {b.advertentieset}: {b.melding}
                    </span>
                  </li>
                ))}
                {budgetten.lopend.map((b) => (
                  <BudgetRegel key={b.id} b={b} nu={nu} bezig={bezig} onAnnuleer={annuleerBudget} />
                ))}
                {gepland.map((g) => {
                  const m = momentTekst(g.op, nu);
                  const live = actieVan(g) === "aan";
                  return (
                    <li
                      key={g.id}
                      className="grid grid-cols-[1rem_minmax(0,1fr)_2rem] items-center gap-x-2 py-1.5 text-sm sm:grid-cols-[1rem_15rem_minmax(0,1fr)_7rem_2rem]"
                    >
                      {live ? <Play className="h-3.5 w-3.5 text-success" /> : <Clock className="h-3.5 w-3.5 text-muted-foreground" />}
                      <span className={cn("truncate", m.binnenkort && "text-warning")}>
                        {live ? "live" : "uit"} {m.tekst}
                      </span>
                      <span className="col-start-2 truncate sm:col-span-2 sm:col-start-auto">{g.advertentie}</span>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="col-start-3 row-start-1 h-8 w-8 sm:col-start-auto sm:row-start-auto"
                        onClick={() => verstuur("/api/yves/paid-ads/planning", "DELETE", { id: g.id }, "Annuleren lukte niet.")}
                        disabled={bezig}
                        title="Annuleren"
                        aria-label={`${g.advertentie}: annuleren`}
                      >
                        <Ban />
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {sets.length === 0 ? (
            <p className="border-t border-border px-4 py-4 text-sm text-muted-foreground sm:px-5">Er staan nu geen advertenties aan.</p>
          ) : (
            <>
              {liveSets.length === 0 ? (
                <p className="border-t border-border px-4 py-3 text-sm text-muted-foreground sm:px-5">Er staat nu niets live.</p>
              ) : (
                <ul className="border-t border-border">{liveSets.map(setRegel)}</ul>
              )}
              {nietLive.length > 0 && (
                <div className="border-t border-border">
                  <button
                    type="button"
                    onClick={() => setNietLiveOpen((o) => !o)}
                    aria-expanded={nietLiveOpen}
                    className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm text-muted-foreground hover:text-foreground sm:px-5"
                  >
                    <ChevronDown className={cn("h-4 w-4 shrink-0 transition-transform", nietLiveOpen && "rotate-180")} />
                    Niet live: {nietLive.length} {nietLive.length === 1 ? "advertentieset" : "advertentiesets"} waarvan alle
                    advertenties uit staan
                  </button>
                  {nietLiveOpen && <ul className="border-t border-border">{nietLive.map(setRegel)}</ul>}
                </div>
              )}
            </>
          )}

          {keuze.length > 0 && (
            <div className="sticky bottom-0 border-t border-border bg-card px-4 py-2 sm:px-5">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span>{keuze.length === 1 ? "1 advertentie" : `${keuze.length} advertenties`}</span>
                <select
                  aria-label="Wat er gebeurt"
                  value={actie}
                  onChange={(e) => setActieKeuze(e.target.value as PlanActie)}
                  className="h-8 rounded-md border border-input bg-background px-2 text-sm"
                >
                  <option value="uit">uitzetten</option>
                  <option value="aan">live zetten</option>
                </select>
                <span>op</span>
                <Input type="date" aria-label="Datum" value={datum} onChange={(e) => setDatum(e.target.value)} className="h-8 w-36" />
                <Input type="time" aria-label="Tijd" value={tijd} onChange={(e) => setTijd(e.target.value)} className="h-8 w-28" />
                <Button size="sm" className="h-8" onClick={plan} disabled={!op || bezig}>
                  {bezig ? <Loader2 className="animate-spin" /> : actie === "aan" ? <Play /> : <Clock />}
                  Inplannen
                </Button>
                <button
                  type="button"
                  onClick={wisSelectie}
                  disabled={bezig}
                  title="Selectie wissen"
                  className="text-muted-foreground hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {datum && !op && <p className="mt-1 text-xs text-error">Dit tijdstip bestaat niet. Kies een andere tijd.</p>}
            </div>
          )}
        </>
      )}
    </section>
  );
}
