import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { drawAttendanceWatermarkLines } from '../src/lib/attendanceWatermark.ts';

function parseHex(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

function luminance(hex: string): number {
  const [r, g, b] = parseHex(hex).map((ch) => {
    const c = ch / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(a: string, b: string): number {
  const l1 = luminance(a);
  const l2 = luminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function blendHex(fg: string, bg: string, alpha: number): string {
  const f = parseHex(fg);
  const b = parseHex(bg);
  return (
    '#' +
    [0, 1, 2]
      .map((i) => Math.round(f[i] * alpha + b[i] * (1 - alpha)).toString(16).padStart(2, '0'))
      .join('')
  );
}

function extractVar(block: string, name: string): string {
  const match = block.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`));
  assert.ok(match, `Missing CSS token ${name}`);
  return match[1].toLowerCase();
}

// 1. C01/C02: Watermark renderers must NOT use theme-following CSS tokens
const attendanceSrc = fs.readFileSync(path.resolve('src/lib/attendanceWatermark.ts'), 'utf8');
const attendanceDrawStart = attendanceSrc.indexOf('export function drawAttendanceWatermarkLines');
const attendanceDrawEnd = attendanceSrc.indexOf('\nexport const ATTENDANCE_CAPTURE_MAX_DIM', attendanceDrawStart);
assert.ok(attendanceDrawStart > -1 && attendanceDrawEnd > attendanceDrawStart);
const attendanceDrawBody = attendanceSrc.slice(attendanceDrawStart, attendanceDrawEnd);

const modalSrc = fs.readFileSync(path.resolve('src/components/installer/WatermarkCameraModal.tsx'), 'utf8');
const modalDrawStart = modalSrc.indexOf('function drawWatermarkLines(');
const modalDrawEnd = modalSrc.indexOf('\nexport function WatermarkCameraModal(', modalDrawStart);
assert.ok(modalDrawStart > -1 && modalDrawEnd > modalDrawStart);
const modalDrawBody = modalSrc.slice(modalDrawStart, modalDrawEnd);

for (const [label, body] of [
  ['attendanceWatermark.drawAttendanceWatermarkLines', attendanceDrawBody],
  ['WatermarkCameraModal.drawWatermarkLines', modalDrawBody],
] as const) {
  assert.equal(/getComputedStyle/.test(body), false, `${label} must not read theme via getComputedStyle`);
  assert.equal(/--color-/.test(body), false, `${label} must not use theme-following --color-* token`);
  assert.equal(/#FFFFFF/i.test(body), true, `${label} must use fixed #FFFFFF for primary text`);
  assert.equal(/#E8EEF9/i.test(body), true, `${label} must use fixed #E8EEF9 for secondary text`);
}

// Runtime check: drawAttendanceWatermarkLines paints midnight band + #FFFFFF + #E8EEF9 without document/getComputedStyle
const fillStyles: Array<{ op: 'rect' | 'text'; fillStyle: string; text?: string }> = [];
const mockCtx = {
  font: '',
  fillStyle: '',
  globalAlpha: 1,
  textBaseline: 'alphabetic',
  textAlign: 'left',
  save() {},
  restore() {},
  measureText(text: string) {
    return { width: text.length * 8 };
  },
  fillRect() {
    fillStyles.push({ op: 'rect', fillStyle: String(this.fillStyle) });
  },
  fillText(text: string) {
    fillStyles.push({ op: 'text', fillStyle: String(this.fillStyle), text });
  },
} as unknown as CanvasRenderingContext2D;

drawAttendanceWatermarkLines(mockCtx, 1000, 800, ['ABSEN: MASUK · Budi', 'Waktu: 10:00 WIB', 'Lokasi: Jakarta']);
assert.equal(fillStyles.find((e) => e.op === 'rect')?.fillStyle.toLowerCase(), '#0b1446');
assert.equal(fillStyles.filter((e) => e.op === 'text')[0]?.fillStyle.toLowerCase(), '#ffffff');
assert.equal(fillStyles.filter((e) => e.op === 'text')[1]?.fillStyle.toLowerCase(), '#e8eef9');
assert.equal(fillStyles.filter((e) => e.op === 'text')[2]?.fillStyle.toLowerCase(), '#e8eef9');

// 2. C06: Map marker labels must use fixed #FFFFFF instead of var(--color-card)
const evidenceMapSrc = fs.readFileSync(path.resolve('src/components/EvidenceLeafletMap.tsx'), 'utf8');
const basecampPickerSrc = fs.readFileSync(path.resolve('src/components/BasecampMapPicker.tsx'), 'utf8');
assert.equal(evidenceMapSrc.includes('color:#FFFFFF'), true);
assert.equal(evidenceMapSrc.includes('color:var(--color-card)'), false);
assert.equal(basecampPickerSrc.includes('color:#FFFFFF'), true);
assert.equal(basecampPickerSrc.includes('color:var(--color-card)'), false);

// 3. C03 & C08: Contrast checks from src/index.css
const css = fs.readFileSync(path.resolve('src/index.css'), 'utf8');
const themeStart = css.indexOf('@theme {');
const themeBlock = css.slice(themeStart, css.indexOf('\n}', themeStart));
const lightRootStart = css.indexOf(':root {');
const lightRootBlock = css.slice(lightRootStart, css.indexOf('\n}', lightRootStart));
const darkStart = css.indexOf('.dark,\n[data-theme="dark"] {');
const darkBlock = css.slice(darkStart, css.indexOf('\n}', darkStart));

const lightCanvas = extractVar(themeBlock, '--color-canvas');
const lightCard = extractVar(themeBlock, '--color-card');
const lightNeutral = extractVar(themeBlock, '--color-status-neutral');
const lightNeutralBg = extractVar(themeBlock, '--color-status-neutral-bg');
const lightWarningFg = extractVar(lightRootBlock, '--neon-warning-fg');
const lightRevisionFg = extractVar(lightRootBlock, '--neon-revision-fg');

assert.ok(contrastRatio(lightNeutral, lightCard) >= 4.5);
assert.ok(contrastRatio(lightNeutral, lightCanvas) >= 4.5);
assert.ok(contrastRatio(lightNeutral, lightNeutralBg) >= 4.5);
assert.ok(contrastRatio(lightWarningFg, blendHex('#d97706', lightCanvas, 0.09)) >= 4.5);
assert.ok(contrastRatio(lightRevisionFg, blendHex('#ea580c', lightCanvas, 0.08)) >= 4.5);

// Dark mode status aliases exist in .dark block and map text-status-* to --neon-*-fg
for (const key of ['done', 'pending', 'cancel', 'info', 'neutral']) {
  assert.match(darkBlock, new RegExp(`--color-status-${key}-bg:\\s*var\\(--neon-`), `Missing dark --color-status-${key}-bg`);
  assert.match(css, new RegExp(`\\.dark\\s+\\.text-status-${key}\\b`), `Missing .dark .text-status-${key} override`);
}

// Worst-case watermark contrast over pure white photo
const wmOverWhite = blendHex('#0b1446', '#ffffff', 0.82);
assert.ok(contrastRatio('#ffffff', wmOverWhite) >= 4.5);
assert.ok(contrastRatio('#e8eef9', wmOverWhite) >= 4.5);

console.log('stage1-color-contrast.test.ts: PASS');
