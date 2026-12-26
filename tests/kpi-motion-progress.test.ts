import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  KPI_COUNT_DURATION_MS,
  clampProgressRatio,
  computeProgressState,
  easeOutCubic,
  formatAnimatedNumber,
  inferDecimalPlaces,
  shouldShowKpiSkeleton,
  shouldShowPeriodSkeleton,
} from '../src/lib/kpiMotion.ts';

async function runTests(): Promise<void> {
  // 1. Duration & ease-out curve invariants
  assert.equal(KPI_COUNT_DURATION_MS, 700);
  assert.equal(easeOutCubic(0), 0);
  assert.equal(easeOutCubic(1), 1);
  assert.ok(easeOutCubic(0.5) > 0.5, 'ease-out should progress faster than linear at midpoint');
  assert.equal(easeOutCubic(-1), 0);
  assert.equal(easeOutCubic(2), 1);
  assert.equal(easeOutCubic(Number.NaN), 0);

  // 2. Progress ratio zero-denominator & NaN safety
  assert.equal(clampProgressRatio(0, 0), 0);
  assert.equal(clampProgressRatio(10, 0), 0);
  assert.equal(clampProgressRatio(10, -5), 0);
  assert.equal(clampProgressRatio(-3, 10), 0);
  assert.equal(clampProgressRatio(Number.NaN, 10), 0);
  assert.equal(clampProgressRatio(5, Number.NaN), 0);
  assert.equal(clampProgressRatio(Number.POSITIVE_INFINITY, 10), 0);
  assert.equal(clampProgressRatio(15, 10), 1);
  assert.equal(clampProgressRatio(5, 20), 0.25);

  const zeroState = computeProgressState(0, 0);
  assert.deepEqual(zeroState, {
    ratio: 0,
    percent: 0,
    safeValue: 0,
    safeTotal: 0,
    isZeroDenominator: true,
  });

  const normalState = computeProgressState(12, 48);
  assert.equal(normalState.ratio, 0.25);
  assert.equal(normalState.percent, 25);
  assert.equal(normalState.isZeroDenominator, false);

  const overflowState = computeProgressState(60, 48);
  assert.equal(overflowState.ratio, 1);
  assert.equal(overflowState.percent, 100);

  // 3. Decimal precision inference & formatting (id-ID locale)
  assert.equal(inferDecimalPlaces(42), 0);
  assert.equal(inferDecimalPlaces(12.5), 1);
  assert.equal(inferDecimalPlaces(98.75), 2);
  assert.equal(inferDecimalPlaces(Number.NaN), 0);

  assert.equal(formatAnimatedNumber(1234), '1.234');
  assert.equal(formatAnimatedNumber(-0, { decimals: 0 }), '0');
  assert.equal(formatAnimatedNumber(87.5, { decimals: 1, suffix: '%' }), '87,5%');
  assert.equal(formatAnimatedNumber(92.34, { decimals: 2, suffix: '%' }), '92,34%');
  assert.equal(formatAnimatedNumber(Number.NaN), '—');

  // 4. Skeleton gating: initial load / period change only, never auto-refresh
  assert.equal(shouldShowKpiSkeleton({ loading: true, hasLoadedOnce: false }), true);
  assert.equal(shouldShowKpiSkeleton({ loading: true, hasLoadedOnce: true }), false);
  assert.equal(shouldShowKpiSkeleton({ loading: false, hasLoadedOnce: true }), false);

  assert.equal(
    shouldShowPeriodSkeleton({
      loading: true,
      loadedPeriodKey: null,
      activePeriodKey: '2026-12-25|2026-12-25',
    }),
    true,
  );
  assert.equal(
    shouldShowPeriodSkeleton({
      loading: true,
      loadedPeriodKey: '2026-12-25|2026-12-25',
      activePeriodKey: '2026-12-19|2026-12-25',
    }),
    true,
  );
  assert.equal(
    shouldShowPeriodSkeleton({
      loading: true,
      loadedPeriodKey: '2026-12-25|2026-12-25',
      activePeriodKey: '2026-12-25|2026-12-25',
    }),
    false,
  );

  // 5. Static guarantees across UI components
  const indexCss = await fs.readFile(path.resolve('src/index.css'), 'utf8');
  assert.ok(indexCss.includes('--skeleton-base:'), 'Missing --skeleton-base token');
  assert.ok(indexCss.includes('--skeleton-highlight:'), 'Missing --skeleton-highlight token');
  assert.ok(indexCss.includes('.kpi-progress-fill'), 'Missing .kpi-progress-fill style');
  assert.ok(
    /prefers-reduced-motion:\s*reduce[\s\S]*?\.kpi-progress-fill\s*\{[\s\S]*?transition:\s*none/.test(
      indexCss,
    ),
    'Missing reduced-motion guard for .kpi-progress-fill',
  );

  const progressBarSrc = await fs.readFile(
    path.resolve('src/components/kpi/KpiProgressBar.tsx'),
    'utf8',
  );
  assert.ok(progressBarSrc.includes('role="progressbar"'), 'KpiProgressBar must set role="progressbar"');
  assert.ok(progressBarSrc.includes('aria-valuenow='), 'KpiProgressBar must set aria-valuenow');
  assert.ok(progressBarSrc.includes('aria-valuemax='), 'KpiProgressBar must set aria-valuemax');
  assert.ok(progressBarSrc.includes('aria-label='), 'KpiProgressBar must set aria-label');
  assert.ok(progressBarSrc.includes('var(--nb-dot)'), 'KpiProgressBar must use Badge --nb-dot token');

  assert.ok(
    indexCss.includes('--motion-shimmer: 1600ms;') &&
      indexCss.includes('animation: mora-skeleton-shimmer var(--motion-shimmer)'),
    'Skeleton shimmer must use shared 1600ms --motion-shimmer token',
  );
  assert.ok(
    indexCss.includes('--motion-kpi: 700ms;') &&
      indexCss.includes('transition: transform var(--motion-kpi) var(--ease-standard)'),
    'KPI progress bar must use shared 700ms --motion-kpi token',
  );

  const reportSectionSrc = await fs.readFile(
    path.resolve('src/components/kpi/ReportResultKpiSection.tsx'),
    'utf8',
  );
  assert.equal(
    reportSectionSrc.includes('--nb-glow'),
    false,
    'ReportResultKpiSection must not apply glow shadow',
  );
  assert.equal(
    reportSectionSrc.includes('text-shadow'),
    false,
    'ReportResultKpiSection must not apply text-shadow glow',
  );
  assert.equal(
    reportSectionSrc.includes('backdrop-blur'),
    false,
    'ReportResultKpiSection must not apply backdrop blur',
  );

  const slaAccordionSrc = await fs.readFile(
    path.resolve('src/components/kpi/SlaAnalyticsAccordion.tsx'),
    'utf8',
  );
  assert.ok(
    slaAccordionSrc.includes('total={summary.measurable > 0 ? 100 : 0}'),
    'SLA compliance progress bar must use total=0 when measurable count is 0',
  );

  const dashboardSrc = await fs.readFile(path.resolve('src/pages/DashboardPage.tsx'), 'utf8');
  assert.ok(
    dashboardSrc.includes('const totalReportedProgress: KpiCardProgress') &&
      dashboardSrc.match(/progress:\s*totalReportedProgress/g)?.length === 3,
    'DashboardPage must attach Total WO (dilaporkan/total) progress bar for superadmin, dispatch, and leader',
  );

  const installerBlockMatch = dashboardSrc.match(
    /\/\/ Installer \(hanya animasi angka[\s\S]*?return \[([\s\S]*?)\];/,
  );
  assert.ok(installerBlockMatch, 'Could not locate installer metricItems block');
  assert.equal(
    installerBlockMatch[1].includes('progress:'),
    false,
    'Installer dashboard cards must NOT have progress bars',
  );

  assert.ok(
    dashboardSrc.includes('handleRetryMain') && dashboardSrc.includes('Coba Lagi'),
    'DashboardPage must provide a Coba Lagi retry button on error',
  );

  console.log('kpi-motion-progress.test.ts: PASS');
}

await runTests();
