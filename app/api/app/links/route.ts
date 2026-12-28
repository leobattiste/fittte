import { APPLE_LINK_PATHS } from "@/lib/universal-links";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Apple fetches this at /.well-known/apple-app-site-association. The signing team ID is public. */
export async function GET() {
  const team = process.env.APPLE_APP_LINKS_TEAM_ID?.trim() || "5945M43Y88";
  if (!team || !/^[A-Z0-9]{10}$/.test(team)) return Response.json({ error: "Not set up" }, { status: 404, headers: { "Cache-Control": "no-store" } });
  return Response.json({ applinks: { details: [{ appIDs: [`${team}.app.fittteonios.dqqdcm`], components: APPLE_LINK_PATHS.map((path) => ({ "/": path })) }] } }, { headers: { "Cache-Control": "public, max-age=3600" } });
}
