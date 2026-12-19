import { describe, expect, it } from "vitest";
import { tripsToCsv, type TripSummary } from "../lib/trips";

const trip: TripSummary = {
  id: "trip-1",
  started_at: "2026-12-19T08:00:00.000Z",
  ended_at: "2026-12-19T08:30:00.000Z",
  distance_m: 4321,
  duration_s: 1800,
  completed: true,
};

describe("Trip CSV export", () => {
  it("writes a header and one row per trip", () => {
    const csv = tripsToCsv([trip]);

    expect(csv.split("\r\n")).toHaveLength(2);
    expect(csv).toContain("Started,Ended,Distance (m),Duration (s),Status");
    expect(csv).toContain("2026-12-19T08:00:00.000Z,2026-12-19T08:30:00.000Z,4321,1800,Arrived");
  });

  it("escapes commas and quotes", () => {
    const csv = tripsToCsv([{ ...trip, started_at: '2026-12-19, "morning"' }]);

    expect(csv).toContain('"2026-12-19, ""morning"""');
  });
});