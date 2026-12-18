import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";

/**
 * WCAG text contrast for the LUXA tokens (T43), read straight from the
 * stylesheet so the check can't drift from what ships.
 */
const css = readFileSync(join(__dirname, "..", "index.css"), "utf8");

function tokens(selector: ":root" | ".dark"): Record<string, number[]> {
  const start = css.indexOf(`${selector} {`);
  const body = css.slice(start, css.indexOf("}", start));
  const out: Record<string, number[]> = {};
  for (const m of body.matchAll(/--lx-([\w-]+):\s*(\d+) (\d+) (\d+);/g)) {
    out[m[1]] = [Number(m[2]), Number(m[3]), Number(m[4])];
  }
  return out;
}

function luminance([r, g, b]: number[]): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a: number[], b: number[]): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const TEXT = ["fg", "muted", "accent-ink", "good", "warn", "bad"];
const SURFACES = ["bg", "card"];
/** Pills and buttons: text on its own tinted background. */
const PAIRS: Array<[string, string]> = [
  ["fg", "chip"],
  ["muted", "chip"],
  ["btn-fg", "btn"],
  ["good", "good-bg"],
  ["warn", "warn-bg"],
  ["bad", "bad-bg"],
  ["accent-ink", "accent-soft"],
  ["fg", "stage"],
  ["muted", "stage"],
];

describe.each([
  ["light", ":root"],
  ["dark", ".dark"],
] as const)("%s theme", (_name, selector) => {
  const t = tokens(selector);

  it("defines every token", () => {
    expect(Object.keys(t).length).toBe(22);
  });

  const cases: Array<[string, string]> = [
    ...TEXT.flatMap((fg) => SURFACES.map((bg) => [fg, bg] as [string, string])),
    ...PAIRS,
  ];
  it.each(cases)("%s text on %s reaches 4.5:1", (fg, bg) => {
    expect(contrast(t[fg], t[bg])).toBeGreaterThanOrEqual(4.5);
  });

  it("gives the focus ring 3:1 against the page", () => {
    expect(contrast(t["accent-ink"], t.bg)).toBeGreaterThanOrEqual(3);
  });
});
