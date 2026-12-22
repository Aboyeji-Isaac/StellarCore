import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { exposeReactForClassicJsx } from "../../support/dashboardContracts";
import DirectoryExportPage from "@/app/exports/directory/page";

exposeReactForClassicJsx();

// WCAG 2.5.3 Label in Name: each control is named by the words shown on it.

function buttonBlock(source: string, marker: string): string {
  const at = source.indexOf(marker);
  assert.notEqual(at, -1, `missing ${marker}`);
  const start = source.lastIndexOf("<button", at);
  const end = source.indexOf("</button>", at);
  return source.slice(start, end);
}

test("directory export buttons are named by their visible text", () => {
  const markup = renderToStaticMarkup(<DirectoryExportPage />);
  for (const label of ["Export Anchors CSV", "Export Corridors CSV"]) {
    const match = markup.match(new RegExp(`<button[^>]*>${label}</button>`));
    assert.ok(match, `${label} button renders`);
    assert.doesNotMatch(match[0], /aria-label=/);
  }
});

test("directory export buttons keep their visible name while loading", () => {
  const source = readFileSync("app/exports/directory/page.tsx", "utf8");
  for (const [marker, loading] of [
    ['"Export Anchors CSV"', '"Exporting Anchors..."'],
    ['"Export Corridors CSV"', '"Exporting Corridors..."'],
  ]) {
    const block = buttonBlock(source, marker);
    assert.doesNotMatch(block, /aria-label=/);
    assert.ok(block.includes(loading), `${loading} is the visible loading text`);
  }
});

test("the contracts copy button is named by its visible text before and after copying", () => {
  const source = readFileSync("app/developers/contracts/page.tsx", "utf8");
  const block = buttonBlock(source, '"Copy JSON"');
  assert.doesNotMatch(block, /aria-label=/);
  assert.match(block, /\{copied \? "Copied!" : "Copy JSON"\}/);
});

test("the home page scroll link is named by its visible text", () => {
  const source = readFileSync("components/landing/LandingPage.tsx", "utf8");
  const match = source.match(/<a className="scroll-cue[^>]*>/);
  assert.ok(match);
  assert.doesNotMatch(match[0], /aria-label=/);
  assert.match(source, /href="#evidence-model">\s*<span>Inspect the model<\/span>/);
});
