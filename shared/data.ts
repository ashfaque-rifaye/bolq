import raw from "./cities.json";
import type { City, Landmark, LangCode, Names } from "./types";

export const CITIES: City[] = (raw as unknown as { cities: City[] }).cities;

export function getCity(id: string): City {
  return CITIES.find((c) => c.id === id) ?? CITIES[0];
}

export function getLandmark(city: City, id: string): Landmark | undefined {
  return city.landmarks.find((l) => l.id === id);
}

/** Display a name in the reply language. Hinglish shows the English/Roman name. */
export function nameIn(n: Names, lang: LangCode): string {
  if (lang === "hi") return n.hi ?? n.en;
  if (lang === "ta") return n.ta ?? n.en;
  if (lang === "te") return n.te ?? n.en;
  return n.en;
}
