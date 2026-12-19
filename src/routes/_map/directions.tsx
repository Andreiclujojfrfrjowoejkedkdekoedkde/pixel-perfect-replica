import { createPortal } from "react-dom";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { z } from "zod";
import { Car, Footprints, Bike, ArrowUp, ArrowDown, ArrowUpDown, Plus, X, Crosshair, Play, MapPin, Copy, Check } from "lucide-react";
import { useMapState } from "@/components/map/MapContext";
import { Guidance } from "@/components/nav/Guidance";
import { useSettings, type TravelMode } from "@/lib/settings";
import { routingEngine, photonSearch, type Place } from "@/lib/services";
import { fmtDistance, fmtDuration, parseCoords } from "@/lib/format";
import { location } from "@/lib/platform";
import { Button } from "@/components/ui/button";
import { ChargerStops } from "@/components/nav/ChargerStops";

const search = z.object({
  to: z.string().optional(),
  toName: z.string().optional(),
  from: z.string().optional(),
  mode: z.enum(["drive", "walk", "cycle"]).optional(),
});

export const Route = createFileRoute("/_map/directions")({
  validateSearch: search,
  head: () => ({
    meta: [
      { title: "Directions — Meridian" },
      { name: "description", content: "Driving, walking and cycling directions with alternatives and multiple stops." },
      { property: "og:title", content: "Directions on Meridian" },
      { property: "og:description", content: "Plan a route by car, on foot or by bike." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Directions,
});

type Stop = { label: string; coord: [number, number] | null; isMe?: boolean };

function toStop(s?: string, name?: string): Stop {
  const c = s ? parseCoords(s) : null;
  return { label: name ?? (c ? s ?? "" : ""), coord: c };
}

function StopInput({ stop, onChange, placeholder, index }: { stop: Stop; onChange: (s: Stop) => void; placeholder: string; index: number }) {
  const [q, setQ] = useState(stop.label);
  const [opts, setOpts] = useState<Place[]>([]);
  const { map, position, setPosition, beginPick, cancelPick } = useMapState();
  const [locationError, setLocationError] = useState<string | null>(null);
  useEffect(() => setQ(stop.label), [stop.label]);
  useEffect(() => {
    if (!q || q === stop.label) { setOpts([]); return; }
    const ac = new AbortController();
    const t = setTimeout(() => {
      const c = map ? (map.getCenter().toArray() as [number, number]) : [0, 0] as [number, number];
      photonSearch(q, c, ac.signal).then(setOpts).catch(() => {});
    }, 150);
    return () => { clearTimeout(t); ac.abort(); };
  }, [q, stop.label, map]);

  const useMe = async () => {
    const p = position ?? (await location.once().catch(() => null));
    if (p) { setLocationError(null); setPosition(p); onChange({ label: "Your location", coord: [p.lon, p.lat], isMe: true }); map?.easeTo({ center: [p.lon, p.lat], zoom: 16, duration: 800 }); }
    else setLocationError("Allow location access, or choose a point on the map.");
  };

  return (
    <div className="relative flex-1">
      <div className="flex items-center gap-2 rounded-lg border bg-background px-3">
        <span className="tnum w-4 text-xs text-muted-foreground">{String.fromCharCode(65 + index)}</span>
        <input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            const c = parseCoords(e.target.value);
            onChange({ label: e.target.value, coord: c });
          }}
          placeholder={placeholder}
          aria-label={placeholder}
          className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
        <Button variant="ghost" size="icon" onClick={useMe} title="Use my location" aria-label={`Use my location for ${placeholder}`} className="h-8 w-8 shrink-0"><Crosshair strokeWidth={1.5} /></Button>
        <Button variant="ghost" size="icon" title="Choose on map" aria-label={`Choose ${placeholder.toLowerCase()} on map`} className="h-8 w-8 shrink-0" onClick={() => beginPick(placeholder.toLowerCase(), c => { onChange({ label: `${c[1].toFixed(5)}, ${c[0].toFixed(5)}`, coord: c }); cancelPick(); })}><MapPin strokeWidth={1.5} /></Button>
      </div>
      {locationError && <p className="py-1 text-xs text-destructive">{locationError}</p>}
      {opts.length > 0 && (
        <ul className="surface absolute left-0 right-0 top-11 z-50 max-h-64 overflow-y-auto rounded-lg border py-1 shadow-lg">
          {opts.map((o) => (
            <li key={o.id}>
              <Button variant="ghost" onClick={() => { onChange({ label: o.name, coord: [o.lon, o.lat] }); setOpts([]); }} className="w-full px-3 py-2 text-left hover:bg-secondary">
                <div className="truncate text-sm">{o.name}</div>
                <div className="truncate text-xs text-muted-foreground">{o.subtitle}</div>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Directions() {
  const sp = Route.useSearch();
  const navigate = useNavigate();
  const { settings, update } = useSettings();
  const { map, routes, setRoutes, activeRoute, setActiveRoute, navigating, setNavigating, position, setPosition, setMarkers } = useMapState();
  const [stops, setStops] = useState<Stop[]>(() => [toStop(sp.from), toStop(sp.to, sp.toName)]);
  const [mode, setMode] = useState<TravelMode>(sp.mode ?? settings.travelMode);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [planType, setPlanType] = useState<"now" | "depart" | "arrive">("now");
  const [planTime, setPlanTime] = useState("");
  const [summaryCopied, setSummaryCopied] = useState(false);
  useEffect(() => {
    if (stops[0]?.coord) return;
    let live = true;
    location.once().then(p => {
      if (!live) return;
      setPosition(p);
      setStops(s => s[0]?.coord ? s : [{ label: "Your location", coord: [p.lon,p.lat], isMe: true }, ...s.slice(1)]);
      map?.easeTo({ center: [p.lon,p.lat], zoom: 16, duration: 800 });
    }).catch(() => {});
    return () => { live = false; };
  }, [map]);
  useEffect(() => {
    setMarkers(stops.flatMap((s,i) => s.coord ? [{ id: `@${s.coord[1]},${s.coord[0]}`, name: `${String.fromCharCode(65+i)} · ${s.label}`, subtitle: "", kind: "Route stop", lon: s.coord[0], lat: s.coord[1] }] : []));
  }, [stops]);

  // Default the start to the user's location when available.
  useEffect(() => {
    if (!stops[0]?.coord && position) setStops((s) => [{ label: "Your location", coord: [position.lon, position.lat], isMe: true }, ...s.slice(1)]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [position]);

  const key = useMemo(() => JSON.stringify([stops.map((s) => s.coord), mode, settings.avoidTolls, settings.avoidHighways, settings.avoidFerries, settings.avoidUnpaved, settings.vehicleType, settings.vehicleHeight, settings.vehicleWeight, planType, planTime]), [stops, mode, settings, planType, planTime]);

  useEffect(() => {
    const coords = stops.map((s) => s.coord).filter(Boolean) as [number, number][];
    if (navigating) return;
    if (coords.length < 2 || coords.length !== stops.length) { setRoutes([]); return; }
    let live = true;
    setLoading(true); setError(null);
    if (planType !== "now" && (!planTime || Date.parse(planTime) < Date.now())) { setError("Choose a future departure or arrival time."); setLoading(false); setRoutes([]); return; }
    routingEngine.route(coords, { mode, ...settings, ...(planType !== "now" ? { planning: { type: planType, value: planTime } } : {}) })
      .then((r) => {
        if (!live) return;
        setRoutes(r, 0);
        const all = r[0]?.coords;
        if (!all?.length) { setError("No route found."); return; }
        const lons = all.map((c) => c[0]), lats = all.map((c) => c[1]);
        const pad = innerWidth < 768 ? { top: 80, bottom: innerHeight * 0.5 + 20, left: 30, right: 30 } : { top: 60, bottom: 60, left: innerWidth >= 768 ? 440 : 60, right: 80 };
        map?.fitBounds([[Math.min(...lons), Math.min(...lats)], [Math.max(...lons), Math.max(...lats)]], { padding: pad, duration: 900 });
      })
      .catch((e) => live && setError(e.message))
      .finally(() => live && setLoading(false));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, map]);

  useEffect(() => () => { setRoutes([]); setMarkers([]); setNavigating(false); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const selected = routes[activeRoute];
  const copySummary = async () => {
    if (!selected) return;
    const summary = `${stops[0]?.label || "Start"} → ${stops[stops.length - 1]?.label || "Destination"}\n${fmtDuration(selected.duration)} · ${fmtDistance(selected.distance, settings.units)}`;
    try {
      await navigator.clipboard.writeText(summary);
      setSummaryCopied(true);
      setTimeout(() => setSummaryCopied(false), 1800);
    } catch { /* clipboard blocked */ }
  };
  const destination = stops[stops.length - 1]?.coord;
  const navigationHost = map?.getContainer().parentElement;
  if (navigating && selected && destination && navigationHost) {
    return createPortal(<Guidance route={selected} destination={destination} stops={stops.flatMap(s => s.coord ? [s.coord] : [])} mode={mode} onEnd={() => setNavigating(false)} />, navigationHost);
  }

  const move = (i: number, d: number) => setStops((s) => { const n = [...s]; const a=n[i], b=n[i+d]; if (a && b) { n[i]=b; n[i+d]=a; } return n; });
  const modes: { id: TravelMode; label: string; Icon: typeof Car }[] = [
    { id: "drive", label: "Drive", Icon: Car }, { id: "walk", label: "Walk", Icon: Footprints }, { id: "cycle", label: "Cycle", Icon: Bike },
  ];
  const best = routes[0];

  return (
    <div className="pb-8">
      <header className="flex items-center justify-between gap-2 px-5 pt-5">
        <h1 className="font-display text-2xl">Directions</h1>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" disabled={stops.length < 2} onClick={() => setStops((s) => [...s].reverse())} aria-label="Reverse route" title="Reverse route" className="gap-1.5 text-muted-foreground hover:text-foreground"><ArrowUpDown strokeWidth={1.5} className="h-4 w-4" /> Reverse</Button>
          <Button variant="ghost" onClick={() => navigate({ to: "/" })} aria-label="Close directions" className="text-muted-foreground hover:text-foreground"><X strokeWidth={1.5} /></Button>
        </div>
      </header>
      <div className="mt-3 flex gap-1 px-5" role="radiogroup" aria-label="Travel mode">
        {modes.map(({ id, label, Icon }) => (
          <Button variant="ghost" key={id} role="radio" aria-checked={mode === id} onClick={() => { setMode(id); update({ travelMode: id }); }}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-sm ${mode === id ? "bg-primary text-primary-foreground" : "hover:bg-secondary"}`}>
            <Icon strokeWidth={1.5} className="h-4 w-4" /> {label}
          </Button>
        ))}
      </div>
      <div className="mt-4 space-y-2 px-5">
        {stops.map((s, i) => (
          <div key={i} className="flex items-center gap-1">
            <StopInput index={i} stop={s} placeholder={i === 0 ? "Start" : i === stops.length - 1 ? "Destination" : "Stop"} onChange={(n) => setStops((all) => all.map((x, j) => (j === i ? n : x)))} />
            <div className="flex flex-col">
              <Button variant="ghost" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move stop up" className="text-muted-foreground hover:text-foreground disabled:opacity-25"><ArrowUp strokeWidth={1.5} className="h-3.5 w-3.5" /></Button>
              <Button variant="ghost" disabled={i === stops.length - 1} onClick={() => move(i, 1)} aria-label="Move stop down" className="text-muted-foreground hover:text-foreground disabled:opacity-25"><ArrowDown strokeWidth={1.5} className="h-3.5 w-3.5" /></Button>
            </div>
            {stops.length > 2 && <Button variant="ghost" onClick={() => setStops((all) => all.filter((_, j) => j !== i))} aria-label="Remove stop" className="text-muted-foreground hover:text-foreground"><X strokeWidth={1.5} className="h-4 w-4" /></Button>}
          </div>
        ))}
        {stops.length < 6 && stops[stops.length-1] && (
          <Button variant="ghost" onClick={() => setStops((s) => [...s.slice(0, -1), { label: "", coord: null }, s[s.length - 1] ?? { label: "", coord: null }])} className="flex items-center gap-1.5 text-sm text-primary">
            <Plus strokeWidth={1.5} className="h-4 w-4" /> Add stop
          </Button>
        )}
      </div>
      {mode === "drive" && (
        <fieldset className="mt-4 flex flex-wrap gap-x-4 gap-y-2 px-5 text-sm">
          <legend className="smallcaps mb-1 text-xs text-muted-foreground">Avoid</legend>
          {([["avoidTolls", "Tolls"], ["avoidHighways", "Highways"], ["avoidFerries", "Ferries"], ["avoidUnpaved", "Unpaved"]] as const).map(([k, l]) => (
            <label key={k} className="flex items-center gap-1.5">
              <input type="checkbox" className="accent-primary" checked={settings[k]} onChange={(e) => update({ [k]: e.target.checked })} /> {l}
            </label>
          ))}
        </fieldset>
      )}
      <div className="hairline mx-5 mt-4" />
      <section className="px-5 pt-4"><label className="block text-xs text-muted-foreground">Departure planning<select aria-label="Departure planning" value={planType} onChange={e => setPlanType(e.target.value as "now" | "depart" | "arrive")} className="mt-1 h-10 w-full rounded-lg border bg-background px-3 text-sm"><option value="now">Leave now</option><option value="depart">Depart at</option><option value="arrive">Arrive by</option></select></label>{planType !== "now" && <input aria-label={planType === "depart" ? "Departure time" : "Arrival time"} type="datetime-local" value={planTime} onChange={e => setPlanTime(e.target.value)} className="mt-2 h-10 w-full min-w-0 rounded-lg border bg-background px-3 text-sm" />}</section>
      {loading && <p className="px-5 pt-3 text-sm text-muted-foreground">Finding routes</p>}
      {error && <p className="px-5 pt-3 text-sm text-destructive">{error}</p>}
      <ul className="pt-2">
        {routes.map((r, i) => (
          <li key={i}>
            <Button variant="ghost" onClick={() => setActiveRoute(i)} aria-pressed={i === activeRoute}
              className={`h-auto min-h-16 justify-start whitespace-normal rounded-none flex w-full items-center gap-3 border-l-4 px-5 py-3 text-left ${i === activeRoute ? "border-primary bg-secondary/60" : "border-transparent hover:bg-secondary/40"}`}>
              <span className="flex-1">
                <span className={`tnum block font-display text-xl ${i === activeRoute ? "text-primary" : ""}`}>{fmtDuration(r.duration)}</span>
                <span className="tnum text-xs text-muted-foreground">{fmtDistance(r.distance, settings.units)}{i > 0 && best ? ` · ${r.duration >= best.duration ? "+" : "-"}${fmtDuration(Math.abs(r.duration - best.duration))}` : " · fastest"}</span>
              </span>
            </Button>
          </li>
        ))}
      </ul>
      {selected && (
        <div className="px-5 pt-3">
          {selected.offline && <p className="mb-3 text-xs text-muted-foreground">Offline roads · estimated time · road-name guidance only; restrictions may be incomplete.</p>}
          {planType !== "now" && planTime && <p className="mb-3 text-sm text-primary">{planType === "arrive" ? `Leave at ${new Date(Date.parse(planTime)-selected.duration*1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} to arrive by ${new Date(planTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : `Estimated arrival ${new Date(Date.parse(planTime)+selected.duration*1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`}<span className="mt-1 block text-xs text-muted-foreground">Estimated · traffic and charging delays not guaranteed.</span></p>}
          {mode === "drive" && settings.vehicleType === "ev" && <ChargerStops route={selected} add={p => { if (stops.length >= 6) { setError("Maximum 6 stops. Remove a stop before adding a charger."); return; } setStops(s => [...s.slice(0,-1), { label:p.name, coord:[p.lon,p.lat] }, s[s.length-1] ?? { label:"",coord:null }]); }} />}
          <div className="flex gap-2">
            <Button onClick={() => { const c = position ? [position.lon,position.lat] as [number,number] : stops[0]?.coord; if (c) map?.easeTo({ center: c, zoom: 17, pitch: 55, duration: 800 }); setNavigating(true); }} className="h-12 flex-1 rounded-xl">
              <Play strokeWidth={1.5} className="h-4 w-4" /> Start trip
            </Button>
            <Button variant="outline" onClick={copySummary} aria-label="Copy route summary" title="Copy route summary" className="h-12 shrink-0 gap-1.5 rounded-xl px-3">
              {summaryCopied ? <Check strokeWidth={1.5} className="h-4 w-4 text-primary" /> : <Copy strokeWidth={1.5} className="h-4 w-4" />}
              {summaryCopied ? "Copied" : "Copy"}
            </Button>
          </div>
          <ol className="mt-5 space-y-3 text-sm">
            {selected.maneuvers.map((m, i) => (
              <li key={i} className="flex gap-3">
                <span className="tnum w-14 shrink-0 text-right text-xs text-muted-foreground">{m.length > 0 ? fmtDistance(m.length, settings.units) : ""}</span>
                <span>{m.instruction}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
