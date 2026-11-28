// Pick when to leave: day chips + an hour / minute / am-pm wheel, like a phone's own time picker.
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "./Icon";

const ITEM = 44;

function Wheel({ items, value, onChange, label }: { items: string[]; value: number; onChange: (i: number) => void; label: string }) {
  const el = useRef<HTMLDivElement>(null);
  const t = useRef(0);
  useEffect(() => { if (el.current) el.current.scrollTop = value * ITEM; /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);
  useEffect(() => { const e = el.current; if (e && Math.round(e.scrollTop / ITEM) !== value) e.scrollTo({ top: value * ITEM, behavior: "smooth" }); }, [value]);
  return (
    <div className="wheel" ref={el} role="listbox" aria-label={label} tabIndex={0}
      onScroll={(e) => { const top = e.currentTarget.scrollTop; clearTimeout(t.current); t.current = window.setTimeout(() => onChange(Math.max(0, Math.min(items.length - 1, Math.round(top / ITEM)))), 90); }}
      onKeyDown={(e) => { if (e.key === "ArrowDown") onChange(Math.min(items.length - 1, value + 1)); if (e.key === "ArrowUp") onChange(Math.max(0, value - 1)); }}>
      <div style={{ height: ITEM * 2 }} />
      {items.map((x, i) => <div key={x + i} className={`wheel-i ${i === value ? "on" : ""}`} role="option" aria-selected={i === value} onClick={() => onChange(i)}>{x}</div>)}
      <div style={{ height: ITEM * 2 }} />
    </div>
  );
}

export function WhenPicker({ value, onPick, onClose }: { value?: string; onPick: (iso: string | undefined) => void; onClose: () => void }) {
  const start = useMemo(() => {
    const d = value ? new Date(value) : new Date(Date.now() + 30 * 60_000);
    d.setMinutes(Math.ceil(d.getMinutes() / 5) * 5, 0, 0);
    return d;
  }, [value]);
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + i); return d; }), []);
  const [day, setDay] = useState(() => Math.max(0, days.findIndex((d) => d.toDateString() === start.toDateString())));
  const [hour, setHour] = useState(((start.getHours() + 11) % 12));
  const [min, setMin] = useState(Math.min(11, Math.round(start.getMinutes() / 5)));
  const [pm, setPm] = useState(start.getHours() >= 12 ? 1 : 0);

  const picked = new Date(days[day]);
  picked.setHours((hour + 1) % 12 + (pm ? 12 : 0), min * 5, 0, 0);
  const past = picked.getTime() < Date.now() - 60_000;
  const dayName = (d: Date, i: number) => (i === 0 ? "Today" : i === 1 ? "Tomorrow" : d.toLocaleDateString("en-IN", { weekday: "short" }));
  const quick = (mins: number) => { const d = new Date(Date.now() + mins * 60_000); d.setMinutes(Math.ceil(d.getMinutes() / 5) * 5, 0, 0); onPick(d.toISOString()); };

  return (
    <div className="when-sheet-wrap" onClick={onClose}>
      <div className="when-sheet rise" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="When do you want to leave?">
        <div className="grabber" />
        <div className="row" style={{ justifyContent: "space-between", marginBottom: 10 }}>
          <h3 style={{ margin: 0, fontSize: 20, letterSpacing: "-0.02em" }}>When do you leave?</h3>
          <button className="iconbtn" onClick={onClose} aria-label="Close"><Icon name="x" size={18} /></button>
        </div>
        <div className="when-quick">
          <button className="pill sm" onClick={() => onPick(undefined)}><Icon name="clock" size={13} /> Now</button>
          <button className="pill sm" onClick={() => quick(15)}>In 15 min</button>
          <button className="pill sm" onClick={() => quick(30)}>In 30 min</button>
          <button className="pill sm" onClick={() => quick(60)}>In 1 hour</button>
        </div>
        <div className="when-days" role="tablist" aria-label="Day">
          {days.map((d, i) => (
            <button key={i} role="tab" aria-selected={day === i} className={`when-day ${day === i ? "on" : ""}`} onClick={() => setDay(i)}>
              <small>{dayName(d, i)}</small><b>{d.getDate()}</b><small>{d.toLocaleDateString("en-IN", { month: "short" })}</small>
            </button>
          ))}
        </div>
        <div className="wheels">
          <span className="wheel-band" aria-hidden="true" />
          <Wheel label="Hour" items={Array.from({ length: 12 }, (_, i) => String(i + 1))} value={hour} onChange={setHour} />
          <span className="wheel-colon">:</span>
          <Wheel label="Minute" items={Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, "0"))} value={min} onChange={setMin} />
          <Wheel label="AM or PM" items={["am", "pm"]} value={pm} onChange={setPm} />
        </div>
        <p className="when-say">or just say “kal subah 8 baje” · “tomorrow 6:30 pm”</p>
        <button className="btn primary when-go" disabled={past} onClick={() => onPick(picked.toISOString())}>
          {past ? "That time has passed" : `Leave ${dayName(days[day], day).toLowerCase() === "today" ? "today" : dayName(days[day], day)} at ${picked.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}`}
        </button>
      </div>
    </div>
  );
}

export const whenLabel = (iso?: string) => {
  if (!iso) return "Now";
  const d = new Date(iso), t = new Date();
  const tom = new Date(); tom.setDate(t.getDate() + 1);
  const day = d.toDateString() === t.toDateString() ? "Today" : d.toDateString() === tom.toDateString() ? "Tomorrow" : d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric" });
  return `${day} ${d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}`;
};
