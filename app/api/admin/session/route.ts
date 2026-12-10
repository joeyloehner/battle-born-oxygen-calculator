import { adminCookie, isAdminRequest, issueSessionToken, pinMatches } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  return Response.json({ ok: isAdminRequest(request) }, { headers: noStore });
}

export async function POST(request: Request) {
  let pin: unknown;
  try {
    const body = (await request.json()) as { pin?: unknown };
    pin = body?.pin;
  } catch {
    pin = undefined;
  }
  if (!pinMatches(pin)) {
    await new Promise((resolve) => setTimeout(resolve, 350));
    return Response.json({ error: "Incorrect PIN." }, { status: 401, headers: noStore });
  }
  const secure = new URL(request.url).protocol === "https:";
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "Set-Cookie": adminCookie(issueSessionToken(), secure, 60 * 60 * 12),
    },
  });
}

export async function DELETE() {
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "Set-Cookie": adminCookie("", false, 0),
    },
  });
}
