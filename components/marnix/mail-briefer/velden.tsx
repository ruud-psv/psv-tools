"use client";

import { useRef, useState } from "react";
import { ImagePlus, Loader2, Plus, Sparkles, Trash2, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MAX_BLOKKEN, MAX_KNOPPEN, MAX_KNOPTEKST, type Beeld, type Briefing } from "@/lib/mail-briefer/brief";
import type { TemplateKeuze } from "@/lib/mail-briefer/templates";
import { cn } from "@/lib/utils";

import { SELECT_KLASSEN, leesJson, veldElementId, type Opties, type VeldId } from "./types";

/** Op mobiel zie je ongeveer 40 tot 50 tekens van het onderwerp (zoals de automaat meldt). */
const ONDERWERP_MOBIEL = 50;

/** Waar het template vandaan komt, voor de uitleg onder de keuzelijst. */
export type TemplateBron = "voorstel" | "exploitatie" | "zelf" | null;

export function TemplateVeld({
  briefing,
  opties,
  bron,
  onKies,
}: {
  briefing: Briefing;
  opties: Opties | null;
  bron: TemplateBron;
  onKies: (keuze: TemplateKeuze | null) => void;
}) {
  const templates = opties?.templates ?? [];
  return (
    <div className="space-y-2">
      <Label htmlFor="mb-template">Template</Label>
      <select
        id="mb-template"
        className={SELECT_KLASSEN}
        value={briefing.template ? briefing.templateNaam : ""}
        disabled={!opties}
        onChange={(e) => onKies(templates.find((t) => t.naam === e.target.value) ?? null)}
      >
        <option value="">{opties ? "Kies een template" : "Templates laden…"}</option>
        {templates.map((t) => (
          <option key={t.naam} value={t.naam}>
            {t.naam}
          </option>
        ))}
      </select>
      <p className="form-hint">
        {opties?.templatesUitMaileon !== false
          ? "Uit Maileon: Saved Templates, map Templates - Mail Builder. De automaat bouwt het concept op dit template."
          : "De soorten die de automaat kent; de lijst uit Maileon was er niet."}
        {briefing.template && bron === "voorstel" && " Voorgesteld uit je omschrijving."}
        {briefing.template && bron === "exploitatie" && " Volgt uit de exploitatie."}
      </p>
      {(opties?.templatesOverig.length ?? 0) > 0 && (
        <p className="form-hint">Ook in die map, maar (nog) niet te vullen door de automaat: {opties!.templatesOverig.join(", ")}.</p>
      )}
    </div>
  );
}

/** Een eigen beeld uploaden: de header of het beeld van een blok. */
function BeeldVeld({
  veld,
  label,
  beeld,
  onBeeld,
  leeg,
  hint,
}: {
  veld: VeldId;
  label: string;
  beeld: Beeld | null;
  onBeeld: (b: Beeld | null) => void;
  leeg: string;
  hint?: string;
}) {
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState<string | null>(null);
  const bestand = useRef<HTMLInputElement>(null);

  async function stuur(f: File) {
    setBezig(true);
    setFout(null);
    try {
      const form = new FormData();
      form.set("bestand", f);
      const res = await fetch("/api/marnix/mail-briefer/beeld", { method: "POST", body: form });
      const data = await leesJson<{ beeld: Beeld }>(res);
      if (!res.ok || !data.beeld) throw new Error(data.error ?? "Het beeld kon niet worden opgeslagen.");
      onBeeld(data.beeld);
    } catch (err) {
      setFout(err instanceof Error ? err.message : "Het beeld kon niet worden opgeslagen.");
    } finally {
      setBezig(false);
    }
  }

  return (
    <div id={veldElementId(veld)} className="space-y-2 scroll-mt-24">
      <Label>{label}</Label>
      {beeld ? (
        <div className="overflow-hidden rounded-md border border-border">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={beeld.url} alt="" className="max-h-48 w-full object-cover" />
          <div className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
            <span className="truncate text-muted-foreground">{beeld.naam ?? "Eigen beeld"}</span>
            <button type="button" onClick={() => onBeeld(null)} className="flex items-center gap-1 text-muted-foreground hover:text-psv-red-primary">
              <X className="h-4 w-4" /> Weghalen
            </button>
          </div>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{leeg}</p>
      )}
      <Button type="button" variant="outline" size="sm" onClick={() => bestand.current?.click()} disabled={bezig}>
        {bezig ? <Loader2 className="animate-spin" /> : <ImagePlus />} {beeld ? "Ander beeld uploaden" : "Eigen beeld uploaden"}
      </Button>
      <input
        ref={bestand}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        aria-label={`${label}: beeld uploaden`}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void stuur(f);
        }}
      />
      {hint && <p className="form-hint">{hint}</p>}
      {fout && <div className="alert alert--error mb-0">{fout}</div>}
    </div>
  );
}

export function HeaderVeld({ header, onHeader }: { header: Beeld | null; onHeader: (h: Beeld | null) => void }) {
  return (
    <BeeldVeld
      veld="header"
      label="Header"
      beeld={header}
      onBeeld={onHeader}
      leeg="Nog geen header: dan blijft de standaardheader van het template staan."
      hint="JPG, PNG of WebP, hooguit 4 MB. PSV Tools maakt hem zo breed als de mail; hij wordt niet bijgesneden."
    />
  );
}

/**
 * Pre-match heeft blokken met elk een eigen beeld. De blokken volgen uit de
 * tekst (een kopje met een alinea eronder), zoals de automaat ze leest; het
 * voorbeeld geeft ze.
 */
export function BlokBeelden({
  briefing,
  zet,
  blokken,
}: {
  briefing: Briefing;
  zet: (deel: Partial<Briefing>) => void;
  blokken: { titel: string }[];
}) {
  const zetBeeld = (i: number, beeld: Beeld | null) => {
    const lijst = Array.from({ length: Math.max(briefing.blokBeelden.length, i + 1) }, (_, j) => briefing.blokBeelden[j] ?? null);
    lijst[i] = beeld;
    while (lijst.length && !lijst[lijst.length - 1]) lijst.pop();
    zet({ blokBeelden: lijst });
  };
  return (
    <section className="space-y-4">
      <div>
        <h3 className="text-lg">Beelden per blok</h3>
        <p className="form-hint">
          Pre-match heeft onder de header blokken met elk een beeld, een titel en tekst. Elk kopje in de tekst met een alinea eronder is een blok. Zonder eigen
          beeld blijft het voorbeeldbeeld van het template staan.
        </p>
      </div>
      {blokken.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nog geen blokken: zet in de tekst een kopje (een korte regel zonder punt) boven elke alinea.</p>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2">
          {blokken.slice(0, MAX_BLOKKEN).map((blok, i) => (
            <BeeldVeld
              key={i}
              veld={`blok-${i + 1}`}
              label={`Blok ${i + 1}${blok.titel ? `: ${blok.titel}` : ""}`}
              beeld={briefing.blokBeelden[i] ?? null}
              onBeeld={(beeld) => zetBeeld(i, beeld)}
              leeg="Voorbeeldbeeld van het template."
            />
          ))}
        </div>
      )}
    </section>
  );
}

/** Een voorstel uit de omschrijving onder een veld: "Voorgesteld" als het al zo staat, anders met een knop. */
export function VoorstelHint({ voorstel, huidig, onGebruik }: { voorstel: string; huidig: string; onGebruik: () => void }) {
  if (!voorstel) return null;
  if (voorstel === huidig) {
    return (
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Sparkles className="h-3.5 w-3.5 text-psv-gold" /> Voorgesteld uit je omschrijving.
      </p>
    );
  }
  return (
    <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
      <Sparkles className="h-3.5 w-3.5 text-psv-gold" /> Voorstel: <span className="font-bold text-foreground">{voorstel}</span>
      <button type="button" onClick={onGebruik} className="underline hover:text-psv-red-primary">
        Gebruik dit
      </button>
    </p>
  );
}

/** Onderwerp, preview-tekst, tekst, knoppen en afsluiting. */
export function CopyVelden({ briefing, zet, compact = false }: { briefing: Briefing; zet: (deel: Partial<Briefing>) => void; compact?: boolean }) {
  const zetKnop = (i: number, deel: Partial<Briefing["knoppen"][number]>) =>
    zet({ knoppen: briefing.knoppen.map((k, j) => (j === i ? { ...k, ...deel } : k)) });

  return (
    <div className="space-y-5">
      <div id={veldElementId("onderwerp")} className="space-y-2 scroll-mt-24">
        <Label htmlFor="mb-onderwerp">Onderwerp</Label>
        <Input id="mb-onderwerp" value={briefing.onderwerp} onChange={(e) => zet({ onderwerp: e.target.value })} placeholder="🎟️ Scoor je tickets voor PSV - Ajax" />
        <p className={cn("form-hint", briefing.onderwerp.length > ONDERWERP_MOBIEL && "text-warning")}>
          {briefing.onderwerp.length} tekens{briefing.onderwerp.length > ONDERWERP_MOBIEL ? ": op mobiel zie je er ongeveer 40 tot 50." : "."}
        </p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="mb-preview">Preview-tekst</Label>
        <Input id="mb-preview" value={briefing.previewTekst} onChange={(e) => zet({ previewTekst: e.target.value })} placeholder="De zin die je in de inbox naast het onderwerp ziet" />
      </div>
      <div id={veldElementId("tekst")} className="space-y-2 scroll-mt-24">
        <Label htmlFor="mb-tekst">Tekst</Label>
        <Textarea id="mb-tekst" rows={compact ? 10 : 12} value={briefing.tekst} onChange={(e) => zet({ tekst: e.target.value })} placeholder={"Hoi [voornaam],\n\nDe losse kaartverkoop voor PSV - Ajax is gestart.\n\nPraktische informatie\n- De toegang verloopt via de PSV App."} />
        <p className="form-hint">
          Begin met een aanhef zoals &quot;Hoi [voornaam],&quot;. Een korte regel zonder punt wordt een kopje; regels met &quot;- &quot; worden een opsomming.
        </p>
      </div>

      <div className="space-y-2">
        <Label>Knoppen</Label>
        {briefing.knoppen.map((k, i) => (
          <div key={i} id={veldElementId(`knop-${i}`)} className="grid scroll-mt-24 gap-2 sm:grid-cols-[1fr_1.5fr_auto]">
            <Input value={k.tekst} maxLength={MAX_KNOPTEKST} onChange={(e) => zetKnop(i, { tekst: e.target.value })} placeholder="Tekst op de knop" aria-label={`Tekst op knop ${i + 1}`} />
            <Input value={k.link} onChange={(e) => zetKnop(i, { link: e.target.value })} placeholder="https://…" aria-label={`Link van knop ${i + 1}`} />
            <Button type="button" variant="ghost" size="icon" aria-label={`Knop ${i + 1} weghalen`} onClick={() => zet({ knoppen: briefing.knoppen.filter((_, j) => j !== i) })}>
              <Trash2 />
            </Button>
          </div>
        ))}
        {briefing.knoppen.length < MAX_KNOPPEN && (
          <Button type="button" variant="outline" size="sm" onClick={() => zet({ knoppen: [...briefing.knoppen, { tekst: "", link: "" }] })}>
            <Plus /> Knop toevoegen
          </Button>
        )}
        <p className="form-hint">Hooguit {MAX_KNOPPEN}. De knoppen komen onder de tekst; de eerste link is ook de link van de header.</p>
      </div>

      {briefing.knoppen.length === 0 && (
        <div className="space-y-2">
          <Label htmlFor="mb-headerlink">Link van de header</Label>
          <Input id="mb-headerlink" value={briefing.headerLink} onChange={(e) => zet({ headerLink: e.target.value })} placeholder="https://…" />
          <p className="form-hint">Zonder knop: waar de mail naartoe linkt.</p>
        </div>
      )}

      <div id={veldElementId("afsluiting")} className="space-y-2 scroll-mt-24">
        <Label htmlFor="mb-afsluiting">Afsluiting</Label>
        <Textarea id="mb-afsluiting" rows={2} value={briefing.afsluiting} onChange={(e) => zet({ afsluiting: e.target.value })} placeholder="Tot ziens in het Philips Stadion!" />
        <p className="form-hint">Een slotzin of &quot;Met vriendelijke groet,&quot; met de afzender. Mag leeg.</p>
      </div>
    </div>
  );
}
