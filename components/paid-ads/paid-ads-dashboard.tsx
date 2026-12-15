"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { AlertTriangle, Loader2, Plug, RefreshCw } from "lucide-react";
import {
  BENCHMARK_LABELS,
  benchmarkMetrics,
  EMPTY_FILTERS,
  filterCampaigns,
  itemKey,
  narrowResponse,
  optionsFrom,
  scoreCampaigns,
  totalsOf,
  withoutPhase,
  type PaidFilters,
} from "@/lib/paid-ads/derive";
import { track } from "@/lib/gebruik/client";
import { longDate } from "@/lib/paid-ads/format";
import {
  BenchmarkKey,
  PaidAdsResponse,
  PaidAdsWarning,
  PaidPlatform,
  PERIODS,
  PeriodKey,
  PHASE_LABELS,
  PLATFORM_LABELS,
} from "@/lib/paid-ads/types";
import { PLATFORM_DOT } from "./shared";
import { ExecutiveView } from "./executive-view";
import { CampaignView } from "./campaign-view";
import { CreativeView } from "./creative-view";
import { AudienceView } from "./audience-view";
import { OverzichtView } from "./overzicht-view";
import { VraagPaneel } from "./vraag-paneel";
import { FunnelOverview } from "./funnel-view";
import { MultiSelect, type MultiOption } from "./multi-select";
import { cn } from "@/lib/utils";

/** Het overzicht eerst; de volledige tabellen staan onder de detailtabbladen. */
const VIEWS = [
  { key: "overzicht", label: "Overzicht" },
  { key: "campaign", label: "Campagnes" },
  { key: "creative", label: "Creatives" },
  { key: "audience", label: "Doelgroepen" },
  { key: "executive", label: "Doelen & prognose" },
] as const;
type ViewKey = (typeof VIEWS)[number]["key"];

const BENCHMARKS: BenchmarkKey[] = ["previous", "yearAgo", "target"];

/** Hoe een ontbrekend onderdeel in de waarschuwing heet. */
const WARNING_PARTS: Record<PaidAdsWarning["part"], string> = {
  creatives: "afbeeldingen",
  demographics: "leeftijd en geslacht",
  targeting: "targeting",
  status: "aan/uit-status van advertenties",
  resultaat: "aangepaste conversie",
};

export function PaidAdsDashboard() {
  const [data, setData] = useState<PaidAdsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [period, setPeriod] = useState<PeriodKey>("30d");
  const [view, setView] = useState<ViewKey>("overzicht");
  const [benchmark, setBenchmark] = useState<BenchmarkKey>("previous");
  const [filters, setFilters] = useState<PaidFilters>(EMPTY_FILTERS);

  const fetchData = useCallback(async (p: PeriodKey) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/paid-ads?period=${p}`);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `API gaf status ${res.status}`);
      }
      setData(await res.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ophalen mislukt");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData(period);
  }, [period, fetchData]);

  /* ---------- Afgeleide waarden ---------- */

  const periodLabel = PERIODS.find((p) => p.value === period)?.label ?? period;
  const benchmarkLabel = BENCHMARK_LABELS[benchmark];

  const allCampaigns = data?.campaigns ?? [];
  // Alles wat de weergaven zien volgt de filters: campagnes, advertenties,
  // grafieken én de vergelijkingsperiode.
  const viewData = useMemo(() => (data ? narrowResponse(data, filters) : null), [data, filters]);
  const filtered = viewData?.campaigns ?? [];
  const scored = useMemo(() => scoreCampaigns(filtered), [filtered]);
  const revenuePlatforms = useMemo(() => data?.revenuePlatforms ?? [], [data]);
  const totals = useMemo(() => totalsOf(filtered, revenuePlatforms), [filtered, revenuePlatforms]);
  const avgCpa = totals.costPerResult;
  const benchmarkTotals = useMemo(
    () => (viewData ? benchmarkMetrics(viewData, benchmark) : null),
    [viewData, benchmark]
  );

  // De funnel toont altijd alle fases, binnen de overige filters.
  const funnelCampaigns = useMemo(
    () => (data ? narrowResponse(data, withoutPhase(filters)).campaigns : []),
    [data, filters]
  );

  // Campagnes en advertentiesets om uit te kiezen: alleen wat binnen de andere
  // filters valt. Kies je eerst PSV Play, dan staan hier alleen PSV Play-campagnes.
  const campaignOptions = useMemo<MultiOption[]>(
    () =>
      filterCampaigns(allCampaigns, { ...filters, campaigns: [], adSets: [], query: "" })
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name, "nl"))
        .map((c) => ({
          value: itemKey(c),
          label: c.name,
          detail: `${PLATFORM_LABELS[c.platform]} · ${c.businessUnit}`,
          dot: PLATFORM_DOT[c.platform],
        })),
    [allCampaigns, filters]
  );
  const adSetOptions = useMemo<MultiOption[]>(() => {
    if (!data) return [];
    const parents = new Map(
      filterCampaigns(allCampaigns, { ...filters, adSets: [], query: "" }).map((c) => [itemKey(c), c.name])
    );
    return data.adSets
      .filter((s) => parents.has(`${s.platform}:${s.campaignId}`))
      .sort((a, b) => a.name.localeCompare(b.name, "nl"))
      .map((s) => ({
        value: itemKey(s),
        label: s.name,
        detail: parents.get(`${s.platform}:${s.campaignId}`),
        dot: PLATFORM_DOT[s.platform],
      }));
  }, [data, allCampaigns, filters]);

  const platformOptions = useMemo(
    () => optionsFrom(allCampaigns, (c) => c.platform) as PaidPlatform[],
    [allCampaigns]
  );
  const unitOptions = useMemo(() => optionsFrom(allCampaigns, (c) => c.businessUnit), [allCampaigns]);
  const objectiveOptions = useMemo(() => optionsFrom(allCampaigns, (c) => c.objective), [allCampaigns]);
  const viewProps = {
    data: viewData as PaidAdsResponse,
    scored,
    totals,
    avgCpa,
    benchmark: benchmarkTotals,
    benchmarkLabel,
  };

  /* ---------- CPA-doelen en vragen ---------- */

  // Het doel van één exploitatie opslaan en meteen in de getoonde data zetten.
  const saveDoel = useCallback(async (exploitatie: string, cpa: number | null) => {
    const res = await fetch("/api/paid-ads/doelen", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ exploitatie, cpa }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || "Doel opslaan mislukt");
    }
    const { cpa: doelen } = (await res.json()) as { cpa: Record<string, number> };
    setData((d) => (d ? { ...d, targets: { ...d.targets, byBusinessUnit: doelen } } : d));
  }, []);

  // De filters in woorden, zodat een antwoord weet waarover het gaat.
  const filterText = useMemo(() => {
    const parts = [
      filters.businessUnit !== "alles" ? `exploitatie ${filters.businessUnit}` : null,
      filters.objective !== "alles" ? `doelstelling ${filters.objective}` : null,
      filters.platform !== "alles" ? `platform ${PLATFORM_LABELS[filters.platform]}` : null,
      filters.phase !== "alles" ? `fase ${PHASE_LABELS[filters.phase]}` : null,
      filters.campaigns.length ? `${filters.campaigns.length} gekozen campagnes` : null,
      filters.adSets.length ? `${filters.adSets.length} gekozen advertentiesets` : null,
    ].filter(Boolean);
    return parts.length ? parts.join(", ") : "geen";
  }, [filters]);

  /* ---------- Render ---------- */

  const notConnected = data ? data.connectedPlatforms.length === 0 : false;
  // Platforms zonder omzetdata tellen niet mee in omzet en ROAS; dat staat erbij.
  const missingRevenue = data
    ? data.connectedPlatforms.filter((p) => !data.revenuePlatforms.includes(p))
    : [];

  return (
    <div className="space-y-5">
      {/* Weergaven — scrollt op smalle schermen in plaats van af te kappen. */}
      <div className="-mx-1 overflow-x-auto px-1">
        <div className="flex w-max overflow-hidden rounded-md border border-border">
          {VIEWS.map((v) => (
            <button
              key={v.key}
              onClick={() => setView(v.key)}
              className={cn(
                "whitespace-nowrap px-5 py-2 font-heading text-sm uppercase tracking-wide transition-colors",
                view === v.key
                  ? "bg-psv-red-primary text-white"
                  : "bg-card text-muted-foreground hover:bg-muted"
              )}
            >
              {v.label}
            </button>
          ))}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <Select value={period} onValueChange={(v) => { setPeriod(v as PeriodKey); track("periode_gewijzigd"); }}>
          <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
          <SelectContent>
            {PERIODS.map((p) => (
              <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        <FilterSelect
          value={filters.businessUnit}
          onChange={(v) => setFilters((f) => ({ ...f, businessUnit: v }))}
          allLabel="Alle exploitaties"
          options={unitOptions}
        />
        <FilterSelect
          value={filters.objective}
          onChange={(v) => setFilters((f) => ({ ...f, objective: v }))}
          allLabel="Alle doelstellingen"
          options={objectiveOptions}
        />
        <FilterSelect
          value={filters.platform}
          onChange={(v) => setFilters((f) => ({ ...f, platform: v as PaidPlatform | "alles" }))}
          allLabel="Alle platformen"
          options={platformOptions}
          labelFor={(p) => PLATFORM_LABELS[p as PaidPlatform] ?? p}
        />
        <MultiSelect
          className="w-56"
          value={filters.campaigns}
          onChange={(v) => setFilters((f) => ({ ...f, campaigns: v }))}
          options={campaignOptions}
          allLabel="Alle campagnes"
          unit="campagnes"
        />
        <MultiSelect
          className="w-56"
          value={filters.adSets}
          onChange={(v) => setFilters((f) => ({ ...f, adSets: v }))}
          options={adSetOptions}
          allLabel="Alle advertentiesets"
          unit="advertentiesets"
        />

        <button
          onClick={() => fetchData(period)}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-md border border-border px-3 py-2 text-sm transition-colors hover:bg-muted disabled:opacity-50"
        >
          <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
          Vernieuwen
        </button>

        <div className="ml-auto flex items-center gap-2.5">
          <span className="text-xs text-muted-foreground">Vergelijk met</span>
          <div className="flex overflow-hidden rounded-md border border-border">
            {BENCHMARKS.map((b) => (
              <button
                key={b}
                onClick={() => setBenchmark(b)}
                className={cn(
                  "px-3 py-2 text-xs font-semibold transition-colors",
                  benchmark === b
                    ? "bg-psv-neutralDark text-white"
                    : "bg-card text-muted-foreground hover:bg-muted"
                )}
              >
                {BENCHMARK_LABELS[b]}
              </button>
            ))}
          </div>
        </div>
      </div>

      {filters.adSets.length > 0 && (
        <p className="-mt-2 text-xs text-muted-foreground">
          Gefilterd op advertentieset: KPI&apos;s en tabellen gaan over de gekozen sets. De
          dagelijkse grafieken tonen de hele campagne, en de vergelijking met eerdere periodes
          vervalt — die cijfers bestaan alleen op campagneniveau.
        </p>
      )}

      {/* Koppeling ontbreekt */}
      {notConnected && data && (
        <Card className="border-dashed">
          <CardContent className="flex items-start gap-3 py-4">
            <Plug className="mt-0.5 h-5 w-5 shrink-0 text-psv-red-primary" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">Nog geen advertentieaccount gekoppeld</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Het dashboard toont zijn volledige structuur, maar er is nog geen data om te laten
                zien. Zet de environment variabelen per platform om de koppeling te leggen:
              </p>
              <ul className="mt-2 space-y-1">
                {Object.entries(data.platformErrors).map(([platform, message]) => (
                  <li key={platform} className="flex items-start gap-2 text-xs text-muted-foreground">
                    <span
                      className={cn(
                        "mt-1 h-2 w-2 shrink-0 rounded-full",
                        PLATFORM_DOT[platform as PaidPlatform]
                      )}
                    />
                    {message}
                  </li>
                ))}
              </ul>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Fout */}
      {error && (
        <Card className="border-destructive">
          <CardContent className="flex items-center gap-3 py-4">
            <AlertTriangle className="h-5 w-5 text-destructive" />
            <div>
              <p className="font-medium">Fout bij ophalen data</p>
              <p className="text-sm text-muted-foreground">{error}</p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Deels opgehaald */}
      {data &&
        !notConnected &&
        (Object.keys(data.platformErrors).length > 0 || data.warnings.length > 0) && (
          <Card className="border-warning/50 bg-warning-bg/40">
            <CardContent className="flex items-start gap-3 py-3">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
              <div className="text-xs text-muted-foreground">
                {Object.values(data.platformErrors).map((message, i) => (
                  <p key={i}>{message}</p>
                ))}
                {data.warnings.map((w, i) => (
                  <p key={`w${i}`}>
                    {PLATFORM_LABELS[w.platform]}: {WARNING_PARTS[w.part]}
                    {w.part === "resultaat" ? "" : " niet opgehaald"} — {w.message}
                  </p>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

      {loading && !data ? (
        <Card>
          <CardContent className="flex items-center justify-center gap-3 py-16">
            <Loader2 className="h-5 w-5 animate-spin text-psv-red-primary" />
            <span className="text-sm text-muted-foreground">Campagnedata wordt opgehaald…</span>
          </CardContent>
        </Card>
      ) : (
        data && (
          <>
            <VraagPaneel data={viewData} periode={periodLabel} filters={filterText} />

            {view === "overzicht" && (
              <OverzichtView
                {...viewProps}
                missingRevenue={missingRevenue.map((p) => PLATFORM_LABELS[p])}
                onDoel={saveDoel}
                onNaarCreatives={() => setView("creative")}
              />
            )}

            {/* Campagnes: de funnel is tegelijk het fasefilter, met een zoekveld erbij. */}
            {view === "campaign" && (
              <>
                <FunnelOverview
                  campaigns={funnelCampaigns}
                  active={filters.phase}
                  onSelect={(phase) => setFilters((f) => ({ ...f, phase }))}
                />
                <div className="flex justify-end">
                  <Input
                    value={filters.query}
                    onChange={(e) => setFilters((f) => ({ ...f, query: e.target.value }))}
                    placeholder="Zoek op campagne, platform of exploitatie"
                    className="w-72"
                  />
                </div>
              </>
            )}

            {view === "executive" && <ExecutiveView {...viewProps} />}
            {view === "campaign" && <CampaignView {...viewProps} />}
            {view === "creative" && <CreativeView {...viewProps} />}
            {view === "audience" && <AudienceView {...viewProps} />}

            <p className="text-xs text-muted-foreground">
              Dit dashboard toont bewust de kern. Mis je iets, laat het het paid-team weten, dan
              komt het erbij.
            </p>
            <p className="text-xs text-muted-foreground">
              Periode {longDate(data.period.from)} t/m {longDate(data.period.to)} · opgehaald om{" "}
              {new Date(data.fetchedAt).toLocaleTimeString("nl-NL", {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </p>
          </>
        )
      )}
    </div>
  );
}

/** Keuzelijst met een "alles"-optie bovenaan. */
function FilterSelect({
  value,
  onChange,
  allLabel,
  options,
  labelFor,
}: {
  value: string;
  onChange: (value: string) => void;
  allLabel: string;
  options: string[];
  labelFor?: (option: string) => string;
}) {
  return (
    <Select value={value} onValueChange={onChange} disabled={options.length === 0}>
      <SelectTrigger className="w-48"><SelectValue placeholder={allLabel} /></SelectTrigger>
      <SelectContent>
        <SelectItem value="alles">{allLabel}</SelectItem>
        {options.map((o) => (
          <SelectItem key={o} value={o}>{labelFor ? labelFor(o) : o}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
