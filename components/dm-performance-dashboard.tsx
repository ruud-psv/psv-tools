"use client";

import { useEffect, useState, useMemo, useCallback, useRef, type ReactNode } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  ACCOUNT_KEUZES,
  MAILEON_ACCOUNTS,
  TOTAAL,
  accountNaam,
  type AccountKeuze,
  type MailingSoort,
} from "@/lib/maileon/accounts";
import { cn } from "@/lib/utils";
import {
  Mail,
  Users,
  MousePointerClick,
  Eye,
  AlertTriangle,
  UserMinus,
  RefreshCw,
  Search,
  ArrowUpDown,
  ChevronDown,
  ChevronUp,
  TrendingUp,
  Loader2,
  Sparkles,
  CheckCircle2,
  Calendar,
  Send,
  Filter,
  X,
  Share2,
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";

/* ---------- Types ---------- */

interface MailingSummary {
  id: number;
  /** Het Maileon-account (psv, operational, business, campaigns). */
  account: string;
  accountNaam: string;
  name: string;
  subject?: string;
  state: string;
  type: string;
  scheduleTime: string;
  recipients: number;
  opens: number;
  uniqueOpens: number;
  clicks: number;
  uniqueClicks: number;
  bounces: number;
  unsubscriptions: number;
  openRate: number;
  clickRate: number;
  bounceRate: number;
  unsubscribeRate: number;
  clickToOpenRate: number;
}

interface Totals {
  mailings: number;
  recipients: number;
  opens: number;
  uniqueOpens: number;
  clicks: number;
  uniqueClicks: number;
  bounces: number;
  unsubscriptions: number;
  avgOpenRate: number;
  avgClickRate: number;
  avgBounceRate: number;
  avgUnsubRate: number;
  avgCtor: number;
}

interface AccountInfo {
  id: string;
  naam: string;
  /** Triggers waarvan Maileon de cijfers niet gaf. */
  overgeslagen?: number;
  fout?: string;
}

interface ApiResponse {
  mailings: MailingSummary[];
  totals: Totals;
  accounts?: AccountInfo[];
  fetchedAt: string;
}

/** Uniek over accounts heen: mailing-id's zijn per account. */
const mailingKey = (m: Pick<MailingSummary, "account" | "id">) => `${m.account}-${m.id}`;

const TYPE_LABELS: Record<string, string> = {
  regular: "Campagne",
  trigger: "Trigger",
  doi: "Bevestigingsmail",
};

const STATUS_LABELS: Record<string, string> = {
  done: "verzonden",
  archived: "gearchiveerd",
  released: "actief",
  draft: "concept",
};

const typeLabel = (type: string) => TYPE_LABELS[type] ?? type;

function computeTotals(mailings: MailingSummary[]): Totals {
  if (mailings.length === 0) {
    return { mailings: 0, recipients: 0, opens: 0, uniqueOpens: 0, clicks: 0, uniqueClicks: 0, bounces: 0, unsubscriptions: 0, avgOpenRate: 0, avgClickRate: 0, avgBounceRate: 0, avgUnsubRate: 0, avgCtor: 0 };
  }
  const sum = (key: keyof MailingSummary) => mailings.reduce((a, m) => a + ((m[key] as number) || 0), 0);
  const avg = (key: keyof MailingSummary) => sum(key) / mailings.length;
  return {
    mailings: mailings.length,
    recipients: sum("recipients"),
    opens: sum("opens"),
    uniqueOpens: sum("uniqueOpens"),
    clicks: sum("clicks"),
    uniqueClicks: sum("uniqueClicks"),
    bounces: sum("bounces"),
    unsubscriptions: sum("unsubscriptions"),
    avgOpenRate: avg("openRate"),
    avgClickRate: avg("clickRate"),
    avgBounceRate: avg("bounceRate"),
    avgUnsubRate: avg("unsubscribeRate"),
    avgCtor: avg("clickToOpenRate"),
  };
}

/* ---------- Helpers ---------- */

type SortKey =
  | "scheduleTime"
  | "recipients"
  | "openRate"
  | "clickRate"
  | "bounceRate"
  | "uniqueOpens"
  | "uniqueClicks";
type SortDir = "asc" | "desc";

function formatNumber(n: number): string {
  return n.toLocaleString("nl-NL");
}

function formatPct(n: number): string {
  return `${n.toFixed(1)}%`;
}

function formatDate(iso: string): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString("nl-NL", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  } catch {
    return iso;
  }
}

function formatDateShort(iso: string): string {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleDateString("nl-NL", {
      day: "2-digit",
      month: "short",
    });
  } catch {
    return iso;
  }
}

function getDateRange(preset: string, customFrom?: string, customTo?: string): { from: string; to: string } {
  if (preset === "custom" && customFrom && customTo) {
    return { from: customFrom, to: customTo };
  }
  const now = new Date();
  const to = now.toISOString().slice(0, 10);

  switch (preset) {
    case "7d": {
      const d = new Date(now);
      d.setDate(d.getDate() - 7);
      return { from: d.toISOString().slice(0, 10), to };
    }
    case "30d": {
      const d = new Date(now);
      d.setDate(d.getDate() - 30);
      return { from: d.toISOString().slice(0, 10), to };
    }
    case "90d": {
      const d = new Date(now);
      d.setDate(d.getDate() - 90);
      return { from: d.toISOString().slice(0, 10), to };
    }
    case "6m": {
      const d = new Date(now);
      d.setMonth(d.getMonth() - 6);
      return { from: d.toISOString().slice(0, 10), to };
    }
    case "1y": {
      const d = new Date(now);
      d.setFullYear(d.getFullYear() - 1);
      return { from: d.toISOString().slice(0, 10), to };
    }
    case "seizoen2425":
      return { from: "2024-07-01", to: "2025-06-30" };
    case "seizoen2526": {
      const end = new Date(Math.min(new Date("2026-06-30").getTime(), now.getTime()));
      return { from: "2025-07-01", to: end.toISOString().slice(0, 10) };
    }
    default: {
      const d = new Date(now);
      d.setDate(d.getDate() - 30);
      return { from: d.toISOString().slice(0, 10), to };
    }
  }
}

/* ---------- KPI Card ---------- */

function KpiCard({
  title,
  value,
  subtitle,
  icon: Icon,
  color = "text-psv-red-primary",
}: {
  title: string;
  value: string;
  subtitle?: string;
  icon: React.ComponentType<{ className?: string }>;
  color?: string;
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-sm font-heading uppercase tracking-wide">
          {title}
        </CardTitle>
        <Icon className={`h-5 w-5 ${color}`} />
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-heading uppercase">{value}</div>
        {subtitle && (
          <p className="text-xs text-muted-foreground mt-1">{subtitle}</p>
        )}
      </CardContent>
    </Card>
  );
}

/* ---------- Mailing Detail Panel ---------- */

function MailingDetailPanel({
  mailing,
  periodeLabel,
  onClose,
}: {
  mailing: MailingSummary;
  /** Bij triggers: over welke periode de cijfers gaan. */
  periodeLabel: string;
  onClose: () => void;
}) {
  const [archiveLoading, setArchiveLoading] = useState(false);
  const [archiveError, setArchiveError] = useState<string | null>(null);

  const handleViewEmail = useCallback(async () => {
    setArchiveLoading(true);
    setArchiveError(null);
    try {
      const res = await fetch(`/api/maileon/archive?mailingId=${mailing.id}&account=${mailing.account}`);
      const data = await res.json();
      if (!res.ok || !data.archiveUrl) throw new Error(data.error ?? "Ophalen mislukt");
      window.open(data.archiveUrl, "_blank", "noopener,noreferrer");
    } catch (err) {
      setArchiveError(err instanceof Error ? err.message : "Ophalen mislukt");
    } finally {
      setArchiveLoading(false);
    }
  }, [mailing.id, mailing.account]);

  return (
    <Card className="mb-6">
      <CardHeader className="flex flex-row items-start justify-between">
        <div className="min-w-0 flex-1">
          <CardTitle className="text-lg">{mailing.name}</CardTitle>
          {mailing.subject && (
            <p className="text-sm text-muted-foreground mt-1 truncate">
              Onderwerp: {mailing.subject}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2 mt-2">
            <Badge variant="outline">{mailing.accountNaam}</Badge>
            <Badge variant="secondary">{typeLabel(mailing.type)}</Badge>
            <Badge variant={mailing.state === "done" || mailing.state === "released" ? "success" : "info"}>
              {STATUS_LABELS[mailing.state] ?? mailing.state}
            </Badge>
            {mailing.scheduleTime ? (
              <span className="text-xs text-muted-foreground">
                Verzonden: {formatDate(mailing.scheduleTime)}
              </span>
            ) : (
              <span className="text-xs text-muted-foreground">
                Cijfers over {periodeLabel}
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            onClick={handleViewEmail}
            disabled={archiveLoading}
            className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm bg-psv-red-primary text-white hover:bg-psv-red-secondary transition-colors disabled:opacity-50 font-heading uppercase tracking-wide"
          >
            {archiveLoading
              ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
              : <Send className="h-3.5 w-3.5" />}
            Bekijk email
          </button>
          <button
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground text-sm font-heading uppercase tracking-wide"
          >
            Sluiten
          </button>
        </div>
      </CardHeader>
      <CardContent>
        {archiveError && (
          <p className="text-xs text-destructive mb-4">{archiveError}</p>
        )}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Stat label="Ontvangers" value={formatNumber(mailing.recipients)} />
          <Stat
            label="Unieke opens"
            value={formatNumber(mailing.uniqueOpens)}
            sub={formatPct(mailing.openRate)}
          />
          <Stat
            label="Unieke clicks"
            value={formatNumber(mailing.uniqueClicks)}
            sub={formatPct(mailing.clickRate)}
          />
          <Stat
            label="Click-to-open"
            value={formatPct(mailing.clickToOpenRate)}
          />
          <Stat
            label="Totaal opens"
            value={formatNumber(mailing.opens)}
          />
          <Stat
            label="Totaal clicks"
            value={formatNumber(mailing.clicks)}
          />
          <Stat
            label="Bounces"
            value={formatNumber(mailing.bounces)}
            sub={formatPct(mailing.bounceRate)}
          />
          <Stat
            label="Uitschrijvingen"
            value={formatNumber(mailing.unsubscriptions)}
            sub={formatPct(mailing.unsubscribeRate)}
          />
        </div>
      </CardContent>
    </Card>
  );
}

function Stat({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <div>
      <p className="text-xs text-muted-foreground font-heading uppercase tracking-wide">
        {label}
      </p>
      <p className="text-lg font-heading uppercase">{value}</p>
      {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}

/* ---------- Performance Chart ---------- */

interface DayBucket {
  sortKey: string;   // yyyy-mm-dd for sorting
  date: string;      // dd-mm display label
  count: number;
  names: string[];
}

interface ChartTooltipProps {
  active?: boolean;
  payload?: { payload: DayBucket }[];
  label?: string;
}

function ChartTooltip({ active, payload }: ChartTooltipProps) {
  if (!active || !payload?.length) return null;
  const { date, count, names } = payload[0].payload;
  return (
    <div className="rounded-md border border-border bg-popover px-3 py-2 text-xs shadow-md max-w-xs">
      <p className="font-heading uppercase tracking-wide text-foreground mb-1">{date}</p>
      <p className="text-psv-red-primary font-semibold mb-2">
        {count} mailing{count !== 1 ? "s" : ""}
      </p>
      <ul className="space-y-0.5">
        {names.map((n, i) => (
          <li key={i} className="text-muted-foreground truncate">• {n}</li>
        ))}
      </ul>
    </div>
  );
}

function PerformanceChart({ mailings }: { mailings: MailingSummary[] }) {
  const chartData = useMemo((): DayBucket[] => {
    const dayMap = new Map<string, DayBucket>();
    for (const m of mailings) {
      if (!m.scheduleTime) continue;
      const dt = new Date(m.scheduleTime.replace(" ", "T"));
      const sortKey = dt.toISOString().slice(0, 10);
      const date = dt.toLocaleDateString("nl-NL", { day: "2-digit", month: "2-digit" });
      if (!dayMap.has(sortKey)) {
        dayMap.set(sortKey, { sortKey, date, count: 0, names: [] });
      }
      const bucket = dayMap.get(sortKey)!;
      bucket.count++;
      bucket.names.push(m.name);
    }
    return Array.from(dayMap.values()).sort((a, b) => a.sortKey.localeCompare(b.sortKey));
  }, [mailings]);

  if (chartData.length === 0) return null;

  const maxCount = Math.max(...chartData.map((d) => d.count));

  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle className="text-base">Mailings per dag</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="h-52">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} barGap={2} barCategoryGap="30%">
              <CartesianGrid strokeDasharray="3 3" stroke="#333" opacity={0.2} vertical={false} />
              <XAxis
                dataKey="date"
                tick={{ fontSize: 11 }}
                stroke="#999"
                interval="preserveStartEnd"
              />
              <YAxis
                tick={{ fontSize: 11 }}
                stroke="#999"
                allowDecimals={false}
                width={28}
                domain={[0, maxCount + 1]}
                tickCount={Math.min(maxCount + 2, 6)}
              />
              <Tooltip content={<ChartTooltip />} cursor={{ fill: "rgba(255,255,255,0.04)" }} />
              <Bar
                dataKey="count"
                fill="#e82026"
                radius={[3, 3, 0, 0]}
                maxBarSize={40}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}

/* ---------- Mailing Table ---------- */

function MailingTable({
  mailings,
  onSelect,
  onFilterApply,
  preset,
  customFrom,
  customTo,
  account,
  soort,
}: {
  mailings: MailingSummary[];
  onSelect: (m: MailingSummary) => void;
  onFilterApply: (filtered: MailingSummary[]) => void;
  preset: string;
  customFrom: string;
  customTo: string;
  account: AccountKeuze;
  soort: MailingSoort;
}) {
  const triggers = soort === "triggers";
  const [search, setSearch] = useState("");
  // Triggers hebben geen verzenddatum: daar eerst de grootste.
  const [sortKey, setSortKey] = useState<SortKey>(triggers ? "recipients" : "scheduleTime");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [filterActive, setFilterActive] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleShare = useCallback(async () => {
    try {
      const res = await fetch("/api/share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ q: search, preset, customFrom, customTo, account, soort }),
      });
      if (!res.ok) throw new Error("Share aanmaken mislukt");
      const { token } = await res.json();
      navigator.clipboard.writeText(`${window.location.origin}/share/dm?token=${token}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // silently fail
    }
  }, [search, preset, customFrom, customTo, account, soort]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("desc");
    }
  };

  const filtered = useMemo(() => {
    let list = mailings;
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        (m) =>
          (m.name ?? "").toLowerCase().includes(q) ||
          (m.subject ?? "").toLowerCase().includes(q)
      );
    }
    return [...list].sort((a, b) => {
      const aVal = a[sortKey] ?? 0;
      const bVal = b[sortKey] ?? 0;
      if (sortKey === "scheduleTime") {
        const aTime = aVal ? new Date(aVal as string).getTime() : 0;
        const bTime = bVal ? new Date(bVal as string).getTime() : 0;
        return sortDir === "asc" ? aTime - bTime : bTime - aTime;
      }
      return sortDir === "asc"
        ? (aVal as number) - (bVal as number)
        : (bVal as number) - (aVal as number);
    });
  }, [mailings, search, sortKey, sortDir]);

  const SortIcon = ({ column }: { column: SortKey }) => {
    if (sortKey !== column) return <ArrowUpDown className="h-3 w-3 opacity-40" />;
    return sortDir === "asc" ? (
      <ChevronUp className="h-3 w-3" />
    ) : (
      <ChevronDown className="h-3 w-3" />
    );
  };

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <CardTitle className="text-base">{triggers ? "Triggers & automations" : "Mailings"}</CardTitle>
          {filterActive && (
            <Badge variant="secondary" className="text-xs gap-1">
              <Filter className="h-3 w-3" />
              Gefilterd ({filtered.length})
            </Badge>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Zoek op naam of onderwerp..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <button
            onClick={() => { onFilterApply(filtered); setFilterActive(true); }}
            disabled={!search.trim()}
            title="Pas filter toe op grafiek en kerncijfers"
            className="inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-sm bg-psv-red-primary text-white hover:bg-psv-red-secondary transition-colors disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
          >
            <Filter className="h-3.5 w-3.5" />
            Pas toe
          </button>
          {search.trim() && (
            <button
              onClick={handleShare}
              title="Kopieer deelbare link"
              className="inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-sm border hover:bg-muted transition-colors shrink-0"
            >
              {copied ? <CheckCircle2 className="h-3.5 w-3.5 text-success" /> : <Share2 className="h-3.5 w-3.5" />}
              {copied ? "Gekopieerd!" : "Deel link"}
            </button>
          )}
          {filterActive && (
            <button
              onClick={() => { setSearch(""); onFilterApply(mailings); setFilterActive(false); }}
              title="Reset filter"
              className="inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-sm border hover:bg-muted transition-colors shrink-0"
            >
              <X className="h-3.5 w-3.5" />
              Reset
            </button>
          )}
        </div>
      </CardHeader>
      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b bg-muted/50">
                <th className="text-left px-4 py-3 font-heading uppercase tracking-wide text-xs">
                  Mailing
                </th>
                {triggers ? (
                  <th className="text-left px-4 py-3 font-heading uppercase tracking-wide text-xs">Soort</th>
                ) : (
                  <SortTh column="scheduleTime" label="Datum" sortKey={sortKey} sortDir={sortDir} toggleSort={toggleSort} SortIcon={SortIcon} />
                )}
                <SortTh column="recipients" label="Ontvangers" sortKey={sortKey} sortDir={sortDir} toggleSort={toggleSort} SortIcon={SortIcon} />
                <SortTh column="uniqueOpens" label="Opens" sortKey={sortKey} sortDir={sortDir} toggleSort={toggleSort} SortIcon={SortIcon} />
                <SortTh column="openRate" label="Open %" sortKey={sortKey} sortDir={sortDir} toggleSort={toggleSort} SortIcon={SortIcon} />
                <SortTh column="uniqueClicks" label="Clicks" sortKey={sortKey} sortDir={sortDir} toggleSort={toggleSort} SortIcon={SortIcon} />
                <SortTh column="clickRate" label="Click %" sortKey={sortKey} sortDir={sortDir} toggleSort={toggleSort} SortIcon={SortIcon} />
                <SortTh column="bounceRate" label="Bounce %" sortKey={sortKey} sortDir={sortDir} toggleSort={toggleSort} SortIcon={SortIcon} />
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="text-center py-8 text-muted-foreground">
                    {triggers ? "Geen triggers gevonden" : "Geen mailings gevonden"}
                  </td>
                </tr>
              ) : (
                filtered.map((m) => (
                  <tr
                    key={mailingKey(m)}
                    onClick={() => onSelect(m)}
                    className="border-b hover:bg-muted/30 cursor-pointer transition-colors"
                  >
                    <td className="px-4 py-3 max-w-xs">
                      <div className="font-medium truncate">{m.name}</div>
                      {account === TOTAAL && (
                        <div className="text-xs text-muted-foreground truncate">{m.accountNaam}</div>
                      )}
                      {m.subject && (
                        <div className="text-xs text-muted-foreground truncate">
                          {m.subject}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">
                      {triggers ? typeLabel(m.type) : formatDate(m.scheduleTime)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {formatNumber(m.recipients)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {formatNumber(m.uniqueOpens)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      <RateBadge rate={m.openRate} thresholds={[15, 25]} />
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {formatNumber(m.uniqueClicks)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      <RateBadge rate={m.clickRate} thresholds={[2, 5]} />
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      <RateBadge rate={m.bounceRate} thresholds={[5, 2]} inverted />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

function SortTh({
  column,
  label,
  sortKey: _sk,
  sortDir: _sd,
  toggleSort,
  SortIcon,
}: {
  column: SortKey;
  label: string;
  sortKey: SortKey;
  sortDir: SortDir;
  toggleSort: (k: SortKey) => void;
  SortIcon: React.ComponentType<{ column: SortKey }>;
}) {
  return (
    <th
      className="px-4 py-3 font-heading uppercase tracking-wide text-xs cursor-pointer select-none text-right"
      onClick={() => toggleSort(column)}
    >
      <span className="inline-flex items-center gap-1">
        {label}
        <SortIcon column={column} />
      </span>
    </th>
  );
}

function RateBadge({
  rate,
  thresholds,
  inverted = false,
}: {
  rate: number;
  thresholds: [number, number]; // [low, high] — below low=bad, above high=good
  inverted?: boolean;
}) {
  let variant: "destructive" | "warning" | "success" = "success";
  if (inverted) {
    // Higher is worse (e.g. bounce rate)
    if (rate >= thresholds[0]) variant = "destructive";
    else if (rate >= thresholds[1]) variant = "warning";
  } else {
    // Higher is better (e.g. open rate)
    if (rate < thresholds[0]) variant = "destructive";
    else if (rate < thresholds[1]) variant = "warning";
  }

  return (
    <Badge variant={variant} className="text-xs tabular-nums">
      {formatPct(rate)}
    </Badge>
  );
}

/* ---------- AI Insights ---------- */

interface DmInsightsResponse {
  summary: string;
  highlights: { type: "trend" | "anomaly" | "achievement" | "warning"; text: string }[];
  recommendations: string[];
  topPerformer: { name: string; metric: string; why: string } | null;
  bottomPerformer: { name: string; metric: string; suggestion: string } | null;
}

function DmInsightsPanel({
  mailings,
  totals,
  preset,
  dateLabel,
  onAnalyze,
  onAskQuestion,
  insights,
  loading,
  error,
}: {
  mailings: MailingSummary[];
  totals: Totals | undefined;
  preset: string;
  dateLabel: string;
  onAnalyze: () => void;
  onAskQuestion: (messages: { role: "user" | "assistant"; content: string }[]) => Promise<string>;
  insights: DmInsightsResponse | null;
  loading: boolean;
  error: string | null;
}) {
  type ChatMessage = { role: "user" | "assistant"; text: string };
  const [questionText, setQuestionText] = useState("");
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [questionLoading, setQuestionLoading] = useState(false);
  const [questionError, setQuestionError] = useState<string | null>(null);
  const chatContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setQuestionText("");
    setChatMessages([]);
    setQuestionError(null);
  }, [insights]);

  useEffect(() => {
    const el = chatContainerRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chatMessages, questionLoading]);

  const handleAskQuestion = async () => {
    if (!questionText.trim() || questionLoading) return;
    const userMsg = questionText.trim();
    setQuestionText("");
    const next: ChatMessage[] = [...chatMessages, { role: "user", text: userMsg }];
    setChatMessages(next);
    setQuestionLoading(true);
    setQuestionError(null);
    try {
      const answer = await onAskQuestion(next.map((m) => ({ role: m.role, content: m.text })));
      setChatMessages((prev) => [...prev, { role: "assistant", text: answer }]);
    } catch (e) {
      setQuestionError(e instanceof Error ? e.message : "Vraag mislukt");
    } finally {
      setQuestionLoading(false);
    }
  };

  const renderMarkdown = (text: string) => {
    const bold = (s: string) =>
      s.split(/\*\*(.*?)\*\*/g).map((p, i) =>
        i % 2 === 1 ? <strong key={i} className="font-semibold">{p}</strong> : p
      );
    const lines = text.split("\n");
    const out: ReactNode[] = [];
    let i = 0;
    while (i < lines.length) {
      const line = lines[i].trim();
      if (!line) { i++; continue; }
      if (line.startsWith("### ")) {
        out.push(<p key={i} className="font-sans font-semibold">{bold(line.slice(4))}</p>); i++;
      } else if (line.startsWith("## ")) {
        out.push(<p key={i} className="font-sans font-semibold">{bold(line.slice(3))}</p>); i++;
      } else if (line.startsWith("# ")) {
        out.push(<p key={i} className="font-sans font-semibold">{bold(line.slice(2))}</p>); i++;
      } else if (line.startsWith("- ") || line.startsWith("* ")) {
        const items: string[] = [];
        while (i < lines.length && (lines[i].trim().startsWith("- ") || lines[i].trim().startsWith("* "))) {
          items.push(lines[i].trim().slice(2));
          i++;
        }
        out.push(<ul key={i} className="list-disc list-inside space-y-0.5">{items.map((it, j) => <li key={j}>{bold(it)}</li>)}</ul>);
      } else if (/^\d+\. /.test(line)) {
        const items: string[] = [];
        while (i < lines.length && /^\d+\. /.test(lines[i].trim())) {
          items.push(lines[i].trim().replace(/^\d+\. /, ""));
          i++;
        }
        out.push(<ol key={i} className="list-decimal list-inside space-y-0.5">{items.map((it, j) => <li key={j}>{bold(it)}</li>)}</ol>);
      } else {
        out.push(<p key={i}>{bold(line)}</p>); i++;
      }
    }
    return out;
  };

  const highlightIcon = (type: DmInsightsResponse["highlights"][0]["type"]) => {
    switch (type) {
      case "achievement":
        return <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />;
      case "trend":
        return <TrendingUp className="h-4 w-4 text-blue-500 shrink-0 mt-0.5" />;
      case "warning":
        return <AlertTriangle className="h-4 w-4 text-destructive shrink-0 mt-0.5" />;
      case "anomaly":
        return <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />;
    }
  };

  if (loading) {
    return (
      <Card className="mb-2">
        <CardContent className="flex items-center justify-center gap-3 py-8">
          <Loader2 className="h-5 w-5 animate-spin text-psv-gold" />
          <span className="text-sm text-muted-foreground">AI-inzichten worden gegenereerd...</span>
        </CardContent>
      </Card>
    );
  }

  const qaBlock = (
    <div className="pt-2 border-t space-y-3">
      <p className="text-xs font-heading uppercase tracking-wide text-muted-foreground">Stel een vraag</p>
      {(chatMessages.length > 0 || questionLoading) && (
        <div ref={chatContainerRef} className="flex flex-col gap-2 max-h-64 overflow-y-auto">
          {chatMessages.map((msg, i) => (
            <div key={i} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[85%] rounded-lg px-3 py-2 text-sm ${
                msg.role === "user"
                  ? "bg-psv-red-primary text-white"
                  : "bg-muted text-foreground space-y-1"
              }`}>
                {msg.role === "assistant" ? renderMarkdown(msg.text) : msg.text}
              </div>
            </div>
          ))}
          {questionLoading && (
            <div className="flex justify-start">
              <div className="bg-muted rounded-lg px-3 py-2.5">
                <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
              </div>
            </div>
          )}
        </div>
      )}
      {questionError && <p className="text-xs text-destructive">{questionError}</p>}
      <div className="flex gap-2">
        <Input
          value={questionText}
          onChange={(e) => setQuestionText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !questionLoading && questionText.trim()) handleAskQuestion(); }}
          placeholder={chatMessages.length > 0 ? "Stel een vervolgvraag..." : "Bijv. welke mailing had de beste CTOR?"}
          className="text-sm focus-visible:ring-psv-red-primary"
          disabled={questionLoading}
        />
        <Button
          size="sm"
          onClick={handleAskQuestion}
          disabled={!questionText.trim() || questionLoading}
          className="shrink-0"
        >
          <Send className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );

  if (error) {
    return (
      <Card className="border-destructive mb-2">
        <CardContent className="py-4 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <AlertTriangle className="h-5 w-5 text-destructive shrink-0" />
              <div>
                <p className="text-sm font-medium">Analyse mislukt</p>
                <p className="text-xs text-muted-foreground">{error}</p>
              </div>
            </div>
            <Button variant="outline" size="sm" onClick={onAnalyze}>
              Opnieuw proberen
            </Button>
          </div>
          {qaBlock}
        </CardContent>
      </Card>
    );
  }

  if (!insights) {
    return (
      <Card className="mb-2 border-dashed">
        <CardContent className="py-4 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Sparkles className="h-5 w-5 text-psv-gold shrink-0" />
              <div>
                <p className="text-sm font-medium">AI Inzichten</p>
                <p className="text-xs text-muted-foreground">
                  Laat het model patronen, anomalieën en aanbevelingen analyseren voor {dateLabel}.
                </p>
              </div>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={onAnalyze}
              disabled={!mailings.length || !totals}
              className="shrink-0"
            >
              <Sparkles className="h-3.5 w-3.5 mr-1.5" />
              Analyseren
            </Button>
          </div>
          {qaBlock}
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="mb-2 border-t-2 border-t-psv-gold">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-psv-gold" />
            AI Inzichten
            <span className="text-xs font-normal text-muted-foreground ml-1">
              {dateLabel}
            </span>
          </CardTitle>
          <Button variant="ghost" size="sm" onClick={onAnalyze} className="text-xs text-muted-foreground h-7">
            Vernieuwen
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        {/* Summary */}
        <p className="text-sm leading-relaxed">{String(insights.summary ?? "")}</p>

        {/* Highlights */}
        {insights.highlights?.length > 0 && (
          <div className="space-y-2">
            {insights.highlights.map((h, i) => (
              <div key={i} className="flex items-start gap-2 text-sm">
                {highlightIcon(h.type)}
                <span>{String(h.text ?? "")}</span>
              </div>
            ))}
          </div>
        )}

        {/* Top / Bottom performer */}
        {(insights.topPerformer || insights.bottomPerformer) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {insights.topPerformer && (
              <div className="rounded-md border border-emerald-500/30 bg-emerald-500/5 px-4 py-3 space-y-1">
                <p className="text-xs font-heading uppercase tracking-wide text-emerald-600">
                  Beste mailing
                </p>
                <p className="text-sm font-medium truncate">{String(insights.topPerformer.name ?? "")}</p>
                <p className="text-xs text-muted-foreground">{String(insights.topPerformer.metric ?? "")}</p>
                <p className="text-xs text-muted-foreground">{String(insights.topPerformer.why ?? "")}</p>
              </div>
            )}
            {insights.bottomPerformer && (
              <div className="rounded-md border border-amber-500/30 bg-amber-500/5 px-4 py-3 space-y-1">
                <p className="text-xs font-heading uppercase tracking-wide text-amber-600">
                  Verbeterpunt
                </p>
                <p className="text-sm font-medium truncate">{String(insights.bottomPerformer.name ?? "")}</p>
                <p className="text-xs text-muted-foreground">{String(insights.bottomPerformer.metric ?? "")}</p>
                <p className="text-xs text-muted-foreground">{String(insights.bottomPerformer.suggestion ?? "")}</p>
              </div>
            )}
          </div>
        )}

        {/* Recommendations */}
        {insights.recommendations?.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-heading uppercase tracking-wide text-muted-foreground">
              Aanbevelingen
            </p>
            <ul className="space-y-2">
              {insights.recommendations.map((r, i) => (
                <li
                  key={i}
                  className="text-sm pl-3 border-l-2 border-psv-gold text-muted-foreground"
                >
                  {String(r ?? "")}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Q&A */}
        {qaBlock}
      </CardContent>
    </Card>
  );
}

/* ---------- Account en soort ---------- */

function AccountKiezer({ value, onChange }: { value: AccountKeuze; onChange: (a: AccountKeuze) => void }) {
  return (
    <div role="group" aria-label="Maileon-account" className="flex flex-wrap gap-2">
      {ACCOUNT_KEUZES.map((a) => {
        const actief = value === a.id;
        return (
          <button
            key={a.id}
            type="button"
            onClick={() => onChange(a.id)}
            aria-pressed={actief}
            className={cn(
              "rounded-full border px-3 py-1.5 text-sm font-heading uppercase tracking-wide transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
              actief
                ? "border-psv-red-primary bg-psv-red-primary text-psv-white"
                : "border-border bg-card text-muted-foreground hover:border-psv-red-primary hover:text-foreground"
            )}
          >
            {a.naam}
          </button>
        );
      })}
    </div>
  );
}

function SoortTabs({ value, onChange }: { value: MailingSoort; onChange: (s: MailingSoort) => void }) {
  return (
    <Tabs value={value} onValueChange={(v) => onChange(v as MailingSoort)}>
      <TabsList>
        <TabsTrigger value="campagnes" className="font-heading uppercase tracking-wide">
          Campagnes
        </TabsTrigger>
        <TabsTrigger value="triggers" className="font-heading uppercase tracking-wide">
          Triggers & automations
        </TabsTrigger>
      </TabsList>
    </Tabs>
  );
}

/** Bij Totaal: de cijfers per account, op dezelfde manier berekend als de kerncijfers. */
function AccountOverzicht({
  mailings,
  accounts,
  soort,
  onKies,
}: {
  mailings: MailingSummary[];
  accounts: AccountInfo[];
  soort: MailingSoort;
  onKies: (a: AccountKeuze) => void;
}) {
  const rijen = MAILEON_ACCOUNTS.map((a) => ({
    ...a,
    info: accounts.find((x) => x.id === a.id),
    totals: computeTotals(mailings.filter((m) => m.account === a.id)),
  }));

  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle className="text-base">Per account</CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b bg-muted/50">
                <th className="text-left px-4 py-3 font-heading uppercase tracking-wide text-xs">Account</th>
                <th className="text-right px-4 py-3 font-heading uppercase tracking-wide text-xs">
                  {soort === "triggers" ? "Triggers" : "Mailings"}
                </th>
                <th className="text-right px-4 py-3 font-heading uppercase tracking-wide text-xs">Ontvangers</th>
                <th className="text-right px-4 py-3 font-heading uppercase tracking-wide text-xs">Gem. open %</th>
                <th className="text-right px-4 py-3 font-heading uppercase tracking-wide text-xs">Gem. click %</th>
                <th className="text-right px-4 py-3 font-heading uppercase tracking-wide text-xs">Gem. CTOR</th>
              </tr>
            </thead>
            <tbody>
              {rijen.map((r) => (
                <tr key={r.id} className="border-b last:border-b-0">
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => onKies(r.id)}
                      className="font-medium hover:text-psv-red-primary transition-colors text-left"
                    >
                      {r.naam}
                    </button>
                  </td>
                  {r.info?.fout ? (
                    <td colSpan={5} className="px-4 py-3 text-right text-xs text-destructive">
                      {r.info.fout}
                    </td>
                  ) : (
                    <>
                      <td className="px-4 py-3 text-right tabular-nums">{formatNumber(r.totals.mailings)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{formatNumber(r.totals.recipients)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{r.totals.mailings ? formatPct(r.totals.avgOpenRate) : "—"}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{r.totals.mailings ? formatPct(r.totals.avgClickRate) : "—"}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{r.totals.mailings ? formatPct(r.totals.avgCtor) : "—"}</td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

/* ---------- Main Dashboard ---------- */

const PRESET_OPTIONS = [
  { value: "7d", label: "Afgelopen week" },
  { value: "30d", label: "Afgelopen maand" },
  { value: "90d", label: "Afgelopen kwartaal" },
  { value: "6m", label: "Afgelopen halfjaar" },
  { value: "1y", label: "Afgelopen jaar" },
  { value: "seizoen2425", label: "Seizoen 24/25" },
  { value: "seizoen2526", label: "Seizoen 25/26" },
  { value: "custom", label: "Aangepast bereik" },
];

const PRESET_LABELS: Record<string, string> = {
  "7d": "afgelopen week",
  "30d": "afgelopen maand",
  "90d": "afgelopen kwartaal",
  "6m": "afgelopen halfjaar",
  "1y": "afgelopen jaar",
  "seizoen2425": "seizoen 24/25",
  "seizoen2526": "seizoen 25/26",
};

export function DmPerformanceDashboard() {
  const [data, setData] = useState<ApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [preset, setPreset] = useState("30d");
  const [account, setAccount] = useState<AccountKeuze>(TOTAAL);
  const [soort, setSoort] = useState<MailingSoort>("campagnes");
  const [selectedMailing, setSelectedMailing] = useState<MailingSummary | null>(null);
  const [lastFetched, setLastFetched] = useState<string | null>(null);

  const defaultCustomFrom = (() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().slice(0, 10);
  })();
  const defaultCustomTo = new Date().toISOString().slice(0, 10);
  const [customFrom, setCustomFrom] = useState(defaultCustomFrom);
  const [customTo, setCustomTo] = useState(defaultCustomTo);
  /** De periode die nu getoond wordt; bij "Aangepast bereik" pas na "Ophalen". */
  const [periode, setPeriode] = useState(() => getDateRange("30d"));

  const [activeMailings, setActiveMailings] = useState<MailingSummary[]>([]);

  const [insights, setInsights] = useState<DmInsightsResponse | null>(null);
  const [insightsLoading, setInsightsLoading] = useState(false);
  const [insightsError, setInsightsError] = useState<string | null>(null);
  const insightsCache = useRef<Map<string, DmInsightsResponse>>(new Map());
  /** Alleen het laatste verzoek telt, als je snel wisselt van account of soort. */
  const verzoek = useRef(0);

  const getInsightsCacheKey = useCallback(
    () => `${account}:${soort}:${periode.from}:${periode.to}`,
    [account, soort, periode]
  );

  const getDateLabel = useCallback(() => {
    if (preset === "custom") {
      return `${formatDate(periode.from)} – ${formatDate(periode.to)}`;
    }
    return PRESET_LABELS[preset] ?? preset;
  }, [preset, periode]);

  const fetchData = useCallback(
    async (vers = false) => {
      const nummer = ++verzoek.current;
      setLoading(true);
      setError(null);
      setSelectedMailing(null);
      // Bij een ander account, soort of periode niet de oude cijfers laten staan.
      if (!vers) {
        setData(null);
        setActiveMailings([]);
      }
      insightsCache.current.delete(`${account}:${soort}:${periode.from}:${periode.to}`);
      try {
        const params = new URLSearchParams({ from: periode.from, to: periode.to, account, soort });
        if (vers) params.set("vers", "1");
        const res = await fetch(`/api/maileon?${params}`);
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || `API gaf status ${res.status}`);
        }
        const json: ApiResponse = await res.json();
        if (nummer !== verzoek.current) return;
        setData(json);
        setActiveMailings(json.mailings);
        setLastFetched(json.fetchedAt);
      } catch (err) {
        if (nummer !== verzoek.current) return;
        setError(err instanceof Error ? err.message : "Ophalen mislukt");
      } finally {
        if (nummer === verzoek.current) setLoading(false);
      }
    },
    [account, soort, periode]
  );

  const dmContext = useMemo(() => ({ account: accountNaam(account), soort }), [account, soort]);

  const fetchInsights = useCallback(async () => {
    if (!data?.mailings.length || !data.totals) return;
    const cacheKey = getInsightsCacheKey();
    const cached = insightsCache.current.get(cacheKey);
    if (cached) {
      setInsights(cached);
      setInsightsError(null);
      return;
    }
    setInsightsLoading(true);
    setInsightsError(null);
    try {
      const res = await fetch("/api/dm-insights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mailings: data.mailings, totals: data.totals, dateRange: { preset, ...periode }, context: dmContext }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `API gaf status ${res.status}`);
      }
      const result: DmInsightsResponse = await res.json();
      setInsights(result);
      insightsCache.current.set(cacheKey, result);
    } catch (err) {
      setInsightsError(err instanceof Error ? err.message : "Analyse mislukt");
    } finally {
      setInsightsLoading(false);
    }
  }, [data, preset, periode, dmContext, getInsightsCacheKey]);

  const fetchDmAnswer = useCallback(async (messages: { role: "user" | "assistant"; content: string }[]): Promise<string> => {
    if (!data?.mailings.length || !data.totals) throw new Error("Geen data beschikbaar.");
    const res = await fetch("/api/dm-insights/question", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages, mailings: data.mailings, totals: data.totals, dateRange: { preset, ...periode }, context: dmContext }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || `API gaf status ${res.status}`);
    return json.answer;
  }, [data, preset, periode, dmContext]);

  // Een vaste periode gaat meteen in; een aangepast bereik pas na "Ophalen".
  useEffect(() => {
    if (preset === "custom") return;
    const nieuw = getDateRange(preset);
    setPeriode((p) => (p.from === nieuw.from && p.to === nieuw.to ? p : nieuw));
  }, [preset]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Andere cijfers, dus de AI-inzichten van daarnet gelden niet meer.
  useEffect(() => {
    setInsights(null);
    setInsightsError(null);
  }, [account, soort, periode]);

  const mailings = data?.mailings ?? [];
  const totals = activeMailings.length > 0 ? computeTotals(activeMailings) : data?.totals;

  const dateLabel = getDateLabel();
  const triggers = soort === "triggers";
  const accountFouten = (data?.accounts ?? []).filter((a) => a.fout);
  const overgeslagen = (data?.accounts ?? []).reduce((n, a) => n + (a.overgeslagen ?? 0), 0);

  return (
    <div className="space-y-6">
      {/* Account en soort */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <AccountKiezer value={account} onChange={setAccount} />
        <SoortTabs value={soort} onChange={setSoort} />
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <Select value={preset} onValueChange={setPreset}>
            <SelectTrigger className="w-52">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PRESET_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {preset === "custom" && (
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-muted-foreground shrink-0" />
              <input
                type="date"
                value={customFrom}
                max={customTo}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="rounded-md border bg-background px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-psv-red-primary"
              />
              <span className="text-sm text-muted-foreground">t/m</span>
              <input
                type="date"
                value={customTo}
                min={customFrom}
                max={new Date().toISOString().slice(0, 10)}
                onChange={(e) => setCustomTo(e.target.value)}
                className="rounded-md border bg-background px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-psv-red-primary"
              />
              <button
                onClick={() =>
                  // Dezelfde periode nog eens ophalen = vernieuwen, niet uit de cache.
                  customFrom === periode.from && customTo === periode.to
                    ? fetchData(true)
                    : setPeriode({ from: customFrom, to: customTo })
                }
                disabled={loading || !customFrom || !customTo}
                className="inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm bg-psv-red-primary text-white hover:bg-psv-red-secondary transition-colors disabled:opacity-50"
              >
                Ophalen
              </button>
            </div>
          )}

          {preset !== "custom" && (
            <button
              onClick={() => fetchData(true)}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-muted transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              Vernieuwen
            </button>
          )}
        </div>
        {lastFetched && (
          <span className="text-xs text-muted-foreground">
            Laatst opgehaald:{" "}
            {new Date(lastFetched).toLocaleTimeString("nl-NL", {
              hour: "2-digit",
              minute: "2-digit",
            })}
          </span>
        )}
      </div>

      {/* Error state */}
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

      {/* Accounts die niet lukten (bij Totaal) en triggers zonder cijfers */}
      {!error && (accountFouten.length > 0 || overgeslagen > 0) && (
        <Card className="border-warning">
          <CardContent className="flex items-start gap-3 py-4">
            <AlertTriangle className="h-5 w-5 text-warning shrink-0 mt-0.5" />
            <div className="text-sm space-y-1">
              {accountFouten.map((a) => (
                <p key={a.id}>
                  {a.fout} De cijfers hieronder zijn zonder {a.naam}.
                </p>
              ))}
              {overgeslagen > 0 && (
                <p>
                  Van {overgeslagen} {overgeslagen === 1 ? "trigger" : "triggers"} kon Maileon de cijfers niet geven; die
                  tellen niet mee.
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Loading state */}
      {loading && !data && (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-psv-red-primary" />
          <span className="ml-3 text-muted-foreground">
            {triggers
              ? "Triggers ophalen bij Maileon; per trigger worden de cijfers van de periode geteld, dat kan even duren..."
              : "Maileon data ophalen..."}
          </span>
        </div>
      )}

      {/* AI Insights Panel */}
      {!loading && !error && mailings.length > 0 && (
        <DmInsightsPanel
          mailings={mailings}
          totals={totals}
          preset={preset}
          dateLabel={dateLabel}
          onAnalyze={fetchInsights}
          onAskQuestion={fetchDmAnswer}
          insights={insights}
          loading={insightsLoading}
          error={insightsError}
        />
      )}

      {/* KPI Cards */}
      {totals && (
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-4">
          <KpiCard
            title={triggers ? "Triggers" : "Mailings"}
            value={formatNumber(totals.mailings)}
            subtitle={triggers ? "met verzendingen in de periode" : undefined}
            icon={Mail}
          />
          <KpiCard
            title="Ontvangers"
            value={formatNumber(totals.recipients)}
            icon={Users}
          />
          <KpiCard
            title="Gem. Open Rate"
            value={formatPct(totals.avgOpenRate)}
            subtitle={`${formatNumber(totals.uniqueOpens)} unieke opens`}
            icon={Eye}
          />
          <KpiCard
            title="Gem. Click Rate"
            value={formatPct(totals.avgClickRate)}
            subtitle={`${formatNumber(totals.uniqueClicks)} unieke clicks`}
            icon={MousePointerClick}
          />
          <KpiCard
            title="Gem. CTOR"
            value={formatPct(totals.avgCtor)}
            subtitle="Click-to-open rate"
            icon={TrendingUp}
          />
          <KpiCard
            title="Bounces"
            value={formatNumber(totals.bounces)}
            subtitle={`${formatPct(totals.avgBounceRate)} bounce rate`}
            icon={AlertTriangle}
            color="text-psv-gold"
          />
          <KpiCard
            title="Uitschrijvingen"
            value={formatNumber(totals.unsubscriptions)}
            subtitle={`${formatPct(totals.avgUnsubRate)} unsub rate`}
            icon={UserMinus}
            color="text-psv-gold"
          />
        </div>
      )}

      {/* Per account, bij Totaal */}
      {account === TOTAAL && data && (
        <AccountOverzicht
          mailings={activeMailings}
          accounts={data.accounts ?? []}
          soort={soort}
          onKies={setAccount}
        />
      )}

      {/* Chart: triggers hebben geen verzenddatum */}
      {!triggers && activeMailings.length > 0 && <PerformanceChart mailings={activeMailings} />}

      {/* Selected mailing detail */}
      {selectedMailing && (
        <MailingDetailPanel
          mailing={selectedMailing}
          periodeLabel={dateLabel}
          onClose={() => setSelectedMailing(null)}
        />
      )}

      {/* Mailing table */}
      {mailings.length > 0 && (
        <MailingTable
          key={`${account}-${soort}`}
          mailings={mailings}
          onSelect={setSelectedMailing}
          onFilterApply={setActiveMailings}
          preset={preset}
          customFrom={customFrom}
          customTo={customTo}
          account={account}
          soort={soort}
        />
      )}

      {/* Empty state */}
      {!loading && !error && mailings.length === 0 && (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16">
            <Mail className="h-12 w-12 text-muted-foreground mb-4" />
            <p className="text-lg font-heading uppercase">
              {triggers ? "Geen triggers gevonden" : "Geen mailings gevonden"}
            </p>
            <p className="text-sm text-muted-foreground mt-1">
              {triggers
                ? "Er zijn in deze periode geen trigger- of automationmails verstuurd. Kies een andere periode of een ander account."
                : "Pas de periode aan om mailings te zien."}
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
