import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Button } from '../src/components/ui/Button';

const css = fs.readFileSync(path.resolve('src/index.css'), 'utf8');
const buttonSource = fs.readFileSync(path.resolve('src/components/ui/Button.tsx'), 'utf8');

function extractVar(block: string, name: string): string {
  const match = block.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`));
  assert.ok(match, `Missing CSS token ${name}`);
  return match[1].toLowerCase();
}

function parseHex(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

function linearize(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function luminance(hex: string): number {
  const [r, g, b] = parseHex(hex);
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

function contrastRatio(a: string, b: string): number {
  const l1 = luminance(a);
  const l2 = luminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

// 1. Parse light @theme block and dark .dark block tokens directly from src/index.css
const themeStart = css.indexOf('@theme {');
const themeEnd = css.indexOf('\n}', themeStart);
const lightBlock = css.slice(themeStart, themeEnd);

const darkStart = css.indexOf('.dark,\n[data-theme="dark"] {');
const darkEnd = css.indexOf('\n}', darkStart);
const darkBlock = css.slice(darkStart, darkEnd);

const lightTokens = {
  inkMuted: extractVar(lightBlock, '--color-ink-muted'),
  inputBorder: extractVar(lightBlock, '--color-input-border'),
  canvas: extractVar(lightBlock, '--color-canvas'),
  card: extractVar(lightBlock, '--color-card'),
  focusOutline: extractVar(lightBlock, '--color-focus-outline'),
};

const darkTokens = {
  inkMuted: extractVar(darkBlock, '--color-ink-muted'),
  inputBorder: extractVar(darkBlock, '--color-input-border'),
  canvas: extractVar(darkBlock, '--color-canvas'),
  card: extractVar(darkBlock, '--color-card'),
  surface: extractVar(darkBlock, '--color-surface'),
  focusOutline: extractVar(darkBlock, '--color-focus-outline'),
};

// 2. Verify disabled primary CSS rules remove whole-button opacity, gloss overlay, and matching border
const lightDisabledMatch = css.match(/\.mj-btn-glass-primary:disabled\s*\{([^}]+)\}/);
assert.ok(lightDisabledMatch, 'Missing .mj-btn-glass-primary:disabled rule');
const lightDisabledRule = lightDisabledMatch[1];
assert.match(lightDisabledRule, /background:\s*var\(--color-ink-muted\)\s*;/);
assert.match(lightDisabledRule, /border-color:\s*var\(--color-input-border\)\s*;/);
assert.match(lightDisabledRule, /color:\s*#ffffff\s*;/);
assert.match(lightDisabledRule, /opacity:\s*1\s*;/);

assert.match(
  css,
  /\.mj-btn-glass-primary:disabled::before\s*\{[^}]*display:\s*none\s*;/,
  'Disabled primary ::before sheen must be suppressed so top-half contrast stays uniform',
);

const darkDisabledMatch = css.match(
  /\.dark\s+\.mj-btn-glass-primary:disabled,[\s\S]*?\.mj-btn-glass-primary\[data-btn-theme="dark"\]:disabled\s*\{([^}]+)\}/,
);
assert.ok(darkDisabledMatch, 'Missing dark .mj-btn-glass-primary:disabled rule');
const darkDisabledRule = darkDisabledMatch[1];
assert.match(darkDisabledRule, /background:\s*var\(--color-ink-muted\)\s*;/);
assert.match(darkDisabledRule, /border-color:\s*var\(--color-input-border\)\s*;/);
assert.match(darkDisabledRule, /color:\s*#111a33\s*;/);
assert.match(darkDisabledRule, /opacity:\s*1\s*;/);

// Hover and active rules must remain guarded against :disabled
assert.match(css, /\.mj-btn-glass-primary:hover:not\(:disabled\)\s*\{/);
assert.match(css, /\.btn-press:active:not\(:disabled\)\s*\{/);
assert.match(css, /\.glow-btn:active:not\(:disabled\)/);

// 3. Verify Button.tsx primary variant omits disabled:opacity-* and redundant disabled utilities
const primaryVariantMatch = buttonSource.match(/primary:\s*'([^']+)'/);
assert.ok(primaryVariantMatch, 'Missing primary variant class in Button.tsx');
assert.equal(primaryVariantMatch[1].includes('disabled:opacity'), false);
assert.equal(primaryVariantMatch[1], 'mj-btn-glass mj-btn-glass-primary');

// 4. Verify rendered HTML for disabled and loading primary buttons (both glow and standard paths)
const disabledGlowHtml = renderToStaticMarkup(
  React.createElement(Button, { variant: 'primary', disabled: true }, 'Simpan'),
);
assert.equal(disabledGlowHtml.includes('mj-btn-glass-primary'), true);
assert.equal(disabledGlowHtml.includes('disabled=""'), true);
assert.equal(disabledGlowHtml.includes('disabled:cursor-not-allowed'), true);
assert.equal(disabledGlowHtml.includes('disabled:opacity-65'), false);

const disabledStandardHtml = renderToStaticMarkup(
  React.createElement(Button, { variant: 'primary', glow: false, disabled: true }, 'Kirim'),
);
assert.equal(disabledStandardHtml.includes('mj-btn-glass-primary'), true);
assert.equal(disabledStandardHtml.includes('disabled=""'), true);
assert.equal(disabledStandardHtml.includes('disabled:opacity-65'), false);

const loadingHtml = renderToStaticMarkup(
  React.createElement(Button, { variant: 'primary', loading: true }, 'Simpan'),
);
assert.equal(loadingHtml.includes('disabled=""'), true);
assert.equal(loadingHtml.includes('aria-busy="true"'), true);

// 5. Verify WCAG contrast ratios computed from actual parsed CSS tokens
const lightTextRatio = contrastRatio('#ffffff', lightTokens.inkMuted);
const lightBgVsCanvas = contrastRatio(lightTokens.inkMuted, lightTokens.canvas);
const lightBgVsCard = contrastRatio(lightTokens.inkMuted, lightTokens.card);
const lightBorderVsCanvas = contrastRatio(lightTokens.inputBorder, lightTokens.canvas);
const lightBorderVsCard = contrastRatio(lightTokens.inputBorder, lightTokens.card);

const darkTextRatio = contrastRatio('#111a33', darkTokens.inkMuted);
const darkBgVsCanvas = contrastRatio(darkTokens.inkMuted, darkTokens.canvas);
const darkBgVsCard = contrastRatio(darkTokens.inkMuted, darkTokens.card);
const darkBgVsSurface = contrastRatio(darkTokens.inkMuted, darkTokens.surface);
const darkBorderVsCanvas = contrastRatio(darkTokens.inputBorder, darkTokens.canvas);
const darkBorderVsCard = contrastRatio(darkTokens.inputBorder, darkTokens.card);
const darkBorderVsSurface = contrastRatio(darkTokens.inputBorder, darkTokens.surface);

assert.ok(lightTextRatio >= 4.5, `Light disabled text contrast too low: ${lightTextRatio.toFixed(2)}:1`);
assert.ok(lightBgVsCanvas >= 3 && lightBgVsCard >= 3, 'Light disabled fill vs surface < 3:1');
assert.ok(lightBorderVsCanvas >= 3 && lightBorderVsCard >= 3, 'Light disabled border vs surface < 3:1');

assert.ok(darkTextRatio >= 4.5, `Dark disabled text contrast too low: ${darkTextRatio.toFixed(2)}:1`);
assert.ok(
  darkBgVsCanvas >= 3 && darkBgVsCard >= 3 && darkBgVsSurface >= 3,
  'Dark disabled fill vs surface < 3:1',
);
assert.ok(
  darkBorderVsCanvas >= 3 && darkBorderVsCard >= 3 && darkBorderVsSurface >= 3,
  'Dark disabled border vs surface < 3:1',
);

// Regression sanity check: previously passed focus outline & input border remain >= 3:1
assert.ok(contrastRatio(lightTokens.focusOutline, lightTokens.canvas) >= 3);
assert.ok(contrastRatio(lightTokens.focusOutline, lightTokens.card) >= 3);
assert.ok(contrastRatio(darkTokens.focusOutline, darkTokens.canvas) >= 3);
assert.ok(contrastRatio(darkTokens.focusOutline, darkTokens.card) >= 3);
assert.ok(contrastRatio(darkTokens.focusOutline, darkTokens.surface) >= 3);
assert.ok(lightBorderVsCard >= 3 && darkBorderVsCard >= 3);

console.log('disabled-button-contrast OK', {
  lightText: `${lightTextRatio.toFixed(2)}:1`,
  lightBgVsCanvas: `${lightBgVsCanvas.toFixed(2)}:1`,
  lightBgVsCard: `${lightBgVsCard.toFixed(2)}:1`,
  lightBorderVsCanvas: `${lightBorderVsCanvas.toFixed(2)}:1`,
  lightBorderVsCard: `${lightBorderVsCard.toFixed(2)}:1`,
  darkText: `${darkTextRatio.toFixed(2)}:1`,
  darkBgVsCanvas: `${darkBgVsCanvas.toFixed(2)}:1`,
  darkBgVsCard: `${darkBgVsCard.toFixed(2)}:1`,
  darkBgVsSurface: `${darkBgVsSurface.toFixed(2)}:1`,
  darkBorderVsCanvas: `${darkBorderVsCanvas.toFixed(2)}:1`,
  darkBorderVsCard: `${darkBorderVsCard.toFixed(2)}:1`,
  darkBorderVsSurface: `${darkBorderVsSurface.toFixed(2)}:1`,
});
