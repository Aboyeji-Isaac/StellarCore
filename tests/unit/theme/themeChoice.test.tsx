import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { renderToStaticMarkup } from "react-dom/server";
import { exposeReactForClassicJsx } from "../../support/dashboardContracts";
import { ThemeChoice } from "@/components/ui/ThemeChoice";
import {
  applyThemeChoice,
  EARLY_THEME_SCRIPT,
  parseThemeChoice,
  readStoredTheme,
  saveThemeChoice,
  THEME_STORAGE_KEY,
} from "@/lib/theme/themeChoice";

exposeReactForClassicJsx();

function fakeRoot() {
  const attrs = new Map<string, string>();
  return {
    attrs,
    setAttribute: (name: string, value: string) => { attrs.set(name, value); },
    removeAttribute: (name: string) => { attrs.delete(name); },
  };
}
function memoryStorage(initial?: string) {
  const data = new Map<string, string>(initial ? [[THEME_STORAGE_KEY, initial]] : []);
  return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } };
}
const blockedStorage = {
  getItem: () => { throw new Error("blocked"); },
  setItem: () => { throw new Error("blocked"); },
};

test("Device is the default and follows the system setting", () => {
  assert.equal(readStoredTheme(memoryStorage()), "device");
  assert.equal(readStoredTheme(undefined), "device");
  assert.equal(parseThemeChoice("purple"), "device");
  const root = fakeRoot();
  root.setAttribute("data-theme", "light");
  applyThemeChoice(root, "device");
  assert.equal(root.attrs.has("data-theme"), false);
  const css = readFileSync("app/globals.css", "utf8");
  assert.match(css, /@media \(prefers-color-scheme: light\) \{\n  :root:not\(\[data-theme="dark"\]\):not\(\[data-theme="light"\]\) \{/);
});

test("each manual choice is applied and remembered", () => {
  for (const choice of ["light", "dark"] as const) {
    const root = fakeRoot();
    const storage = memoryStorage();
    applyThemeChoice(root, choice);
    assert.equal(root.attrs.get("data-theme"), choice);
    assert.equal(saveThemeChoice(storage, choice), true);
    assert.equal(readStoredTheme(storage), choice);
  }
});

test("blocked storage falls back to Device and never throws", () => {
  assert.equal(readStoredTheme(blockedStorage), "device");
  assert.equal(saveThemeChoice(blockedStorage, "light"), false);
  assert.equal(saveThemeChoice(undefined, "light"), false);
});

function runEarlyScript(storage: unknown) {
  const root = fakeRoot();
  root.setAttribute("data-theme", "stale");
  const context = { document: { documentElement: root }, localStorage: storage };
  vm.runInNewContext(EARLY_THEME_SCRIPT, context);
  return root.attrs.get("data-theme") ?? null;
}

test("the early script applies a remembered choice before paint", () => {
  assert.equal(runEarlyScript(memoryStorage("light")), "light");
  assert.equal(runEarlyScript(memoryStorage("dark")), "dark");
  assert.equal(runEarlyScript(memoryStorage("device")), null);
  assert.equal(runEarlyScript(memoryStorage("bogus")), null);
  assert.equal(runEarlyScript(memoryStorage()), null);
  assert.equal(runEarlyScript(blockedStorage), null);
});

test("the early script uses the request nonce and the layout allows the attribute change", () => {
  const layout = readFileSync("app/layout.tsx", "utf8");
  assert.match(layout, /<script\s+nonce=\{nonce\}\s+dangerouslySetInnerHTML=\{\{\s+__html: EARLY_THEME_SCRIPT,/);
  assert.match(layout, /<html lang="en" suppressHydrationWarning>/);
});

test("the header choice renders Device, Light and Dark with a label", () => {
  const markup = renderToStaticMarkup(<ThemeChoice />);
  assert.match(markup, /<span class="sr-only">Color mode<\/span>/);
  assert.match(markup, /<select id="theme-choice">/);
  for (const label of ["Device", "Light", "Dark"]) assert.match(markup, new RegExp(`>${label}</option>`));
  assert.match(readFileSync("components/ui/ProductHeader.tsx", "utf8"), /<ThemeChoice \/>/);
});

test("dark mode keeps its original values; light colors pass WCAG AA", () => {
  const css = readFileSync("app/globals.css", "utf8");
  const root = css.slice(css.indexOf(":root {"), css.indexOf("}", css.indexOf(":root {")));
  for (const [name, value] of [["--black", "#080808"], ["--white", "#f3f3ec"], ["--accent", "#41f5c5"], ["--danger", "#ee8f81"], ["--warn", "#f3b864"], ["--caution", "#f59e0b"]]) {
    assert.ok(root.includes(`${name}: ${value};`), `${name} unchanged in dark mode`);
  }
  const light = css.slice(css.indexOf('[data-theme="light"] {'));
  const value = (name: string) => light.match(new RegExp(`${name}: (#[0-9a-f]{6});`))?.[1] ?? "";
  const lum = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  for (const name of ["--white", "--muted", "--accent", "--danger", "--warn", "--caution"]) {
    for (const bg of [value("--black"), value("--surface")]) {
      assert.ok(ratio(value(name), bg) >= 4.5, `${name} on ${bg} is ${ratio(value(name), bg).toFixed(2)}:1`);
    }
  }
  assert.ok(ratio(value("--accent-ink"), value("--accent")) >= 4.5, "text on the accent color");
});
