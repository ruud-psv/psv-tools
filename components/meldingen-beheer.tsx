"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Check, Loader2, Plus, RefreshCw, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/**
 * Beheer > Meldingen: naar welke Teams-kanalen en -chats meldingen gaan (bestemmingen),
 * welke meldingen waarheen (routes), en wat er de laatste tijd is verstuurd.
 * Zie `app/api/beheer/meldingen` en `docs/meldingen.md`.
 */

interface Bestemming {
  id: string;
  naam: string;
  type: "workflow_webhook" | "bot_conversation";
  config: { urlEnv?: string; conversationKey?: string };
  ingesteld: boolean;
}

interface Route {
  id: string;
  topicPattern: string;
  destinationId: string;
}

interface LogRegel {
  dedupeKey: string;
  version: string | null;
  topic: string;
  destination: string;
  status: "sent" | "failed" | "seeded";
  attempts: number;
  sentAt: string | null;
  error: string | null;
  updatedAt: string;
  title: string;
  source: string;
}

interface Data {
  destinations: Bestemming[];
  routes: Route[];
  log: LogRegel[];
  inboundIngesteld: boolean;
}

const SELECT =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function moment(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isFinite(d.getTime())
    ? d.toLocaleString("nl-NL", { timeZone: "Europe/Amsterdam", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
    : "—";
}

function slug(tekst: string): string {
  return tekst
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

async function api<T>(init?: RequestInit): Promise<T> {
  const res = await fetch("/api/beheer/meldingen", {
    cache: "no-store",
    ...init,
    headers: init?.body ? { "Content-Type": "application/json" } : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "Er ging iets mis. Probeer het opnieuw.");
  return data as T;
}

function StatusTag({ status, attempts }: { status: LogRegel["status"]; attempts: number }) {
  if (status === "sent") return <span className="tag tag--gold">Verstuurd</span>;
  if (status === "seeded") return <span className="tag tag--outlined">Vastgelegd</span>;
  return <span className="tag">{attempts >= 3 ? "Opgegeven" : `Mislukt (${attempts}/3)`}</span>;
}

export function MeldingenBeheer() {
  const [data, setData] = useState<Data | null>(null);
  const [fout, setFout] = useState<string | null>(null);
  const [melding, setMelding] = useState<string | null>(null);
  const [bezig, setBezig] = useState<string | null>(null);

  const [naam, setNaam] = useState("");
  const [urlEnv, setUrlEnv] = useState("TEAMS_WEBHOOK_");
  const [patroon, setPatroon] = useState("maileon.*");
  const [routeNaar, setRouteNaar] = useState("");

  const laad = useCallback(async () => {
    try {
      setData(await api<Data>());
      setFout(null);
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    laad();
  }, [laad]);

  async function actie(sleutel: string, body: Record<string, unknown>, gelukt?: string) {
    setBezig(sleutel);
    setMelding(null);
    try {
      await api({ method: "POST", body: JSON.stringify(body) });
      setFout(null);
      if (gelukt) setMelding(gelukt);
      await laad();
      return true;
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
      return false;
    } finally {
      setBezig(null);
    }
  }

  async function voegBestemmingToe() {
    const id = slug(naam);
    if (!id) return setFout("Geef de bestemming een naam.");
    const ok = await actie("bestemming", { actie: "bestemming", bestemming: { id, naam: naam.trim(), type: "workflow_webhook", config: { urlEnv: urlEnv.trim() } } });
    if (ok) {
      setNaam("");
      setUrlEnv("TEAMS_WEBHOOK_");
    }
  }

  async function voegRouteToe() {
    const naar = routeNaar || data?.destinations[0]?.id;
    if (!naar) return setFout("Maak eerst een bestemming.");
    const id = slug(`${patroon}-${naar}`) || "route";
    await actie("route", { actie: "route", route: { id, topicPattern: patroon.trim(), destinationId: naar } });
  }

  if (!data && !fout) {
    return (
      <p className="text-sm text-muted-foreground inline-flex items-center gap-2">
        <Loader2 className="h-4 w-4 animate-spin" /> Meldingen laden…
      </p>
    );
  }

  const naamVan = (id: string) => data?.destinations.find((d) => d.id === id)?.naam ?? id;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="text-sm text-muted-foreground max-w-3xl">
          PSV Tools stuurt meldingen naar Teams, zoals een mailing die in Maileon is ingepland. Een bestemming is een kanaal of chat met een
          Workflow-webhook; de link staat in een omgevingsvariabele in Vercel, niet hier. Een route bepaalt welke meldingen waarheen gaan. Een nieuwe
          route legt bij de eerste run vast wat er al lag, zonder het te versturen.
        </p>
        <Button size="sm" variant="outline" onClick={laad} className="gap-1.5">
          <RefreshCw className="h-3.5 w-3.5" />
          Verversen
        </Button>
      </div>

      {fout && <div className="alert alert--error text-sm">{fout}</div>}
      {melding && <div className="alert alert--success text-sm">{melding}</div>}

      {data && (
        <>
          <Card className="p-5 space-y-4">
            <h3 className="text-lg">Bestemmingen</h3>
            {data.destinations.length === 0 && <p className="text-sm text-muted-foreground">Nog geen bestemmingen.</p>}
            <ul className="divide-y">
              {data.destinations.map((d) => (
                <li key={d.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <p className="font-medium">{d.naam}</p>
                    <p className="text-xs text-muted-foreground inline-flex items-center gap-1.5">
                      {d.type === "workflow_webhook" ? (
                        <>
                          {d.ingesteld ? <Check className="h-3.5 w-3.5 text-success" /> : <AlertTriangle className="h-3.5 w-3.5 text-error" />}
                          <code>{d.config.urlEnv}</code>
                          {d.ingesteld ? "staat in Vercel" : "staat nog niet in Vercel"}
                        </>
                      ) : (
                        "Teams-bot (nog niet beschikbaar)"
                      )}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      disabled={bezig !== null || !d.ingesteld}
                      onClick={() => actie(`test:${d.id}`, { actie: "test", id: d.id }, `Testbericht verstuurd naar ${d.naam}.`)}
                      className="gap-1.5"
                    >
                      {bezig === `test:${d.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                      Testbericht sturen
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={bezig !== null}
                      onClick={() => {
                        if (confirm(`Bestemming ${d.naam} en de routes ernaartoe weghalen?`)) actie(`weg:${d.id}`, { actie: "bestemming-weg", id: d.id });
                      }}
                      aria-label={`${d.naam} weghalen`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
              <div className="space-y-1.5">
                <Label htmlFor="bestemming-naam" className="label text-xs">Naam</Label>
                <Input id="bestemming-naam" value={naam} onChange={(e) => setNaam(e.target.value)} placeholder="Digital Marketing" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="bestemming-env" className="label text-xs">Omgevingsvariabele met de webhook</Label>
                <Input id="bestemming-env" value={urlEnv} onChange={(e) => setUrlEnv(e.target.value.toUpperCase())} placeholder="TEAMS_WEBHOOK_DM" />
              </div>
              <Button onClick={voegBestemmingToe} disabled={bezig !== null} className="gap-1.5">
                <Plus className="h-4 w-4" />
                Toevoegen
              </Button>
            </div>
          </Card>

          <Card className="p-5 space-y-4">
            <h3 className="text-lg">Routes</h3>
            {data.routes.length === 0 && <p className="text-sm text-muted-foreground">Nog geen routes. Zonder route gaat er niets naar Teams.</p>}
            <ul className="divide-y">
              {data.routes.map((r) => (
                <li key={r.id} className="py-2 flex items-center justify-between gap-3 text-sm">
                  <span>
                    <code>{r.topicPattern}</code> naar <span className="font-medium">{naamVan(r.destinationId)}</span>
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={bezig !== null}
                    onClick={() => actie(`route-weg:${r.id}`, { actie: "route-weg", id: r.id })}
                    aria-label="Route weghalen"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </li>
              ))}
            </ul>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
              <div className="space-y-1.5">
                <Label htmlFor="route-patroon" className="label text-xs">Meldingen</Label>
                <Input id="route-patroon" value={patroon} onChange={(e) => setPatroon(e.target.value.toLowerCase())} placeholder="maileon.*" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="route-naar" className="label text-xs">Naar</Label>
                <select id="route-naar" className={SELECT} value={routeNaar || data.destinations[0]?.id || ""} onChange={(e) => setRouteNaar(e.target.value)}>
                  {data.destinations.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.naam}
                    </option>
                  ))}
                </select>
              </div>
              <Button onClick={voegRouteToe} disabled={bezig !== null || data.destinations.length === 0} className="gap-1.5">
                <Plus className="h-4 w-4" />
                Toevoegen
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Een * staat voor een deel van de naam: <code>maileon.*</code> is alles van Maileon, <code>*</code> is alles. Meldingen van buiten (zoals n8n)
              komen binnen op <code>/api/notify</code>
              {data.inboundIngesteld ? "." : "; die staat uit tot NOTIFY_INBOUND_SECRET in Vercel staat."}
            </p>
          </Card>

          <Card className="p-5 space-y-4">
            <h3 className="text-lg">Log</h3>
            {data.log.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nog niets verstuurd.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left">
                      <th className="label text-xs text-muted-foreground py-2 pr-3">Wanneer</th>
                      <th className="label text-xs text-muted-foreground py-2 pr-3">Melding</th>
                      <th className="label text-xs text-muted-foreground py-2 pr-3">Naar</th>
                      <th className="label text-xs text-muted-foreground py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {data.log.map((r) => (
                      <tr key={`${r.dedupeKey}|${r.destination}`} className="align-top">
                        <td className="py-2 pr-3 whitespace-nowrap tabular-nums">{moment(r.updatedAt)}</td>
                        <td className="py-2 pr-3">
                          <p>{r.title}</p>
                          <p className="text-xs text-muted-foreground">
                            <code>{r.topic}</code> · {r.dedupeKey}
                          </p>
                          {r.error && <p className="text-xs text-error">{r.error}</p>}
                        </td>
                        <td className="py-2 pr-3 whitespace-nowrap">{naamVan(r.destination)}</td>
                        <td className="py-2 whitespace-nowrap">
                          <StatusTag status={r.status} attempts={r.attempts} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
