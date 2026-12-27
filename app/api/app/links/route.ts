import { walletTeam } from "@/lib/wallet";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/*
 * Served at /.well-known/apple-app-site-association: which of our addresses open in the iPhone app when it's installed. The app turns
 * them into its own pages in expo/app/+native-intent.tsx. A barber's own website stays a website. Apple needs our team ID in it, which
 * comes from the push settings or the Wallet certificate.
 */
export async function GET() {
  const team = process.env.APNS_TEAM_ID || (await walletTeam());
  if (!team) return Response.json({ error: "Not set up" }, { status: 404 });
  const on = ["/@*", "/barbers", "/book/*", "/gift/*", "/gift-card", "/appointments", "/messages", "/messages/*"];
  return Response.json({ applinks: { details: [{ appIDs: [`${team}.app.fittteonios.dqqdcm`], components: [{ "/": "/@*/photos", exclude: true }, ...on.map((p) => ({ "/": p }))] }] } }, { headers: { "Cache-Control": "public, max-age=3600" } });
}
