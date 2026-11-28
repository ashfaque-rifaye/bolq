// Plans a few real trips through the running API. Run: npx tsx scripts/plan-check.ts
const trips: [string, [number, number], string, [number, number]][] = [
  ["MG Road", [12.9757, 77.6063], "Whitefield", [12.9964, 77.7614]],
  ["Kempegowda Airport", [13.1986, 77.7066], "Electronic City", [12.8497, 77.665]],
  ["Rajiv Chowk", [28.6328, 77.2197], "IGI Airport T3", [28.5562, 77.1]],
  ["Egmore", [13.0732, 80.2609], "Chennai Airport", [12.99, 80.1693]],
  ["Egmore", [13.0732, 80.2609], "Kilambakkam", [12.8723, 80.0815]],
];
for (const [a, pa, b, pb] of trips) {
  const r = await fetch("http://localhost:8787/api/trip/plan", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ from: { name: a, lat: pa[0], lon: pa[1] }, to: { name: b, lat: pb[0], lon: pb[1] } }) });
  const p = await r.json();
  console.log(`\n${a} -> ${b} (${p.city})`);
  for (const o of p.options) console.log(`  ${o.title.padEnd(26)} ${String(o.min).padStart(4)} min  Rs${String(o.fare).padStart(5)}  [${o.tags.join(",")}]  ${o.legs.map((l: { mode: string; line?: { name: string }; from: { name: string }; to: { name: string } }) => l.line ? `${l.line.name}(${l.from.name}->${l.to.name})` : l.mode).join(" > ")}`);
}
