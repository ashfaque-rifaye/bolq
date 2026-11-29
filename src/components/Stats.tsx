// Read-only visit analytics at /stats: how many people opened Bolq and how far they got.
import { useEffect, useState } from "react";
import { apiUrl } from "../lib/base";

interface Summary {
  store: string; since: string | null; visits: number; visitors: number; sessions: number;
  funnel: { step: string; visitors: number }[];
  days: { day: string; visits: number; visitors: number }[];
  places: { place: string; visitors: number }[];
  platforms: { platform: string; visitors: number }[];
  devices: { device: string; visitors: number }[];
  voiceTurns: number; trips: number; rides: number; tickets: number;
  recent: { at: string; name: string; detail?: string; place: string; platform?: string }[];
}
const LABEL: Record<string, string> = { visit: "Opened Bolq", intro_done: "Finished intro", setup_done: "Finished setup", voice_turn: "Spoke to Bolq", trip_planned: "Planned a trip", ride_booked: "Booked a ride", ticket_paid: "Paid a ticket", ride_done: "Finished a ride", android: "Android app" };

export function Stats() {
  const [s, setS] = useState<Summary | null>(null);
  const [err, setErr] = useState("");
  const load = () => fetch(apiUrl("/api/stats")).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))).then(setS).catch((e) => setErr(String(e.message ?? e)));
  useEffect(() => { document.title = "Bolq · Visits"; document.documentElement.dataset.theme = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"; load(); const t = setInterval(load, 30_000); return () => clearInterval(t); }, []);
  const maxDay = Math.max(1, ...(s?.days.map((d) => d.visitors) ?? [1]));
  const top = s?.funnel[0]?.visitors || 1;
  return (
    <main className="stats">
      <header>
        <h1>Bolq visits</h1>
        <p className="muted">Read-only · anonymous · refreshes every 30 s{s?.since ? ` · since ${new Date(s.since).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}` : ""}</p>
      </header>
      {err && <p className="stats-err">Couldn't load the numbers ({err}).</p>}
      {!s && !err && <p className="muted">Loading…</p>}
      {s && (
        <>
          <section className="stats-tiles">
            {([["Visitors", s.visitors], ["Visits", s.visits], ["Voice turns", s.voiceTurns], ["Trips planned", s.trips], ["Rides booked", s.rides], ["Tickets paid", s.tickets]] as [string, number][]).map(([k, v]) => (
              <div key={k} className="stats-tile"><b>{v.toLocaleString("en-IN")}</b><span>{k}</span></div>
            ))}
          </section>

          <section className="stats-card">
            <h2>How far people got</h2>
            <table className="stats-table">
              <tbody>
                {s.funnel.map((f) => (
                  <tr key={f.step}>
                    <th scope="row">{f.step}</th>
                    <td className="bar-cell"><span className="bar" style={{ width: `${(f.visitors / top) * 100}%` }} /></td>
                    <td className="num">{f.visitors}</td>
                    <td className="num muted">{Math.round((f.visitors / top) * 100)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="stats-card">
            <h2>Visitors per day</h2>
            {s.days.length === 0 ? <p className="muted">No visits yet.</p> : (
              <div className="stats-days" role="img" aria-label={`Visitors per day: ${s.days.map((d) => `${d.day} ${d.visitors}`).join(", ")}`}>
                {s.days.map((d) => (
                  <div key={d.day} className="day" title={`${d.day}: ${d.visitors} visitors, ${d.visits} visits`}>
                    <span className="v">{d.visitors}</span>
                    <span className="col" style={{ height: `${(d.visitors / maxDay) * 100}%` }} />
                    <span className="d">{new Date(d.day).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <div className="stats-two">
            <section className="stats-card">
              <h2>Where from</h2>
              <table className="stats-table"><tbody>{s.places.map((p) => <tr key={p.place}><th scope="row">{p.place}</th><td className="num">{p.visitors}</td></tr>)}</tbody></table>
            </section>
            <section className="stats-card">
              <h2>App and device</h2>
              <table className="stats-table"><tbody>
                {s.platforms.map((p) => <tr key={p.platform}><th scope="row">{p.platform === "android" ? "Android app" : "Web"}</th><td className="num">{p.visitors}</td></tr>)}
                {s.devices.map((d) => <tr key={d.device}><th scope="row" className="muted">{d.device}</th><td className="num muted">{d.visitors}</td></tr>)}
              </tbody></table>
            </section>
          </div>

          <section className="stats-card">
            <h2>Latest activity</h2>
            <table className="stats-table"><tbody>
              {s.recent.map((r, i) => (
                <tr key={r.at + i}><td className="muted num">{new Date(r.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</td><th scope="row">{LABEL[r.name] ?? r.name}{r.detail ? ` · ${r.detail}` : ""}</th><td className="muted">{r.place}</td></tr>
              ))}
            </tbody></table>
          </section>
          <p className="muted small">Stored in {s.store === "turso" ? "Turso" : "a local file"}. No names, IP addresses, voice or typed places are kept.</p>
        </>
      )}
    </main>
  );
}
