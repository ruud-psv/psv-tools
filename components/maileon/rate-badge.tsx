import { Badge } from "@/components/ui/badge";

/**
 * Een percentage met een kleur: rood onder de eerste grens, oranje tot de
 * tweede, groen daarboven. Met `inverted` andersom, voor waar hoger slechter is
 * (zoals bounces). Gedeeld door DM Performance en Active & Engaged Fans.
 */
export function RateBadge({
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
      {`${rate.toFixed(1)}%`}
    </Badge>
  );
}
