// Cities a placement can be pinned to. A placement stores only the key; the
// map, the form and the API all read this list, and
// scripts/placement-map/generate.mjs projects each city onto each map view
// (src/lib/placement-map/geometry.ts). Add a city here, then rerun
// `npm run placement-map:generate`. Keys are permanent: never rename or
// remove one that rows may already use.

export type City = {
  readonly key: string;
  readonly label: string;
  readonly lat: number;
  readonly lng: number;
  /** Extra spellings matched when an alumni directory city is free text. */
  readonly aliases?: readonly string[];
};

export const CITIES: readonly City[] = [
  // Michigan
  { key: "ann-arbor-mi", label: "Ann Arbor, MI", lat: 42.2808, lng: -83.743 },
  { key: "detroit-mi", label: "Detroit, MI", lat: 42.3314, lng: -83.0458 },
  { key: "dearborn-mi", label: "Dearborn, MI", lat: 42.3223, lng: -83.1763 },
  { key: "troy-mi", label: "Troy, MI", lat: 42.6064, lng: -83.1498 },
  { key: "auburn-hills-mi", label: "Auburn Hills, MI", lat: 42.6875, lng: -83.2341 },
  { key: "southfield-mi", label: "Southfield, MI", lat: 42.4734, lng: -83.2219 },
  { key: "warren-mi", label: "Warren, MI", lat: 42.5145, lng: -83.0147 },
  { key: "novi-mi", label: "Novi, MI", lat: 42.4806, lng: -83.4755 },
  { key: "livonia-mi", label: "Livonia, MI", lat: 42.3684, lng: -83.3527 },
  { key: "grand-rapids-mi", label: "Grand Rapids, MI", lat: 42.9634, lng: -85.6681 },
  { key: "lansing-mi", label: "Lansing, MI", lat: 42.7325, lng: -84.5555 },
  { key: "kalamazoo-mi", label: "Kalamazoo, MI", lat: 42.2917, lng: -85.5872 },
  { key: "midland-mi", label: "Midland, MI", lat: 43.6156, lng: -84.2472 },
  { key: "flint-mi", label: "Flint, MI", lat: 43.0125, lng: -83.6875 },
  { key: "benton-harbor-mi", label: "Benton Harbor, MI", lat: 42.1167, lng: -86.4542 },
  { key: "traverse-city-mi", label: "Traverse City, MI", lat: 44.7631, lng: -85.6206 },
  // Midwest
  { key: "chicago-il", label: "Chicago, IL", lat: 41.8781, lng: -87.6298 },
  { key: "milwaukee-wi", label: "Milwaukee, WI", lat: 43.0389, lng: -87.9065 },
  { key: "madison-wi", label: "Madison, WI", lat: 43.0731, lng: -89.4012 },
  { key: "minneapolis-mn", label: "Minneapolis, MN", lat: 44.9778, lng: -93.265 },
  { key: "columbus-oh", label: "Columbus, OH", lat: 39.9612, lng: -82.9988 },
  { key: "cleveland-oh", label: "Cleveland, OH", lat: 41.4993, lng: -81.6944 },
  { key: "cincinnati-oh", label: "Cincinnati, OH", lat: 39.1031, lng: -84.512 },
  { key: "toledo-oh", label: "Toledo, OH", lat: 41.6528, lng: -83.5379 },
  { key: "indianapolis-in", label: "Indianapolis, IN", lat: 39.7684, lng: -86.1581 },
  { key: "columbus-in", label: "Columbus, IN", lat: 39.2014, lng: -85.9214 },
  { key: "st-louis-mo", label: "St. Louis, MO", lat: 38.627, lng: -90.1994, aliases: ["saint louis"] },
  { key: "kansas-city-mo", label: "Kansas City, MO", lat: 39.0997, lng: -94.5786 },
  { key: "omaha-ne", label: "Omaha, NE", lat: 41.2565, lng: -95.9345 },
  { key: "des-moines-ia", label: "Des Moines, IA", lat: 41.5868, lng: -93.625 },
  { key: "pittsburgh-pa", label: "Pittsburgh, PA", lat: 40.4406, lng: -79.9959 },
  // Northeast
  { key: "new-york-ny", label: "New York, NY", lat: 40.7128, lng: -74.006, aliases: ["new york city", "nyc", "manhattan", "brooklyn"] },
  { key: "jersey-city-nj", label: "Jersey City, NJ", lat: 40.7178, lng: -74.0431 },
  { key: "newark-nj", label: "Newark, NJ", lat: 40.7357, lng: -74.1724 },
  { key: "princeton-nj", label: "Princeton, NJ", lat: 40.3573, lng: -74.6672 },
  { key: "stamford-ct", label: "Stamford, CT", lat: 41.0534, lng: -73.5387 },
  { key: "greenwich-ct", label: "Greenwich, CT", lat: 41.0262, lng: -73.6282 },
  { key: "hartford-ct", label: "Hartford, CT", lat: 41.7658, lng: -72.6734 },
  { key: "boston-ma", label: "Boston, MA", lat: 42.3601, lng: -71.0589 },
  { key: "cambridge-ma", label: "Cambridge, MA", lat: 42.3736, lng: -71.1097 },
  { key: "providence-ri", label: "Providence, RI", lat: 41.824, lng: -71.4128 },
  { key: "philadelphia-pa", label: "Philadelphia, PA", lat: 39.9526, lng: -75.1652 },
  { key: "buffalo-ny", label: "Buffalo, NY", lat: 42.8864, lng: -78.8784 },
  { key: "rochester-ny", label: "Rochester, NY", lat: 43.1566, lng: -77.6088 },
  { key: "baltimore-md", label: "Baltimore, MD", lat: 39.2904, lng: -76.6122 },
  { key: "bethesda-md", label: "Bethesda, MD", lat: 38.9847, lng: -77.0947 },
  { key: "washington-dc", label: "Washington, DC", lat: 38.9072, lng: -77.0369, aliases: ["washington d.c.", "dc", "d.c."] },
  { key: "arlington-va", label: "Arlington, VA", lat: 38.8816, lng: -77.091 },
  { key: "mclean-va", label: "McLean, VA", lat: 38.9339, lng: -77.1773, aliases: ["tysons"] },
  { key: "richmond-va", label: "Richmond, VA", lat: 37.5407, lng: -77.436 },
  // South
  { key: "charlotte-nc", label: "Charlotte, NC", lat: 35.2271, lng: -80.8431 },
  { key: "raleigh-nc", label: "Raleigh, NC", lat: 35.7796, lng: -78.6382, aliases: ["durham", "research triangle"] },
  { key: "atlanta-ga", label: "Atlanta, GA", lat: 33.749, lng: -84.388 },
  { key: "nashville-tn", label: "Nashville, TN", lat: 36.1627, lng: -86.7816 },
  { key: "louisville-ky", label: "Louisville, KY", lat: 38.2527, lng: -85.7585 },
  { key: "miami-fl", label: "Miami, FL", lat: 25.7617, lng: -80.1918 },
  { key: "tampa-fl", label: "Tampa, FL", lat: 27.9506, lng: -82.4572 },
  { key: "orlando-fl", label: "Orlando, FL", lat: 28.5383, lng: -81.3792 },
  { key: "jacksonville-fl", label: "Jacksonville, FL", lat: 30.3322, lng: -81.6557 },
  { key: "new-orleans-la", label: "New Orleans, LA", lat: 29.9511, lng: -90.0715 },
  { key: "houston-tx", label: "Houston, TX", lat: 29.7604, lng: -95.3698 },
  { key: "dallas-tx", label: "Dallas, TX", lat: 32.7767, lng: -96.797, aliases: ["dallas-fort worth", "dfw", "plano", "irving"] },
  { key: "fort-worth-tx", label: "Fort Worth, TX", lat: 32.7555, lng: -97.3308 },
  { key: "austin-tx", label: "Austin, TX", lat: 30.2672, lng: -97.7431 },
  { key: "san-antonio-tx", label: "San Antonio, TX", lat: 29.4241, lng: -98.4936 },
  { key: "bentonville-ar", label: "Bentonville, AR", lat: 36.3729, lng: -94.2088 },
  { key: "oklahoma-city-ok", label: "Oklahoma City, OK", lat: 35.4676, lng: -97.5164 },
  // West
  { key: "denver-co", label: "Denver, CO", lat: 39.7392, lng: -104.9903 },
  { key: "boulder-co", label: "Boulder, CO", lat: 40.015, lng: -105.2705 },
  { key: "salt-lake-city-ut", label: "Salt Lake City, UT", lat: 40.7608, lng: -111.891 },
  { key: "phoenix-az", label: "Phoenix, AZ", lat: 33.4484, lng: -112.074, aliases: ["scottsdale", "tempe"] },
  { key: "las-vegas-nv", label: "Las Vegas, NV", lat: 36.1699, lng: -115.1398 },
  { key: "los-angeles-ca", label: "Los Angeles, CA", lat: 34.0522, lng: -118.2437, aliases: ["la", "santa monica", "burbank"] },
  { key: "irvine-ca", label: "Irvine, CA", lat: 33.6846, lng: -117.8265 },
  { key: "san-diego-ca", label: "San Diego, CA", lat: 32.7157, lng: -117.1611 },
  { key: "san-francisco-ca", label: "San Francisco, CA", lat: 37.7749, lng: -122.4194, aliases: ["sf", "bay area"] },
  { key: "palo-alto-ca", label: "Palo Alto, CA", lat: 37.4419, lng: -122.143, aliases: ["menlo park", "mountain view"] },
  { key: "san-jose-ca", label: "San Jose, CA", lat: 37.3382, lng: -121.8863, aliases: ["cupertino", "santa clara", "sunnyvale"] },
  { key: "oakland-ca", label: "Oakland, CA", lat: 37.8044, lng: -122.2712 },
  { key: "sacramento-ca", label: "Sacramento, CA", lat: 38.5816, lng: -121.4944 },
  { key: "portland-or", label: "Portland, OR", lat: 45.5152, lng: -122.6784 },
  { key: "seattle-wa", label: "Seattle, WA", lat: 47.6062, lng: -122.3321 },
  { key: "redmond-wa", label: "Redmond, WA", lat: 47.674, lng: -122.1215, aliases: ["bellevue"] },
  { key: "honolulu-hi", label: "Honolulu, HI", lat: 21.3069, lng: -157.8583 },
  { key: "anchorage-ak", label: "Anchorage, AK", lat: 61.2181, lng: -149.9003 },
  // Outside the United States
  { key: "toronto-on", label: "Toronto, Canada", lat: 43.6532, lng: -79.3832 },
  { key: "windsor-on", label: "Windsor, Canada", lat: 42.3149, lng: -83.0364 },
  { key: "montreal-qc", label: "Montreal, Canada", lat: 45.5019, lng: -73.5674 },
  { key: "vancouver-bc", label: "Vancouver, Canada", lat: 49.2827, lng: -123.1207 },
  { key: "mexico-city", label: "Mexico City, Mexico", lat: 19.4326, lng: -99.1332 },
  { key: "sao-paulo", label: "São Paulo, Brazil", lat: -23.5505, lng: -46.6333, aliases: ["sao paulo"] },
  { key: "london", label: "London, UK", lat: 51.5074, lng: -0.1278 },
  { key: "dublin", label: "Dublin, Ireland", lat: 53.3498, lng: -6.2603 },
  { key: "paris", label: "Paris, France", lat: 48.8566, lng: 2.3522 },
  { key: "amsterdam", label: "Amsterdam, Netherlands", lat: 52.3676, lng: 4.9041 },
  { key: "frankfurt", label: "Frankfurt, Germany", lat: 50.1109, lng: 8.6821 },
  { key: "munich", label: "Munich, Germany", lat: 48.1351, lng: 11.582 },
  { key: "stuttgart", label: "Stuttgart, Germany", lat: 48.7758, lng: 9.1829 },
  { key: "zurich", label: "Zurich, Switzerland", lat: 47.3769, lng: 8.5417 },
  { key: "madrid", label: "Madrid, Spain", lat: 40.4168, lng: -3.7038 },
  { key: "milan", label: "Milan, Italy", lat: 45.4642, lng: 9.19 },
  { key: "tel-aviv", label: "Tel Aviv, Israel", lat: 32.0853, lng: 34.7818 },
  { key: "dubai", label: "Dubai, UAE", lat: 25.2048, lng: 55.2708 },
  { key: "mumbai", label: "Mumbai, India", lat: 19.076, lng: 72.8777, aliases: ["bombay"] },
  { key: "bengaluru", label: "Bengaluru, India", lat: 12.9716, lng: 77.5946, aliases: ["bangalore"] },
  { key: "new-delhi", label: "New Delhi, India", lat: 28.6139, lng: 77.209, aliases: ["delhi", "gurgaon", "gurugram"] },
  { key: "singapore", label: "Singapore", lat: 1.3521, lng: 103.8198 },
  { key: "hong-kong", label: "Hong Kong", lat: 22.3193, lng: 114.1694 },
  { key: "shanghai", label: "Shanghai, China", lat: 31.2304, lng: 121.4737 },
  { key: "beijing", label: "Beijing, China", lat: 39.9042, lng: 116.4074 },
  { key: "seoul", label: "Seoul, South Korea", lat: 37.5665, lng: 126.978 },
  { key: "tokyo", label: "Tokyo, Japan", lat: 35.6762, lng: 139.6503 },
  { key: "sydney", label: "Sydney, Australia", lat: -33.8688, lng: 151.2093 },
];

/** Where every arc starts. */
export const HOME_CITY_KEY = "ann-arbor-mi";

const byKey = new Map(CITIES.map((city) => [city.key, city]));
export function cityByKey(key: string): City | undefined {
  return byKey.get(key);
}

function normalize(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}
// State, province and country words a listing may add after the city.
const US_STATES = "al:alabama,ak:alaska,az:arizona,ar:arkansas,ca:california,co:colorado,ct:connecticut,de:delaware,dc:district of columbia,fl:florida,ga:georgia,hi:hawaii,id:idaho,il:illinois,in:indiana,ia:iowa,ks:kansas,ky:kentucky,la:louisiana,me:maine,md:maryland,ma:massachusetts,mi:michigan,mn:minnesota,ms:mississippi,mo:missouri,mt:montana,ne:nebraska,nv:nevada,nh:new hampshire,nj:new jersey,nm:new mexico,ny:new york,nc:north carolina,nd:north dakota,oh:ohio,ok:oklahoma,or:oregon,pa:pennsylvania,ri:rhode island,sc:south carolina,sd:south dakota,tn:tennessee,tx:texas,ut:utah,vt:vermont,va:virginia,wa:washington,wv:west virginia,wi:wisconsin,wy:wyoming"
  .split(",").map((pair) => pair.split(":"));
const stateNames = new Map(US_STATES.map(([code, name]) => [code, name]));
const provinces: Record<string, string> = { on: "ontario", qc: "quebec", bc: "british columbia" };
const countries: Record<string, readonly string[]> = {
  Canada: ["canada", "ca"], Mexico: ["mexico", "mx"], Brazil: ["brazil", "br"], UK: ["uk", "united kingdom", "england", "gb"],
  Ireland: ["ireland", "ie"], France: ["france", "fr"], Netherlands: ["netherlands", "nl"], Germany: ["germany", "de"],
  Switzerland: ["switzerland", "ch"], Spain: ["spain", "es"], Italy: ["italy", "it"], Israel: ["israel", "il"],
  UAE: ["uae", "united arab emirates", "ae"], India: ["india", "in"], Singapore: ["singapore", "sg"],
  "Hong Kong": ["hong kong", "china", "hk"], China: ["china", "cn"], "South Korea": ["south korea", "korea", "kr"],
  Japan: ["japan", "jp"], Australia: ["australia", "au"],
};

function regionsOf(city: City): Set<string> {
  const [first, last = first] = city.label.split(", ");
  const code = last.toLowerCase();
  const state = stateNames.get(code);
  if (state) return new Set([code, state, "us", "usa", "united states"]);
  const province = city.key.slice(-2);
  return new Set([...(countries[last] ?? []), ...(last === "Canada" ? [province, provinces[province]] : [])]);
}

const knownRegions = new Set([...US_STATES.flat(), ...Object.values(provinces), ...Object.keys(provinces), ...Object.values(countries).flat(), "us", "usa", "united states"]);

/** True when a state or country named after the city belongs somewhere else. */
function contradicts(city: City, rest: string): boolean {
  const own = regionsOf(city);
  const words = rest.split(" ").filter(Boolean);
  for (let i = 0; i < words.length;) {
    // Longest first, so "new mexico" is not read as "mexico".
    const size = [3, 2, 1].find((n) => i + n <= words.length && knownRegions.has(words.slice(i, i + n).join(" ")));
    if (size && !own.has(words.slice(i, i + size).join(" "))) return true;
    i += size ?? 1;
  }
  return false;
}

const STATE_SUFFIX = /\s+(?:[a-z]{2}|usa|us|united states|canada|uk|united kingdom)$/;
const byName = new Map<string, City>();
for (const city of CITIES) {
  const full = normalize(city.label);
  const bare = normalize(city.label.split(",")[0]);
  for (const name of [full, bare, ...(city.aliases ?? []).map(normalize)]) if (!byName.has(name)) byName.set(name, city);
}

/** Best-effort match of a free-text city (from an alumni directory listing).
 * Returns undefined rather than guessing when nothing matches. */
export function matchCity(text: string): City | undefined {
  const full = normalize(text).replace(/\bwashington state\b/, "wa");
  let name = full;
  if (!name) return undefined;
  for (let i = 0; i < 3 && name; i++) {
    const hit = byName.get(name);
    if (hit) return contradicts(hit, full.slice(name.length)) ? undefined : hit;
    // "Detroit, Michigan" / "Chicago IL" / "Seattle, WA, USA": drop the last part and retry.
    const shorter = name.includes(" ") ? name.replace(STATE_SUFFIX, "") : name;
    name = shorter !== name ? shorter : name.split(" ").slice(0, -1).join(" ");
  }
  return undefined;
}
