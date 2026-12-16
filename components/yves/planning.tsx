"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Ban, Check, Clock, ExternalLink, Loader2, RefreshCw, Search, Wallet, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  amsterdamTijdstip,
  momentTekst,
  tijdKort,
  tijdstip,
  type GeplandeUitzet,
  type PlanningAdvertentie,
  type PlanningSet,
} from "@/lib/yves/planning";
import { euroUitCenten, type TijdelijkBudget } from "@/lib/yves/tijdelijk-budget";
import { adsManagerLink } from "@/lib/yves/werklijst";
import { cn } from "@/lib/utils";

import { BudgetFormulier, KlaarBudget, LopendeBudgetten, budgetKort, type BudgetStand } from "./tijdelijk-budget";

type Stand =
  | { status: "laden" }
  | { status: "fout"; fout: string }
  | { status: "klaar"; sets: PlanningSet[]; gepland: GeplandeUitzet[]; recent: GeplandeUitzet[]; budgetten: BudgetStand };

const GEEN_BUDGETTEN: BudgetStand = { lopend: [], klaar: [] };

const BUDGET_NIET: Record<PlanningSet["budgetSoort"], string> = {
  dag: "",
  looptijd: "Deze advertentieset heeft een looptijdbudget; een tijdelijk budget kan alleen met een dagbudget.",
  campagne: "Het budget staat op de campagne; een tijdelijk budget kan alleen met een dagbudget op de advertentieset.",
};

/** Zoveel advertenties noemt het bevestigingsvenster bij naam. */
const MAX_IN_VENSTER = 12;

const STATUS: Record<Exclude<GeplandeUitzet["status"], "gepland">, { label: string; klasse: string }> = {
  uitgezet: { label: "Uitgezet", klasse: "text-success" },
  mislukt: { label: "Mislukt", klasse: "text-error" },
  geannuleerd: { label: "Geannuleerd", klasse: "text-muted-foreground" },
};

const wie = (email: string) => email.split("@")[0];

function Moment({ op, nu }: { op: string; nu: Date }) {
  const m = momentTekst(op, nu);
  return (
    <span className={cn(m.binnenkort && "text-warning")}>
      {m.tekst}
      {m.nog && <span className="text-xs"> · {m.nog}</span>}
    </span>
  );
}

/**
 * De planning: advertenties op een vast moment uitzetten, bijvoorbeeld als een
 * vakantie begint. Per advertentieset de advertenties die aan staan; vink ze
 * aan, kies een datum en tijd, en PSV Tools zet ze op dat moment op pauze.
 * Weer aanzetten doet het Paid Team zelf in Ads Manager. Per advertentieset
 * kan ook een tijdelijk dagbudget, dat na de periode vanzelf terug gaat.
 */
export function Planning() {
  const [stand, setStand] = useState<Stand>({ status: "laden" });
  const [laadt, setLaadt] = useState(false);
  const [zoek, setZoek] = useState("");
  const [gekozen, setGekozen] = useState<Set<string>>(new Set());
  const [datum, setDatum] = useState("");
  const [tijd, setTijd] = useState("18:00");
  const [bezig, setBezig] = useState(false);
  const [bericht, setBericht] = useState<{ goed: boolean; tekst: string } | null>(null);
  const [budgetOpen, setBudgetOpen] = useState<string | null>(null);

  const haalOp = useCallback(async () => {
    // Bij vernieuwen blijft de lijst staan tot de nieuwe er is.
    setLaadt(true);
    try {
      const res = await fetch("/api/yves/paid-ads/planning", { cache: "no-store" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "De advertenties konden niet worden opgehaald.");
      setStand({
        status: "klaar",
        sets: body.sets ?? [],
        gepland: body.gepland ?? [],
        recent: body.recent ?? [],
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
  const recent = stand.status === "klaar" ? stand.recent : [];
  const budgetten = stand.status === "klaar" ? stand.budgetten : GEEN_BUDGETTEN;
  const geplandPer = useMemo(() => new Map(gepland.map((g) => [g.advertentieId, g])), [gepland]);
  const budgetPer = useMemo(() => {
    const m = new Map<string, TijdelijkBudget[]>();
    for (const b of budgetten.lopend) m.set(b.advertentiesetId, [...(m.get(b.advertentiesetId) ?? []), b]);
    return m;
  }, [budgetten]);

  const zichtbaar = useMemo(() => {
    const z = zoek.trim().toLowerCase();
    if (!z) return sets;
    return sets
      .map((s) =>
        `${s.naam} ${s.campagne}`.toLowerCase().includes(z)
          ? s
          : { ...s, advertenties: s.advertenties.filter((a) => a.naam.toLowerCase().includes(z)) }
      )
      .filter((s) => s.advertenties.length > 0);
  }, [sets, zoek]);

  const alleAds = useMemo(() => new Map(sets.flatMap((s) => s.advertenties.map((a) => [a.id, a] as const))), [sets]);
  const keuze = [...gekozen].map((id) => alleAds.get(id)).filter((a): a is PlanningAdvertentie => Boolean(a));
  const op = datum ? amsterdamTijdstip(datum, tijd) : null;
  const alGepland = keuze.filter((a) => geplandPer.has(a.id)).length;
  const aantalAds = alleAds.size;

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

  function verwerk(body: { gepland?: GeplandeUitzet[]; recent?: GeplandeUitzet[]; budgetten?: BudgetStand }) {
    setStand((s) =>
      s.status === "klaar"
        ? { ...s, gepland: body.gepland ?? s.gepland, recent: body.recent ?? s.recent, budgetten: body.budgetten ?? s.budgetten }
        : s
    );
  }

  async function annuleerBudget(b: TijdelijkBudget) {
    if (b.status === "verhoogd" && !window.confirm(`Het dagbudget van ${b.advertentieset} nu terugzetten naar ${euroUitCenten(b.oorspronkelijk ?? 0)}? Dat gebeurt binnen vijf minuten.`)) {
      return;
    }
    setBezig(true);
    setBericht(null);
    try {
      const res = await fetch("/api/yves/paid-ads/planning/budget", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: b.id }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Annuleren lukte niet.");
      verwerk(body);
    } catch (err) {
      setBericht({ goed: false, tekst: err instanceof Error ? err.message : "Annuleren lukte niet." });
    } finally {
      setBezig(false);
    }
  }

  async function plan() {
    if (!op || !keuze.length) return;
    const t = tijdstip(op);
    const wanneer = t === null ? op : tijdKort(t);
    const regels = keuze.slice(0, MAX_IN_VENSTER).map((a) => `- ${a.naam} (${a.advertentieset})`);
    if (keuze.length > MAX_IN_VENSTER) regels.push(`- en nog ${keuze.length - MAX_IN_VENSTER}`);
    const tekst = [
      keuze.length === 1 ? `Deze advertentie uitzetten op ${wanneer}?` : `Deze ${keuze.length} advertenties uitzetten op ${wanneer}?`,
      ...regels,
      "Er verandert nu nog niets bij Meta. PSV Tools zet ze op dat moment op pauze (binnen vijf minuten). Weer aanzetten doe je in Ads Manager.",
      ...(alGepland ? [`${alGepland} ${alGepland === 1 ? "had" : "hadden"} al een moment; dat wordt vervangen.`] : []),
    ].join("\n");
    if (!window.confirm(tekst)) return;

    setBezig(true);
    setBericht(null);
    try {
      const res = await fetch("/api/yves/paid-ads/planning", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ advertenties: keuze.map((a) => a.id), datum, tijd }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Inplannen lukte niet.");
      verwerk(body);
      setGekozen(new Set());
      const overgeslagen: string[] = body.overgeslagen ?? [];
      setBericht({
        goed: true,
        tekst:
          `${body.ingepland} ${body.ingepland === 1 ? "advertentie gaat" : "advertenties gaan"} uit op ${wanneer}.` +
          (overgeslagen.length ? ` Niet ingepland, want staat niet meer aan: ${overgeslagen.join(", ")}.` : ""),
      });
    } catch (err) {
      setBericht({ goed: false, tekst: err instanceof Error ? err.message : "Inplannen lukte niet." });
    } finally {
      setBezig(false);
    }
  }

  async function annuleer(g: GeplandeUitzet) {
    setBezig(true);
    setBericht(null);
    try {
      const res = await fetch("/api/yves/paid-ads/planning", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: g.id }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Annuleren lukte niet.");
      verwerk(body);
    } catch (err) {
      setBericht({ goed: false, tekst: err instanceof Error ? err.message : "Annuleren lukte niet." });
    } finally {
      setBezig(false);
    }
  }

  return (
    <section className="rounded-md border border-border bg-card">
      <div className="flex items-start justify-between gap-3 p-4 sm:p-5">
        <div>
          <h2 className="font-heading text-lg uppercase leading-tight">Planning</h2>
          <p className="max-w-3xl text-xs text-muted-foreground">
            Zet advertenties op een vast moment uit, bijvoorbeeld als een vakantie begint. Vink ze aan en kies een datum
            en tijd: PSV Tools zet ze op dat moment op pauze, binnen vijf minuten. Weer aanzetten doe je in Ads Manager.
            Tijden zijn Nederlandse tijd.
          </p>
          {stand.status === "klaar" && (
            <p className="mt-1 text-xs">
              {aantalAds} {aantalAds === 1 ? "advertentie" : "advertenties"} aan in {sets.length}{" "}
              {sets.length === 1 ? "advertentieset" : "advertentiesets"} · {gepland.length} ingepland
              {budgetten.lopend.length > 0 && ` · ${budgetten.lopend.length} tijdelijk budget`}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={haalOp}
          disabled={laadt || bezig}
          className="inline-flex shrink-0 items-center gap-1.5 font-heading text-xs uppercase tracking-wide text-muted-foreground hover:text-foreground disabled:opacity-50"
        >
          <RefreshCw className={cn("h-3.5 w-3.5", laadt && "animate-spin")} />
          Vernieuwen
        </button>
      </div>

      {stand.status === "fout" && <div className="alert alert--error mx-4 mb-4 text-sm sm:mx-5">{stand.fout}</div>}
      {stand.status === "laden" && (
        <p className="flex items-center gap-2 px-4 pb-5 text-sm text-muted-foreground sm:px-5">
          <Loader2 className="h-4 w-4 animate-spin" /> Advertenties ophalen bij Meta…
        </p>
      )}
      {bericht && (
        <div className={cn("alert mx-4 mb-4 text-sm sm:mx-5", bericht.goed ? "alert--success" : "alert--error")}>{bericht.tekst}</div>
      )}

      {stand.status === "klaar" && (
        <>
          {(gepland.length > 0 || recent.length > 0 || budgetten.lopend.length > 0 || budgetten.klaar.length > 0) && (
            <div className="border-t border-border px-4 py-3 sm:px-5">
              <h3 className="font-heading text-sm uppercase tracking-wide">Ingepland</h3>
              {gepland.length === 0 && budgetten.lopend.length === 0 && (
                <p className="mt-1 text-sm text-muted-foreground">Niets ingepland.</p>
              )}
              <LopendeBudgetten lopend={budgetten.lopend} nu={nu} bezig={bezig} onAnnuleer={annuleerBudget} />
              <ul className="mt-1 divide-y divide-border">
                {gepland.map((g) => (
                  <li key={g.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 text-sm">
                    <span className="flex basis-full items-center gap-1.5 sm:w-72 sm:basis-auto sm:shrink-0">
                      <Clock className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      <Moment op={g.op} nu={nu} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold">{g.advertentie}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {g.advertentieset} · ingepland door {wie(g.door)}
                      </span>
                    </span>
                    <Button size="sm" variant="ghost" onClick={() => annuleer(g)} disabled={bezig}>
                      <Ban />
                      Annuleren
                    </Button>
                  </li>
                ))}
              </ul>
              {(recent.length > 0 || budgetten.klaar.length > 0) && (
                <details className="mt-2 text-sm">
                  <summary className="cursor-pointer text-xs text-muted-foreground">
                    Afgelopen week ({recent.length + budgetten.klaar.length})
                  </summary>
                  <ul className="mt-1 divide-y divide-border">
                    {budgetten.klaar.map((b) => (
                      <KlaarBudget key={b.id} b={b} />
                    ))}
                    {recent.map((g) => {
                      const s = STATUS[g.status as keyof typeof STATUS];
                      return (
                        <li key={g.id} className="flex flex-wrap items-start gap-x-4 gap-y-1 py-2">
                          <span className={cn("basis-full font-bold sm:w-28 sm:basis-auto sm:shrink-0", s?.klasse)}>{s?.label}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate">{g.advertentie}</span>
                            <span className="block text-xs text-muted-foreground">
                              {g.status === "geannuleerd"
                                ? `Was gepland op ${tijdKort(tijdstip(g.op) ?? 0)}; geannuleerd door ${wie(g.geannuleerdDoor ?? "")}`
                                : `${tijdKort(Date.parse(g.afgehandeld ?? g.op))}${g.melding ? ` · ${g.melding}` : ""}`}
                            </span>
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </details>
              )}
            </div>
          )}

          <div className="border-t border-border px-4 py-3 sm:px-5">
            <label className="relative block">
              <span className="sr-only">Zoeken</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={zoek}
                onChange={(e) => setZoek(e.target.value)}
                placeholder="Zoek op campagne, advertentieset of advertentie"
                className="pl-9"
              />
            </label>
          </div>

          {zichtbaar.length === 0 ? (
            <p className="border-t border-border px-4 py-5 text-sm text-muted-foreground sm:px-5">
              {sets.length === 0 ? "Er staan nu geen advertenties aan." : "Niets gevonden."}
            </p>
          ) : (
            <ul className="border-t border-border">
              {zichtbaar.map((s) => {
                const ids = s.advertenties.map((a) => a.id);
                const alles = ids.every((id) => gekozen.has(id));
                const eind = s.eind ? momentTekst(s.eind, nu) : null;
                const tijdelijk = budgetPer.get(s.id) ?? [];
                const budgetNiet = BUDGET_NIET[s.budgetSoort];
                return (
                  <li key={s.id} className="border-b border-border last:border-0">
                    <div className="grid grid-cols-[1.5rem_minmax(0,1fr)_auto_2.25rem] items-center gap-x-3 bg-muted/40 px-4 py-2 sm:px-5">
                      <input
                        type="checkbox"
                        aria-label={`Alle advertenties van ${s.naam} selecteren`}
                        checked={alles}
                        onChange={() => zet(ids, !alles)}
                        disabled={bezig}
                        className="h-4 w-4 accent-[hsl(var(--primary))]"
                      />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-bold">{s.naam}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {s.campagne}
                          {s.dagbudget !== null && ` · ${euroUitCenten(s.dagbudget)} per dag`}
                          {eind && ` · advertentieset stopt ${eind.tekst}`}
                        </span>
                        {tijdelijk.map((b) => (
                          <span key={b.id} className="flex items-center gap-1 text-xs text-warning">
                            <Wallet className="h-3 w-3 shrink-0" />
                            {budgetKort(b, nu)}
                          </span>
                        ))}
                      </span>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setBudgetOpen(budgetOpen === s.id ? null : s.id)}
                        disabled={Boolean(budgetNiet) || bezig}
                        title={budgetNiet || "Het dagbudget voor een periode aanpassen"}
                        aria-expanded={budgetOpen === s.id}
                      >
                        <Wallet />
                        <span className="sr-only sm:not-sr-only">Tijdelijk budget</span>
                      </Button>
                      <a
                        href={adsManagerLink("advertentieset", s.id, { campagneId: s.campagneId || undefined })}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Advertentieset openen in Ads Manager"
                        className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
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
                      {s.advertenties.map((a) => {
                        const g = geplandPer.get(a.id);
                        return (
                          <li
                            key={a.id}
                            className="grid grid-cols-[1.5rem_minmax(0,1fr)_2.25rem] items-center gap-x-3 gap-y-1 border-t border-border/60 py-2 pl-8 pr-4 text-sm sm:pl-10 sm:pr-5 md:grid-cols-[1.5rem_minmax(0,1fr)_19rem_2.25rem]"
                          >
                            <input
                              type="checkbox"
                              aria-label={`${a.naam} selecteren`}
                              checked={gekozen.has(a.id)}
                              onChange={() => zet([a.id], !gekozen.has(a.id))}
                              disabled={bezig}
                              className="h-4 w-4 accent-[hsl(var(--primary))]"
                            />
                            <span className="truncate">{a.naam}</span>
                            <span className="col-start-2 row-start-2 text-xs md:col-start-auto md:row-start-auto md:text-sm">
                              {g ? (
                                <span className="inline-flex items-center gap-1.5">
                                  <Clock className="h-3.5 w-3.5 shrink-0" />
                                  <span>
                                    Uit op <Moment op={g.op} nu={nu} />
                                  </span>
                                </span>
                              ) : (
                                <span className="text-muted-foreground">Niet ingepland</span>
                              )}
                            </span>
                            <a
                              href={adsManagerLink("advertentie", a.id, {
                                campagneId: a.campagneId || undefined,
                                advertentiesetId: a.advertentiesetId,
                              })}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Advertentie openen in Ads Manager"
                              className="col-start-3 row-start-1 inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground md:col-start-auto md:row-start-auto"
                            >
                              <ExternalLink className="h-4 w-4" />
                            </a>
                          </li>
                        );
                      })}
                    </ul>
                  </li>
                );
              })}
            </ul>
          )}

          {keuze.length > 0 && (
            <div className="sticky bottom-0 space-y-2 border-t border-border bg-card px-4 py-3 sm:px-5">
              <div className="flex flex-wrap items-end gap-3">
                <span className="pb-2 text-sm">
                  {keuze.length} {keuze.length === 1 ? "advertentie" : "advertenties"} geselecteerd
                </span>
                <label className="space-y-1">
                  <span className="block font-heading text-xs uppercase tracking-wide">Uitzetten op</span>
                  <Input type="date" value={datum} onChange={(e) => setDatum(e.target.value)} className="w-40" />
                </label>
                <label className="space-y-1">
                  <span className="block font-heading text-xs uppercase tracking-wide">Tijd</span>
                  <Input type="time" value={tijd} onChange={(e) => setTijd(e.target.value)} className="w-28" />
                </label>
                <div className="ml-auto flex gap-2">
                  <Button size="sm" variant="ghost" onClick={() => setGekozen(new Set())} disabled={bezig}>
                    <X />
                    Selectie wissen
                  </Button>
                  <Button size="sm" onClick={plan} disabled={!op || bezig}>
                    {bezig ? <Loader2 className="animate-spin" /> : <Check />}
                    Uitzetten inplannen
                  </Button>
                </div>
              </div>
              {datum && !op && <p className="text-xs text-error">Dit tijdstip bestaat niet. Kies een andere tijd.</p>}
              {alGepland > 0 && (
                <p className="text-xs text-muted-foreground">
                  {alGepland} {alGepland === 1 ? "heeft" : "hebben"} al een moment; dat wordt vervangen.
                </p>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
