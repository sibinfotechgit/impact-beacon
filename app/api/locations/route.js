import cities from "@/data/locations/cities.json";

export function GET(request) {
  const params = new URL(request.url).searchParams;
  const country = params.get("country");
  const state = params.get("state");
  if (!Object.hasOwn(cities, country)) return Response.json({ error: "Choose a valid country." }, { status: 400 });

  const locations = cities[country];
  if (state && !Object.hasOwn(locations, state)) return Response.json({ error: "Choose a valid state or province." }, { status: 400 });

  const states = Object.keys(locations).filter(Boolean).sort((a, b) => a.localeCompare(b, "en"));
  return Response.json({ states, cities: locations[state || ""] }, {
    headers: { "Cache-Control": "public, max-age=86400" }
  });
}
