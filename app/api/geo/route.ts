import { stateCode, type Place } from "@/lib/geo";

/*
 * Location lookups, server-side so the key stays private and providers can be swapped.
 * GET /api/geo?q=orlando        -> suggestions (Geoapify autocomplete; Photon, which allows type-ahead search, as a fallback)
 * GET /api/geo?lat=..&lng=..    -> the place at a point (reverse geocoding)
 * US only. Set GEOAPIFY_API_KEY in Vercel to use Geoapify.
 */
const KEY = process.env.GEOAPIFY_API_KEY;
const UA = "Haircutte/1.0 (support contact via site)";

type GeoapifyProps = { formatted?: string; housenumber?: string; street?: string; city?: string; town?: string; village?: string; county?: string; state?: string; state_code?: string; lat: number; lon: number; postcode?: string; address_line1?: string; result_type?: string };
const fromGeoapify = (p: GeoapifyProps): Place => {
  const city = p.city ?? p.town ?? p.village ?? null;
  const state = p.state_code ? p.state_code.toUpperCase() : stateCode(p.state);
  return { label: p.formatted?.replace(/, United States of America$/, "") ?? [city, state].filter(Boolean).join(", "), street: p.housenumber && p.street ? `${p.housenumber} ${p.street}` : null, city, state, lat: p.lat, lng: p.lon };
};
type PhotonFeature = { geometry: { coordinates: [number, number] }; properties: { name?: string; housenumber?: string; street?: string; city?: string; district?: string; county?: string; state?: string; countrycode?: string; type?: string } };
const fromPhoton = (f: PhotonFeature): Place => {
  const p = f.properties;
  // A street or a building is never the city.
  const city = (["city", "locality", "district"].includes(p.type ?? "") ? p.name : p.city ?? (["house", "street"].includes(p.type ?? "") ? p.district : p.name)) ?? null;
  const state = stateCode(p.state);
  const street = p.housenumber && p.street ? `${p.housenumber} ${p.street}` : null;
  return { label: [street, city, state].filter(Boolean).join(", "), street, city, state, lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0] };
};

const ok = (places: Place[]) => Response.json({ places }, { headers: { "Cache-Control": "public, max-age=86400" } });

export async function GET(req: Request) {
  const u = new URL(req.url);
  const q = (u.searchParams.get("q") ?? "").trim().slice(0, 120);
  const address = u.searchParams.get("kind") === "address"; // a shop's street address instead of a city
  const lat = Number(u.searchParams.get("lat")), lng = Number(u.searchParams.get("lng"));
  const reverse = u.searchParams.has("lat") && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  if (!reverse && q.length < 2) return ok([]);
  try {
    if (KEY) {
      const url = reverse
        ? `https://api.geoapify.com/v1/geocode/reverse?lat=${lat}&lon=${lng}&format=json&apiKey=${KEY}`
        : `https://api.geoapify.com/v1/geocode/autocomplete?text=${encodeURIComponent(q)}&filter=countrycode:us&limit=6&format=json&apiKey=${KEY}`;
      const r = await fetch(url, { next: { revalidate: 86400 } });
      if (!r.ok) throw new Error(String(r.status));
      const data = (await r.json()) as { results?: GeoapifyProps[] };
      return ok((data.results ?? []).map(fromGeoapify));
    }
    // Photon (komoot, OpenStreetMap data) is built for search-as-you-type, unlike Nominatim, whose policy forbids autocomplete.
    const url = reverse
      ? `https://photon.komoot.io/reverse?lat=${lat}&lon=${lng}&lang=en&limit=1`
      : `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lang=en&limit=8&layer=city&layer=district&layer=locality&layer=county${address ? "&layer=house" : ""}&bbox=-179.2,18.9,-66.9,71.4`;
    const r = await fetch(url, { headers: { "User-Agent": UA }, next: { revalidate: 86400 } });
    if (!r.ok) throw new Error(String(r.status));
    const data = (await r.json()) as { features?: PhotonFeature[] };
    const places = (data.features ?? []).filter((f) => f.properties.countrycode === "US").map(fromPhoton).filter((p) => p.city);
    return ok(places.filter((p, i) => places.findIndex((x) => x.label === p.label) === i).slice(0, 6));
  } catch {
    return Response.json({ places: [], error: "Location lookup isn't available right now." }, { status: 502 });
  }
}
