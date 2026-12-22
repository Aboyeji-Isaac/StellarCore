import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  HISTORY_CSV_HEADER,
  downloadCsvFile,
  historyCsvFilename,
  historyToCsv,
} from "@/lib/rates/historyCsv";
import type { PublicRateHistoryResponse } from "@/types/api/rateHistory";

const corridor = {
  slug: "usdc-us-brl-br",
  sourceAsset: "USDC",
  sourceCountry: "US",
  destinationAsset: "BRL",
  destinationCountry: "BR",
};

function observation(name: string, rate: string, capturedAt = "2026-12-20T10:00:05.000Z") {
  return {
    anchor: { slug: name.toLowerCase().replace(/[^a-z]+/g, "-"), name },
    rate,
    sourceAmount: "100.0000000",
    destinationAmount: "531.2500000",
    fee: "0.5000000",
    capturedAt,
  };
}

function history(overrides: Partial<PublicRateHistoryResponse> = {}): PublicRateHistoryResponse {
  return {
    corridor,
    evaluatedAt: "2026-12-21T00:00:00.000Z",
    windowDays: 7,
    points: [
      {
        timestamp: "2026-12-20T10:00:00.000Z",
        medianRate: "0.1882353",
        state: "healthy",
        sourceCount: 2,
        freshSourceCount: 2,
        observations: [observation("Anchor One", "0.1882353"), observation("Anchor Two", "0.18823529411")],
      },
    ],
    ...overrides,
  };
}

function parse(csv: string): string[] {
  return csv.split("\n");
}

test("the header is the first row and every row has the same columns", () => {
  const lines = parse(historyToCsv("usdc-us-brl-br", history()));
  assert.equal(lines[0], HISTORY_CSV_HEADER.join(","));
  assert.equal(lines.length, 3);
  for (const line of lines) {
    assert.equal(line.split(",").length, HISTORY_CSV_HEADER.length);
  }
});

test("several anchors in one snapshot produce one row each with exact stored digits", () => {
  const [, first, second] = parse(historyToCsv("usdc-us-brl-br", history()));
  assert.equal(
    first,
    "usdc-us-brl-br,2026-12-20T10:00:00.000Z,Anchor One,0.1882353,USDC per 1 BRL,100.0000000,531.2500000,0.5000000,2026-12-20T10:00:05.000Z,0.1882353,2,2,7,2026-12-21T00:00:00.000Z,no",
  );
  assert.match(second, /,Anchor Two,0\.18823529411,USDC per 1 BRL,/);
});

test("a missing median is left empty, not zero", () => {
  const response = history({
    points: [{ ...history().points[0], medianRate: null, state: "insufficient_fresh_sources" }],
  });
  const [, row] = parse(historyToCsv("usdc-us-brl-br", response));
  const cells = row.split(",");
  assert.equal(cells[HISTORY_CSV_HEADER.indexOf("Snapshot Median")], "");
});

test("no observations writes only the header row", () => {
  assert.equal(historyToCsv("usdc-us-brl-br", history({ points: [] })), HISTORY_CSV_HEADER.join(","));
  const emptyPoint = history({ points: [{ ...history().points[0], observations: [] }] });
  assert.equal(historyToCsv("usdc-us-brl-br", emptyPoint), HISTORY_CSV_HEADER.join(","));
});

test("commas, quotes and formula-like text are escaped", () => {
  const response = history({
    points: [{
      ...history().points[0],
      observations: [observation('Anchor, "Quoted"', "0.1"), observation("=HYPERLINK(\"x\")", "0.2")],
    }],
  });
  const [, quoted, formula] = parse(historyToCsv("usdc-us-brl-br", response));
  assert.match(quoted, /,"Anchor, ""Quoted""",/);
  assert.match(formula, /,"'=HYPERLINK\(""x""\)",/);
});

test("a saved older copy is marked in the file and in the file name", () => {
  const degraded = history({
    degraded: {
      state: "stale",
      generatedAt: "2026-12-19T00:00:00.000Z",
      expiresAt: "2026-12-22T00:00:00.000Z",
      sourceTimes: [],
      snapshotAgeMs: 1000,
    },
  });
  const lines = parse(historyToCsv("usdc-us-brl-br", degraded));
  assert.equal(lines[0], HISTORY_CSV_HEADER.join(","));
  assert.ok(lines.slice(1).every((line) => line.endsWith(",yes")));
  assert.equal(historyCsvFilename("usdc-us-brl-br", 7, true), "usdc-us-brl-br-7-day-history-saved-copy.csv");
  assert.equal(historyCsvFilename("usdc-us-brl-br", 30, false), "usdc-us-brl-br-30-day-history.csv");
});

test("downloadCsvFile clicks a download link and cleans up", () => {
  const events: string[] = [];
  const link = {
    href: "",
    attributes: new Map<string, string>(),
    setAttribute(name: string, value: string) { this.attributes.set(name, value); },
    click() { events.push("click"); },
  };
  const doc = {
    createElement: () => link,
    body: {
      appendChild: () => { events.push("append"); },
      removeChild: () => { events.push("remove"); },
    },
  };
  const urlApi = {
    createObjectURL: () => "blob:test",
    revokeObjectURL: (url: string) => { events.push(`revoke ${url}`); },
  };
  downloadCsvFile("file.csv", "a,b", doc as never, urlApi as never);
  assert.equal(link.href, "blob:test");
  assert.equal(link.attributes.get("download"), "file.csv");
  assert.deepEqual(events, ["append", "click", "remove", "revoke blob:test"]);
});

test("the corridor Export CSV button downloads the displayed history and announces the result", () => {
  const source = readFileSync("components/corridors/CorridorRateHistoryChart.tsx", "utf8");
  assert.match(source, /if \(loading \|\| !history\.points\.length\) return;/);
  assert.match(source, /historyToCsv\(corridorSlug, history\)/);
  assert.match(source, /historyCsvFilename\(\s*corridorSlug,\s*displayedDays,/);
  assert.match(source, /downloadCsvFile\(filename, csv\)/);
  assert.match(source, /setExportStatus\(`Downloaded \$\{filename\}`\)/);
  assert.match(source, /setExportStatus\("The CSV export failed\. Please try again\."\)/);
  assert.match(source, /aria-live="polite" role="status"[^>]*>\s*\{exportStatus\}/);
  assert.match(source, />\s*Export CSV\s*<\/button>/);
});
