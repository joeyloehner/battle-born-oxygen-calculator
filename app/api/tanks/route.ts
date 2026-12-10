import { isAdminRequest } from "@/lib/auth";
import { addTank, listTanks } from "@/lib/fleet-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "no-store" };

export async function GET() {
  const fleet = await listTanks();
  return Response.json(fleet, { headers: noStore });
}

export async function POST(request: Request) {
  if (!isAdminRequest(request)) {
    return Response.json({ error: "Admin sign-in required." }, { status: 401, headers: noStore });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON." }, { status: 400, headers: noStore });
  }
  const result = await addTank(body);
  if (!result.ok) {
    return Response.json({ error: result.error }, { status: result.status, headers: noStore });
  }
  return Response.json({ tank: result.tank, tanks: result.tanks }, { status: 201, headers: noStore });
}
