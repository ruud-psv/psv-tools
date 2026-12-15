"use client";

import { useRef, useState } from "react";
import { ImagePlus, Images, Loader2, Plus, Trash2, X } from "lucide-react";

import { FileflowKiezer } from "@/components/stuk/fileflow-kiezer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { TEMPLATES } from "@/lib/asana/brief";
import { MAX_KNOPPEN, MAX_KNOPTEKST, templateVoor, type Briefing, type Header } from "@/lib/mail-briefer/brief";
import type { Template } from "@/lib/mail-builder/html";
import { cn } from "@/lib/utils";

import { SELECT_KLASSEN, leesJson, veldElementId } from "./types";

/** Op mobiel zie je ongeveer 40 tot 50 tekens van het onderwerp (zoals de automaat meldt). */
const ONDERWERP_MOBIEL = 50;

export function TemplateVeld({
  briefing,
  zet,
  onHandmatig,
}: {
  briefing: Briefing;
  zet: (deel: Partial<Briefing>) => void;
  onHandmatig: () => void;
}) {
  const afgeleid = templateVoor(briefing);
  return (
    <div className="space-y-2">
      <Label htmlFor="mb-template">Template</Label>
      <select
        id="mb-template"
        className={SELECT_KLASSEN}
        value={briefing.template}
        onChange={(e) => {
          onHandmatig();
          zet({ template: e.target.value as Template | "" });
        }}
      >
        <option value="">Kies een template</option>
        {(Object.keys(TEMPLATES) as Template[]).map((t) => (
          <option key={t} value={t}>
            {TEMPLATES[t].label}
          </option>
        ))}
      </select>
      <p className="form-hint">
        {afgeleid
          ? `Volgt uit de exploitatie: ${TEMPLATES[afgeleid].label}.`
          : "Bij deze exploitatie hoort geen vast template: kies er zelf een."}
      </p>
    </div>
  );
}

export function HeaderVeld({ header, onHeader, zoekterm }: { header: Header | null; onHeader: (h: Header | null) => void; zoekterm: string }) {
  const [kiezer, setKiezer] = useState(false);
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState<string | null>(null);
  const bestand = useRef<HTMLInputElement>(null);

  async function stuur(form: FormData) {
    setBezig(true);
    setFout(null);
    try {
      const res = await fetch("/api/marnix/mail-briefer/header", { method: "POST", body: form });
      const data = await leesJson<{ header: Header }>(res);
      if (!res.ok || !data.header) throw new Error(data.error ?? "De header kon niet worden opgeslagen.");
      onHeader(data.header);
    } catch (err) {
      setFout(err instanceof Error ? err.message : "De header kon niet worden opgeslagen.");
    } finally {
      setBezig(false);
    }
  }

  return (
    <div id={veldElementId("header")} className="space-y-2 scroll-mt-24">
      <Label>Header</Label>
      {header ? (
        <div className="overflow-hidden rounded-md border border-border">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={header.url} alt="" className="max-h-48 w-full object-cover" />
          <div className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
            <span className="truncate text-muted-foreground">
              {header.bron === "fileflow" ? "FileFlow" : "Eigen beeld"}
              {header.naam ? `: ${header.naam}` : ""}
            </span>
            <button type="button" onClick={() => onHeader(null)} className="flex items-center gap-1 text-muted-foreground hover:text-psv-red-primary">
              <X className="h-4 w-4" /> Weghalen
            </button>
          </div>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Nog geen header: dan blijft de standaardheader van het template staan.</p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => setKiezer(true)} disabled={bezig}>
          <Images /> {header ? "Andere uit FileFlow" : "Kies uit FileFlow"}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => bestand.current?.click()} disabled={bezig}>
          {bezig ? <Loader2 className="animate-spin" /> : <ImagePlus />} Eigen beeld uploaden
        </Button>
        <input
          ref={bestand}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            const form = new FormData();
            form.set("bestand", f);
            void stuur(form);
          }}
        />
      </div>
      <p className="form-hint">JPG, PNG of WebP. PSV Tools maakt hem zo breed als de mail; hij wordt niet bijgesneden.</p>
      {fout && <div className="alert alert--error mb-0">{fout}</div>}
      {kiezer && (
        <FileflowKiezer
          wens={zoekterm}
          onSluit={() => setKiezer(false)}
          onKies={(beeld) => {
            setKiezer(false);
            const form = new FormData();
            form.set("fileflowId", String(beeld.id));
            void stuur(form);
          }}
        />
      )}
    </div>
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
