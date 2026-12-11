"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Pencil, Plus, Power, Send, Trash2, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ModelKiezer } from "@/components/replicate/model-kiezer";
import { cn } from "@/lib/utils";
import { track } from "@/lib/gebruik/client";
import {
  AANBEVOLEN_MODELLEN,
  KLEDING,
  POSITIES,
  STANDAARD_MODEL,
  type Basisfoto,
  type Kleding,
  type Positie,
} from "@/lib/groepsfoto";
import {
  heeftOngepubliceerdeWijzigingen,
  isGeldigeSlug,
  LIMIET_GRENZEN,
  MAX_FOTOS,
  MAX_PROMPT,
  slugVan,
  standaardPrompt,
  STANDAARD_LIMIETEN,
  STANDAARD_ORIGINS,
  type Campagne,
  type CampagneInvoer,
  type LimietSleutel,
} from "@/lib/groepsfoto/campagne";

function fotoUrl(pad: string): string {
  return `/api/groepsfoto/basisfotos/bestand?pad=${encodeURIComponent(pad)}`;
}

function datum(iso: string): string {
  return new Date(iso).toLocaleString("nl-NL", { dateStyle: "medium", timeStyle: "short" });
}

async function vraag<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(body.error ?? `Er ging iets mis (HTTP ${res.status}).`);
  return body;
}

/** Een gekozen foto in het formulier, met de prompt zoals hij in het tekstvak staat. */
interface FormulierFoto {
  id: string;
  prompt: string;
  /** Zelf aangepast; anders volgt de prompt de standaard (en de hints bij de foto). */
  aangepast: boolean;
}

interface Formulier {
  nieuw: boolean;
  slugAangepast: boolean;
  slug: string;
  naam: string;
  fotos: FormulierFoto[];
  model: string;
  positie: Positie;
  kleding: Kleding;
  limieten: Record<LimietSleutel, string>;
  origins: string;
}

function leegFormulier(basisfotos: Basisfoto[]): Formulier {
  return {
    nieuw: true,
    slugAangepast: false,
    slug: "",
    naam: "",
    fotos: basisfotos[0]
      ? [{ id: basisfotos[0].id, prompt: standaardPrompt({ positie: "automatisch", kleding: "passend" }, basisfotos[0]), aangepast: false }]
      : [],
    model: STANDAARD_MODEL,
    positie: "automatisch",
    kleding: "passend",
    limieten: {
      perDag: String(STANDAARD_LIMIETEN.perDag),
      perAccount: String(STANDAARD_LIMIETEN.perAccount),
    },
    origins: STANDAARD_ORIGINS.join("\n"),
  };
}

function formulierVan(c: Campagne, basisfotos: Basisfoto[]): Formulier {
  return {
    nieuw: false,
    slugAangepast: true,
    slug: c.slug,
    naam: c.naam,
    // Een foto die niet meer in de bibliotheek staat, kan niet worden gepubliceerd: weglaten.
    fotos: c.fotos.flatMap((f) => {
      const b = basisfotos.find((x) => x.id === f.id);
      if (!b) return [];
      const standaard = standaardPrompt(c, b);
      return [{ id: f.id, prompt: f.prompt ?? standaard, aangepast: !!f.prompt && f.prompt !== standaard }];
    }),
    model: c.model,
    positie: c.positie,
    kleding: c.kleding,
    limieten: {
      perDag: String(c.limieten.perDag),
      perAccount: String(c.limieten.perAccount),
    },
    origins: c.origins.join("\n"),
  };
}

/** Zet de prompts die niet zelf zijn aangepast opnieuw op de standaard. */
function volgStandaard(f: Formulier, basisfotos: Basisfoto[]): Formulier {
  return {
    ...f,
    fotos: f.fotos.map((foto) => {
      const b = basisfotos.find((x) => x.id === foto.id);
      return foto.aangepast || !b ? foto : { ...foto, prompt: standaardPrompt(f, b) };
    }),
  };
}

/**
 * Beheer van de groepsfoto-campagnes voor Playable. Hier stel je een campagne
 * in en publiceer je hem naar de privé opslag op Bunny; het script daar doet
 * de rest. Zie `docs/groepsfoto-campagne.md`.
 */
export function GroepsfotoCampagnes() {
  const [campagnes, setCampagnes] = useState<Campagne[]>([]);
  const [basisfotos, setBasisfotos] = useState<Basisfoto[]>([]);
  const [bunnyMelding, setBunnyMelding] = useState<string | null>(null);
  const [laden, setLaden] = useState(true);
  const [fout, setFout] = useState("");

  const [formulier, setFormulier] = useState<Formulier | null>(null);
  const [opslaanBezig, setOpslaanBezig] = useState(false);
  const [formulierFout, setFormulierFout] = useState("");
  /** Melding bovenaan het formulier, bijvoorbeeld als er een foto is weggehaald. */
  const [formulierMelding, setFormulierMelding] = useState("");

  /** De slug van de campagne waar een actie op loopt. */
  const [actie, setActie] = useState<string | null>(null);
  const [melding, setMelding] = useState("");

  const laad = useCallback(async () => {
    setFout("");
    try {
      const [c, b] = await Promise.all([
        vraag<{ campagnes: Campagne[]; bunnyMelding: string | null }>("/api/groepsfoto/campagnes"),
        vraag<{ basisfotos: Basisfoto[] }>("/api/groepsfoto/basisfotos"),
      ]);
      setCampagnes(c.campagnes);
      setBunnyMelding(c.bunnyMelding);
      setBasisfotos(b.basisfotos);
    } catch (err) {
      setFout(err instanceof Error ? err.message : "Laden mislukt.");
    } finally {
      setLaden(false);
    }
  }, []);

  useEffect(() => {
    void laad();
  }, [laad]);

  function vervang(campagne: Campagne) {
    setCampagnes((lijst) => {
      const rest = lijst.filter((c) => c.slug !== campagne.slug);
      return [campagne, ...rest].sort((a, b) => b.gewijzigdOp.localeCompare(a.gewijzigdOp));
    });
  }

  async function opslaan() {
    if (!formulier) return;
    setOpslaanBezig(true);
    setFormulierFout("");
    const invoer: CampagneInvoer & { nieuw: boolean } = {
      nieuw: formulier.nieuw,
      slug: formulier.slug,
      naam: formulier.naam,
      fotos: formulier.fotos.map((f) => (f.aangepast ? { id: f.id, prompt: f.prompt } : { id: f.id })),
      model: formulier.model,
      positie: formulier.positie,
      kleding: formulier.kleding,
      limieten: {
        perDag: Number(formulier.limieten.perDag),
        perAccount: Number(formulier.limieten.perAccount),
      },
      origins: formulier.origins.split(/[\s,]+/).filter(Boolean),
    };
    try {
      const { campagne } = await vraag<{ campagne: Campagne }>("/api/groepsfoto/campagnes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(invoer),
      });
      vervang(campagne);
      setFormulier(null);
      setMelding(`"${campagne.naam}" is opgeslagen. Publiceer hem om de wijzigingen op Bunny te zetten.`);
    } catch (err) {
      setFormulierFout(err instanceof Error ? err.message : "Opslaan mislukt.");
    } finally {
      setOpslaanBezig(false);
    }
  }

  async function doeActie(campagne: Campagne, wat: "publiceer" | "aan" | "uit" | "verwijder") {
    if (wat === "verwijder") {
      const tekst = campagne.gepubliceerd
        ? `"${campagne.naam}" verwijderen? Hij gaat ook van Bunny af, dus de actie op Playable stopt meteen.`
        : `"${campagne.naam}" verwijderen?`;
      if (!window.confirm(tekst)) return;
    }
    if (wat === "uit" && !window.confirm(`"${campagne.naam}" uitzetten? Bezoekers kunnen dan geen foto meer maken.`)) {
      return;
    }

    setActie(campagne.slug);
    setFout("");
    setMelding("");
    try {
      if (wat === "publiceer") {
        const r = await vraag<{ campagne: Campagne }>("/api/groepsfoto/campagnes/publiceer", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ slug: campagne.slug }),
        });
        vervang(r.campagne);
        track("campagne_gepubliceerd");
        setMelding(
          r.campagne.actief
            ? `"${campagne.naam}" staat op Bunny en is aan.`
            : `"${campagne.naam}" staat op Bunny, maar is nog uit. Zet hem aan als de pagina klaar is.`
        );
      } else if (wat === "verwijder") {
        await vraag("/api/groepsfoto/campagnes?slug=" + encodeURIComponent(campagne.slug), { method: "DELETE" });
        setCampagnes((lijst) => lijst.filter((c) => c.slug !== campagne.slug));
        setMelding(`"${campagne.naam}" is verwijderd.`);
      } else {
        const r = await vraag<{ campagne: Campagne }>("/api/groepsfoto/campagnes", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ slug: campagne.slug, actief: wat === "aan" }),
        });
        vervang(r.campagne);
        setMelding(`"${campagne.naam}" staat nu ${wat}.`);
      }
    } catch (err) {
      setFout(err instanceof Error ? err.message : "Er ging iets mis.");
    } finally {
      setActie(null);
    }
  }

  if (laden) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Campagnes laden…
      </div>
    );
  }

  const fotoVan = (id: string) => basisfotos.find((b) => b.id === id);

  return (
    <div className="space-y-4">
      <section className="rounded-lg border border-border bg-card p-4 shadow-card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-2xl">
            <h2 className="text-lg">Campagnes voor Playable</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Een campagne legt vast welke foto, welk model en welke keuzes fans op een Playable-pagina krijgen, en
              hoeveel foto&apos;s er gemaakt mogen worden. Bij publiceren zet PSV Tools de instellingen en de foto in
              een afgeschermde opslag op Bunny. Fans praten alleen met Bunny, nooit met PSV Tools. Er is geen vrij
              tekstveld.
            </p>
          </div>
          {!formulier && (
            <Button
              onClick={() => {
                setFormulier(leegFormulier(basisfotos));
                setFormulierFout("");
                setFormulierMelding("");
              }}
              disabled={basisfotos.length === 0}
            >
              <Plus /> Nieuwe campagne
            </Button>
          )}
        </div>
        {basisfotos.length === 0 && (
          <p className="mt-3 text-sm text-muted-foreground">
            Voeg eerst een foto toe op het tabblad Maken.
          </p>
        )}
        {bunnyMelding && (
          <p className="mt-3 rounded-md bg-warning-bg p-3 text-sm text-warning">{bunnyMelding}</p>
        )}
        {melding && <p className="mt-3 text-sm text-success">{melding}</p>}
        {fout && <p className="mt-3 text-sm text-destructive">{fout}</p>}
      </section>

      {formulier && (
        <section className="space-y-5 rounded-lg border border-border bg-card p-4 shadow-card">
          <div className="flex items-start justify-between gap-2">
            <h2 className="text-lg">{formulier.nieuw ? "Nieuwe campagne" : `${formulier.naam} bewerken`}</h2>
            <button
              type="button"
              onClick={() => setFormulier(null)}
              className="text-muted-foreground hover:text-foreground"
              aria-label="Sluiten"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {formulierMelding && <p className="rounded-md bg-warning-bg p-3 text-sm text-warning">{formulierMelding}</p>}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="campagne-naam">Naam</Label>
              <Input
                id="campagne-naam"
                maxLength={80}
                placeholder="Kerst 2026"
                value={formulier.naam}
                onChange={(e) => {
                  const naam = e.target.value;
                  setFormulier((f) =>
                    f && { ...f, naam, slug: f.nieuw && !f.slugAangepast ? slugVan(naam) : f.slug }
                  );
                }}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="campagne-slug">Sleutel</Label>
              <Input
                id="campagne-slug"
                maxLength={40}
                disabled={!formulier.nieuw}
                value={formulier.slug}
                onChange={(e) =>
                  setFormulier((f) => f && { ...f, slug: e.target.value.toLowerCase(), slugAangepast: true })
                }
              />
              <p className="text-xs text-muted-foreground">
                {formulier.nieuw
                  ? "Staat in de code van de Playable-pagina en is daarna niet meer te wijzigen."
                  : "Niet meer te wijzigen: de Playable-pagina verwijst ernaar."}
                {formulier.nieuw && formulier.slug && !isGeldigeSlug(formulier.slug) && (
                  <span className="text-destructive"> Alleen kleine letters, cijfers en streepjes.</span>
                )}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="campagne-positie">Welke speler wordt vervangen</Label>
              <select
                id="campagne-positie"
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={formulier.positie}
                onChange={(e) =>
                  setFormulier((f) => f && volgStandaard({ ...f, positie: e.target.value as Positie }, basisfotos))
                }
              >
                {POSITIES.map((p) => (
                  <option key={p.waarde} value={p.waarde}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="campagne-kleding">Kleding</Label>
              <select
                id="campagne-kleding"
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={formulier.kleding}
                onChange={(e) =>
                  setFormulier((f) => f && volgStandaard({ ...f, kleding: e.target.value as Kleding }, basisfotos))
                }
              >
                {KLEDING.map((k) => (
                  <option key={k.waarde} value={k.waarde}>
                    {k.label}
                  </option>
                ))}
              </select>
            </div>
            <p className="text-xs text-muted-foreground sm:col-span-2">
              Deze twee bepalen de automatische prompt per foto. Een prompt die je hieronder zelf aanpast, verandert
              daar niet meer door.
            </p>
          </div>

          <div className="space-y-2">
            <p className="font-heading text-sm uppercase tracking-wide">
              Foto&apos;s waaruit fans kiezen ({formulier.fotos.length}/{MAX_FOTOS})
            </p>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
              {basisfotos.map((b) => {
                const plek = formulier.fotos.findIndex((f) => f.id === b.id);
                const vol = plek < 0 && formulier.fotos.length >= MAX_FOTOS;
                return (
                  <button
                    key={b.id}
                    type="button"
                    disabled={vol}
                    aria-pressed={plek >= 0}
                    onClick={() =>
                      setFormulier(
                        (f) =>
                          f && {
                            ...f,
                            fotos:
                              plek >= 0
                                ? f.fotos.filter((x) => x.id !== b.id)
                                : [...f.fotos, { id: b.id, prompt: standaardPrompt(f, b), aangepast: false }],
                          }
                      )
                    }
                    className={cn(
                      "relative overflow-hidden rounded-md border-2 text-left disabled:opacity-40",
                      plek >= 0 ? "border-primary" : "border-transparent hover:border-border"
                    )}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={fotoUrl(b.pad)} alt="" className="aspect-[4/3] w-full object-cover" />
                    {plek >= 0 && (
                      <span className="absolute left-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-primary font-heading text-xs text-primary-foreground">
                        {plek + 1}
                      </span>
                    )}
                    <span className="block truncate px-1 py-0.5 text-xs">{b.label}</span>
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-muted-foreground">
              Klik om een foto toe te voegen of weg te halen; de nummers zijn de volgorde op de pagina. Met één foto
              ziet de fan geen keuze.
            </p>
            <p className="text-xs text-muted-foreground">
              <strong>Automatische prompt:</strong> PSV Tools maakt de prompt zelf, uit de speler en kleding hierboven
              en de hints bij de foto (tabblad Maken). Verander je die, dan verandert de prompt mee.{" "}
              <strong>Eigen prompt:</strong> je hebt de tekst zelf aangepast; die blijft zoals hij is, tot je op
              &quot;Automatische prompt terugzetten&quot; klikt.
            </p>
          </div>

          {formulier.fotos.map((foto, i) => {
            const b = fotoVan(foto.id);
            const standaard = b ? standaardPrompt(formulier, b) : "";
            return (
              <div key={foto.id} className="space-y-2 rounded-md border border-border p-3">
                <div className="flex flex-wrap items-center gap-3">
                  {b && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={fotoUrl(b.pad)} alt="" className="h-12 w-16 rounded object-cover" />
                  )}
                  <p className="font-heading text-sm uppercase tracking-wide">
                    Prompt foto {i + 1}
                    {b ? `: ${b.label}` : ""}
                  </p>
                  {foto.aangepast ? (
                    <Badge variant="warning">Eigen prompt</Badge>
                  ) : (
                    <Badge variant="outline">Automatische prompt</Badge>
                  )}
                </div>
                <Textarea
                  rows={8}
                  maxLength={MAX_PROMPT}
                  className="font-mono text-xs"
                  value={foto.prompt}
                  onChange={(e) => {
                    const prompt = e.target.value;
                    setFormulier(
                      (f) =>
                        f && {
                          ...f,
                          fotos: f.fotos.map((x) =>
                            x.id === foto.id ? { ...x, prompt, aangepast: prompt.trim() !== standaard } : x
                          ),
                        }
                    );
                  }}
                />
                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  <span>
                    {foto.prompt.length} / {MAX_PROMPT} tekens. Het model krijgt eerst deze foto en dan de selfie.
                  </span>
                  {foto.aangepast && (
                    <button
                      type="button"
                      className="font-heading uppercase tracking-wide text-primary hover:underline"
                      onClick={() =>
                        setFormulier(
                          (f) =>
                            f && {
                              ...f,
                              fotos: f.fotos.map((x) =>
                                x.id === foto.id ? { ...x, prompt: standaard, aangepast: false } : x
                              ),
                            }
                        )
                      }
                    >
                      Automatische prompt terugzetten
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          <ModelKiezer
            apiBasis="/api/groepsfoto"
            aanbevolen={AANBEVOLEN_MODELLEN}
            standaard={STANDAARD_MODEL}
            waarde={formulier.model}
            onChange={(model) => setFormulier((f) => f && { ...f, model })}
          />

          <div className="space-y-2">
            <p className="font-heading text-sm uppercase tracking-wide">Limieten</p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {(Object.keys(LIMIET_GRENZEN) as LimietSleutel[]).map((sleutel) => (
                <div key={sleutel} className="space-y-1">
                  <Label htmlFor={`limiet-${sleutel}`} className="text-xs">
                    {LIMIET_GRENZEN[sleutel].label}
                  </Label>
                  <Input
                    id={`limiet-${sleutel}`}
                    type="number"
                    min={LIMIET_GRENZEN[sleutel].min}
                    max={LIMIET_GRENZEN[sleutel].max}
                    value={formulier.limieten[sleutel]}
                    onChange={(e) =>
                      setFormulier(
                        (f) => f && { ...f, limieten: { ...f.limieten, [sleutel]: e.target.value } }
                      )
                    }
                  />
                </div>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              Een foto kost ongeveer $0,04 (Nano Banana). Er is geen limiet per IP-adres: fans achter dezelfde
              provider of wifi delen een adres. Per fan geldt in de widget een maximum per sessie; het aantal
              sessies stel je in Playable in. De limiet per account werkt pas als de controle van het Mijn PSV-token
              er is. Zet in Replicate ook een bestedingslimiet op de sleutel van de campagnes.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="campagne-origins">Pagina&apos;s die het script mogen aanroepen</Label>
            <Textarea
              id="campagne-origins"
              rows={2}
              value={formulier.origins}
              onChange={(e) => setFormulier((f) => f && { ...f, origins: e.target.value })}
            />
            <p className="text-xs text-muted-foreground">Eén adres per regel, zonder pad.</p>
          </div>

          {formulierFout && <p className="text-sm text-destructive">{formulierFout}</p>}

          <div className="flex gap-2">
            <Button onClick={() => void opslaan()} disabled={opslaanBezig}>
              {opslaanBezig && <Loader2 className="animate-spin" />} Opslaan
            </Button>
            <Button variant="outline" onClick={() => setFormulier(null)}>
              Annuleren
            </Button>
          </div>
        </section>
      )}

      {campagnes.length === 0 && !formulier && (
        <p className="text-sm text-muted-foreground">Er zijn nog geen campagnes.</p>
      )}

      {campagnes.map((c) => {
        const foto = c.fotos.map((f) => fotoVan(f.id)).find(Boolean);
        const bezig = actie === c.slug;
        const ongepubliceerd = heeftOngepubliceerdeWijzigingen(c);
        return (
          <section key={c.slug} className="rounded-lg border border-border bg-card p-4 shadow-card">
            <div className="flex flex-wrap items-start gap-4">
              {foto ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={fotoUrl(foto.pad)} alt="" className="h-20 w-28 rounded-md object-cover" />
              ) : (
                <div className="flex h-20 w-28 items-center justify-center rounded-md bg-muted p-2 text-center text-xs text-muted-foreground">
                  Foto niet meer in de bibliotheek
                </div>
              )}
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base">{c.naam}</h3>
                  {!c.gepubliceerd ? (
                    <Badge variant="outline">Niet gepubliceerd</Badge>
                  ) : c.actief ? (
                    <Badge variant="success">Aan</Badge>
                  ) : (
                    <Badge variant="secondary">Uit</Badge>
                  )}
                  {c.gepubliceerd && ongepubliceerd && <Badge variant="warning">Wijzigingen niet gepubliceerd</Badge>}
                  {c.fotos.some((f) => !fotoVan(f.id)) && (
                    <Badge variant="destructive">Foto ontbreekt in de bibliotheek</Badge>
                  )}
                </div>
                <p className="text-sm text-muted-foreground">
                  Sleutel <code className="rounded bg-muted px-1">{c.slug}</code> · {c.fotos.length}{" "}
                  {c.fotos.length === 1 ? "foto" : "foto's"}
                  {c.fotos.some((f) => f.prompt) ? " (eigen prompt)" : ""} · {c.model} · max. {c.limieten.perDag}{" "}
                  per dag
                </p>
                <p className="text-xs text-muted-foreground">
                  {c.gepubliceerd
                    ? `Gepubliceerd op ${datum(c.gepubliceerd.op)}`
                    : `Aangemaakt op ${datum(c.aangemaaktOp)}`}
                  {` · laatst gewijzigd op ${datum(c.gewijzigdOp)}`}
                </p>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                size="sm"
                onClick={() => void doeActie(c, "publiceer")}
                disabled={bezig || !!bunnyMelding || !foto}
              >
                {bezig ? <Loader2 className="animate-spin" /> : <Send />}
                {c.gepubliceerd ? "Opnieuw publiceren" : "Publiceren"}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void doeActie(c, c.actief ? "uit" : "aan")}
                disabled={bezig || (!!c.gepubliceerd && !!bunnyMelding)}
              >
                <Power /> {c.actief ? "Uitzetten" : "Aanzetten"}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setFormulier(formulierVan(c, basisfotos));
                  const weg = c.fotos.filter((f) => !fotoVan(f.id)).length;
                  setFormulierFout("");
                  setFormulierMelding(
                    weg
                      ? `${weg === 1 ? "Eén foto" : `${weg} foto's`} van deze campagne ${weg === 1 ? "staat" : "staan"} niet meer in de bibliotheek en ${weg === 1 ? "is" : "zijn"} weggehaald. Kies eventueel een andere en sla op.`
                      : ""
                  );
                }}
                disabled={bezig}
              >
                <Pencil /> Bewerken
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void doeActie(c, "verwijder")}
                disabled={bezig || (!!c.gepubliceerd && !!bunnyMelding)}
              >
                <Trash2 /> Verwijderen
              </Button>
            </div>
          </section>
        );
      })}
    </div>
  );
}
