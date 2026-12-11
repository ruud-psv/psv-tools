import { NextRequest, NextResponse } from "next/server";

import { describeError } from "@/lib/mcp/client";
import { alleenAdmins } from "@/lib/marnix/toegang";
import { MetaMcpConfigFout, metaMcpTools } from "@/lib/yves/meta-mcp-lijst";
import { META_MCP_ALLOWED_TOOLS, vergelijkTools } from "@/lib/yves/meta-mcp";

/**
 * De tools die de MCP-server van Meta nu aanbiedt, naast de allowlist in
 * `lib/yves/meta-mcp.ts`. Hoort bij de testpagina `/yves/paid-ads`. Lukt dit,
 * dan neemt Meta het token van de system user aan.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const sessie = await alleenAdmins(req);
  if ("error" in sessie) return sessie.error;

  try {
    const { ms, tools } = await metaMcpTools();
    return NextResponse.json({ ms, allowlist: META_MCP_ALLOWED_TOOLS, ...vergelijkTools(tools) });
  } catch (err) {
    if (!(err instanceof MetaMcpConfigFout)) console.error("[yves/paid-ads/tools]", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: describeError(err), allowlist: META_MCP_ALLOWED_TOOLS }, { status: 502 });
  }
}
