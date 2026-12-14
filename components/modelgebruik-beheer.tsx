"use client";

import { Fragment, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, ChevronDown, ChevronRight, Loader2, RefreshCw, Sprout } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { Periode } from "@/lib/gebruik/rapport";
import type { ModelBijwerkStatus } from "@/lib/modellen/gebruik-opslag";
import type { ModelRapport, ModelRegel, PlekRegel, Tokens, ToolModelRij } from "@/lib/modellen/gebruik";
import { SortHeader, sortRows, useTableSort, type SortAccessors } from "@/lib/table-sort";

/**
 * Beheer > Gebruik > Modelgebruik: per tool hoeveel prompts er naar Claude
 * gingen, hoeveel tokens dat kostte en welk model antwoordde. Een ander model
 * kiezen doe je in de Model garden; elke plek linkt daarheen. Zie
 * `docs/gebruik.md` en `app/api/beheer/gebruik/modellen`.
 */

interface Data {
  rapport: ModelRapport;
  status: ModelBijwerkStatus | null;
  omgeving: "productie" | "test";
}

const PERIODES: Periode[] = [7, 30, 90];
const MODEL_GARDEN = "/dashboard/beheer?tab=modellen";

const getal = new Intl.NumberFormat("nl-NL");
const kort = new Intl.NumberFormat("nl-NL", { notation: "compact", maximumFractionDigits: 1 });
const bedrag = new Intl.NumberFormat("nl-NL", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function tokensIn(t: Tokens): number {
  return t.invoer + t.cacheLezen + t.cacheSchrijven;
}

/** Tokens kort ("1,2 mln."), met het precieze getal als tooltip. */
function Aantal({ n }: { n: number }) {
  return <span title={getal.format(n)}>{n === 0 ? "0" : kort.format(n)}</span>;
}

function dollars(kosten: number | null, onvolledig = false): string {
  if (kosten === null) return "—";
  const tekst = kosten > 0 && kosten < 0.005 ? "< $0,01" : `$${bedrag.format(kosten)}`;
  return onvolledig ? `${tekst}+` : tekst;
}

/** "Opus 5.5" van "Claude Opus 5.5": de tabel is smal. */
function kortModel(naam: string): string {
  return naam.replace(/^Claude /, "");
}

function dagKort(dag: string): string {
  return new Date(`${dag}T12:00:00Z`).toLocaleDateString("nl-NL", { day: "numeric", month: "short" });
}

function moment(iso: string | undefined | null): string {
  if (!iso) return "nog nooit";
  return new Date(iso).toLocaleString("nl-NL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** Verschil met de vorige periode. Neutraal: meer tokens is niet goed of slecht. */
function Verschil({ nu, vorige }: { nu: number; vorige: number }) {
  if (vorige === 0) return nu === 0 ? null : <span className="text-xs text-muted-foreground">nieuw</span>;
  const pct = Math.round(((nu - vorige) / vorige) * 100);
  return <span className="text-xs tabular-nums text-muted-foreground">{`${pct > 0 ? "+" : ""}${pct}%`}</span>;
}

function Kpi({ label, waarde, nu, vorige, uitleg }: { label: string; waarde: ReactNode; nu: number; vorige: number; uitleg: string }) {
  return (
    <Card className="p-4 space-y-1">
      <p className="label text-xs text-muted-foreground">{label}</p>
      <div className="flex items-baseline gap-2">
        <p className="font-heading text-3xl tabular-nums">{waarde}</p>
        <Verschil nu={nu} vorige={vorige} />
      </div>
      <p className="text-xs text-muted-foreground">{uitleg}</p>
    </Card>
  );
}

function ModelRegels({ modellen }: { modellen: ModelRegel[] }) {
  return (
    <ul className="space-y-1 text-sm">
      {modellen.map((m) => (
        <li key={m.model} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <span className="font-bold">{m.naam}</span>
          <span className="text-muted-foreground tabular-nums">
            {getal.format(m.prompts)} {m.prompts === 1 ? "prompt" : "prompts"}
            {m.aanroepen !== m.prompts && ` · ${getal.format(m.aanroepen)} aanroepen`}
          </span>
          <span className="ml-auto tabular-nums">
            <Aantal n={tokensIn(m)} /> in
            {m.cacheLezen > 0 && (
              <span className="text-muted-foreground">
                {" "}
                (<Aantal n={m.cacheLezen} /> uit cache)
              </span>
            )}{" "}
            · <Aantal n={m.uitvoer} /> uit · {m.kosten === null ? "prijs onbekend" : dollars(m.kosten)}
          </span>
        </li>
      ))}
    </ul>
  );
}

function PlekDetail({ plek }: { plek: PlekRegel }) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-heading uppercase tracking-wide">{plek.naam}</span>
        {plek.nu ? (
          <span className="text-xs text-muted-foreground">
            Nu: {plek.nu.naam} ({plek.nu.gekozen ? "gekozen" : "standaard"})
          </span>
        ) : (
          <span className="tag tag--outlined">Niet meer in de Model garden</span>
        )}
        {plek.nu && (
          <Link
            href={`${MODEL_GARDEN}#plek-${plek.id}`}
            className="ml-auto inline-flex items-center gap-1 text-xs underline underline-offset-2 hover:text-foreground"
          >
            Model wijzigen in de Model garden
            <ArrowRight className="h-3 w-3" />
          </Link>
        )}
      </div>
      <p className="text-xs text-muted-foreground">{plek.beschrijving}</p>
      {plek.modellen.length === 0 ? (
        <p className="text-sm text-muted-foreground">Geen prompts in deze periode.</p>
      ) : (
        <ModelRegels modellen={plek.modellen} />
      )}
    </div>
  );
}

type Kolom = "naam" | "prompts" | "in" | "uit" | "kosten" | "laatst";

const KOLOMMEN: SortAccessors<ToolModelRij, Kolom> = {
  naam: (r) => r.naam,
  prompts: (r) => r.prompts,
  in: (r) => tokensIn(r),
  uit: (r) => r.uitvoer,
  kosten: (r) => r.kosten ?? -1,
  laatst: (r) => r.laatst,
};

/** De modellen die antwoordden; zonder prompts het model van nu, licht. */
function ModelCel({ rij }: { rij: ToolModelRij }) {
  if (rij.modellen.length > 0) return <>{rij.modellen.map((m) => kortModel(m.naam)).join(", ")}</>;
  const nu = [...new Set(rij.plekken.map((p) => p.nu?.naam).filter((n): n is string => Boolean(n)))];
  return <span className="text-muted-foreground">{nu.map(kortModel).join(", ") || "—"}</span>;
}

function ToolTabel({ rapport }: { rapport: ModelRapport }) {
  const { sort, toggle } = useTableSort<Kolom>("in");
  const [open, setOpen] = useState<string | null>(null);
  const rijen = useMemo(() => sortRows(rapport.tools, KOLOMMEN[sort.key], sort.dir), [rapport.tools, sort]);

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-3 p-4">
        <h3 className="text-lg">Per tool</h3>
        <p className="text-xs text-muted-foreground">Klik op een tool voor de plekken, de modellen en de link naar de Model garden.</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-y border-border bg-muted/40">
            <tr>
              <SortHeader label="Tool" sortKey="naam" sort={sort} onSort={toggle} align="left" firstDir="asc" />
              <SortHeader label="Prompts" sortKey="prompts" sort={sort} onSort={toggle} />
              <SortHeader label="Tokens in" sortKey="in" sort={sort} onSort={toggle} />
              <SortHeader label="Tokens uit" sortKey="uit" sort={sort} onSort={toggle} />
              <SortHeader label="Kosten" sortKey="kosten" sort={sort} onSort={toggle} />
              <th className="px-4 py-3 text-left font-heading uppercase tracking-wide text-xs">Model</th>
              <SortHeader label="Laatst" sortKey="laatst" sort={sort} onSort={toggle} />
            </tr>
          </thead>
          <tbody>
            {rijen.map((r) => (
              <Fragment key={r.tool}>
                <tr
                  className={`border-b border-border hover:bg-muted/30 cursor-pointer ${r.prompts === 0 ? "text-muted-foreground" : ""}`}
                  onClick={() => setOpen(open === r.tool ? null : r.tool)}
                >
                  <td className="px-4 py-2">
                    <span className="inline-flex items-center gap-1.5">
                      {open === r.tool ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                      {r.naam}
                    </span>
                    {r.plekken.length > 1 && <p className="pl-5 text-xs text-muted-foreground">{r.plekken.map((p) => p.naam).join(" · ")}</p>}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums whitespace-nowrap">
                    {getal.format(r.prompts)} <Verschil nu={r.prompts} vorige={r.promptsVorige} />
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    <Aantal n={tokensIn(r)} />
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    <Aantal n={r.uitvoer} />
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums whitespace-nowrap" title={r.kostenOnvolledig ? "Zonder de modellen met een onbekende prijs" : undefined}>
                    {r.prompts === 0 ? "—" : dollars(r.kosten, r.kostenOnvolledig)}
                  </td>
                  <td className="px-4 py-2">
                    <ModelCel rij={r} />
                  </td>
                  <td className="px-4 py-2 text-right whitespace-nowrap">{r.laatst ? dagKort(r.laatst) : "—"}</td>
                </tr>
                {open === r.tool && (
                  <tr className="border-b border-border">
                    <td colSpan={7} className="p-0">
                      <div className="space-y-4 bg-muted/40 p-4">
                        {r.plekken.map((p) => (
                          <PlekDetail key={p.id} plek={p} />
                        ))}
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function PerModel({ rapport }: { rapport: ModelRapport }) {
  const totaal = rapport.modellen.reduce((s, m) => s + tokensIn(m) + m.uitvoer, 0);
  return (
    <Card className="overflow-hidden">
      <div className="p-4">
        <h3 className="text-lg">Per model</h3>
      </div>
      {rapport.modellen.length === 0 ? (
        <p className="px-4 pb-4 text-sm text-muted-foreground">Geen prompts in deze periode.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-y border-border bg-muted/40">
              <tr>
                {["Model", "Prompts", "Aanroepen", "Tokens in", "Uit cache", "Tokens uit", "Kosten", "Aandeel"].map((kop, i) => (
                  <th key={kop} className={`px-4 py-3 font-heading uppercase tracking-wide text-xs ${i === 0 ? "text-left" : "text-right"}`}>
                    {kop}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rapport.modellen.map((m) => (
                <tr key={m.model} className="border-b border-border last:border-0">
                  <td className="px-4 py-2">
                    <div>{m.naam}</div>
                    <div className="font-mono text-xs text-muted-foreground">{m.model}</div>
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">{getal.format(m.prompts)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{getal.format(m.aanroepen)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    <Aantal n={tokensIn(m)} />
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    <Aantal n={m.cacheLezen} />
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    <Aantal n={m.uitvoer} />
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">{m.kosten === null ? "prijs onbekend" : dollars(m.kosten)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    {totaal === 0 ? "—" : `${Math.round(((tokensIn(m) + m.uitvoer) / totaal) * 100)}%`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

export function ModelgebruikBeheer() {
  const [periode, setPeriode] = useState<Periode>(30);
  const [data, setData] = useState<Data | null>(null);
  const [fout, setFout] = useState<string | null>(null);
  const [bezig, setBezig] = useState<"laden" | "bijwerken" | null>("laden");

  const laad = useCallback(async (p: Periode) => {
    setBezig("laden");
    setFout(null);
    try {
      const res = await fetch(`/api/beheer/gebruik/modellen?periode=${p}`, { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Het modelgebruik kon niet worden geladen.");
      setData(json as Data);
    } catch (err) {
      setFout(err instanceof Error ? err.message : "Het modelgebruik kon niet worden geladen.");
    } finally {
      setBezig(null);
    }
  }, []);

  useEffect(() => {
    void laad(periode);
  }, [laad, periode]);

  async function bijwerken() {
    setBezig("bijwerken");
    setFout(null);
    try {
      const res = await fetch("/api/cron/gebruik", { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Bijwerken is mislukt.");
    } catch (err) {
      setFout(err instanceof Error ? err.message : "Bijwerken is mislukt.");
    }
    await laad(periode);
  }

  const rapport = data?.rapport;
  /** Er is nog nooit iets opgeteld: uitleg in plaats van nullen. */
  const nogGeenCijfers = rapport?.metenSinds === null;
  const knopBijwerken = (
    <Button size="sm" variant="outline" disabled={bezig !== null} onClick={bijwerken} className="gap-1.5 font-heading uppercase tracking-wide">
      {bezig ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
      Nu bijwerken
    </Button>
  );

  return (
    <div className="space-y-4">
      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg">Modelgebruik</h3>
              {data?.omgeving === "test" && <span className="tag tag--outlined">Testomgeving</span>}
            </div>
            <p className="text-sm text-muted-foreground">
              Per tool hoeveel prompts er naar Claude gingen, hoeveel tokens dat kostte en welk model antwoordde. Dit telt altijd,
              ook als meten bij Tools uit staat: er wordt geen collega bewaard, alleen de plek, het model en de tokens.
            </p>
          </div>
          <Button asChild size="sm" variant="outline" className="gap-1.5 font-heading uppercase tracking-wide">
            <Link href={MODEL_GARDEN}>
              <Sprout className="h-3.5 w-3.5" />
              Naar de Model garden
            </Link>
          </Button>
        </div>
      </Card>

      {nogGeenCijfers && (
        <Card className="p-5 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h3 className="text-base">Nog geen cijfers</h3>
            <p className="text-sm text-muted-foreground">
              Elke prompt telt vanaf nu mee. De eerste cijfers staan hier binnen een kwartier, of meteen met Nu bijwerken.
            </p>
          </div>
          {knopBijwerken}
        </Card>
      )}

      {rapport && !nogGeenCijfers && (
        <div className="flex flex-wrap items-center gap-2">
          {PERIODES.map((p) => (
            <Button
              key={p}
              size="sm"
              variant={p === periode ? "default" : "outline"}
              onClick={() => setPeriode(p)}
              className="font-heading uppercase tracking-wide"
            >
              {p} dagen
            </Button>
          ))}
          <span className="text-xs text-muted-foreground ml-2">
            Bijgewerkt {moment(data?.status?.bijgewerktOp)}
            {rapport.metenSinds ? ` · cijfers sinds ${dagKort(rapport.metenSinds)}` : ""}
          </span>
          <span className="ml-auto">{knopBijwerken}</span>
        </div>
      )}

      {!data && bezig === "laden" && (
        <div className="flex items-center gap-2 text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Modelgebruik laden…
        </div>
      )}

      {fout && <p className="alert alert--error">{fout}</p>}

      {rapport && !nogGeenCijfers && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi label="Prompts" waarde={getal.format(rapport.kpi.prompts.nu)} nu={rapport.kpi.prompts.nu} vorige={rapport.kpi.prompts.vorige} uitleg={`Vragen en opdrachten aan Claude in ${periode} dagen`} />
            <Kpi label="Tokens in" waarde={<Aantal n={rapport.kpi.tokensIn.nu} />} nu={rapport.kpi.tokensIn.nu} vorige={rapport.kpi.tokensIn.vorige} uitleg="Wat het model las, ook uit de cache" />
            <Kpi label="Tokens uit" waarde={<Aantal n={rapport.kpi.tokensUit.nu} />} nu={rapport.kpi.tokensUit.nu} vorige={rapport.kpi.tokensUit.vorige} uitleg="Wat het model schreef, met het denkwerk" />
            <Kpi
              label="Kosten"
              waarde={dollars(rapport.kpi.kosten.nu, rapport.kostenOnvolledig)}
              nu={rapport.kpi.kosten.nu}
              vorige={rapport.kpi.kosten.vorige}
              uitleg="Indicatief, in dollar"
            />
          </div>

          <ToolTabel rapport={rapport} />
          <PerModel rapport={rapport} />

          <p className="text-xs text-muted-foreground">
            Eén prompt is één vraag of opdracht; die kan uit meer aanroepen bestaan, zoals de tool-rondes van de assistent of een nieuwe
            poging. De kosten zijn indicatief: de prijzen uit de Model garden, met cache lezen tegen 10% en cache schrijven tegen 125%
            van de invoerprijs.{rapport.kostenOnvolledig ? " Een + betekent dat er ook een model zonder bekende prijs bij zat." : ""} De
            rekening zelf staat in de Anthropic Console.
          </p>
        </>
      )}
    </div>
  );
}
