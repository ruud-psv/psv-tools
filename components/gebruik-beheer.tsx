"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronDown, ChevronRight, Cpu, Download, LayoutGrid, Loader2, RefreshCw, ShieldCheck } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import tokens from "@psv/branding/tokens/tokens.json";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ModelgebruikBeheer } from "@/components/modelgebruik-beheer";
import type { BijwerkStatus } from "@/lib/gebruik/bijwerken";
import type { Periode, Rapport, ToolRij } from "@/lib/gebruik/rapport";
import type { GebruikInstellingen } from "@/lib/gebruik/types";
import { SortHeader, sortRows, useTableSort, type SortAccessors } from "@/lib/table-sort";

/**
 * Beheer > Gebruik, met twee onderdelen:
 *
 * - **Tools**: hoe PSV Tools wordt gebruikt, per tool. Alleen totalen, nooit
 *   per persoon. Met de schakelaar om meten aan te zetten (standaard uit).
 * - **Modelgebruik** (`?tab=gebruik&weergave=modellen`): per tool de prompts,
 *   tokens en modellen van Claude (`components/modelgebruik-beheer.tsx`).
 *
 * Zie `docs/gebruik.md` en `app/api/beheer/gebruik`.
 */

interface Data {
  instellingen: GebruikInstellingen;
  status: BijwerkStatus | null;
  rapport: Rapport;
  omgeving: "productie" | "test";
}

const getal = new Intl.NumberFormat("nl-NL");
const PERIODES: Periode[] = [7, 30, 90];
const ROOD = tokens.color.red.primary;
const GOUD = tokens.color.gold;

function dagKort(dag: string): string {
  return new Date(`${dag}T12:00:00Z`).toLocaleDateString("nl-NL", { day: "numeric", month: "short" });
}

function moment(iso: string | undefined | null): string {
  if (!iso) return "nog nooit";
  return new Date(iso).toLocaleString("nl-NL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** Verschil met de vorige periode, als tekst. */
function verschil(nu: number, vorige: number): string | null {
  if (vorige === 0) return nu === 0 ? null : "nieuw";
  const pct = Math.round(((nu - vorige) / vorige) * 100);
  return `${pct > 0 ? "+" : ""}${pct}%`;
}

function Verschil({ nu, vorige }: { nu: number; vorige: number }) {
  const tekst = verschil(nu, vorige);
  if (!tekst) return null;
  const kleur = tekst === "0%" ? "text-muted-foreground" : nu > vorige ? "text-success" : "text-psv-red-primary";
  return <span className={`text-xs tabular-nums ${kleur}`}>{tekst}</span>;
}

function Kpi({ label, nu, vorige, uitleg }: { label: string; nu: number; vorige: number; uitleg: string }) {
  return (
    <Card className="p-4 space-y-1">
      <p className="label text-xs text-muted-foreground">{label}</p>
      <div className="flex items-baseline gap-2">
        <p className="font-heading text-3xl tabular-nums">{getal.format(nu)}</p>
        <Verschil nu={nu} vorige={vorige} />
      </div>
      <p className="text-xs text-muted-foreground">{uitleg}</p>
    </Card>
  );
}

type Kolom = "naam" | "weergaven" | "gebruikers" | "acties" | "nieuw" | "laatst";

const KOLOMMEN: SortAccessors<ToolRij, Kolom> = {
  naam: (r) => r.naam,
  weergaven: (r) => r.weergaven,
  gebruikers: (r) => r.gebruikers,
  acties: (r) => r.acties,
  nieuw: (r) => r.nieuw,
  laatst: (r) => r.laatstGebruikt,
};

/** "Copy gegenereerd" van "copy gegenereerd"; afkortingen zoals UTM blijven staan. */
function hoofdletter(tekst: string): string {
  return tekst.charAt(0).toUpperCase() + tekst.slice(1);
}

/** Wat er in een tool gebeurde, als één regel: "361× copy gegenereerd · 51× vervolgvraag gesteld". */
function watGebeurde(rij: ToolRij, max = 3): string {
  return rij.events
    .slice(0, max)
    .map((ev) => `${getal.format(ev.aantal)}× ${ev.label}`)
    .join(" · ");
}

function csv(rijen: ToolRij[], rapport: Rapport): string {
  const kop = ["Tool", "Pad", "Weergaven", "Weergaven vorige periode", "Collega's", "Collega's vorige periode", "Acties", "Acties vorige periode", "Wat er gebeurde", "Nieuw", "Terugkerend", "Laatst gebruikt"];
  const regels = rijen.map((r) =>
    [r.naam, r.tool, r.weergaven, r.weergavenVorige, r.gebruikers, r.gebruikersVorige, r.acties, r.actiesVorige, r.events.map((ev) => `${ev.aantal}× ${ev.label}`).join(", "), r.nieuw, r.terugkerend, r.laatstGebruikt ?? ""]
      .map((w) => `"${String(w).replace(/"/g, '""')}"`)
      .join(";")
  );
  return [`"Gebruik PSV Tools ${rapport.periode.van} t/m ${rapport.periode.tot}"`, kop.join(";"), ...regels].join("\n");
}

function downloadCsv(rijen: ToolRij[], rapport: Rapport) {
  const blob = new Blob([`﻿${csv(rijen, rapport)}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `gebruik-psv-tools-${rapport.periode.van}-${rapport.periode.tot}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function ToolDetail({ rij }: { rij: ToolRij }) {
  return (
    <div className="grid gap-4 p-4 md:grid-cols-2 bg-muted/40">
      <div className="space-y-2">
        <p className="label text-xs text-muted-foreground">Wat er gebeurde</p>
        {rij.events.length === 0 ? (
          <p className="text-sm text-muted-foreground">Geen acties in deze periode.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {rij.events.map((ev) => (
              <li key={ev.naam}>
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className="font-bold">{hoofdletter(ev.label)}</span>
                  <span className="ml-auto tabular-nums">
                    {getal.format(ev.aantal)}× · {getal.format(ev.gebruikers)} {ev.gebruikers === 1 ? "collega" : "collega's"}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">{ev.omschrijving}</p>
                {Object.entries(ev.eig).map(([sleutel, waarden]) => (
                  <p key={sleutel} className="text-xs text-muted-foreground">
                    {waarden.map((w) => `${getal.format(w.aantal)}× ${w.naam}`).join(", ")}
                  </p>
                ))}
              </li>
            ))}
          </ul>
        )}
        {rij.nietGebeurd.length > 0 && (
          <p className="text-xs text-muted-foreground">Niet gebeurd in deze periode: {rij.nietGebeurd.join(", ")}.</p>
        )}
      </div>
      <div className="space-y-2">
        <p className="label text-xs text-muted-foreground">Pagina&apos;s</p>
        {rij.paden.length === 0 ? (
          <p className="text-sm text-muted-foreground">Geen weergaven in deze periode.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {rij.paden.slice(0, 15).map((p) => (
              <li key={p.pad} className="flex gap-2">
                <code className="text-xs truncate">{p.pad}</code>
                <span className="ml-auto tabular-nums">{getal.format(p.aantal)}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-muted-foreground">
          {getal.format(rij.nieuw)} nieuw en {getal.format(rij.terugkerend)} terugkerend in deze periode.
        </p>
      </div>
    </div>
  );
}

function ToolTabel({ rapport }: { rapport: Rapport }) {
  const { sort, toggle } = useTableSort<Kolom>("weergaven");
  const [open, setOpen] = useState<string | null>(null);
  const [alles, setAlles] = useState(false);
  const zichtbaar = useMemo(() => {
    const rijen = alles ? rapport.tools : rapport.tools.filter((r) => r.soort === "tool");
    return sortRows(rijen, KOLOMMEN[sort.key], sort.dir);
  }, [rapport.tools, alles, sort]);

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-3 p-4">
        <h3 className="text-lg">Per tool</h3>
        <label className="ml-auto inline-flex items-center gap-2 text-sm">
          <input type="checkbox" checked={alles} onChange={(e) => setAlles(e.target.checked)} />
          Ook overzicht, Beheer en deellinks
        </label>
        <Button size="sm" variant="outline" onClick={() => downloadCsv(zichtbaar, rapport)} className="gap-1.5 font-heading uppercase tracking-wide">
          <Download className="h-3.5 w-3.5" />
          CSV
        </Button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-y border-border bg-muted/40">
            <tr>
              <SortHeader label="Tool" sortKey="naam" sort={sort} onSort={toggle} align="left" firstDir="asc" />
              <SortHeader label="Weergaven" sortKey="weergaven" sort={sort} onSort={toggle} />
              <SortHeader label="Collega's" sortKey="gebruikers" sort={sort} onSort={toggle} />
              <SortHeader label="Acties" sortKey="acties" sort={sort} onSort={toggle} />
              <SortHeader label="Nieuw" sortKey="nieuw" sort={sort} onSort={toggle} />
              <SortHeader label="Laatst" sortKey="laatst" sort={sort} onSort={toggle} />
            </tr>
          </thead>
          <tbody>
            {zichtbaar.map((r) => (
              <Fragment key={r.tool}>
                <tr className="border-b border-border hover:bg-muted/30 cursor-pointer" onClick={() => setOpen(open === r.tool ? null : r.tool)}>
                  <td className="px-4 py-2">
                    <span className="inline-flex items-center gap-1.5">
                      {open === r.tool ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                      {r.naam}
                      {r.zonderGebruik90 && <span className="tag tag--outlined">90 dagen niet gebruikt</span>}
                    </span>
                    {r.events.length > 0 && <p className="pl-5 text-xs text-muted-foreground">{watGebeurde(r)}</p>}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    {getal.format(r.weergaven)} <Verschil nu={r.weergaven} vorige={r.weergavenVorige} />
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    {r.soort === "deellink" ? "—" : getal.format(r.gebruikers)}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    {getal.format(r.acties)} <Verschil nu={r.acties} vorige={r.actiesVorige} />
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">{r.soort === "deellink" ? "—" : getal.format(r.nieuw)}</td>
                  <td className="px-4 py-2 text-right whitespace-nowrap">{r.laatstGebruikt ? dagKort(r.laatstGebruikt) : "—"}</td>
                </tr>
                {open === r.tool && (
                  <tr className="border-b border-border">
                    <td colSpan={6} className="p-0">
                      <ToolDetail rij={r} />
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

function Lijst({ titel, leeg, regels }: { titel: string; leeg: string; regels: { sleutel: string; tekst: string; aantal: number }[] }) {
  return (
    <Card className="p-4 space-y-2">
      <h3 className="text-base">{titel}</h3>
      {regels.length === 0 ? (
        <p className="text-sm text-muted-foreground">{leeg}</p>
      ) : (
        <ul className="space-y-1 text-sm">
          {regels.slice(0, 10).map((r) => (
            <li key={r.sleutel} className="flex gap-2">
              <span className="truncate">{r.tekst}</span>
              <span className="ml-auto tabular-nums">{getal.format(r.aantal)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

type Weergave = "tools" | "modellen";

export function GebruikBeheer() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [weergave, setWeergave] = useState<Weergave>(searchParams.get("weergave") === "modellen" ? "modellen" : "tools");

  function kies(value: string) {
    const nieuw: Weergave = value === "modellen" ? "modellen" : "tools";
    setWeergave(nieuw);
    router.replace(`${pathname}?tab=gebruik${nieuw === "modellen" ? "&weergave=modellen" : ""}`, { scroll: false });
  }

  return (
    <Tabs value={weergave} onValueChange={kies}>
      <TabsList className="mb-2">
        <TabsTrigger value="tools" className="gap-2 font-heading uppercase tracking-wide">
          <LayoutGrid className="h-4 w-4" />
          Tools
        </TabsTrigger>
        <TabsTrigger value="modellen" className="gap-2 font-heading uppercase tracking-wide">
          <Cpu className="h-4 w-4" />
          Modelgebruik
        </TabsTrigger>
      </TabsList>
      <TabsContent value="tools">
        <ToolGebruik />
      </TabsContent>
      <TabsContent value="modellen">
        <ModelgebruikBeheer />
      </TabsContent>
    </Tabs>
  );
}

function ToolGebruik() {
  const [periode, setPeriode] = useState<Periode>(30);
  const [data, setData] = useState<Data | null>(null);
  const [fout, setFout] = useState<string | null>(null);
  const [bezig, setBezig] = useState<"laden" | "opslaan" | "bijwerken" | null>("laden");

  const laad = useCallback(async (p: Periode) => {
    setBezig("laden");
    setFout(null);
    try {
      const res = await fetch(`/api/beheer/gebruik?periode=${p}`, { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "De cijfers konden niet worden geladen.");
      setData(json as Data);
    } catch (err) {
      setFout(err instanceof Error ? err.message : "De cijfers konden niet worden geladen.");
    } finally {
      setBezig(null);
    }
  }, []);

  useEffect(() => {
    void laad(periode);
  }, [laad, periode]);

  async function zet(wijziging: Partial<GebruikInstellingen>) {
    if (wijziging.aan === true && !window.confirm("Meten aanzetten? Vanaf dan telt PSV Tools per tool de weergaven en acties, alleen als totalen.")) return;
    setBezig("opslaan");
    setFout(null);
    try {
      const res = await fetch("/api/beheer/gebruik", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(wijziging),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Opslaan is mislukt.");
      setData((d) => (d ? { ...d, instellingen: json.instellingen } : d));
    } catch (err) {
      setFout(err instanceof Error ? err.message : "Opslaan is mislukt.");
    } finally {
      setBezig(null);
    }
  }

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
  const instellingen = data?.instellingen;
  const trend = useMemo(() => rapport?.trend.map((t) => ({ ...t, label: dagKort(t.dag) })) ?? [], [rapport]);
  const uren = useMemo(() => rapport?.uren.map((aantal, uur) => ({ uur: `${uur}`, aantal })) ?? [], [rapport]);
  /** Er is nog nooit iets opgeteld: geen lege grafieken en nullen, maar uitleg. */
  const nogGeenCijfers = rapport?.metenSinds === null;

  return (
    <div className="space-y-4">
      <Card className="p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg">Meten</h3>
              {instellingen && (
                <span className={`tag ${instellingen.aan ? "" : "tag--black"}`}>{instellingen.aan ? "Aan" : "Uit"}</span>
              )}
              {data?.omgeving === "test" && <span className="tag tag--outlined">Testomgeving</span>}
            </div>
            <p className="text-sm text-muted-foreground">
              Telt per tool hoe vaak hij wordt geopend, door hoeveel collega&apos;s, en wat er gebeurt: copy gegenereerd, export
              gedownload, vraag beantwoord. Alleen
              totalen: er is geen overzicht per persoon, en er wordt geen naam, e-mailadres of ingetypte tekst bewaard.
            </p>
            {instellingen?.gewijzigdOp && (
              <p className="text-xs text-muted-foreground">
                Laatst gewijzigd {moment(instellingen.gewijzigdOp)}
                {instellingen.gewijzigdDoor ? ` door ${instellingen.gewijzigdDoor}` : ""}.
              </p>
            )}
          </div>
          {instellingen && (
            <div className="flex flex-col items-end gap-2">
              <Button
                size="sm"
                variant={instellingen.aan ? "outline" : "default"}
                disabled={bezig !== null}
                onClick={() => zet({ aan: !instellingen.aan })}
                className="gap-1.5 font-heading uppercase tracking-wide"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                {instellingen.aan ? "Meten uitzetten" : "Meten aanzetten"}
              </Button>
              <label className="inline-flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={instellingen.adminsMeetellen}
                  disabled={bezig !== null}
                  onChange={(e) => zet({ adminsMeetellen: e.target.checked })}
                />
                Admins tellen mee
              </label>
            </div>
          )}
        </div>
        {instellingen && !instellingen.aan && (
          <p className="alert alert--warning mb-0">
            Meten staat uit: er wordt niets bewaard.
          </p>
        )}
      </Card>

      {nogGeenCijfers && instellingen && (
        <Card className="p-5 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h3 className="text-base">Nog geen cijfers</h3>
            <p className="text-sm text-muted-foreground">
              {instellingen.aan
                ? "Meten staat aan. De eerste cijfers staan hier binnen een kwartier, of meteen met Nu bijwerken."
                : "Zodra meten aanstaat, zie je hier per tool hoe vaak hij wordt gebruikt."}
            </p>
          </div>
          {instellingen.aan && (
            <Button size="sm" variant="outline" disabled={bezig !== null} onClick={bijwerken} className="gap-1.5 font-heading uppercase tracking-wide">
              {bezig === "bijwerken" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              Nu bijwerken
            </Button>
          )}
        </Card>
      )}

      {!nogGeenCijfers && (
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
            {rapport?.metenSinds ? ` · cijfers sinds ${dagKort(rapport.metenSinds)}` : ""}
          </span>
          <Button size="sm" variant="outline" disabled={bezig !== null} onClick={bijwerken} className="ml-auto gap-1.5 font-heading uppercase tracking-wide">
            {bezig === "bijwerken" || bezig === "laden" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            Nu bijwerken
          </Button>
        </div>
      )}

      {fout && <p className="alert alert--error">{fout}</p>}

      {rapport && !nogGeenCijfers && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Kpi label="Actieve collega's" nu={rapport.kpi.actief.nu} vorige={rapport.kpi.actief.vorige} uitleg={`Deden iets in de afgelopen ${periode} dagen`} />
            <Kpi label="Per dag" nu={rapport.kpi.gemiddeldPerDag.nu} vorige={rapport.kpi.gemiddeldPerDag.vorige} uitleg="Gemiddeld aantal actieve collega's" />
            <Kpi label="Weergaven" nu={rapport.kpi.weergaven.nu} vorige={rapport.kpi.weergaven.vorige} uitleg="Geopende pagina's" />
            <Kpi label="Acties" nu={rapport.kpi.acties.nu} vorige={rapport.kpi.acties.vorige} uitleg="Keer dat iemand iets deed in een tool" />
            <Kpi label="Nieuw" nu={rapport.kpi.nieuw.nu} vorige={rapport.kpi.nieuw.vorige} uitleg="Collega's voor het eerst in Tools" />
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="p-4 lg:col-span-2 space-y-2">
              <h3 className="text-base">Per dag</h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={trend} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                    <CartesianGrid stroke="hsl(var(--border))" strokeOpacity={0.6} vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} tickLine={false} />
                    <YAxis yAxisId="links" allowDecimals={false} width={36} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={false} />
                    <YAxis yAxisId="rechts" orientation="right" allowDecimals={false} width={44} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={false} />
                    <Tooltip />
                    <Line yAxisId="links" type="monotone" dataKey="actief" name="Actieve collega's" stroke={ROOD} strokeWidth={2} dot={false} isAnimationActive={false} />
                    <Line yAxisId="rechts" type="monotone" dataKey="weergaven" name="Weergaven" stroke={GOUD} strokeWidth={2} dot={false} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <p className="text-xs text-muted-foreground">Actieve collega&apos;s (rood, links) en weergaven (goud, rechts). Vandaag telt tot de laatste update.</p>
            </Card>
            <Card className="p-4 space-y-2">
              <h3 className="text-base">Over de dag</h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={uren} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                    <CartesianGrid stroke="hsl(var(--border))" strokeOpacity={0.6} vertical={false} />
                    <XAxis dataKey="uur" interval={2} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} tickLine={false} />
                    <YAxis allowDecimals={false} width={36} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={false} />
                    <Tooltip />
                    <Bar dataKey="aantal" name="Weergaven en acties" fill={ROOD} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <p className="text-xs text-muted-foreground">Weergaven en acties per uur, Nederlandse tijd.</p>
            </Card>
          </div>

          <ToolTabel rapport={rapport} />

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <Lijst
              titel="Geen toegang"
              leeg="Niemand probeerde een tool te openen zonder toegang."
              regels={rapport.signalen.toegangGeweigerd.map((s) => ({ sleutel: s.tool, tekst: s.naam, aantal: s.aantal }))}
            />
            <Lijst
              titel="Foutmeldingen"
              leeg="Geen pagina's die vastliepen."
              regels={rapport.signalen.fouten.map((s) => ({ sleutel: s.tool, tekst: s.naam, aantal: s.aantal }))}
            />
            <Lijst
              titel="Wat is er nieuw"
              leeg="Nog niemand klikte op Probeer het."
              regels={rapport.signalen.nieuwGeklikt.map((s) => ({ sleutel: s.melding, tekst: s.titel, aantal: s.aantal }))}
            />
            <Lijst
              titel="Deellinks bekeken"
              leeg="Geen deellinks geopend."
              regels={rapport.signalen.deellinks.map((s) => ({ sleutel: s.tool, tekst: s.naam, aantal: s.aantal }))}
            />
          </div>

          <Card className="p-4 space-y-2">
            <h3 className="text-base">Komen collega&apos;s terug?</h3>
            <div className="grid gap-3 sm:grid-cols-3">
              {rapport.retentie.map((r) => (
                <div key={r.week}>
                  <p className="label text-xs text-muted-foreground">Na {r.week} {r.week === 1 ? "week" : "weken"}</p>
                  <p className="font-heading text-2xl tabular-nums">{r.cohort === 0 ? "—" : `${Math.round((r.terug / r.cohort) * 100)}%`}</p>
                  <p className="text-xs text-muted-foreground">
                    {r.cohort === 0 ? "Nog te kort gemeten." : `${getal.format(r.terug)} van ${getal.format(r.cohort)} collega's kwamen in die week terug.`}
                  </p>
                </div>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              Van wie in de laatste 180 dagen voor het eerst Tools gebruikte: hoeveel deden er 1, 4 en 12 weken later weer iets.
            </p>
          </Card>
        </>
      )}
    </div>
  );
}
