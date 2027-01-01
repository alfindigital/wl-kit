import { describe, expect, it } from "vitest";
import { exportAllTXT, importAllTXT, importAllTXTWithLimit, type SavedWatchlist } from "./storage";

const sample: SavedWatchlist[] = [
  {
    id: "a1",
    name: "Banks",
    tickers: ["BBCA", "BBRI"],
    savedAt: 1000,
    pinned: true,
    lastUsedAt: 2000,
  },
  {
    id: "b2",
    name: "Telco",
    tickers: ["TLKM"],
    savedAt: 3000,
  },
];

describe("exportAllTXT", () => {
  it("emits a header and one section per watchlist", () => {
    const txt = exportAllTXT(sample);
    expect(txt).toContain("# WatchlistKit Export");
    expect(txt).toContain("# version: 1");
    expect(txt).toContain("# total: 2");
    expect(txt).toContain("## Banks");
    expect(txt).toContain("# id: a1");
    expect(txt).toContain("# pinned: true");
    expect(txt).toContain("BBCA, BBRI");
    expect(txt).toContain("## Telco");
    expect(txt).toContain("TLKM");
  });

  it("omits the pinned line for unpinned watchlists", () => {
    const txt = exportAllTXT([sample[1]]);
    expect(txt).not.toContain("# pinned:");
  });
});

describe("importAllTXT", () => {
  it("round-trips an exported file back into equivalent watchlists", () => {
    const txt = exportAllTXT(sample);
    const { merged, added, skipped } = importAllTXT([], txt);

    expect(added).toBe(2);
    expect(skipped).toBe(0);
    expect(merged.map((w) => w.id)).toEqual(["a1", "b2"]);
    expect(merged.map((w) => w.name)).toEqual(["Banks", "Telco"]);
    expect(merged[0].tickers).toEqual(["BBCA", "BBRI"]);
    expect(merged[0].pinned).toBe(true);
    expect(merged[1].pinned).toBe(false);
  });

  it("skips watchlists whose id already exists in the current set", () => {
    const txt = exportAllTXT(sample);
    const current: SavedWatchlist[] = [{ id: "a1", name: "Banks", tickers: ["BBCA"], savedAt: 1 }];
    const { added, skipped } = importAllTXT(current, txt);
    expect(added).toBe(1); // only Telco is new
    expect(skipped).toBe(1); // Banks (a1) is a duplicate
  });

  it("skips sections that contain no tickers", () => {
    const txt = ["## Empty", "# id: z9", "## Real", "# id: r1", "BBCA"].join("\n");
    const { merged, added, skipped } = importAllTXT([], txt);
    expect(added).toBe(1);
    expect(skipped).toBe(1);
    expect(merged[0].name).toBe("Real");
  });

  it("parses ticker lines with mixed comma/space separators and uppercases them", () => {
    const txt = ["## Mixed", "# id: m1", "bbca tlkm,bbri"].join("\n");
    const { merged } = importAllTXT([], txt);
    expect(merged[0].tickers).toEqual(["BBCA", "TLKM", "BBRI"]);
  });

  it("accepts legacy JSON exports", () => {
    const json = JSON.stringify({
      version: 1,
      watchlists: [{ id: "j1", name: "FromJson", tickers: ["BBCA"], savedAt: 5 }],
    });
    const { merged, added } = importAllTXT([], json);
    expect(added).toBe(1);
    expect(merged[0].name).toBe("FromJson");
    expect(merged[0].tickers).toEqual(["BBCA"]);
  });

  it("ignores non-string tickers coming from malformed JSON", () => {
    const json = JSON.stringify([
      { id: "k1", name: "Dirty", tickers: ["BBCA", 42, null, "BBRI"], savedAt: 5 },
    ]);
    const { merged } = importAllTXT([], json);
    expect(merged[0].tickers).toEqual(["BBCA", "BBRI"]);
  });
});

describe("importAllTXTWithLimit", () => {
  const lists = (count: number, prefix: string): SavedWatchlist[] =>
    Array.from({ length: count }, (_, i) => ({
      id: `${prefix}-${i}`,
      name: `${prefix} ${i}`,
      tickers: ["BBCA"],
      savedAt: i + 1,
    }));

  it("keeps all 12 existing lists and imports only 8 of 12 new lists", () => {
    const current = lists(12, "existing");
    const incoming = lists(12, "incoming");
    const before = structuredClone(current);
    const result = importAllTXTWithLimit(current, exportAllTXT(incoming));
    expect(result.added).toBe(8);
    expect(result.limitSkipped).toBe(4);
    expect(result.skipped).toBe(0);
    expect(result.merged).toHaveLength(20);
    expect(result.merged.slice(8)).toEqual(current);
    expect(result.merged.slice(0, 8).map((w) => w.id)).toEqual(
      incoming.slice(0, 8).map((w) => w.id),
    );
    expect(current).toEqual(before); // Snapshot remains available for Undo.
  });

  it("imports into an empty device", () => {
    const result = importAllTXTWithLimit([], exportAllTXT(sample));
    expect(result.added).toBe(2);
    expect(result.limitSkipped).toBe(0);
    expect(result.merged.map((w) => w.id)).toEqual(["a1", "b2"]);
  });

  it("keeps every list when already at or beyond the limit", () => {
    for (const count of [20, 22]) {
      const current = lists(count, "existing");
      const result = importAllTXTWithLimit(current, exportAllTXT(sample));
      expect(result.merged).toEqual(current);
      expect(result.added).toBe(0);
      expect(result.limitSkipped).toBe(2);
    }
  });

  it("counts duplicates separately and lets eligible imports fill the free slots", () => {
    const current = lists(19, "existing");
    const result = importAllTXTWithLimit(current, exportAllTXT([current[0], ...sample]));
    expect(result.added).toBe(1);
    expect(result.skipped).toBe(1);
    expect(result.limitSkipped).toBe(1);
    expect(result.merged[0].id).toBe("a1");
    expect(result.merged.slice(1)).toEqual(current);
  });

  it("reports no limit skips when all imports fit exactly", () => {
    const current = lists(18, "existing");
    const result = importAllTXTWithLimit(current, exportAllTXT(sample));
    expect(result.merged).toHaveLength(20);
    expect(result.added).toBe(2);
    expect(result.limitSkipped).toBe(0);
  });
});
