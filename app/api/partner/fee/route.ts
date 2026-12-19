import { payFee } from "@/lib/partner-application";

export async function POST(req: Request) {
  try {
    const result = await payFee(req);
    result.headers.set("Cache-Control", "no-store");
    return result;
  } catch {
    return Response.json({ error: "We couldn’t confirm your checkout. Please try again shortly." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
