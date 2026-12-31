import "server-only";
import * as Sentry from "@sentry/nextjs";
import { db, json, SECRET, userFrom } from "@/lib/server";
import { HOST } from "@/lib/site";

/*
 * A barber's own address (kaycuts.com) for their website. They own it already; we add it to our Vercel project, show the two lines to
 * paste at the company they bought it from, and check. Off, and hidden everywhere, until a Vercel token for the team is set there, as FRECH_DOMAIN
 * (the owner's name for it) or VERCEL_DOMAINS_TOKEN.
 */
const token = () => (process.env.FRECH_DOMAIN || process.env.VERCEL_DOMAINS_TOKEN || "").trim();
const PROJECT = process.env.VERCEL_PROJECT_ID || "prj_Ieb7lraU71XQHMCYumEieXElstFC", TEAM = "team_ACdcW4I1h5M3hwWr8sgxKkRr";
export interface DnsLine { type: string; name: string; value: string }
export interface DomainState { on: boolean; username: string | null; domain: string | null; live: boolean; lines: DnsLine[] }
interface Answer { status: number; body: Record<string, unknown> }
export interface DomainDeps {
  on: () => boolean;
  vercel: (method: string, path: string, body?: unknown) => Promise<Answer>;
  rpc: (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message?: string } | null }>;
  secret: () => string;
  report?: (error: unknown) => void;
}
const fail = (error: string, status = 400) => json({ error }, status);
/** "https://www.KayCuts.com/book" becomes "kaycuts.com". Null when it isn't an address someone can own, or is ours. */
export function cleanDomain(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const d = v.trim().toLowerCase().replace(/^[a-z]+:\/\//, "").replace(/[/?#:].*$/, "").replace(/\.$/, "").replace(/^www\./, "");
  if (d.length > 200 || !/^(?!-)([a-z0-9-]{1,63}(?<!-)\.)+[a-z][a-z0-9-]{1,62}$/.test(d) || /(^|\.)-/.test(d)) return null;
  const ours = [HOST.replace(/^www\./, ""), "fittte.com", "haircutte.com", "frechcut.com", "vercel.app", "vercel.com", "supabase.co"];
  return ours.some((o) => d === o || d.endsWith(`.${o}`)) || /\.(local|localhost|test|internal|example|invalid)$/.test(d) ? null : d;
}
const first = (v: unknown): string | null => { const l = v as { rank?: number; value?: string | string[] }[] | undefined, x = l?.[0]?.value; return (Array.isArray(x) ? x[0] : x) ?? null; };

export function createDomains(d: DomainDeps) {
  const rpc = async <T>(name: string, args: Record<string, unknown>) => { const { data, error } = await d.rpc(name, { p_secret: d.secret(), ...args }); if (error) throw error; return data as T; };
  const at = (domain: string) => `/v9/projects/${PROJECT}/domains/${encodeURIComponent(domain)}`;
  const gone = async (domain: string) => { for (const x of [`www.${domain}`, domain]) { const r = await d.vercel("DELETE", at(x)); if (r.status >= 400 && r.status !== 404) throw new Error(`Vercel kept ${x} (${r.status})`); } };
  /** What Vercel sees right now: is it ours to show, does it point here, and what's still to paste. */
  const look = async (domain: string): Promise<{ live: boolean; lines: DnsLine[] }> => {
    let info = await d.vercel("GET", at(domain));
    if (info.status === 404) return { live: false, lines: [] };
    if (info.status >= 400) throw new Error(`Vercel answered ${info.status}`);
    if (!info.body.verified) { const v = await d.vercel("POST", `${at(domain)}/verify`); if (v.status < 400) info = v; }
    const conf = await d.vercel("GET", `/v6/domains/${encodeURIComponent(domain)}/config`);
    const apex = String(info.body.apexName ?? domain), sub = domain === apex ? null : domain.slice(0, -apex.length - 1), alias = first(conf.body.recommendedCNAME)?.replace(/\.$/, "") ?? "cname.vercel-dns.com";
    const proof = info.body.verified ? [] : ((info.body.verification as { type: string; domain: string; value: string }[] | undefined) ?? []).map((x) => ({ type: x.type, name: x.domain.replace(`.${apex}`, ""), value: x.value }));
    const lines = [...proof, ...(sub ? [{ type: "CNAME", name: sub, value: alias }] : [{ type: "A", name: "@", value: first(conf.body.recommendedIPv4) ?? "76.76.21.21" }, { type: "CNAME", name: "www", value: alias }])];
    return { live: Boolean(info.body.verified) && conf.status < 400 && conf.body.misconfigured === false, lines };
  };
  const state = async (user: string): Promise<DomainState> => {
    const s = await rpc<{ username: string | null; domain: string | null; live: boolean } | null>("server_domain", { p_user: user });
    if (!s?.domain) return { on: true, username: s?.username ?? null, domain: null, live: false, lines: [] };
    const seen = await look(s.domain);
    if (seen.live !== s.live) await rpc("server_domain_state", { p_domain: s.domain, p_live: seen.live });
    return { on: true, username: s.username, domain: s.domain, ...seen };
  };
  return {
    async act(user: string, body: { action?: unknown; domain?: unknown }): Promise<Response> {
      if (!d.on()) return json({ on: false, username: null, domain: null, live: false, lines: [] } satisfies DomainState);
      // For Admin: does Vercel take the token, and does it reach this project?
      if (body.action === "test") return json({ on: true, works: (await d.vercel("GET", `/v9/projects/${PROJECT}/domains?limit=1`)).status === 200 });
      if (body.action === "check") return json(await state(user));
      const s = await rpc<{ username: string | null; domain: string | null } | null>("server_domain", { p_user: user });
      if (!s) return fail("Your barber page isn't live yet", 409);
      if (body.action === "remove") { if (s.domain) { await gone(s.domain); await rpc("server_domain_set", { p_user: user, p_domain: null }); } return json(await state(user)); }
      if (body.action !== "add") return fail("Something went wrong. Try again.");
      const domain = cleanDomain(body.domain);
      if (!domain) return fail("Type an address you own, like yourname.com");
      if (!s.username) return fail("Add a username first. It becomes your address.", 409);
      // Typing the same one again only shows where it is, unless adding it at Vercel didn't go through the first time.
      if (domain === s.domain && (await d.vercel("GET", at(domain))).status !== 404) return json(await state(user));
      const { error } = await d.rpc("server_domain_set", { p_secret: d.secret(), p_user: user, p_domain: domain });
      if (error) return fail(/already uses/.test(error.message ?? "") ? "Another barber already uses that address" : "Something went wrong on our side. Try again in a moment.", 409);
      if (s.domain && s.domain !== domain) await gone(s.domain).catch((e) => d.report?.(e));
      const add = await d.vercel("POST", `/v10/projects/${PROJECT}/domains`, { name: domain });
      if (add.status >= 400) {
        await rpc("server_domain_set", { p_user: user, p_domain: null });
        const code = (add.body.error as { code?: string } | undefined)?.code ?? "";
        if (add.status !== 400 && add.status !== 409) d.report?.(new Error(`Vercel refused an address (${add.status} ${code})`));
        return fail(add.status === 409 || /taken|in_use/.test(code) ? "That address is already connected to another website" : add.status === 400 ? "Type an address you own, like yourname.com" : "Something went wrong on our side. Try again in a moment.", 409);
      }
      // www.yourname.com goes to yourname.com.
      if ((add.body.apexName ?? domain) === domain) await d.vercel("POST", `/v10/projects/${PROJECT}/domains`, { name: `www.${domain}`, redirect: domain, redirectStatusCode: 308 });
      return json(await state(user));
    },
    /** Once a day: takes down addresses of barbers who left. */
    async daily(): Promise<number> {
      if (!d.on()) return 0;
      const { domains } = await rpc<{ domains: string[] }>("server_leftovers", { p_live: true });
      const failed: unknown[] = [];
      for (const x of domains) try { await gone(x); await rpc("server_leftovers", { p_live: true, p_domain: x }); } catch (e) { failed.push(e); }
      if (failed.length) throw new AggregateError(failed, `${failed.length} of ${domains.length} addresses weren't taken down`);
      return domains.length;
    },
  };
}
const service = createDomains({
  on: () => Boolean(token()), rpc: (n, a) => db().rpc(n, a), secret: () => SECRET, report: (e) => Sentry.captureException(e, { tags: { area: "domains" } }),
  vercel: async (method, path, body) => {
    const r = await fetch(`https://api.vercel.com${path}${path.includes("?") ? "&" : "?"}teamId=${TEAM}`, { method, headers: { Authorization: `Bearer ${token()}`, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(10000) });
    return { status: r.status, body: (await r.json().catch(() => ({}))) as Record<string, unknown> };
  },
});
export async function domainAction(req: Request): Promise<Response> {
  try {
    const user = await userFrom(req); if (!user) return fail("Sign in again.", 401);
    return await service.act(user.id, (await req.json().catch(() => ({}))) as { action?: unknown });
  } catch (e) { Sentry.captureException(e, { tags: { area: "domains" } }); return fail("Something went wrong on our side. Try again in a moment.", 503); }
}
export const domainsDaily = service.daily;
