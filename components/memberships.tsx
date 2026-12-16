"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AlertTriangle, Download, Loader2 } from "lucide-react";
import tokens from "@psv/branding/tokens/tokens.json";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDateTime, number, percent, share, Stat } from "@/components/ticketing-stadion-parts";
import { track } from "@/lib/gebruik/client";
import type { MembershipGroupSummary, MembershipSummary, MonthPoint, Outcomes, RenewalStats } from "@/lib/memberships/analysis";
import type { MembershipStatus } from "@/lib/memberships/status";

/**
 * Memberships uit Ringside: leden, aanwas, verlenging en uitval per
 * membership. De cijfers rekent de uurcron van Ringside uit
 * (`lib/memberships/`); deze pagina leest alleen de samenvatting.
 */

interface Payload {
  status: MembershipStatus;
  summary: MembershipSummary | null;
}

/** Rood is het onderwerp, grijs is context (gestopt, nog open). */
const RED = tokens.color.red.primary;
const RED_LIGHT = tokens.color.red.light;
const GRAY = tokens.color.gray["10"];
const GRAY_LIGHT = tokens.color.gray["08"];
const AXIS_TICK = { fontSize: 10, fill: "hsl(var(--muted-foreground))" };
/** Een smalle rand in de kleur van de kaart: ruimte tussen gestapelde stukken. */
const GAP = { stroke: "hsl(var(--card))", strokeWidth: 2 };

type Range = "24" | "alles";

function monthLabel(month: string, long = false): string {
  const date = new Date(`${month}-15T12:00:00Z`);
  return date.toLocaleDateString("nl-NL", { month: long ? "long" : "short", year: long ? "numeric" : "2-digit", timeZone: "UTC" });
}

function dayLabel(day: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

function signed(value: number): string {
  return `${value > 0 ? "+" : value < 0 ? "−" : ""}${number.format(Math.abs(value))}`;
}

function rateText(stats: RenewalStats): string {
  return stats.rate === null ? "–" : percent.format(stats.rate);
}

function ChartTooltip({ title, lines }: { title: string; lines: { label: string; value: string; color?: string }[] }) {
  return (
    <div className="rounded-md border border-border bg-background px-3 py-2 text-xs shadow-sm">
      <p className="font-heading uppercase tracking-wide">{title}</p>
      {lines.map((line) => (
        <p key={line.label} className="mt-0.5 flex items-center gap-1.5 text-muted-foreground">
          {line.color && <span className="h-2 w-2 rounded-sm" style={{ background: line.color }} />}
          {line.label}: <span className="text-foreground">{line.value}</span>
        </p>
      ))}
    </div>
  );
}

function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm" style={{ background: item.color }} />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

function ActiveChart({ months }: { months: MonthPoint[] }) {
  return (
    <div className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={months} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="hsl(var(--border))" strokeOpacity={0.6} vertical={false} />
          <XAxis dataKey="month" tickFormatter={(m: string) => monthLabel(m)} minTickGap={24} tickLine={false} axisLine={{ stroke: "hsl(var(--border))" }} tick={AXIS_TICK} />
          <YAxis allowDecimals={false} width={56} tickLine={false} axisLine={false} tick={AXIS_TICK} tickFormatter={(v: number) => number.format(v)} />
          <Tooltip
            content={({ active, payload }) => {
              const row = active ? (payload?.[0]?.payload as MonthPoint | undefined) : undefined;
              return row ? (
                <ChartTooltip
                  title={monthLabel(row.month, true)}
                  lines={[
                    { label: "Leden", value: number.format(row.active) },
                    { label: "Waarvan betaald", value: `${number.format(row.activePaid)} (${share(row.activePaid, row.active)})` },
                  ]}
                />
              ) : null;
            }}
          />
          <Area type="monotone" dataKey="active" stroke={RED} strokeWidth={2} fill={RED} fillOpacity={0.12} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

function IntakeChart({ months }: { months: MonthPoint[] }) {
  return (
    <div className="space-y-2">
      <Legend items={[{ label: "Nieuw", color: RED }, { label: "Terug na een onderbreking", color: RED_LIGHT }]} />
      <div className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={months} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="hsl(var(--border))" strokeOpacity={0.6} vertical={false} />
            <XAxis dataKey="month" tickFormatter={(m: string) => monthLabel(m)} minTickGap={24} tickLine={false} axisLine={{ stroke: "hsl(var(--border))" }} tick={AXIS_TICK} />
            <YAxis allowDecimals={false} width={56} tickLine={false} axisLine={false} tick={AXIS_TICK} tickFormatter={(v: number) => number.format(v)} />
            <Tooltip
              cursor={{ fill: "hsl(var(--muted))", fillOpacity: 0.5 }}
              content={({ active, payload }) => {
                const row = active ? (payload?.[0]?.payload as MonthPoint | undefined) : undefined;
                return row ? (
                  <ChartTooltip
                    title={monthLabel(row.month, true)}
                    lines={[
                      { label: "Nieuw", value: `${number.format(row.nieuw)} (${number.format(row.nieuwPaid)} betaald)`, color: RED },
                      { label: "Terug", value: number.format(row.terug), color: RED_LIGHT },
                      { label: "Verlengd", value: number.format(row.verlengd) },
                    ]}
                  />
                ) : null;
              }}
            />
            <Bar dataKey="nieuw" stackId="in" fill={RED} {...GAP} maxBarSize={28} isAnimationActive={false} />
            <Bar dataKey="terug" stackId="in" fill={RED_LIGHT} {...GAP} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/** Minder beslist dan dit in een maand: geen punt, want een paar mensen geven dan grote sprongen. */
const MIN_DECIDED = 100;

function minus(a: Outcomes, b: Outcomes): Outcomes {
  return { verlengd: a.verlengd - b.verlengd, gestopt: a.gestopt - b.gestopt, open: a.open - b.open };
}

function decidedRate(o: Outcomes): number | null {
  const decided = o.verlengd + o.gestopt;
  return decided >= MIN_DECIDED ? o.verlengd / decided : null;
}

/**
 * Het verlengpercentage per maand van aflopen: van wat in die maand afliep en
 * waarover beslist is, welk deel verlengde. Betaald en gratis apart, omdat
 * gratis periodes vaak vanzelf opnieuw worden uitgedeeld. Een samenvatting van
 * vóór de splitsing (zonder `eindePaid`) toont één lijn voor alles samen.
 */
/**
 * Of voor iedereen die in deze maand afliep de termijn om te verlengen om is.
 * Daarvoor telt wie al verlengde wel mee en wie gaat stoppen nog niet: het
 * percentage zou dan te hoog uitvallen.
 */
function settled(month: string, today: string, graceDays: number): boolean {
  const [year, m] = month.split("-").map(Number);
  const lastDay = Date.UTC(year, m, 0);
  return lastDay + graceDays * 86_400_000 < Date.parse(`${today}T00:00:00Z`);
}

function RenewalChart({ months, today, graceDays }: { months: MonthPoint[]; today: string; graceDays: number }) {
  const split = months.every((m) => m.eindePaid);
  const rows = months.map((m) => {
    const paid = m.eindePaid ?? null;
    const free = paid ? minus(m.einde, paid) : null;
    const done = settled(m.month, today, graceDays);
    return {
      month: m.month,
      einde: m.einde,
      done,
      paid,
      free,
      paidRate: done && paid ? decidedRate(paid) : null,
      freeRate: done && free ? decidedRate(free) : null,
      allRate: done ? decidedRate(m.einde) : null,
    };
  });
  const hasFree = rows.some((r) => r.freeRate !== null);
  const series = split
    ? [
        { key: "paidRate", label: "Na een betaalde periode", color: RED },
        ...(hasFree ? [{ key: "freeRate", label: "Na een gratis periode", color: GRAY }] : []),
      ]
    : [{ key: "allRate", label: "Alle periodes", color: RED }];
  const outcomeLine = (label: string, o: Outcomes, color: string) => {
    const decided = o.verlengd + o.gestopt;
    const open = o.open ? `, ${number.format(o.open)} nog open` : "";
    return {
      label,
      value: decided
        ? `${share(o.verlengd, decided)} (${number.format(o.verlengd)} van ${number.format(decided)}${open})`
        : o.open
          ? `${number.format(o.open)} nog open`
          : "niets afgelopen",
      color,
    };
  };
  return (
    <div className="space-y-2">
      {series.length > 1 && <Legend items={series} />}
      <div className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ top: 24, right: 16, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="hsl(var(--border))" strokeOpacity={0.6} vertical={false} />
            <XAxis dataKey="month" tickFormatter={(m: string) => monthLabel(m)} minTickGap={24} tickLine={false} axisLine={{ stroke: "hsl(var(--border))" }} tick={AXIS_TICK} />
            <YAxis domain={[0, 1]} ticks={[0, 0.25, 0.5, 0.75, 1]} width={56} tickLine={false} axisLine={false} tick={AXIS_TICK} tickFormatter={(v: number) => percent.format(v)} />
            <Tooltip
              content={({ active, payload }) => {
                const row = active ? (payload?.[0]?.payload as (typeof rows)[number] | undefined) : undefined;
                if (!row) return null;
                const lines =
                  row.paid && row.free
                    ? [outcomeLine("Betaald", row.paid, RED), ...(hasFree ? [outcomeLine("Gratis", row.free, GRAY)] : [])]
                    : [outcomeLine("Verlengd", row.einde, RED)];
                return (
                  <ChartTooltip
                    title={`Afgelopen in ${monthLabel(row.month, true)}`}
                    lines={row.done ? lines : [...lines, { label: "Let op", value: "nog niet compleet, staat niet in de lijn" }]}
                  />
                );
              }}
            />
            {series.map((item) => (
              <Line
                key={item.key}
                type="monotone"
                dataKey={item.key}
                stroke={item.color}
                strokeWidth={2}
                dot={{ r: 4, fill: item.color, stroke: "hsl(var(--card))", strokeWidth: 2 }}
                activeDot={{ r: 5, stroke: "hsl(var(--card))", strokeWidth: 2 }}
                connectNulls
                isAnimationActive={false}
                label={
                  rows.filter((r) => r[item.key as "paidRate"] !== null).length <= 12
                    ? {
                        position: "top",
                        offset: 10,
                        fontSize: 11,
                        fill: "hsl(var(--foreground))",
                        formatter: (v: unknown) => (typeof v === "number" ? percent.format(v) : ""),
                      }
                    : false
                }
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function RankList({ rows, total }: { rows: { key: string; label: string; count: number }[]; total: number }) {
  const highest = Math.max(...rows.map((row) => row.count), 0);
  return (
    <ol className="space-y-1.5">
      {rows.map((row) => (
        <li key={row.key} className="grid grid-cols-[minmax(0,16rem)_1fr_auto] items-center gap-3 text-sm">
          <span className="truncate">{row.label}</span>
          <span className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
            <span className="block h-full bg-psv-red-primary" style={{ width: `${highest ? (row.count / highest) * 100 : 0}%` }} />
          </span>
          <span className="tabular-nums">
            {number.format(row.count)} {total > 0 && <span className="text-muted-foreground">({share(row.count, total)})</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** De cijfers per maand als CSV, met puntkomma's zodat Excel in het Nederlands hem goed opent. */
function downloadCsv(group: MembershipGroupSummary) {
  const head = [
    "maand",
    "leden",
    "waarvan betaald",
    "nieuw",
    "nieuw betaald",
    "terug",
    "verlengd (begin)",
    "afgelopen: verlengd",
    "afgelopen: gestopt",
    "afgelopen: nog open",
    "afgelopen betaald: verlengd",
    "afgelopen betaald: gestopt",
    "afgelopen betaald: nog open",
  ];
  const lines = group.months.map((m) =>
    [m.month, m.active, m.activePaid, m.nieuw, m.nieuwPaid, m.terug, m.verlengd, m.einde.verlengd, m.einde.gestopt, m.einde.open,
      m.eindePaid?.verlengd ?? "", m.eindePaid?.gestopt ?? "", m.eindePaid?.open ?? ""].join(";")
  );
  const blob = new Blob([`﻿${[head.join(";"), ...lines].join("\r\n")}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `memberships-${group.id}-per-maand.csv`;
  link.click();
  URL.revokeObjectURL(url);
  track("export_gedownload");
}

function GroupView({ group, graceDays, today }: { group: MembershipGroupSummary; graceDays: number; today: string }) {
  const [range, setRange] = useState<Range>("24");
  const { kpis } = group;
  const months = range === "24" ? group.months.slice(-24) : group.months;
  const yearDiff = kpis.activeYear === null ? null : kpis.active - kpis.activeYear;
  const historic = kpis.active === 0;
  const tableMonths = [...group.months].reverse();

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>{group.name}</CardTitle>
          {group.description && <p className="text-sm text-muted-foreground">{group.description}</p>}
        </CardHeader>
        <CardContent className="space-y-4">
          {historic && (
            <div className="alert alert--info" role="status">
              Deze membership heeft vandaag geen leden meer. De cijfers hieronder zijn historie
              {group.months.length ? `, van ${monthLabel(group.months[0].month, true)} tot de laatste periode` : ""}.
            </div>
          )}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <Stat
              label="Leden nu"
              value={number.format(kpis.active)}
              hint={kpis.active ? `${number.format(kpis.activePaid)} betaald, ${number.format(kpis.activeFree)} gratis` : undefined}
            />
            <Stat
              label="Een jaar geleden"
              value={kpis.activeYear === null ? "–" : number.format(kpis.activeYear)}
              hint={yearDiff === null ? "nog geen jaar aan data" : `${signed(yearDiff)} sindsdien`}
            />
            <Stat label="Nieuw, 30 dagen" value={number.format(kpis.nieuw30)} hint="nieuw of terug na een onderbreking" />
            {group.openEnded ? (
              <Stat label="Verlengd, 12 maanden" value="n.v.t." hint="de meeste kaarten lopen door zonder einddatum" />
            ) : (
              <Stat
                label="Verlengd, 12 maanden"
                value={rateText(kpis.renewal12)}
                hint={`${number.format(kpis.renewal12.verlengd)} van ${number.format(kpis.renewal12.verlengd + kpis.renewal12.gestopt)}${
                  kpis.renewal12.open ? `; ${number.format(kpis.renewal12.open)} nog open` : ""
                }`}
              />
            )}
            <Stat
              label="Loopt af, 90 dagen"
              value={number.format(kpis.expiring90)}
              hint={`waarvan ${number.format(kpis.expiring30)} binnen 30 dagen`}
            />
          </div>
          {group.products.length > 1 && (
            <div className="space-y-2">
              <h4 className="font-heading text-sm uppercase tracking-wide">Leden per variant</h4>
              <RankList
                rows={group.products.map((p) => ({ key: p.productId, label: p.name, count: p.active }))}
                total={group.products.reduce((sum, p) => sum + p.active, 0)}
              />
              <p className="text-xs text-muted-foreground">
                Wie twee varianten tegelijk heeft, telt hier bij allebei en hierboven één keer.
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
          <CardTitle>Verloop</CardTitle>
          <div className="flex gap-2" role="group" aria-label="Periode">
            {(["24", "alles"] as const).map((value) => (
              <Button
                key={value}
                size="sm"
                variant={range === value ? "default" : "outline"}
                onClick={() => {
                  setRange(value);
                  track("periode_gewijzigd");
                }}
              >
                {value === "24" ? "24 maanden" : "Alles"}
              </Button>
            ))}
          </div>
        </CardHeader>
        <CardContent className="space-y-8">
          <div className="space-y-2">
            <h4 className="font-heading text-sm uppercase tracking-wide">Leden aan het eind van de maand</h4>
            <ActiveChart months={months} />
            <p className="text-xs text-muted-foreground">
              Hoeveel leden er op de laatste dag van elke maand waren. De lopende maand telt tot vandaag.
            </p>
          </div>
          <div className="space-y-2">
            <h4 className="font-heading text-sm uppercase tracking-wide">Aanwas per maand</h4>
            <IntakeChart months={months} />
            <p className="text-xs text-muted-foreground">
              Hoeveel mensen er per maand lid werden: rood wie nog nooit lid was, lichtrood wie na meer dan {graceDays} dagen
              terugkwam. Verlengingen tellen hier niet mee.
            </p>
          </div>
          {!group.openEnded && (
            <div className="space-y-2">
              <h4 className="font-heading text-sm uppercase tracking-wide">Verlengpercentage, per maand van aflopen</h4>
              <RenewalChart months={months} today={today} graceDays={graceDays} />
              <p className="text-xs text-muted-foreground">
                Van de lidmaatschappen die in een maand afliepen: welk deel verlengde. Een maand staat erin zodra de{" "}
                {graceDays} dagen om te verlengen voor iedereen om zijn; maanden waarin minder dan {MIN_DECIDED}{" "}
                lidmaatschappen afliepen, slaan we over. In de afgelopen 12 maanden verlengde {rateText(kpis.renewal12Paid)} na een betaalde periode
                {kpis.renewal12Free.verlengd + kpis.renewal12Free.gestopt >= MIN_DECIDED && (
                  <> en {rateText(kpis.renewal12Free)} na een gratis periode</>
                )}
                .
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Per seizoen</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs font-heading uppercase tracking-wide text-muted-foreground">
                  <th className="py-1 font-normal">Seizoen</th>
                  <th className="py-1 text-right font-normal">Leden</th>
                  <th className="py-1 text-right font-normal">Nieuw</th>
                  <th className="py-1 text-right font-normal">Terug</th>
                  {!group.openEnded && (
                    <>
                      <th className="py-1 text-right font-normal">Verlengd</th>
                      <th className="py-1 text-right font-normal">Gestopt</th>
                      <th className="py-1 text-right font-normal">Verlengd %</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {[...group.seasons].reverse().map((s) => (
                  <tr key={s.season} className="border-t border-border">
                    <td className="py-1">
                      {s.season}
                      {s.partial && <span className="text-muted-foreground"> (tot nu)</span>}
                    </td>
                    <td className="py-1 text-right tabular-nums">{number.format(s.members)}</td>
                    <td className="py-1 text-right tabular-nums">{number.format(s.nieuw)}</td>
                    <td className="py-1 text-right tabular-nums">{number.format(s.terug)}</td>
                    {!group.openEnded && (
                      <>
                        <td className="py-1 text-right tabular-nums">{number.format(s.einde.verlengd)}</td>
                        <td className="py-1 text-right tabular-nums">{number.format(s.einde.gestopt)}</td>
                        <td className="py-1 text-right tabular-nums">{s.renewalRate === null ? "–" : percent.format(s.renewalRate)}</td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-muted-foreground">
              Een seizoen loopt van 1 juli tot en met 30 juni. Leden: iedereen die in het seizoen ergens lid was. Verlengd en
              gestopt gaan over de periodes die in dat seizoen afliepen.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Loopt binnenkort af</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {group.openEnded ? (
              <p className="text-sm text-muted-foreground">De meeste kaarten lopen door zonder einddatum.</p>
            ) : (
              <>
                <RankList rows={group.upcoming.map((u) => ({ key: u.month, label: monthLabel(u.month, true), count: u.count }))} total={0} />
                <p className="text-xs text-muted-foreground">
                  Leden van wie de periode in die maand afloopt en die nog niet verlengd hebben. Handig om een verlengcampagne op
                  te plannen.
                </p>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <details className="rounded-md border border-border p-4">
        <summary className="cursor-pointer text-xs font-heading uppercase tracking-wide text-muted-foreground">Alle cijfers per maand</summary>
        <div className="mt-3 space-y-3">
          <Button variant="outline" size="sm" onClick={() => downloadCsv(group)}>
            <Download className="h-4 w-4" /> Download als CSV
          </Button>
          <div className="max-h-96 overflow-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-background">
                <tr className="text-left text-xs font-heading uppercase tracking-wide text-muted-foreground">
                  <th className="py-1 font-normal">Maand</th>
                  <th className="py-1 text-right font-normal">Leden</th>
                  <th className="py-1 text-right font-normal">Betaald</th>
                  <th className="py-1 text-right font-normal">Nieuw</th>
                  <th className="py-1 text-right font-normal">Terug</th>
                  <th className="py-1 text-right font-normal">Verlengd</th>
                  <th className="py-1 text-right font-normal">Gestopt</th>
                  <th className="py-1 text-right font-normal">Nog open</th>
                  <th className="py-1 text-right font-normal">Verlengd % betaald</th>
                </tr>
              </thead>
              <tbody>
                {tableMonths.map((m) => (
                  <tr key={m.month} className="border-t border-border">
                    <td className="py-1">{monthLabel(m.month, true)}</td>
                    <td className="py-1 text-right tabular-nums">{number.format(m.active)}</td>
                    <td className="py-1 text-right tabular-nums">{number.format(m.activePaid)}</td>
                    <td className="py-1 text-right tabular-nums">{number.format(m.nieuw)}</td>
                    <td className="py-1 text-right tabular-nums">{number.format(m.terug)}</td>
                    <td className="py-1 text-right tabular-nums">{number.format(m.einde.verlengd)}</td>
                    <td className="py-1 text-right tabular-nums">{number.format(m.einde.gestopt)}</td>
                    <td className="py-1 text-right tabular-nums">{number.format(m.einde.open)}</td>
                    <td className="py-1 text-right tabular-nums">
                      {m.eindePaid && m.eindePaid.verlengd + m.eindePaid.gestopt > 0
                        ? share(m.eindePaid.verlengd, m.eindePaid.verlengd + m.eindePaid.gestopt)
                        : "–"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground">
            Verlengd, gestopt en nog open staan bij de maand waarin de periode afliep.
          </p>
        </div>
      </details>
    </div>
  );
}

function StatusPanel({ status, summary }: { status: MembershipStatus; summary: MembershipSummary | null }) {
  const firstFill = !summary;
  return (
    <div className="space-y-3">
      {firstFill && (
        <div className="alert alert--info" role="status">
          {status.phase === "leeg"
            ? "De memberships zijn nog niet ingelezen. Dat gebeurt vanzelf met het inlezen van de Ringside-verkoop, elk uur. De eerste keer loopt de tool de hele verkoop door; dat duurt een paar uur."
            : `Bezig met de eerste doorloop van de verkoop: ${number.format(status.salesRead)} regels gelezen (van ruim 15 miljoen), ${number.format(status.periods)} membershipperiodes gevonden. De cijfers verschijnen zodra hij klaar is.`}
        </div>
      )}
      {!firstFill && status.phase === "verkoop" && (
        <div className="alert alert--info" role="status">
          De verkoop wordt opnieuw doorgelopen ({number.format(status.salesRead)} regels gelezen). Tot die doorloop klaar is,
          zie je de cijfers van {formatDateTime(summary.builtAt)}.
        </div>
      )}
      {status.lastError && (
        <div className="alert alert--warning flex items-start gap-2" role="alert">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>De laatste run gaf een fout: {status.lastError}</span>
        </div>
      )}
    </div>
  );
}

export function Memberships() {
  const [payload, setPayload] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [groupId, setGroupId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/memberships", { cache: "no-store" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "De memberships konden niet worden geladen.");
      setPayload(body as Payload);
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "De memberships konden niet worden geladen.");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Tijdens de eerste vulling elke minuut de stand ophalen.
  const filling = payload ? !payload.summary && payload.status.phase !== "leeg" : false;
  useEffect(() => {
    if (!filling) return;
    const timer = setInterval(load, 60_000);
    return () => clearInterval(timer);
  }, [filling, load]);

  const groups = useMemo(() => payload?.summary?.groups ?? [], [payload]);
  const group = groups.find((g) => g.id === groupId) ?? groups[0] ?? null;
  const summary = payload?.summary ?? null;

  return (
    <div className="space-y-6">
      {error && (
        <div className="alert alert--error" role="alert">
          {error}
        </div>
      )}
      {!payload && !error && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Laden
        </p>
      )}

      {payload && <StatusPanel status={payload.status} summary={summary} />}

      {summary && group && (
        <>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Membership">
            {groups.map((g) => (
              <Button
                key={g.id}
                size="sm"
                variant={g.id === group.id ? "default" : "outline"}
                onClick={() => {
                  setGroupId(g.id);
                  track("product_bekeken");
                }}
              >
                {g.name}
                <span className="ml-1 tabular-nums opacity-70">{number.format(g.kpis.active)}</span>
              </Button>
            ))}
          </div>
          <GroupView key={group.id} group={group} graceDays={summary.graceDays} today={summary.today} />
          <p className="text-xs text-muted-foreground">
            Bijgewerkt tot {formatDateTime(payload?.status.salesCaughtUpAt ?? summary.builtAt)}. Cijfers van {dayLabel(summary.today)}.
          </p>
          <details className="rounded-md border border-border p-4">
            <summary className="cursor-pointer text-xs font-heading uppercase tracking-wide text-muted-foreground">Hoe tellen we</summary>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              <li>Elke periode van een membership is in Ringside een eigen verkoopregel, met een begin- en einddatum. Een retour telt niet.</li>
              <li>Lid op een dag: iemand met een periode waarin die dag valt. Wie twee periodes tegelijk heeft, telt één keer.</li>
              <li>Nieuw: de eerste periode ooit. Terug: een nieuwe periode na een onderbreking van meer dan {summary.graceDays} dagen.</li>
              <li>Verlengd: een volgende periode die uiterlijk {summary.graceDays} dagen na het einde begint. Gestopt: daarna nog geen nieuwe periode.</li>
              <li>Wisselen tussen varianten van dezelfde membership (bijvoorbeeld Mijn PSV+ met Club Card) telt als verlengen, niet als nieuw.</li>
              <li>Gratis: een periode van €0, zoals de omzetting van bestaande leden bij de start van Mijn PSV+ op 25 juni 2025.</li>
            </ul>
          </details>
        </>
      )}
    </div>
  );
}
