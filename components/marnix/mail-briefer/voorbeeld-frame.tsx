"use client";

import { useCallback, useRef } from "react";

import type { Briefing } from "@/lib/mail-briefer/brief";

import type { VeldId } from "./types";

/**
 * Het voorbeeld van de mail in een iframe zonder scripts. Klik je op een stuk
 * van de mail, dan zegt `onKies` welk veld daarbij hoort: de header, het
 * beeld van een blok (Pre-match), een knop, de afsluiting of de tekst. Links
 * in het voorbeeld openen niet.
 *
 * De iframe heeft `allow-same-origin` (geen `allow-scripts`): de mail zelf
 * draait niets, maar deze pagina kan de klikken erin wel zien.
 */
export function VoorbeeldFrame({
  html,
  briefing,
  blokken = [],
  onKies,
  hoogte = 900,
}: {
  html: string;
  briefing: Pick<Briefing, "knoppen" | "afsluiting" | "header">;
  /** Pre-match: het beeld van elk blok in het voorbeeld (`src`). */
  blokken?: { src: string }[];
  onKies?: (veld: VeldId) => void;
  hoogte?: number;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  // De laatste waarden, zodat de luisteraars in de iframe niet bij elke toetsaanslag opnieuw hoeven.
  const stand = useRef({ briefing, blokken, onKies });
  stand.current = { briefing, blokken, onKies };

  const veldVan = useCallback((doel: Element, doc: Document): VeldId => {
    const { briefing: b, blokken: bl } = stand.current;
    const beeld = doel.closest("img");
    if (beeld) {
      const blok = bl.findIndex((x) => x.src && beeld.getAttribute("src") === x.src);
      if (blok >= 0) return `blok-${blok + 1}`;
      const grote = [...doc.images].find((img) => img.getBoundingClientRect().width >= 300);
      if (beeld === grote || (b.header && beeld.getAttribute("src") === b.header.url)) return "header";
    }
    const link = doel.closest("a");
    if (link) {
      const tekst = (link.textContent ?? "").replace(/\s+/g, " ").trim().toUpperCase();
      const i = b.knoppen.findIndex((k) => k.tekst.trim() && tekst.includes(k.tekst.replace(/:/g, "").trim().toUpperCase()));
      if (i >= 0) return `knop-${i}`;
    }
    const eersteRegel = b.afsluiting.split("\n").map((r) => r.trim()).find(Boolean);
    const blok = doel.closest("td, p, div") ?? doel;
    if (eersteRegel && (blok.textContent ?? "").includes(eersteRegel.slice(0, 30))) return "afsluiting";
    return "tekst";
  }, []);

  const bijLaden = useCallback(() => {
    const doc = frame.current?.contentDocument;
    if (!doc) return;
    const kleur = getComputedStyle(document.documentElement).getPropertyValue("--color-red-primary").trim() || "currentColor";
    let gemarkeerd: HTMLElement | null = null;
    const markeer = (el: HTMLElement | null) => {
      if (gemarkeerd) gemarkeerd.style.outline = "";
      gemarkeerd = el;
      if (el) el.style.outline = `2px dashed ${kleur}`;
    };
    doc.addEventListener("click", (e) => {
      // Links openen niet in het voorbeeld; klikken kiest het veld.
      e.preventDefault();
      if (e.target instanceof doc.defaultView!.Element) stand.current.onKies?.(veldVan(e.target, doc));
    });
    if (!stand.current.onKies) return;
    doc.addEventListener("mouseover", (e) => {
      const doel = e.target instanceof doc.defaultView!.HTMLElement ? e.target : null;
      markeer((doel?.closest("img, a, td") as HTMLElement | null) ?? null);
    });
    doc.addEventListener("mouseleave", () => markeer(null));
    doc.body.style.cursor = "pointer";
  }, [veldVan]);

  return (
    <iframe
      ref={frame}
      title="Voorbeeld van de mail"
      sandbox="allow-same-origin"
      srcDoc={html}
      onLoad={bijLaden}
      className="w-full rounded-md border border-border bg-white"
      style={{ height: hoogte }}
    />
  );
}
