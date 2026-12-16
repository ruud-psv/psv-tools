"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Loader2, RefreshCw, Ruler, ShieldAlert, Stethoscope } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  BLOB_MAPPEN,
  BUNNY_ZONES,
  DIENSTEN,
  EXTERNE_CODE,
  GEPLANDE_TAKEN,
  REPLICATE_MODELLEN,
  SOORT_LABEL,
  WEBHOOKS,
  type Dienst,
  type DienstSoort,
} from "@/lib/beheer/architectuur/register";
import type { ControleUitkomst, ControleUitslag } from "@/lib/beheer/architectuur/controle";
import type { OpslagMeting } from "@/lib/beheer/architectuur/meting";
import {
  ERNST_VOLGORDE,
  groepeerLekken,
  hoofdversiesAchter,
  type Ernst,
  type Lek,
  type LekGroep,
  type PakketRapport,
} from "@/lib/beheer/architectuur/pakketten";
import type { SleutelStatus } from "@/lib/beheer/architectuur/status";
import { cronTekst, formatBytes, formatMoment, groeiTekst } from "@/lib/beheer/architectuur/weergave";
import { MODEL_PLEKKEN, actiefModel, modelNaam, type ModelKeuze } from "@/lib/modellen/config";
import { betaTools, insightTools, knowledgeTools, makeTools } from "@/lib/tools";

/**
 * Beheer > Architectuur: hoe PSV Tools is opgebouwd en of alles werkt. Het
 * register (`lib/beheer/architectuur/register.ts`) zegt wat er is; de API
 * zegt wat er nu is ingesteld, gemeten en gecontroleerd. Zie
 * `docs/architectuur.md`.
 */

interface Toestand {
  omgeving: string;
  sleutels: Record<string, SleutelStatus>;
  ingesteld: Record<string, boolean>;
  zones: Record<string, boolean>;
  controle: ControleUitslag;
  metingen: OpslagMeting[];
  pakketten: PakketRapport | null;
  modelKeuzes: Record<string, ModelKeuze>;
  fouten?: string[];
}

const ALLE_TOOLS = [...makeTools, ...knowledgeTools, ...insightTools, ...betaTools].map((t) => ({ name: t.name, href: t.href }));
const TOOL_NAAM = new Map(ALLE_TOOLS.map((t) => [t.href, t.name]));
const toolNaam = (href: string) => TOOL_NAAM.get(href) ?? href;

const SELECT_CLASS =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring";

async function api<T>(init?: RequestInit): Promise<T> {
  const res = await fetch("/api/beheer/architectuur", {
    cache: "no-store",
    ...init,
    headers: init?.body ? { "Content-Type": "application/json" } : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "Er ging iets mis. Probeer het opnieuw.");
  return data as T;
}

/* ---------- Status van een dienst, in woorden ---------- */

type Kleur = "success" | "warning" | "destructive" | "outline";

function dienstStatus(d: Dienst, t: Toestand): { tekst: string; kleur: Kleur; uitleg?: string } {
  const c: ControleUitkomst | undefined = t.controle[d.id];
  if (!t.ingesteld[d.id]) return { tekst: "Sleutel ontbreekt", kleur: "warning", uitleg: c?.melding };
  if (c?.status === "fout") return { tekst: "Storing", kleur: "destructive", uitleg: c.melding };
  if (c?.status === "ok") return { tekst: "In orde", kleur: "success", uitleg: c.melding };
  if (d.sleutels.length === 0) return { tekst: "Geen sleutels", kleur: "outline" };
  return { tekst: d.controle ? "Nog niet gecontroleerd" : "Ingesteld", kleur: "outline" };
}

function StatusBadge({ d, t, className }: { d: Dienst; t: Toestand; className?: string }) {
  const s = dienstStatus(d, t);
  return (
    <Badge variant={s.kleur} title={s.uitleg} className={className}>
      {s.tekst}
    </Badge>
  );
}

function Kop({ children }: { children: React.ReactNode }) {
  return <h2 className="mb-4 font-heading text-xl uppercase tracking-wide">{children}</h2>;
}

function Label({ children }: { children: React.ReactNode }) {
  return <span className="font-heading text-xs uppercase tracking-wide text-muted-foreground">{children}</span>;
}

function ToolLinks({ hrefs }: { hrefs: string[] }) {
  if (!hrefs.length) return <span className="text-muted-foreground">Platform</span>;
  return (
    <span>
      {hrefs.map((h, i) => (
        <span key={h}>
          {i > 0 && ", "}
          <Link href={h} className="underline underline-offset-2 hover:text-foreground">
            {toolNaam(h)}
          </Link>
        </span>
      ))}
    </span>
  );
}

/* ---------- Overzicht ---------- */

function Blok({ titel, regel, d, t, nadruk }: { titel: string; regel: string; d?: Dienst; t: Toestand; nadruk?: boolean }) {
  return (
    <div className={`flex-1 space-y-1 border p-4 ${nadruk ? "border-psv-black bg-psv-black text-psv-white" : "border-border bg-background"}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-heading text-base uppercase tracking-wide">{titel}</span>
        {d && <StatusBadge d={d} t={t} className={nadruk ? "border-psv-white bg-psv-white text-psv-black" : undefined} />}
      </div>
      <p className={`text-sm ${nadruk ? "text-psv-white/80" : "text-muted-foreground"}`}>{regel}</p>
    </div>
  );
}

function SamenBlok({ titel, regel, ids, t }: { titel: string; regel: string; ids: string[]; t: Toestand }) {
  const diensten = ids.map((id) => DIENSTEN.find((d) => d.id === id)!).filter(Boolean);
  const storing = diensten.filter((d) => dienstStatus(d, t).kleur === "destructive").length;
  const ontbreekt = diensten.filter((d) => !t.ingesteld[d.id]).length;
  return (
    <div className="flex-1 space-y-1 border border-border bg-background p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-heading text-base uppercase tracking-wide">{titel}</span>
        {storing > 0 ? (
          <Badge variant="destructive">{storing} met storing</Badge>
        ) : ontbreekt > 0 ? (
          <Badge variant="warning">{ontbreekt} niet ingesteld</Badge>
        ) : (
          <Badge variant="success">In orde</Badge>
        )}
      </div>
      <p className="text-sm text-muted-foreground">{regel}</p>
    </div>
  );
}

/** Een kolom van het landschap: de kaarten rekken mee, zodat alle kolommen even hoog zijn. */
function Kolom({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <Label>{label}</Label>
      <div className="flex flex-1 flex-col gap-3">{children}</div>
    </div>
  );
}

function Pijl() {
  return (
    <div className="hidden items-center justify-center pt-7 text-muted-foreground lg:flex" aria-hidden>
      <ArrowRight className="h-5 w-5" />
    </div>
  );
}

function Overzicht({ t }: { t: Toestand }) {
  const d = (id: string) => DIENSTEN.find((x) => x.id === id);
  const laatste = t.metingen.at(-1);
  const storingen = DIENSTEN.filter((x) => dienstStatus(x, t).kleur === "destructive");
  const sleutels = Object.values(t.sleutels);
  const bronnen = DIENSTEN.filter((x) => x.soort === "bron").map((x) => x.id);
  const cijfers: [string, string][] = [
    ["Tools", String(ALLE_TOOLS.length)],
    ["Diensten", String(DIENSTEN.length)],
    ["Sleutels ingesteld", `${sleutels.filter((s) => s.ingesteld).length} van ${sleutels.length}`],
    ["Opslag in Blob", laatste ? formatBytes(laatste.totaal.bytes) : "Nog niet gemeten"],
    ["Storingen", String(storingen.length)],
    [
      "Ernstige lekken, live",
      t.pakketten
        ? String(t.pakketten.lekken.filter((l) => l.productie && (l.ernst === "kritiek" || l.ernst === "hoog")).length)
        : "Nog niet gecontroleerd",
    ],
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        {cijfers.map(([label, waarde]) => (
          <Card key={label} className="p-4">
            <Label>{label}</Label>
            <p className="font-heading text-3xl">{waarde}</p>
          </Card>
        ))}
      </div>

      {storingen.length > 0 && (
        <div className="alert alert--error">
          Storing bij {storingen.map((x) => x.naam).join(", ")}. Zie Koppelingen voor de melding.
        </div>
      )}

      <Card className="p-5 sm:p-6">
        <Kop>Het hele landschap</Kop>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr]">
          <Kolom label="Wie stuurt aan">
            <Blok titel="Collega's" regel="Login via Microsoft Entra" d={d("entra")} t={t} />
            <Blok titel="GitHub" regel="Repo psv-tools; elke push is een deploy" d={d("github")} t={t} />
            <Blok titel="GitHub Actions" regel="Ticket-snapshot en TLD-scan" t={t} />
          </Kolom>
          <Pijl />
          <Kolom label="Platform">
            <Blok
              titel="Vercel"
              regel={`Next.js op tools.psv.nl (${t.omgeving}). Pagina's, API-routes, ${GEPLANDE_TAKEN.filter((x) => x.waar === "vercel").length} crons, preview per branch.`}
              d={d("vercel")}
              t={t}
              nadruk
            />
          </Kolom>
          <Pijl />
          <Kolom label="Opslag en AI">
            <Blok titel="Vercel Blob" regel="Alle data van de tools, privé" d={d("blob")} t={t} />
            <Blok titel="Bunny" regel="CDN, opslag en edge scripts" d={d("bunny")} t={t} />
            <Blok titel="Claude" regel={`${MODEL_PLEKKEN.length} plekken in de app`} d={d("anthropic")} t={t} />
            <Blok titel="Replicate" regel="Beeld en spraak" d={d("replicate")} t={t} />
          </Kolom>
          <Pijl />
          <Kolom label="Buitenwereld">
            <SamenBlok titel="Databronnen" regel={`${bronnen.length} API's: Ringside, Maileon, Playable, Meta …`} ids={bronnen} t={t} />
            <SamenBlok titel="n8n en Teams" regel="Webhooks in en uit" ids={["n8n", "teams"]} t={t} />
            <Blok titel="Playable en fans" regel="club.psv.nl laadt code van Bunny" d={d("playable")} t={t} />
          </Kolom>
        </div>
      </Card>
    </div>
  );
}

/* ---------- Opslag ---------- */

function Opslag({ t, bezig, meet }: { t: Toestand; bezig: string | null; meet: () => void }) {
  const laatste = t.metingen.at(-1);
  // De groei tegenover de meting van ongeveer een week eerder (of de oudste die er is).
  const vergelijk = t.metingen.length > 1 ? t.metingen[Math.max(0, t.metingen.length - 8)] : undefined;
  const eerderPer = new Map(vergelijk?.mappen.map((m) => [m.prefix, m.bytes]));
  const info = new Map(BLOB_MAPPEN.map((m) => [m.prefix, m]));
  const max = Math.max(1, ...t.metingen.map((m) => m.totaal.bytes));

  return (
    <div className="space-y-6">
      <Card className="p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-heading text-xl uppercase tracking-wide">Vercel Blob</h2>
          <Button onClick={meet} disabled={bezig !== null} className="font-heading uppercase tracking-wide">
            {bezig === "meten" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Ruler className="mr-2 h-4 w-4" />}
            Nu meten
          </Button>
        </div>
        {!laatste ? (
          <p className="text-sm text-muted-foreground">Nog niet gemeten. De meting draait elke nacht, of nu met de knop.</p>
        ) : (
          <>
            <p className="mb-4 text-sm text-muted-foreground">
              {laatste.totaal.aantal.toLocaleString("nl-NL")} bestanden, {formatBytes(laatste.totaal.bytes)}. Gemeten{" "}
              {formatMoment(laatste.gemeten)}
              {vergelijk ? `; groei tegenover ${formatMoment(vergelijk.gemeten)}.` : "."}
              {laatste.onvolledig && " Let op: de meting stopte bij het maximum en is onvolledig."}
            </p>
            {t.metingen.length > 1 && (
              <div className="mb-6" aria-label="Totale omvang per dag">
                <div className="flex h-16 items-end gap-px">
                  {t.metingen.map((m) => (
                    <div
                      key={m.gemeten}
                      className="flex-1 bg-primary/70"
                      style={{ height: `${Math.max(4, (m.totaal.bytes / max) * 100)}%` }}
                      title={`${m.gemeten.slice(0, 10)}: ${formatBytes(m.totaal.bytes)}`}
                    />
                  ))}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">Totale omvang per dag, laatste {t.metingen.length} metingen.</p>
              </div>
            )}
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left">
                    <th className="py-2 pr-4"><Label>Map</Label></th>
                    <th className="py-2 pr-4"><Label>Wat en waarom</Label></th>
                    <th className="py-2 pr-4"><Label>Tools</Label></th>
                    <th className="py-2 pr-4 text-right"><Label>Bestanden</Label></th>
                    <th className="py-2 pr-4 text-right"><Label>Grootte</Label></th>
                    <th className="py-2 pr-4 text-right"><Label>Groei</Label></th>
                    <th className="py-2"><Label>Laatst gewijzigd</Label></th>
                  </tr>
                </thead>
                <tbody>
                  {laatste.mappen.map((m) => {
                    const r = info.get(m.prefix);
                    return (
                      <tr key={m.prefix} className="border-b align-top last:border-0">
                        <td className="py-2 pr-4 font-mono">
                          {m.prefix}
                          {!m.geregistreerd && (
                            <div>
                              <Badge variant="warning">Niet in het register</Badge>
                            </div>
                          )}
                          {r?.persoonsgegevens && (
                            <div>
                              <Badge variant="info">Persoonsgegevens</Badge>
                            </div>
                          )}
                        </td>
                        <td className="py-2 pr-4">
                          {r ? (
                            <>
                              {r.wat} <span className="text-muted-foreground">{r.waarom}</span>
                            </>
                          ) : (
                            <span className="text-muted-foreground">Zet deze map in lib/beheer/architectuur/register.ts.</span>
                          )}
                        </td>
                        <td className="py-2 pr-4">{r ? <ToolLinks hrefs={r.tools} /> : "—"}</td>
                        <td className="py-2 pr-4 text-right tabular-nums">{m.aantal.toLocaleString("nl-NL")}</td>
                        <td className="py-2 pr-4 text-right tabular-nums">{formatBytes(m.bytes)}</td>
                        <td className="py-2 pr-4 text-right tabular-nums">{groeiTekst(m.bytes, eerderPer.get(m.prefix) ?? (vergelijk ? 0 : undefined)) ?? "—"}</td>
                        <td className="py-2">{formatMoment(m.laatstGewijzigd)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>

      <Card className="p-5 sm:p-6">
        <Kop>Bunny</Kop>
        <div className="divide-y divide-border">
          {BUNNY_ZONES.map((z) => (
            <div key={z.id} className="grid grid-cols-1 gap-2 py-3 first:pt-0 last:pb-0 md:grid-cols-[1fr_auto]">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-heading text-base uppercase tracking-wide">{z.naam}</span>
                  <Badge variant={z.openbaar ? "outline" : "info"}>{z.openbaar ? "Openbaar" : "Privé"}</Badge>
                  {z.persoonsgegevens && <Badge variant="info">Persoonsgegevens</Badge>}
                </div>
                <p className="text-sm">{z.wat}</p>
                <p className="text-sm text-muted-foreground">{z.waarom}</p>
                <p className="text-sm">
                  <ToolLinks hrefs={z.tools} />
                </p>
              </div>
              <div>
                {t.zones[z.id] ? <Badge variant="success">Ingesteld</Badge> : <Badge variant="warning">Niet ingesteld</Badge>}
              </div>
            </div>
          ))}
        </div>
        <p className="mt-4 text-sm text-muted-foreground">
          Bereikbaarheid van de zones: zie Bunny bij Koppelingen. {t.controle.bunny?.melding}
        </p>
      </Card>
    </div>
  );
}

/* ---------- Koppelingen ---------- */

function Koppelingen({ t, bezig, controleer }: { t: Toestand; bezig: string | null; controleer: () => void }) {
  const soorten: DienstSoort[] = ["platform", "opslag", "ai", "bron", "berichten"];
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Elke nacht om 02.47 uur (UTC) controleert PSV Tools of het bij elke dienst kan, met één leesverzoek. Een storing gaat als
          melding naar Teams (route <code>architectuur.*</code> in Meldingen).
        </p>
        <Button onClick={controleer} disabled={bezig !== null} className="font-heading uppercase tracking-wide">
          {bezig === "controleren" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Stethoscope className="mr-2 h-4 w-4" />}
          Nu controleren
        </Button>
      </div>
      {soorten.map((soort) => (
        <Card key={soort} className="p-5 sm:p-6">
          <Kop>{SOORT_LABEL[soort]}</Kop>
          <div className="divide-y divide-border">
            {DIENSTEN.filter((d) => d.soort === soort).map((d) => {
              const c = t.controle[d.id];
              const s = dienstStatus(d, t);
              return (
                <div key={d.id} className="grid grid-cols-1 gap-3 py-4 first:pt-0 last:pb-0 md:grid-cols-[1fr_minmax(0,320px)]">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-heading text-base uppercase tracking-wide">{d.naam}</span>
                      <Badge variant="outline">{d.richting}</Badge>
                      {d.mcp && <Badge variant="info">MCP</Badge>}
                      {d.persoonsgegevens && <Badge variant="info">Persoonsgegevens</Badge>}
                    </div>
                    <p className="text-sm">{d.waarvoor}</p>
                    <p className="text-sm text-muted-foreground">{d.waarom}</p>
                    <p className="text-sm">
                      <Label>Tools</Label> <ToolLinks hrefs={d.tools} />
                    </p>
                    {d.sleutels.length > 0 && (
                      <p className="text-xs text-muted-foreground">
                        {d.sleutels.map((k) => `${k.naam}${t.sleutels[k.naam]?.ingesteld ? "" : " (ontbreekt)"}`).join(" · ")}
                      </p>
                    )}
                  </div>
                  <div className="space-y-1 text-sm">
                    <StatusBadge d={d} t={t} />
                    {s.uitleg && <p className={s.kleur === "destructive" ? "form-error" : "text-muted-foreground"}>{s.uitleg}</p>}
                    {c && (
                      <p className="text-xs text-muted-foreground">
                        Gecontroleerd {formatMoment(c.gecontroleerd)}
                        {c.duurMs !== undefined && ` in ${c.duurMs} ms`}. Laatst gelukt: {formatMoment(c.laatsteSucces)}.
                        {c.storingSinds && ` Mis sinds ${formatMoment(c.storingSinds)}.`}
                        {c.laatsteFout && c.status !== "fout" && ` Laatste fout: ${formatMoment(c.laatsteFout)} (${c.laatsteFoutMelding ?? "onbekend"}).`}
                      </p>
                    )}
                    {!d.controle && d.sleutels.length > 0 && (
                      <p className="text-xs text-muted-foreground">Geen bereikbaarheidstest; alleen of de sleutels er zijn.</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      ))}
    </div>
  );
}

/* ---------- Pakketten ---------- */

const ERNST_KLEUR: Record<Ernst, Kleur> = { kritiek: "destructive", hoog: "destructive", matig: "warning", laag: "outline" };
const ERNST_LABEL: Record<Ernst, string> = { kritiek: "Kritiek", hoog: "Hoog", matig: "Matig", laag: "Laag" };

function LekRij({ g }: { g: LekGroep }) {
  return (
    <tr className="border-b align-top last:border-0">
      <td className="py-2 pr-4">
        <Badge variant={ERNST_KLEUR[g.ernst]}>{ERNST_LABEL[g.ernst]}</Badge>
      </td>
      <td className="py-2 pr-4 font-mono">
        {g.naam}@{g.versie}
      </td>
      <td className="py-2 pr-4">
        <details>
          <summary className="cursor-pointer">
            {g.lekken.length === 1 ? g.lekken[0].titel : `${g.lekken.length} lekken`}
          </summary>
          <ul className="mt-2 space-y-1">
            {g.lekken.map((l) => (
              <li key={l.id} className="flex flex-wrap items-baseline gap-2">
                <Badge variant={ERNST_KLEUR[l.ernst]}>{ERNST_LABEL[l.ernst]}</Badge>
                <a href={l.url} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-foreground">
                  {l.titel}
                </a>
              </li>
            ))}
          </ul>
        </details>
      </td>
      <td className="py-2 pr-4">{g.direct ? "Direct" : g.via.length ? `Via ${g.via.join(", ")}` : "—"}</td>
      <td className="py-2 pr-4">{g.productie ? "Live" : "Alleen bij bouwen"}</td>
      <td className="py-2">{g.advies}</td>
    </tr>
  );
}

function Pakketten({ t, bezig, controleer }: { t: Toestand; bezig: string | null; controleer: () => void }) {
  const [ookBouwen, setOokBouwen] = useState(false);
  const r = t.pakketten;
  const lekken = r?.lekken ?? [];
  const live = lekken.filter((l) => l.productie);
  const getoond = ookBouwen ? lekken : live;
  const telling = (lijst: Lek[]) => Object.fromEntries(ERNST_VOLGORDE.map((e) => [e, lijst.filter((l) => l.ernst === e).length]));
  const perErnst = telling(live);
  const lekkenPerPakket = new Map<string, number>();
  for (const l of lekken) for (const d of l.direct ? [l.naam] : l.via) lekkenPerPakket.set(d, (lekkenPerPakket.get(d) ?? 0) + 1);
  const extern = new Map(r?.extern.map((e) => [e.id, e]));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-3xl text-sm text-muted-foreground">
          Alle npm-pakketten die PSV Tools gebruikt, ook de pakketten die een pakket zelf meeneemt. Elke nacht vergelijkt PSV Tools ze
          met de npm-adviesdatabase (dezelfde als <code>npm audit</code>). Een ernstig lek in een pakket dat live draait, gaat als
          melding naar Teams (route <code>architectuur.*</code>).
        </p>
        <Button onClick={controleer} disabled={bezig !== null} className="font-heading uppercase tracking-wide">
          {bezig === "pakketten" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ShieldAlert className="mr-2 h-4 w-4" />}
          Nu controleren
        </Button>
      </div>

      {!r ? (
        <p className="text-sm text-muted-foreground">Nog niet gecontroleerd. De controle draait elke nacht, of nu met de knop.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-6">
            {(
              [
                ["Direct", String(r.direct.length)],
                ["Geïnstalleerd", `${r.totaal.geinstalleerd} (${r.totaal.productie} live)`],
                ...ERNST_VOLGORDE.map((e) => [`${ERNST_LABEL[e]}, live`, String(perErnst[e])]),
              ] as [string, string][]
            ).map(([label, waarde]) => (
              <Card key={label} className="p-4">
                <Label>{label}</Label>
                <p className="font-heading text-3xl">{waarde}</p>
              </Card>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            Gecontroleerd {formatMoment(r.gecontroleerd)}. Dit is de stand van de versie die nu live staat.
          </p>
          {r.fouten.length > 0 && <div className="alert alert--warning">{r.fouten.join(" ")}</div>}

          <Card className="p-5 sm:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-heading text-xl uppercase tracking-wide">Bekende lekken</h2>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={ookBouwen} onChange={(e) => setOokBouwen(e.target.checked)} />
                Ook pakketten die alleen bij het bouwen en testen worden gebruikt
              </label>
            </div>
            {getoond.length === 0 ? (
              <p className="text-sm text-muted-foreground">Geen bekende lekken.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left">
                      <th className="py-2 pr-4"><Label>Ernst</Label></th>
                      <th className="py-2 pr-4"><Label>Pakket</Label></th>
                      <th className="py-2 pr-4"><Label>Lek</Label></th>
                      <th className="py-2 pr-4"><Label>Komt binnen</Label></th>
                      <th className="py-2 pr-4"><Label>Waar</Label></th>
                      <th className="py-2"><Label>Oplossing</Label></th>
                    </tr>
                  </thead>
                  <tbody>
                    {groepeerLekken(getoond).map((g) => (
                      <LekRij key={`${g.naam}@${g.versie}`} g={g} />
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card className="p-5 sm:p-6">
            <Kop>Pakketten in package.json</Kop>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left">
                    <th className="py-2 pr-4"><Label>Pakket</Label></th>
                    <th className="py-2 pr-4"><Label>Waarvoor</Label></th>
                    <th className="py-2 pr-4"><Label>Soort</Label></th>
                    <th className="py-2 pr-4"><Label>Versie</Label></th>
                    <th className="py-2 pr-4"><Label>Nieuwste</Label></th>
                    <th className="py-2 text-right"><Label>Lekken</Label></th>
                  </tr>
                </thead>
                <tbody>
                  {r.direct.map((d) => {
                    const achter = hoofdversiesAchter(d.geinstalleerd, d.nieuwste);
                    const n = lekkenPerPakket.get(d.naam) ?? 0;
                    return (
                      <tr key={d.naam} className="border-b align-top last:border-0">
                        <td className="py-2 pr-4 font-mono">{d.naam}</td>
                        <td className="py-2 pr-4">{d.uitleg ?? "—"}</td>
                        <td className="py-2 pr-4">{d.soort === "app" ? "App" : "Bouwen en testen"}</td>
                        <td className="py-2 pr-4 font-mono">{d.lokaal ? "In deze repo" : (d.geinstalleerd ?? d.gevraagd)}</td>
                        <td className="py-2 pr-4">
                          {d.lokaal ? (
                            "—"
                          ) : (
                            <span className="flex flex-wrap items-center gap-2">
                              <span className="font-mono">{d.nieuwste ?? "?"}</span>
                              {achter > 0 && (
                                <Badge variant="warning">
                                  {achter} {achter === 1 ? "hoofdversie" : "hoofdversies"} achter
                                </Badge>
                              )}
                            </span>
                          )}
                        </td>
                        <td className="py-2 text-right">
                          {n > 0 ? <Badge variant="destructive">{n}</Badge> : <span className="text-muted-foreground">0</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              Lekken per pakket: ook de lekken in pakketten die het zelf meeneemt, live en bij het bouwen.
            </p>
          </Card>
        </>
      )}

      <Card className="p-5 sm:p-6">
        <Kop>Code van buiten npm</Kop>
        <div className="divide-y divide-border">
          {EXTERNE_CODE.map((e) => {
            const x = extern.get(e.id);
            return (
              <div key={e.id} className="space-y-1 py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm">
                    {e.naam}@{e.versie}
                  </span>
                  <Badge variant="outline">{e.soort === "github-action" ? "GitHub Action" : "Edge script"}</Badge>
                  {x && x.lekken > 0 && <Badge variant="destructive">{x.lekken} lekken</Badge>}
                  {x?.nieuwste && x.nieuwste !== e.versie && <Badge variant="warning">Nieuwste: {x.nieuwste}</Badge>}
                </div>
                <p className="text-sm">{e.waar}</p>
                {e.let && <p className="text-sm text-muted-foreground">{e.let}</p>}
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

/* ---------- AI ---------- */

function Ai({ t }: { t: Toestand }) {
  const claude = DIENSTEN.find((d) => d.id === "anthropic")!;
  const replicate = DIENSTEN.find((d) => d.id === "replicate")!;
  const perModel = new Map<string, number>();
  for (const p of MODEL_PLEKKEN) {
    const m = actiefModel(p, t.modelKeuzes[p.id]).model;
    perModel.set(m, (perModel.get(m) ?? 0) + 1);
  }
  return (
    <div className="space-y-6">
      <Card className="p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-heading text-xl uppercase tracking-wide">Claude</h2>
          <StatusBadge d={claude} t={t} />
        </div>
        <p className="mb-4 text-sm text-muted-foreground">
          {[...perModel.entries()].map(([m, n]) => `${modelNaam(m)}: ${n}`).join(" · ")}. Wisselen doe je in{" "}
          <Link href="/dashboard/beheer?tab=modellen" className="underline underline-offset-2">
            Model garden
          </Link>
          .
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left">
                <th className="py-2 pr-4"><Label>Plek</Label></th>
                <th className="py-2 pr-4"><Label>Model</Label></th>
                <th className="py-2"><Label>Pagina</Label></th>
              </tr>
            </thead>
            <tbody>
              {MODEL_PLEKKEN.map((p) => {
                const a = actiefModel(p, t.modelKeuzes[p.id]);
                return (
                  <tr key={p.id} className="border-b align-top last:border-0">
                    <td className="py-2 pr-4">
                      {p.naam} <span className="text-muted-foreground">{p.beschrijving}</span>
                    </td>
                    <td className="py-2 pr-4">
                      <span className="font-mono">{a.model}</span> {a.gekozen && <Badge variant="gold">Gewijzigd</Badge>}
                    </td>
                    <td className="py-2">{p.href ? <ToolLinks hrefs={[p.href]} /> : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-heading text-xl uppercase tracking-wide">Replicate</h2>
          <StatusBadge d={replicate} t={t} />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left">
                <th className="py-2 pr-4"><Label>Model</Label></th>
                <th className="py-2 pr-4"><Label>Waarvoor</Label></th>
                <th className="py-2"><Label>Tools</Label></th>
              </tr>
            </thead>
            <tbody>
              {REPLICATE_MODELLEN.map((m) => (
                <tr key={m.id} className="border-b align-top last:border-0">
                  <td className="py-2 pr-4 font-mono">{m.id}</td>
                  <td className="py-2 pr-4">{m.waarvoor}</td>
                  <td className="py-2">
                    <ToolLinks hrefs={m.tools} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-4 text-sm text-muted-foreground">
          Welke beeldmodellen een campagne of de Kleurplaat Creator gebruikt, kies je in die tool zelf.
        </p>
      </Card>
    </div>
  );
}

/* ---------- Automatisering ---------- */

function Automatisering() {
  const naam = (id: string) => DIENSTEN.find((d) => d.id === id)?.naam ?? id;
  return (
    <div className="space-y-6">
      <Card className="p-5 sm:p-6">
        <Kop>Geplande taken</Kop>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left">
                <th className="py-2 pr-4"><Label>Taak</Label></th>
                <th className="py-2 pr-4"><Label>Wanneer</Label></th>
                <th className="py-2 pr-4"><Label>Waar</Label></th>
                <th className="py-2"><Label>Raakt</Label></th>
              </tr>
            </thead>
            <tbody>
              {GEPLANDE_TAKEN.map((g) => (
                <tr key={g.id} className="border-b align-top last:border-0">
                  <td className="py-2 pr-4">
                    {g.naam} <span className="text-muted-foreground">{g.omschrijving}</span>
                    <div className="font-mono text-xs text-muted-foreground">{g.pad}</div>
                    {g.bekendProbleem && <p className="form-error">{g.bekendProbleem}</p>}
                  </td>
                  <td className="py-2 pr-4">{cronTekst(g.schema)}</td>
                  <td className="py-2 pr-4">{g.waar === "vercel" ? "Vercel cron" : `GitHub Actions (${g.workflow})`}</td>
                  <td className="py-2">{g.diensten.map(naam).join(", ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-4 text-sm text-muted-foreground">
          Wat een cron nu doet en pauzeren:{" "}
          <Link href="/dashboard/beheer?tab=crons" className="underline underline-offset-2">
            Crons
          </Link>
          .
        </p>
      </Card>
      <Card className="p-5 sm:p-6">
        <Kop>Webhooks</Kop>
        <div className="divide-y divide-border">
          {WEBHOOKS.map((w) => (
            <div key={w.id} className="space-y-1 py-3 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-heading text-base uppercase tracking-wide">{w.naam}</span>
                <Badge variant="outline">{w.richting === "in" ? "Komt binnen" : "Gaat uit"}</Badge>
              </div>
              <p className="text-sm">
                {w.omschrijving} <span className="font-mono text-muted-foreground">{w.adres}</span>
              </p>
              <p className="text-xs text-muted-foreground">Sleutel: {w.sleutel}</p>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

/* ---------- Sleutels ---------- */

function Sleutels({ t }: { t: Toestand }) {
  return (
    <Card className="p-5 sm:p-6">
      <Kop>Sleutels in Vercel</Kop>
      <p className="mb-4 text-sm text-muted-foreground">
        Alleen of een sleutel is ingesteld, nooit de waarde. Bij &ldquo;Staat ook in&rdquo; moet je hem bij vervangen ook daar aanpassen.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left">
              <th className="py-2 pr-4"><Label>Sleutel</Label></th>
              <th className="py-2 pr-4"><Label>Dienst</Label></th>
              <th className="py-2 pr-4"><Label>Ingesteld</Label></th>
              <th className="py-2"><Label>Staat ook in</Label></th>
            </tr>
          </thead>
          <tbody>
            {DIENSTEN.flatMap((d) =>
              d.sleutels.map((k) => {
                const s = t.sleutels[k.naam];
                return (
                  <tr key={`${d.id}-${k.naam}`} className="border-b align-top last:border-0">
                    <td className="py-2 pr-4">
                      <span className="font-mono">{k.naam}</span>
                      {k.uitleg && <div className="text-xs text-muted-foreground">{k.uitleg}</div>}
                    </td>
                    <td className="py-2 pr-4">{d.naam}</td>
                    <td className="py-2 pr-4">
                      {s?.ingesteld ? (
                        <Badge variant="success">{k.naam.endsWith("*") ? `Ja, ${s.aantal}` : "Ja"}</Badge>
                      ) : k.verplicht ? (
                        <Badge variant="warning">Nee, verplicht</Badge>
                      ) : (
                        <Badge variant="outline">Nee</Badge>
                      )}
                    </td>
                    <td className="py-2">{k.ookIn?.join(", ") ?? "—"}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

/* ---------- Per tool ---------- */

function PerTool({ t }: { t: Toestand }) {
  const [tool, setTool] = useState(ALLE_TOOLS[0]?.href ?? "");
  const [dienstId, setDienstId] = useState(DIENSTEN[0].id);

  const voorTool = useMemo(
    () => ({
      diensten: DIENSTEN.filter((d) => d.tools.includes(tool)),
      mappen: BLOB_MAPPEN.filter((m) => m.tools.includes(tool)),
      zones: BUNNY_ZONES.filter((z) => z.tools.includes(tool)),
      plekken: MODEL_PLEKKEN.filter((p) => p.href === tool),
      replicate: REPLICATE_MODELLEN.filter((m) => m.tools.includes(tool)),
      webhooks: WEBHOOKS.filter((w) => w.tools.includes(tool)),
    }),
    [tool]
  );
  const gekozenDienst = DIENSTEN.find((d) => d.id === dienstId)!;
  const taken = GEPLANDE_TAKEN.filter((g) => g.diensten.includes(dienstId));

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <Card className="space-y-4 p-5 sm:p-6">
        <Kop>Waar hangt een tool van af?</Kop>
        <select aria-label="Kies een tool" className={SELECT_CLASS} value={tool} onChange={(e) => setTool(e.target.value)}>
          {ALLE_TOOLS.map((x) => (
            <option key={x.href} value={x.href}>
              {x.name}
            </option>
          ))}
        </select>
        <div className="space-y-3 text-sm">
          <div>
            <Label>Diensten</Label>
            <div className="mt-1 flex flex-wrap gap-2">
              <Badge variant="outline">Vercel</Badge>
              {voorTool.diensten.map((d) => (
                <span key={d.id} className="inline-flex items-center gap-1">
                  <Badge variant="outline">{d.naam}</Badge>
                  <StatusBadge d={d} t={t} />
                </span>
              ))}
            </div>
          </div>
          {voorTool.mappen.length > 0 && (
            <div>
              <Label>Opslag in Blob</Label>
              <p className="font-mono">{voorTool.mappen.map((m) => m.prefix).join(" · ")}</p>
            </div>
          )}
          {voorTool.zones.length > 0 && (
            <div>
              <Label>Bunny</Label>
              <p>{voorTool.zones.map((z) => z.naam).join(" · ")}</p>
            </div>
          )}
          {(voorTool.plekken.length > 0 || voorTool.replicate.length > 0) && (
            <div>
              <Label>AI-modellen</Label>
              <p>
                {[
                  ...voorTool.plekken.map((p) => `${p.naam}: ${actiefModel(p, t.modelKeuzes[p.id]).model}`),
                  ...voorTool.replicate.map((m) => m.id),
                ].join(" · ")}
              </p>
            </div>
          )}
          {voorTool.webhooks.length > 0 && (
            <div>
              <Label>Webhooks</Label>
              <p>{voorTool.webhooks.map((w) => w.naam).join(" · ")}</p>
            </div>
          )}
        </div>
      </Card>

      <Card className="space-y-4 p-5 sm:p-6">
        <Kop>Wat raakt een storing?</Kop>
        <select aria-label="Kies een dienst" className={SELECT_CLASS} value={dienstId} onChange={(e) => setDienstId(e.target.value)}>
          {DIENSTEN.map((d) => (
            <option key={d.id} value={d.id}>
              {d.naam}
            </option>
          ))}
        </select>
        <div className="space-y-3 text-sm">
          <StatusBadge d={gekozenDienst} t={t} />
          <div>
            <Label>Tools</Label>
            <p>
              {gekozenDienst.tools.length ? (
                <ToolLinks hrefs={gekozenDienst.tools} />
              ) : gekozenDienst.soort === "platform" || gekozenDienst.id === "blob" ? (
                "Alle tools: dit is het platform zelf."
              ) : (
                "Geen tool direct; zie de geplande taken."
              )}
            </p>
          </div>
          {taken.length > 0 && (
            <div>
              <Label>Geplande taken</Label>
              <p>{taken.map((g) => g.naam).join(" · ")}</p>
            </div>
          )}
          {gekozenDienst.mcp && (
            <div>
              <Label>MCP-server</Label>
              <p className="font-mono">{gekozenDienst.mcp}</p>
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}

/* ---------- Het tabblad ---------- */

export function ArchitectuurBeheer() {
  const [t, setT] = useState<Toestand | null>(null);
  const [fout, setFout] = useState<string | null>(null);
  const [bezig, setBezig] = useState<string | null>("laden");
  const [deel, setDeel] = useState("overzicht");

  async function laad() {
    setBezig("laden");
    setFout(null);
    try {
      setT(await api<Toestand>());
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    } finally {
      setBezig(null);
    }
  }

  async function doe(actie: "meten" | "controleren" | "pakketten") {
    setBezig(actie);
    setFout(null);
    try {
      const nieuw = await api<Toestand>({ method: "POST", body: JSON.stringify({ actie }) });
      setT(nieuw);
      if (nieuw.fouten?.length) setFout(nieuw.fouten.join(" "));
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    } finally {
      setBezig(null);
    }
  }

  useEffect(() => {
    laad();
  }, []);

  if (!t) {
    if (fout) return <div className="alert alert--error">{fout}</div>;
    return (
      <div className="flex items-center gap-2 text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Architectuur laden…
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="alert alert--info flex-1">
          Hoe PSV Tools is opgebouwd: welke diensten, wat waar staat en waarom, en of alles werkt. De lijst komt uit de code en
          loopt dus niet achter; de metingen en controles draaien elke nacht.
        </div>
        <Button variant="outline" onClick={laad} disabled={bezig !== null} className="font-heading uppercase tracking-wide">
          <RefreshCw className={`mr-2 h-4 w-4 ${bezig === "laden" ? "animate-spin" : ""}`} />
          Verversen
        </Button>
      </div>
      {fout && <div className="alert alert--error">{fout}</div>}

      <Tabs value={deel} onValueChange={setDeel}>
        <TabsList className="mb-4 max-w-full justify-start overflow-x-auto">
          {[
            ["overzicht", "Overzicht"],
            ["opslag", "Opslag"],
            ["koppelingen", "Koppelingen"],
            ["pakketten", "Pakketten"],
            ["ai", "AI-modellen"],
            ["automatisering", "Automatisering"],
            ["sleutels", "Sleutels"],
            ["per-tool", "Per tool"],
          ].map(([id, naam]) => (
            <TabsTrigger key={id} value={id} className="font-heading uppercase tracking-wide">
              {naam}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="overzicht">
          <Overzicht t={t} />
        </TabsContent>
        <TabsContent value="opslag">
          <Opslag t={t} bezig={bezig} meet={() => doe("meten")} />
        </TabsContent>
        <TabsContent value="koppelingen">
          <Koppelingen t={t} bezig={bezig} controleer={() => doe("controleren")} />
        </TabsContent>
        <TabsContent value="pakketten">
          <Pakketten t={t} bezig={bezig} controleer={() => doe("pakketten")} />
        </TabsContent>
        <TabsContent value="ai">
          <Ai t={t} />
        </TabsContent>
        <TabsContent value="automatisering">
          <Automatisering />
        </TabsContent>
        <TabsContent value="sleutels">
          <Sleutels t={t} />
        </TabsContent>
        <TabsContent value="per-tool">
          <PerTool t={t} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
