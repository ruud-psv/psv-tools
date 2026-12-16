"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, ExternalLink, Loader2, RefreshCw, Search, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { euro } from "@/lib/yves/advertentiesets";
import { amsterdamTijdstip, eindTekst, isAfgelopen, wijzigingTekst, type EindToon, type PlanningRegel } from "@/lib/yves/planning";
import { adsManagerLink } from "@/lib/yves/werklijst";
import { cn } from "@/lib/utils";

type Stand = { status: "laden" } | { status: "fout"; fout: string } | { status: "klaar"; regels: PlanningRegel[] };
type Uitkomst = { gelukt: boolean; melding: string };

const TOON: Record<EindToon, string> = {
  geen: "text-muted-foreground",
  later: "",
  binnenkort: "text-warning",
  afgelopen: "text-muted-foreground",
};

/** Zoveel advertentiesets noemt het bevestigingsvenster bij naam. */
const MAX_IN_VENSTER = 12;

function budgetTekst(r: PlanningRegel): string {
  const b = r.budget;
  if (!b) return "";
  const bedrag = Number.isInteger(b.euro) ? `€ ${new Intl.NumberFormat("nl-NL").format(b.euro)}` : euro(b.euro);
  return `${bedrag} ${b.soort === "dag" ? "per dag" : "looptijd"}${b.niveau === "campagne" ? " (campagne)" : ""}`;
}

/**
 * De planning: de advertentiesets die aan staan, met hun einddatum. Vink er
 * één of meer aan en geef ze een einddatum, bijvoorbeeld voor een vakantie;
 * Meta zet ze op dat moment zelf uit. Weer aanzetten doet het Paid Team zelf
 * in Ads Manager.
 */
export function Planning() {
  const [stand, setStand] = useState<Stand>({ status: "laden" });
  const [zoek, setZoek] = useState("");
  const [alleenZonder, setAlleenZonder] = useState(false);
  const [gekozen, setGekozen] = useState<Set<string>>(new Set());
  const [datum, setDatum] = useState("");
  const [tijd, setTijd] = useState("23:59");
  const [bezig, setBezig] = useState<string | null>(null);
  const [uitkomsten, setUitkomsten] = useState<Record<string, Uitkomst>>({});
  const [laadt, setLaadt] = useState(false);

  const haalOp = useCallback(async () => {
    // Bij vernieuwen blijft de lijst staan tot de nieuwe er is.
    setLaadt(true);
    try {
      const res = await fetch("/api/yves/paid-ads/planning", { cache: "no-store" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "De advertentiesets konden niet worden opgehaald.");
      setStand({ status: "klaar", regels: body.regels ?? [] });
    } catch (err) {
      setStand({ status: "fout", fout: err instanceof Error ? err.message : "De advertentiesets konden niet worden opgehaald." });
    } finally {
      setLaadt(false);
    }
  }, []);

  useEffect(() => {
    haalOp();
  }, [haalOp]);

  const nu = new Date();
  const regels = stand.status === "klaar" ? stand.regels : [];
  const zichtbaar = useMemo(() => {
    const z = zoek.trim().toLowerCase();
    return regels.filter(
      (r) => (!alleenZonder || r.eind === null) && (!z || `${r.naam} ${r.campagne}`.toLowerCase().includes(z))
    );
  }, [regels, zoek, alleenZonder]);
  const kiesbaar = zichtbaar.filter((r) => !isAfgelopen(r.eind, nu));
  const keuze = regels.filter((r) => gekozen.has(r.id) && !isAfgelopen(r.eind, nu));
  const eind = datum ? amsterdamTijdstip(datum, tijd) : null;
  const zonderEinde = regels.filter((r) => r.eind === null).length;
  const binnenkort = regels.filter((r) => eindTekst(r.eind, nu).toon === "binnenkort").length;
  const looptijd = keuze.filter((r) => r.budget?.soort === "looptijd").length;

  function wissel(id: string) {
    setGekozen((g) => {
      const n = new Set(g);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  function wisselAlles() {
    const allesGekozen = kiesbaar.length > 0 && kiesbaar.every((r) => gekozen.has(r.id));
    setGekozen((g) => {
      const n = new Set(g);
      for (const r of kiesbaar) {
        if (allesGekozen) n.delete(r.id);
        else n.add(r.id);
      }
      return n;
    });
  }

  async function stelIn() {
    if (!eind || !keuze.length) return;
    const regelsTekst = keuze.slice(0, MAX_IN_VENSTER).map((r) => `- ${r.naam}: ${wijzigingTekst(r.eind, eind)}`);
    if (keuze.length > MAX_IN_VENSTER) regelsTekst.push(`- en nog ${keuze.length - MAX_IN_VENSTER}`);
    const tekst = [
      keuze.length === 1 ? "Deze einddatum instellen in Meta?" : `Deze ${keuze.length} einddatums instellen in Meta?`,
      ...regelsTekst,
      "Meta zet de advertentiesets op dat moment zelf uit. Weer aanzetten doe je in Ads Manager.",
      ...(looptijd ? ["Bij een looptijdbudget verdeelt Meta het resterende budget over de nieuwe looptijd."] : []),
    ].join("\n");
    if (!window.confirm(tekst)) return;

    for (const r of keuze) {
      setBezig(r.id);
      let uitkomst: Uitkomst;
      try {
        const res = await fetch("/api/yves/paid-ads/planning", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: r.id, datum, tijd }),
        });
        const body = await res.json().catch(() => ({}));
        uitkomst = res.ok
          ? { gelukt: Boolean(body.gelukt), melding: body.gelukt ? wijzigingTekst(r.eind, eind) : `Meta gaf: ${body.melding}` }
          : { gelukt: false, melding: body.error || "Instellen lukte niet." };
      } catch {
        uitkomst = { gelukt: false, melding: "Geen verbinding. Probeer het opnieuw." };
      }
      setUitkomsten((u) => ({ ...u, [r.id]: uitkomst }));
      if (uitkomst.gelukt) {
        setGekozen((g) => {
          const n = new Set(g);
          n.delete(r.id);
          return n;
        });
      }
    }
    setBezig(null);
    await haalOp();
  }

  return (
    <section className="rounded-md border border-border bg-card">
      <div className="flex items-start justify-between gap-3 p-4 sm:p-5">
        <div>
          <h2 className="font-heading text-lg uppercase leading-tight">Planning</h2>
          <p className="max-w-3xl text-xs text-muted-foreground">
            De advertentiesets die nu aan staan, met hun einddatum. Moeten ze op een bepaald moment uit, bijvoorbeeld
            in een vakantie? Vink ze aan en kies een einddatum: Meta zet ze dan zelf uit. Weer aanzetten doe je in Ads
            Manager. Tijden zijn Nederlandse tijd.
          </p>
          {stand.status === "klaar" && regels.length > 0 && (
            <p className="mt-1 text-xs">
              {regels.length} aan · {zonderEinde} zonder einddatum
              {binnenkort > 0 && (
                <span className="text-warning">
                  {" "}
                  · {binnenkort} {binnenkort === 1 ? "stopt" : "stoppen"} binnen 48 uur
                </span>
              )}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={haalOp}
          disabled={laadt || bezig !== null}
          className="inline-flex shrink-0 items-center gap-1.5 font-heading text-xs uppercase tracking-wide text-muted-foreground hover:text-foreground disabled:opacity-50"
        >
          <RefreshCw className={cn("h-3.5 w-3.5", laadt && "animate-spin")} />
          Vernieuwen
        </button>
      </div>

      {stand.status === "fout" && <div className="alert alert--error mx-4 mb-4 text-sm sm:mx-5">{stand.fout}</div>}
      {stand.status === "laden" && (
        <p className="flex items-center gap-2 px-4 pb-5 text-sm text-muted-foreground sm:px-5">
          <Loader2 className="h-4 w-4 animate-spin" /> Advertentiesets ophalen bij Meta…
        </p>
      )}

      {stand.status === "klaar" && (
        <>
          <div className="flex flex-wrap items-center gap-3 border-t border-border px-4 py-3 sm:px-5">
            <label className="relative min-w-[14rem] flex-1">
              <span className="sr-only">Zoeken</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={zoek}
                onChange={(e) => setZoek(e.target.value)}
                placeholder="Zoek op campagne of advertentieset"
                className="pl-9"
              />
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={alleenZonder}
                onChange={(e) => setAlleenZonder(e.target.checked)}
                className="h-4 w-4 accent-[hsl(var(--primary))]"
              />
              Alleen zonder einddatum
            </label>
          </div>

          {zichtbaar.length === 0 ? (
            <p className="border-t border-border px-4 py-5 text-sm text-muted-foreground sm:px-5">
              {regels.length === 0 ? "Er staan nu geen advertentiesets aan." : "Niets gevonden met dit filter."}
            </p>
          ) : (
            <>
              <div className="hidden grid-cols-[1.5rem_minmax(0,1fr)_13rem_11rem_2.25rem] items-center gap-3 border-y border-border px-4 py-2 font-heading text-xs uppercase tracking-wide text-muted-foreground sm:px-5 md:grid">
                <input
                  type="checkbox"
                  aria-label="Alles selecteren"
                  checked={kiesbaar.length > 0 && kiesbaar.every((r) => gekozen.has(r.id))}
                  onChange={wisselAlles}
                  disabled={!kiesbaar.length || bezig !== null}
                  className="h-4 w-4 accent-[hsl(var(--primary))]"
                />
                <span>Advertentieset</span>
                <span>Einddatum</span>
                <span>Budget</span>
                <span />
              </div>
              <ul className="border-t border-border md:border-t-0">
                {zichtbaar.map((r) => {
                  const e = eindTekst(r.eind, nu);
                  const afgelopen = e.toon === "afgelopen";
                  const uitkomst = uitkomsten[r.id];
                  return (
                    <li key={r.id} className="border-b border-border last:border-0">
                      <div className="grid grid-cols-[1.5rem_minmax(0,1fr)_2.25rem] items-start gap-x-3 gap-y-1 px-4 py-2.5 text-sm sm:px-5 md:grid-cols-[1.5rem_minmax(0,1fr)_13rem_11rem_2.25rem] md:items-center">
                        <span className="pt-0.5 md:pt-0">
                          {bezig === r.id ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <input
                              type="checkbox"
                              aria-label={`${r.naam} selecteren`}
                              checked={gekozen.has(r.id)}
                              onChange={() => wissel(r.id)}
                              disabled={afgelopen || bezig !== null}
                              title={afgelopen ? "Al afgelopen: weer laten lopen doe je in Ads Manager" : undefined}
                              className="h-4 w-4 accent-[hsl(var(--primary))]"
                            />
                          )}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate font-bold">{r.naam}</span>
                          <span className="block truncate text-xs text-muted-foreground">{r.campagne}</span>
                        </span>
                        <span className={cn("col-start-2 text-xs md:col-start-auto md:text-sm", TOON[e.toon])}>
                          {e.tekst}
                          {e.nog && <span className="text-xs"> · {e.nog}</span>}
                        </span>
                        <span className="col-start-2 text-xs text-muted-foreground md:col-start-auto md:text-sm">{budgetTekst(r)}</span>
                        <a
                          href={adsManagerLink("advertentieset", r.id, { campagneId: r.campagneId || undefined })}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Openen in Ads Manager"
                          className="col-start-3 row-start-1 inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground md:col-start-auto md:row-start-auto"
                        >
                          <ExternalLink className="h-4 w-4" />
                        </a>
                      </div>
                      {uitkomst && (
                        <p
                          className={cn(
                            "flex items-start gap-1.5 px-4 pb-2.5 pl-[3.25rem] text-xs sm:px-5 sm:pl-[3.5rem]",
                            uitkomst.gelukt ? "text-success" : "text-error"
                          )}
                        >
                          {uitkomst.gelukt ? <Check className="h-3.5 w-3.5 shrink-0" /> : <X className="h-3.5 w-3.5 shrink-0" />}
                          {uitkomst.melding}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}

          {keuze.length > 0 && (
            <div className="sticky bottom-0 space-y-2 border-t border-border bg-card px-4 py-3 sm:px-5">
              <div className="flex flex-wrap items-end gap-3">
                <span className="pb-2 text-sm">{keuze.length} geselecteerd</span>
                <label className="space-y-1">
                  <span className="label block font-heading text-xs uppercase tracking-wide">Einddatum</span>
                  <Input type="date" value={datum} onChange={(e) => setDatum(e.target.value)} className="w-40" />
                </label>
                <label className="space-y-1">
                  <span className="label block font-heading text-xs uppercase tracking-wide">Tijd</span>
                  <Input type="time" value={tijd} onChange={(e) => setTijd(e.target.value)} className="w-28" />
                </label>
                <div className="ml-auto flex gap-2">
                  <Button size="sm" variant="ghost" onClick={() => setGekozen(new Set())} disabled={bezig !== null}>
                    Selectie wissen
                  </Button>
                  <Button size="sm" onClick={stelIn} disabled={!eind || bezig !== null}>
                    {bezig ? <Loader2 className="animate-spin" /> : <Check />}
                    Einddatum instellen
                  </Button>
                </div>
              </div>
              {datum && !eind && <p className="text-xs text-error">Dit tijdstip bestaat niet. Kies een andere tijd.</p>}
              {looptijd > 0 && (
                <p className="text-xs text-muted-foreground">
                  {looptijd === 1 ? "Eén advertentieset heeft" : `${looptijd} advertentiesets hebben`} een looptijdbudget: Meta
                  verdeelt het resterende budget dan over de nieuwe looptijd.
                </p>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
