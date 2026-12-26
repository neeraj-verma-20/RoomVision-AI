import { canUseLiveMode } from "@/lib/gemini";

export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json({ enabled: await canUseLiveMode() }, { headers: { "Cache-Control": "no-store" } });
}
