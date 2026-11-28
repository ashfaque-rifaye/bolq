// Plans the two demo trips so Bolq's spoken replies quote the app's real options.
const go = async (a: [string, number, number], b: [string, number, number], when?: string) => {
  const r = await fetch("http://localhost:8787/api/trip/plan", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ from: { name: a[0], lat: a[1], lon: a[2] }, to: { name: b[0], lat: b[1], lon: b[2] }, when }) });
  const p = await r.json();
  console.log(`\n${a[0]} -> ${b[0]}  (${when ?? "now"})`);
  for (const o of p.options) console.log(`  ${o.title.padEnd(24)} ${String(o.min).padStart(4)} min  Rs${String(o.fare).padStart(5)} now ${o.fareNow} later ${o.fareLater} [${o.tags}]  ${o.legs.map((l: { mode: string; line?: { name: string; towards: string; stations: string[] }; from: { name: string }; to: { name: string } }) => (l.line ? `${l.line.name}(${l.from.name}->${l.to.name}, towards ${l.line.towards}, ${l.line.stations.length - 1} stops)` : `${l.mode}->${l.to.name}`)).join(" > ")}`);
};
(async () => {
  await go(["Kempegowda International Airport", 13.1986, 77.7066], ["Google Ananta campus", 12.9828, 77.6917]);
  const t = new Date(); t.setDate(t.getDate() + 1); t.setHours(8, 0, 0, 0);
  await go(["Rajiv Chowk", 28.6328, 77.2197], ["Indira Gandhi International Airport", 28.5554, 77.0848], t.toISOString());
})();
