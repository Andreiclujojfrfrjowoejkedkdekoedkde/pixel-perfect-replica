import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { X, RotateCcw } from "lucide-react";
import { useSettings, env, defaultSettings, type Settings } from "@/lib/settings";
import { library } from "@/lib/library";
import { Button } from "@/components/ui/button";
import { storage } from "@/lib/platform";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { clearTrips } from "@/lib/trips";
import { BackButton } from "@/components/shell/BackButton";

export const Route = createFileRoute("/_map/settings")({
  validateSearch: (search: Record<string, unknown>): { from?: "home" | "map" } => ({ from: search["from"] === "home" ? "home" : "map" }),
  head: () => ({
    meta: [
      { title: "Settings — Meridian" },
      { name: "description", content: "Units, theme, map, navigation and privacy preferences for Meridian." },
      { property: "og:title", content: "Meridian settings" },
      { property: "og:description", content: "Tune Meridian to the way you travel." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SettingsPage,
});

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="menu-section px-5 pt-6 landscape:pt-3">
      <h2 className="smallcaps text-xs text-muted-foreground">{title}</h2>
      <div className="hairline mt-2" />
      <div className="divide-y">{children}</div>
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return <div className="flex min-h-12 items-center justify-between gap-4 py-2 text-sm landscape:min-h-10 landscape:py-1"><span>{label}</span><span className="shrink-0">{children}</span></div>;
}

function SettingsPage() {
  const { settings: s, update } = useSettings();
  const navigate = useNavigate();
  const { from } = Route.useSearch();
  const toggle = (k: keyof Settings) => (
    <Switch aria-label={String(k)} checked={s[k] as boolean} onCheckedChange={checked => update({ [k]: checked })} />
  );
  const select = <K extends keyof Settings>(k: K, opts: [Settings[K], string][]) => (
    <Select value={String(s[k])} onValueChange={value => { const option = opts.find(([v]) => String(v) === value); if (option) update({ [k]: option[0] } as Partial<Settings>); }}><SelectTrigger aria-label={String(k)} className="glass min-w-32"><SelectValue /></SelectTrigger><SelectContent>{opts.map(([v, label]) => <SelectItem key={String(v)} value={String(v)}>{label}</SelectItem>)}</SelectContent></Select>
  );
  const restoreDefaults = () => {
    if (!window.confirm("Restore all preferences to their defaults? Saved places, searches and trip summaries are kept.")) return;
    update({ ...defaultSettings });
  };

  return (
    <div className="pb-10">
      <header className="flex items-center justify-between px-5 pt-5">
        <div className="flex items-center gap-2"><BackButton fallback={from === "home" ? "/" : "/map"} /><h1 className="font-display text-2xl">Settings</h1></div>
        <Button variant="ghost" size="icon" onClick={() => navigate({ to: from === "home" ? "/" : "/map" })} aria-label="Close settings" className="text-muted-foreground hover:text-foreground"><X strokeWidth={1.5} /></Button>
      </header>
      <Section title="General">
        <Row label="Units">{select("units", [["metric", "Kilometres"], ["imperial", "Miles"]])}</Row>
        <Row label="Theme">{select("theme", [["auto", "Automatic"], ["light", "Light"], ["dark", "Dark"]])}</Row>
        <Row label="Time format">{select("timeFormat", [["24h", "24-hour"], ["12h", "12-hour"]])}</Row>
        <Row label="Left-handed controls">{toggle("leftHanded")}</Row>
        <div className="flex min-h-12 items-center justify-between gap-4 py-2 text-sm landscape:min-h-10 landscape:py-1">
          <span>Restore defaults</span>
          <Button variant="outline" size="sm" onClick={restoreDefaults} className="gap-1.5"><RotateCcw strokeWidth={1.5} className="h-3.5 w-3.5" /> Restore</Button>
        </div>
      </Section>
      <Section title="Map">
        <Row label="Default mode">{select("defaultMode", [["standard", "Standard"], ["3d", "3D"], ["earth", "Earth"], ["street", "Street view"]])}</Row>
        <Row label="3D buildings">{toggle("buildings3d")}</Row>
        <Row label="Label size">
          <Slider min={0.8} max={1.4} step={0.1} value={[s.labelScale]} onValueChange={value => { if (value[0] !== undefined) update({ labelScale: value[0] }); }} className="w-32" aria-label="Label size" />
        </Row>
        <Row label="Labels on satellite">{toggle("earthLabels")}</Row>
        <Row label="Scale bar">{toggle("showScaleBar")}</Row>
      </Section>
      <Section title="Navigation">
        <Row label="Voice guidance">{toggle("voice")}</Row>
        <Row label="Voice volume">
          <Slider min={0} max={1} step={0.1} value={[s.volume]} onValueChange={value => { if (value[0] !== undefined) update({ volume: value[0] }); }} className="w-32" aria-label="Voice volume" />
        </Row>
        <Row label="Speed tolerance">{select("speedTolerance", [[0, "0 km/h"], [5, "5 km/h"], [10, "10 km/h"]])}</Row>
        <Row label="Avoid tolls">{toggle("avoidTolls")}</Row>
        <Row label="Avoid highways">{toggle("avoidHighways")}</Row>
        <Row label="Avoid ferries">{toggle("avoidFerries")}</Row>
        <Row label="Avoid unpaved roads">{toggle("avoidUnpaved")}</Row>
        <Row label="Keep screen on">{toggle("keepScreenOn")}</Row>
      </Section>
      <Section title="Privacy">
        <Row label="Keep search history">{toggle("locationHistory")}</Row>
        <div className="flex min-h-12 items-center justify-between py-2 text-sm">
          Recent searches
          <Button variant="ghost" onClick={() => library.clearRecent()} className="text-primary">Clear history</Button>
        </div>
        <Row label="Save trip summaries">{toggle("tripHistory")}</Row>
        <div className="flex flex-wrap gap-2 py-3"><Button asChild variant="outline"><Link to="/history">Trips & stats</Link></Button><Button asChild variant="outline"><Link to="/auth">Account & privacy</Link></Button></div>
        <Button variant="destructive" className="my-3" onClick={() => { if (!window.confirm("Delete saved places, searches, shortcuts, local trip summaries and preferences on this device? Cloud travel data can be deleted in Account & privacy.")) return; library.clearAll(); clearTrips(); storage.clearPersonal(); update({ locationHistory: false, tripHistory: false, syncTrips: false }); }}>Delete my device data</Button>
        <p className="py-3 text-xs text-muted-foreground">Trip summaries expire after 30 days. Routes and GPS traces are never saved. Cloud travel data can be deleted in Account & privacy.</p>
      </Section>
      <Section title="Vehicle">
        <Row label="Profile">{select("vehicleType", [["car", "Car"], ["ev", "Electric car"], ["van", "Van"], ["truck", "Truck"]])}</Row>
        {s.vehicleType === "ev" && <Row label="Full-charge range (km)"><input aria-label="EV range in kilometres" type="number" min={50} max={1000} value={s.evRangeKm} onChange={e => update({ evRangeKm: Math.max(50,Math.min(1000,Number(e.target.value)||50)) })} className="w-20 rounded-md border bg-card/40 backdrop-blur-md p-2" /></Row>}
        {["van","truck"].includes(s.vehicleType) && <><Row label="Height (metres)"><input aria-label="Vehicle height in metres" type="number" min={1} max={6} step={0.1} value={s.vehicleHeight} onChange={e => update({ vehicleHeight: Math.max(1,Math.min(6,Number(e.target.value)||1)) })} className="w-20 rounded-md border bg-card/40 backdrop-blur-md p-2" /></Row><Row label="Weight (tonnes)"><input aria-label="Vehicle weight in tonnes" type="number" min={0.5} max={80} step={0.5} value={s.vehicleWeight} onChange={e => update({ vehicleWeight: Math.max(0.5,Math.min(80,Number(e.target.value)||0.5)) })} className="w-20 rounded-md border bg-card/40 backdrop-blur-md p-2" /></Row><p className="py-3 text-xs text-muted-foreground">Clearance-aware routes require a connection and mapped restrictions. Always obey road signs.</p></>}
      </Section>
      <Section title="Services">
        <Row label="Live traffic overlay">{toggle("liveTraffic")}</Row>
        <Row label="Traffic line size">
          <div className="flex items-center gap-3"><Slider min={0.5} max={2} step={0.1} value={[s.trafficThickness]} onValueChange={value => { if (value[0] !== undefined) update({ trafficThickness: value[0] }); }} className="w-24" aria-label="Traffic line size" /><output className="tnum w-9 text-right text-xs text-muted-foreground">{s.trafficThickness.toFixed(1)}×</output></div>
        </Row>
        <p className="py-3 text-xs text-muted-foreground">Live traffic uses TomTom coverage and an account key. Route times remain estimates unless the routing provider supplies traffic.</p>
        <p className="py-3 text-sm text-muted-foreground">
          {env.mapillary ? "Street imagery is connected." : "Street imagery is off. Add a Mapillary token to turn it on."}
        </p>
        <p className="py-3 text-sm text-muted-foreground">
          {env.maptiler ? "Using MapTiler tiles." : "Using OpenFreeMap tiles."}
        </p>
      </Section>
      <Section title="About">
        <div className="space-y-1 py-3 text-xs leading-relaxed text-muted-foreground">
          <p>Meridian 0.1</p>
          <p>Map data © OpenStreetMap contributors. Tiles by {env.maptiler ? "MapTiler" : "OpenFreeMap"}. Search by Photon (komoot). Routing by Valhalla, FOSSGIS. Imagery © Esri. Terrain: Mapzen, AWS Open Data. Street imagery © Mapillary.</p>
        </div>
      </Section>
    </div>
  );
}
