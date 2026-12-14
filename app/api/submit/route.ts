import { NextRequest, NextResponse } from "next/server";
import { authorize } from "@/lib/auth";
import { trackServer } from "@/lib/gebruik/server";
import { controleerHuisstijl, huisstijlInstructies } from "@/lib/huisstijl/checker";
import { mailTekstInstructies, schrijfMail } from "@/lib/mail-tekst/generator";

// Schrijven en nalopen zijn twee aanroepen van Claude na elkaar.
export const maxDuration = 300;

const REQUIRED: Record<string, string[]> = {
  mail_nl: ["doelgroep", "exploitatie", "doel_van_de_mail", "cta_omschrijving"],
  partner_copy: ["partner", "doel_van_de_mail", "cta_omschrijving"],
  huisstijl_check: ["tekst"],
};


function validatePayload(payload: Record<string, string>): string | null {
  if (!payload || typeof payload !== "object") return "Payload ontbreekt.";
  if (!payload.category) return "Categorie ontbreekt.";

  const { category } = payload;
  if (REQUIRED[category]) {
    for (const field of REQUIRED[category]) {
      if (!payload[field] || String(payload[field]).trim().length === 0) {
        return `Veld ontbreekt: ${field}.`;
      }
    }
    return null;
  }

  if (!payload.details || String(payload.details).trim().length === 0) {
    return "Tekst ontbreekt.";
  }
  return null;
}

const COPY_SOORTEN = ["mail_nl", "partner_copy", "engels", "social_copy"] as const;

/** Meten (`docs/gebruik.md`): de copy-generator en de huisstijl-checker delen deze route. */
function meet(req: NextRequest, payload: Record<string, unknown>) {
  const vervolg = Array.isArray(payload.conversation);
  if (payload.category === "huisstijl_check") {
    trackServer(req, vervolg ? "vervolgvraag_gesteld" : "tekst_gecontroleerd", { tool: "/dashboard/huisstijl-checker" });
  } else if (vervolg) {
    trackServer(req, "vervolgvraag_gesteld", { tool: "/dashboard/copy-generator" });
  } else {
    const soort = COPY_SOORTEN.find((s) => s === payload.category) ?? "anders";
    trackServer(req, "copy_gegenereerd", { tool: "/dashboard/copy-generator", eig: { soort } });
  }
}

export async function POST(req: NextRequest) {
  const sessionCookie = req.cookies.get("psv_session")?.value;
  const authError = authorize(sessionCookie);
  if (authError) {
    return NextResponse.json({ error: authError }, { status: 401 });
  }

  const payload = await req.json();
  const validationError = validatePayload(payload);
  if (validationError) {
    return NextResponse.json({ error: validationError }, { status: 400 });
  }

  // Huisstijl Checker: de vaardigheid uit Beheer > Assistent, als die er is; anders n8n.
  if (payload.category === "huisstijl_check") {
    const instructies = await huisstijlInstructies();
    if (instructies) {
      try {
        const antwoord = await controleerHuisstijl({
          tekst: String(payload.tekst),
          gesprek: payload.conversation,
          instructies,
        });
        meet(req, payload);
        return NextResponse.json(antwoord);
      } catch (error) {
        console.error("[huisstijl-checker]", error instanceof Error ? error.message : error);
        return NextResponse.json(
          { error: "De controle met Claude is mislukt.", details: error instanceof Error ? error.message : String(error) },
          { status: 502 }
        );
      }
    }
  }

  // Mail tekst generator: schrijven met de copywriter-vaardigheid, nalopen met het Rood-Witte Boekje; anders n8n.
  if (payload.category === "mail_nl" || payload.category === "partner_copy") {
    const { schrijven, nalopen } = await mailTekstInstructies();
    if (schrijven) {
      try {
        const mail = await schrijfMail({ payload, schrijven, nalopen });
        meet(req, payload);
        return NextResponse.json(mail);
      } catch (error) {
        console.error("[mail-tekst]", error instanceof Error ? error.message : error);
        return NextResponse.json(
          { error: "Het schrijven met Claude is mislukt.", details: error instanceof Error ? error.message : String(error) },
          { status: 502 }
        );
      }
    }
  }

  const webhookUrl = process.env.N8N_WEBHOOK_URL;
  if (!webhookUrl) {
    return NextResponse.json(
      { error: "N8N_WEBHOOK_URL ontbreekt in de server env." },
      { status: 500 }
    );
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (process.env.N8N_WEBHOOK_SECRET) {
    headers["X-N8N-SECRET"] = process.env.N8N_WEBHOOK_SECRET;
  }

  try {
    const response = await fetch(webhookUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });

    const contentType = response.headers.get("content-type") || "";
    const body = contentType.includes("application/json")
      ? await response.json()
      : await response.text();

    if (!response.ok) {
      return NextResponse.json(
        { error: "n8n response error", details: body },
        { status: response.status }
      );
    }

    meet(req, payload);

    if (contentType.includes("application/json")) {
      return NextResponse.json(body);
    }
    return new NextResponse(body as string, {
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  } catch (error) {
    return NextResponse.json(
      {
        error: "Kon n8n niet bereiken.",
        details: error instanceof Error ? error.message : String(error),
      },
      { status: 500 }
    );
  }
}
