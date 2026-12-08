import { NextRequest, NextResponse } from "next/server";

import { readJsonBody, requireAdmin } from "@/lib/api-admin";
import { renderCard } from "@/lib/notify/render/adaptive-card";
import { destinationSchema, routeSchema } from "@/lib/notify/schema";
import { blobNotifyStore, type NotifyConfig } from "@/lib/notify/store";
import { standaardTransports } from "@/lib/notify/transports";
import { formatMoment } from "@/lib/notify/tijd";
import type { Notification } from "@/lib/notify/types";

/**
 * Beheer > Meldingen: bestemmingen (Teams-kanalen en -chats), routes, het log en een
 * testbericht per bestemming. Alleen voor admins.
 *
 * Webhook-URL's staan in env vars (`TEAMS_WEBHOOK_*`); hier staat alleen de
 * naam. Of de env var gezet is, staat erbij, de waarde nooit.
 */

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

function metStatus(config: NotifyConfig) {
  return {
    destinations: config.destinations.map((d) => ({
      ...d,
      ingesteld: d.type === "workflow_webhook" ? Boolean(process.env[d.config.urlEnv]?.trim()) : false,
    })),
    routes: config.routes,
  };
}

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if ("error" in admin) return admin.error;
  const store = blobNotifyStore();
  try {
    const [config, log] = await Promise.all([store.getConfig(), store.recentLog(100)]);
    return NextResponse.json(
      {
        ...metStatus(config),
        log: log.map(({ notification, ...e }) => ({ ...e, title: notification.title, source: notification.source })),
        inboundIngesteld: Boolean(process.env.NOTIFY_INBOUND_SECRET?.trim()),
      },
      { headers: NO_STORE }
    );
  } catch (err) {
    console.error("[beheer/meldingen] lezen mislukt:", err);
    return NextResponse.json({ error: "De meldingen zijn niet te lezen. Probeer het opnieuw." }, { status: 500 });
  }
}

function testMelding(door: string): Notification {
  const nu = new Date();
  return {
    topic: "psv-tools.test",
    source: "psv-tools",
    severity: "info",
    dedupeKey: `test:${nu.toISOString()}`,
    title: "Testbericht uit PSV Tools",
    summary: "Zie je dit bericht? Dan komen meldingen uit PSV Tools in dit kanaal aan.",
    facts: [
      { label: "Verstuurd", value: formatMoment(nu, nu) },
      { label: "Door", value: door },
    ],
    actions: [],
  };
}

/**
 * `{ actie: "bestemming", bestemming }`, `{ actie: "bestemming-weg", id }`,
 * `{ actie: "route", route }`, `{ actie: "route-weg", id }`, `{ actie: "test", id }`.
 */
export async function POST(req: NextRequest) {
  const admin = await requireAdmin(req);
  if ("error" in admin) return admin.error;
  const body = await readJsonBody(req);
  if (!body) return NextResponse.json({ error: "Ongeldige invoer." }, { status: 400 });

  const store = blobNotifyStore();
  const config = await store.getConfig();
  const fout = (error: string, status = 400) => NextResponse.json({ error }, { status });

  switch (body.actie) {
    case "bestemming": {
      const r = destinationSchema.safeParse(body.bestemming);
      if (!r.success) return fout(r.error.issues[0].message);
      config.destinations = [...config.destinations.filter((d) => d.id !== r.data.id), r.data];
      break;
    }
    case "bestemming-weg": {
      config.destinations = config.destinations.filter((d) => d.id !== body.id);
      config.routes = config.routes.filter((r) => r.destinationId !== body.id);
      break;
    }
    case "route": {
      const r = routeSchema.safeParse(body.route);
      if (!r.success) return fout(r.error.issues[0].message);
      if (!config.destinations.some((d) => d.id === r.data.destinationId)) return fout("Die bestemming bestaat niet.");
      config.routes = [...config.routes.filter((x) => x.id !== r.data.id), r.data];
      break;
    }
    case "route-weg": {
      config.routes = config.routes.filter((r) => r.id !== body.id);
      break;
    }
    case "test": {
      const dest = config.destinations.find((d) => d.id === body.id);
      if (!dest) return fout("Die bestemming bestaat niet.", 404);
      const res = await standaardTransports()(dest).send(dest, renderCard(testMelding(admin.email)));
      console.info(`[beheer/meldingen] testbericht naar ${dest.id} door ${admin.email}: ${res.ok ? "ok" : res.error}`);
      if (!res.ok) return fout(res.error ?? "Versturen mislukt.", 502);
      return NextResponse.json({ ok: true });
    }
    default:
      return fout("Onbekende actie.");
  }

  try {
    await store.saveConfig(config);
  } catch (err) {
    console.error("[beheer/meldingen] bewaren mislukt:", err);
    return fout("Bewaren is mislukt. Probeer het opnieuw.", 500);
  }
  console.info(`[beheer/meldingen] ${String(body.actie)} door ${admin.email}`);
  return NextResponse.json(metStatus(config), { headers: NO_STORE });
}
