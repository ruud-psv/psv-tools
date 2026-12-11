"use client";

import Link from "next/link";
import type { CSSProperties } from "react";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { datumTekst, SOORT_LABEL, type NieuwItem } from "@/lib/nieuw";
import { track } from "@/lib/gebruik/client";

/** Eén melding: soort, datum, titel, uitleg en een link om het te proberen. */
export function NieuwKaart({
  item,
  isNieuw,
  onOpen,
  className,
  style,
}: {
  item: NieuwItem;
  /** Nog niet gezien: krijgt een rode stip. */
  isNieuw: boolean;
  onOpen?: () => void;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <article
      style={style}
      className={cn(
        "relative flex h-full flex-col gap-2 rounded-lg border border-border bg-card p-5 text-left shadow-sm",
        className
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className={cn("tag", item.soort !== "nieuwe-tool" && "tag--outlined")}>{SOORT_LABEL[item.soort]}</span>
        <time dateTime={item.datum} className="text-xs text-muted-foreground">
          {datumTekst(item.datum)}
        </time>
        {isNieuw && (
          <span className="ml-auto flex items-center gap-1.5 text-xs font-bold text-psv-red-primary">
            <span aria-hidden className="h-2 w-2 rounded-full bg-psv-red-primary" />
            Nieuw
          </span>
        )}
      </div>

      <h3 className="font-heading text-lg uppercase leading-tight tracking-wide">{item.titel}</h3>
      <p className="text-sm leading-relaxed text-muted-foreground">{item.tekst}</p>

      {item.href && (
        <Link
          href={item.href}
          onClick={() => {
            track("nieuw_geklikt", { melding: item.id });
            onOpen?.();
          }}
          className="group mt-auto inline-flex items-center gap-1.5 self-start pt-2 font-heading text-xs uppercase tracking-wide text-psv-red-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          Probeer het
          <span className="sr-only">: {item.titel}</span>
          <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-1" />
        </Link>
      )}
    </article>
  );
}
