import { planTrip } from "../server/trip";
const p = await planTrip({ name: "Egmore", lat: 13.0732, lon: 80.2609 }, { name: "Kilambakkam", lat: 12.8723, lon: 80.0815 });
for (const o of p.options) console.log(o.title, o.min, o.fare, o.legs.map((l) => l.line ? `${l.line.name}(${l.from.name}->${l.to.name})` : `${l.mode}${Math.round(l.min)}`).join(" > "));
