/**
 * TGP Charts — render-output contract tests.
 *
 * Asserts on the resolved props of the rendered SVG primitives (fill, stroke,
 * `d`, dimensions) — not on the source text of the chart files. Theme tokens
 * may be refactored freely as long as the rendered output preserves the
 * contract.
 *
 * The remaining source-grep tests target the `index.ts` export surface and
 * the structural shape of `TgpSparkline`, where the contract under test
 * (no axes / no tooltips / public exports) has no equivalent runtime
 * assertion.
 */

import * as fs from 'fs';
import * as path from 'path';
import React, { act } from 'react';
import { render } from '@testing-library/react-native';

const ROOT = path.resolve(__dirname, '..', '..');
const CHARTS_DIR = path.join(ROOT, 'src', 'ui', 'charts');

const SPARK_SRC = fs.readFileSync(path.join(CHARTS_DIR, 'TgpSparkline.tsx'), 'utf8');
const INDEX_SRC = fs.readFileSync(path.join(CHARTS_DIR, 'index.ts'), 'utf8');

// ─── Mocks ────────────────────────────────────────────────────────────────────

jest.mock('../theme/ThemeProvider', () => ({
  useTheme: () => ({
    colors: {
      primary:         '#2C4A36',
      primaryPale:     '#D6E4DA',
      surface:         '#F1E8D5',
      surfaceElevated: '#F1E8D5',
      background:      '#FFFDF8',
      textPrimary:     '#1A1A18',
      textSecondary:   '#3D3D3A',
      textMuted:       '#6B675F',
      textOnPrimary:   '#FFFDF8',
      border:          '#B08D57',
      success:         '#2C4A36',
      warning:         '#C5A253',
      error:           '#4A0404',
    },
  }),
}));

// Capture the gesture callbacks so tests can drive them synchronously and
// force the chart into its tooltip-visible state. Each test resets the
// captured handlers before rendering.
type GestureHandlers = {
  panUpdate?: (evt: { x: number; y: number }) => void;
  panEnd?: () => void;
  tapStart?: (evt: { x: number; y: number }) => void;
};
const gestureHandlers: GestureHandlers = {};

jest.mock('react-native-gesture-handler', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const mockReact = require('react');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { View } = require('react-native');
  const makePanBuilder = () => {
    const builder = {
      runOnJS: () => builder,
      onUpdate: (fn: (evt: { x: number; y: number }) => void) => {
        gestureHandlers.panUpdate = fn;
        return builder;
      },
      onEnd: (fn: () => void) => {
        gestureHandlers.panEnd = fn;
        return builder;
      },
    };
    return builder;
  };
  const makeTapBuilder = () => {
    const builder = {
      runOnJS: () => builder,
      onStart: (fn: (evt: { x: number; y: number }) => void) => {
        gestureHandlers.tapStart = fn;
        return builder;
      },
    };
    return builder;
  };
  return {
    GestureDetector: ({ children }: { children: unknown }) =>
      mockReact.createElement(View, null, children),
    Gesture: {
      Pan: () => makePanBuilder(),
      Tap: () => makeTapBuilder(),
    },
  };
});

jest.mock('react-native-svg', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const mockReact = require('react');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { View, Text } = require('react-native');
  const MockSvg = ({ children }: { children?: unknown }) =>
    mockReact.createElement(View, { testID: 'svg' }, children);
  const makeMock = (name: string) =>
    ({ children, ...props }: { children?: unknown; [key: string]: unknown }) =>
      mockReact.createElement(View, { testID: name, ...props }, children);
  // SvgText carries string/number children (e.g. tooltip values). v14's
  // test-renderer enforces the "text must live inside <Text>" invariant, so
  // the SvgText mock wraps its children in a real RN <Text> while preserving
  // the asserted props (fill/stroke/etc.) on the host node via testID.
  const MockSvgText = ({ children, ...props }: { children?: unknown; [key: string]: unknown }) =>
    mockReact.createElement(Text, { testID: 'SvgText', ...props }, children);
  return {
    __esModule: true,
    default: MockSvg,
    Svg: MockSvg,
    Polyline: makeMock('Polyline'),
    Path: makeMock('Path'),
    Line: makeMock('Line'),
    Circle: makeMock('Circle'),
    Rect: makeMock('Rect'),
    Text: MockSvgText,
    G: makeMock('G'),
  };
});

// ─── Imports under test ───────────────────────────────────────────────────────

import TgpLineChart from '../ui/charts/TgpLineChart';
import TgpBarChart from '../ui/charts/TgpBarChart';
import TgpAreaChart from '../ui/charts/TgpAreaChart';
import TgpSparkline from '../ui/charts/TgpSparkline';
import { brand, colors as palette, gold, lightTokens } from '../theme/tokens';
import { AWAKE_EDGE, CHART_FLARE as FLARE, STAGE_COLORS } from '../screens/client/wearables/wearablesTheme';

// ─── Shared fixtures ──────────────────────────────────────────────────────────

// Quiet Luxury palette — what the rendered tooltip must use, regardless of
// which token in src/constants/colors.ts resolves to each value.
const BONE = '#FFFDF8';
const INK = '#1A1A18';
const OXBLOOD = '#4A0404';

const SAMPLE = [
  { x: 0, y: 180 },
  { x: 1, y: 179.5 },
  { x: 2, y: 179 },
  { x: 3, y: 178 },
  { x: 4, y: 177.5 },
];

beforeEach(() => {
  gestureHandlers.panUpdate = undefined;
  gestureHandlers.panEnd = undefined;
  gestureHandlers.tapStart = undefined;
});

// Selectors locate the tooltip <Rect>/<SvgText> among grid/axis siblings.
// The Bar/Area charts share the original 56×22 single-line tooltip.
// The Line chart's tooltip grew to 72×34 in audit P0-6 to fit a date label
// above the value, so it has its own selector.
type Rendered = { props: Record<string, unknown> };
const isTooltipRect = (r: Rendered) =>
  r.props.width === 56 && r.props.height === 22 && r.props.rx === 1;
const isLineTooltipRect = (r: Rendered) =>
  r.props.width === 72 && r.props.height === 34 && r.props.rx === 1;
const isTooltipText = (t: Rendered) =>
  t.props.fontSize === 10 && t.props.textAnchor === 'middle';
const isLineTooltipValueText = (t: Rendered) =>
  t.props.fontSize === 11 && t.props.textAnchor === 'middle';

// ─── TgpLineChart ─────────────────────────────────────────────────────────────

describe('TgpLineChart — render output', () => {
  it('renders the Svg primitives expected for a multi-point line', async () => {
    const { getAllByTestId } = await render(<TgpLineChart data={SAMPLE} height={200} />);
    expect(getAllByTestId('Polyline').length).toBeGreaterThan(0);
    expect(getAllByTestId('Circle').length).toBe(SAMPLE.length);
  });

  it('line stroke resolves to the theme primary color', async () => {
    const { getAllByTestId } = await render(<TgpLineChart data={SAMPLE} height={200} />);
    const polyline = getAllByTestId('Polyline')[0];
    expect(polyline.props.stroke).toBe('#2C4A36');
  });

  it('tooltip renders with Quiet Luxury palette: bone fill, oxblood stroke, ink text', async () => {
    const { getAllByTestId } = await render(<TgpLineChart data={SAMPLE} height={200} />);
    // Drive the pan gesture so the chart enters its tooltip-visible state.
    expect(gestureHandlers.panUpdate).toBeDefined();
    act(() => {
      gestureHandlers.panUpdate!({ x: 100, y: 50 });
    });
    const rects = getAllByTestId('Rect').map((n) => n as unknown as Rendered);
    const tooltipRect = rects.find(isLineTooltipRect);
    expect(tooltipRect).toBeDefined();
    expect(tooltipRect!.props.fill).toBe(BONE);
    expect(tooltipRect!.props.stroke).toBe(OXBLOOD);
    const texts = getAllByTestId('SvgText').map((n) => n as unknown as Rendered);
    const tooltipText = texts.find(isLineTooltipValueText);
    expect(tooltipText).toBeDefined();
    expect(tooltipText!.props.fill).toBe(INK);
  });

  it('renders an accessible root with role="image"', async () => {
    const { getByLabelText } = await render(<TgpLineChart data={SAMPLE} height={200} />);
    const root = getByLabelText('Line chart');
    expect(root.props.accessibilityRole).toBe('image');
  });

  it('renders empty state when data has fewer than 2 points', async () => {
    const { getByText } = await render(<TgpLineChart data={[{ x: 0, y: 100 }]} />);
    expect(getByText('Not enough data points')).toBeTruthy();
  });

  // P0-5 — performance: skip per-point Circle markers once the series is
  // big enough that the dots blur into a stripe and bog down low-end Android.
  it('renders one Circle per point when data is small (<=30)', async () => {
    const small = Array.from({ length: 10 }, (_, i) => ({ x: i, y: 100 + i }));
    const { getAllByTestId } = await render(<TgpLineChart data={small} height={200} />);
    expect(getAllByTestId('Circle').length).toBe(small.length);
  });

  it('skips per-point Circle markers when data is large (>30)', async () => {
    const big = Array.from({ length: 100 }, (_, i) => ({ x: i, y: 100 + i }));
    const { queryAllByTestId } = await render(<TgpLineChart data={big} height={200} />);
    // No per-point circles; the line still renders.
    expect(queryAllByTestId('Circle').length).toBe(0);
  });

  it('still skips circles at the 1000-point stress threshold', async () => {
    const stress = Array.from({ length: 1000 }, (_, i) => ({ x: i, y: 100 + Math.sin(i) }));
    const { queryAllByTestId } = await render(<TgpLineChart data={stress} height={200} />);
    expect(queryAllByTestId('Circle').length).toBe(0);
  });

  // P0-6 — x-axis & tooltip should use a real date formatter, not raw indices.
  it('uses xFormatter for axis tick labels when provided', async () => {
    // Build 5 points whose x values are epoch ms for sequential days.
    const day0 = new Date('2026-05-01T00:00:00Z').getTime();
    const data = Array.from({ length: 5 }, (_, i) => ({
      x: day0 + i * 86_400_000,
      y: 180 + i,
    }));
    const fmt = (ms: number) => new Date(ms).toISOString().slice(5, 10); // "MM-DD"
    const { getAllByTestId } = await render(
      <TgpLineChart data={data} height={200} xFormatter={fmt} />,
    );
    const texts = getAllByTestId('SvgText').map((n) => (n as unknown as Rendered).props.children);
    // At minimum the first and last axis labels should be in MM-DD shape.
    const labelTexts = texts.filter(
      (t) => typeof t === 'string' && /^\d{2}-\d{2}$/.test(t as string),
    );
    expect(labelTexts.length).toBeGreaterThan(0);
  });
});

// ─── TgpBarChart ──────────────────────────────────────────────────────────────

describe('TgpBarChart — render output', () => {
  it('renders one Rect per bar', async () => {
    const { getAllByTestId } = await render(<TgpBarChart data={SAMPLE} height={200} />);
    const bars = getAllByTestId('Rect').filter(
      (r) => !isTooltipRect(r as unknown as Rendered),
    );
    expect(bars.length).toBe(SAMPLE.length);
  });

  it('bar fill resolves to the theme primary color', async () => {
    const { getAllByTestId } = await render(<TgpBarChart data={SAMPLE} height={200} />);
    const bars = getAllByTestId('Rect').filter(
      (r) => !isTooltipRect(r as unknown as Rendered),
    );
    bars.forEach((bar) => expect(bar.props.fill).toBe('#2C4A36'));
  });

  it('tooltip renders with Quiet Luxury palette: bone fill, oxblood stroke, ink text', async () => {
    const { getAllByTestId } = await render(<TgpBarChart data={SAMPLE} height={200} />);
    expect(gestureHandlers.tapStart).toBeDefined();
    act(() => {
      gestureHandlers.tapStart!({ x: 80, y: 100 });
    });
    const rects = getAllByTestId('Rect').map((n) => n as unknown as Rendered);
    const tooltipRect = rects.find(isTooltipRect);
    expect(tooltipRect).toBeDefined();
    expect(tooltipRect!.props.fill).toBe(BONE);
    expect(tooltipRect!.props.stroke).toBe(OXBLOOD);
    const texts = getAllByTestId('SvgText').map((n) => n as unknown as Rendered);
    const tooltipText = texts.find(isTooltipText);
    expect(tooltipText).toBeDefined();
    expect(tooltipText!.props.fill).toBe(INK);
  });

  it('renders an accessible root with role="image"', async () => {
    const { getByLabelText } = await render(<TgpBarChart data={SAMPLE} height={200} />);
    const root = getByLabelText('Bar chart');
    expect(root.props.accessibilityRole).toBe('image');
  });
});

// ─── TgpAreaChart ─────────────────────────────────────────────────────────────

describe('TgpAreaChart — render output', () => {
  it('renders the line Polyline and one Circle per data point', async () => {
    const { getAllByTestId } = await render(<TgpAreaChart data={SAMPLE} height={200} />);
    expect(getAllByTestId('Polyline').length).toBe(1);
    expect(getAllByTestId('Circle').length).toBe(SAMPLE.length);
  });

  it('tooltip renders with Quiet Luxury palette: bone fill, oxblood stroke, ink text', async () => {
    const { getAllByTestId } = await render(<TgpAreaChart data={SAMPLE} height={200} />);
    expect(gestureHandlers.panUpdate).toBeDefined();
    act(() => {
      gestureHandlers.panUpdate!({ x: 100, y: 50 });
    });
    const rects = getAllByTestId('Rect').map((n) => n as unknown as Rendered);
    const tooltipRect = rects.find(isTooltipRect);
    expect(tooltipRect).toBeDefined();
    expect(tooltipRect!.props.fill).toBe(BONE);
    expect(tooltipRect!.props.stroke).toBe(OXBLOOD);
    const texts = getAllByTestId('SvgText').map((n) => n as unknown as Rendered);
    const tooltipText = texts.find(isTooltipText);
    expect(tooltipText).toBeDefined();
    expect(tooltipText!.props.fill).toBe(INK);
  });
});

// ─── TgpSparkline (structural shape — no runtime contract to assert) ──────────

describe('TgpSparkline — source guards', () => {
  it('accepts width and height props', () => {
    expect(SPARK_SRC).toMatch(/width\?.*number/);
    expect(SPARK_SRC).toMatch(/height\?.*number/);
  });

  it('has accessibilityLabel', () => {
    expect(SPARK_SRC).toMatch(/accessibilityLabel/);
  });

  it('is label-free (no axes, grid, or tooltips)', () => {
    expect(SPARK_SRC).not.toMatch(/yTicks/);
    expect(SPARK_SRC).not.toMatch(/SvgText/);
  });
});

// One rule across the exported chart family, including the legacy area name.
it.each([
  ['line', TgpLineChart],
  ['bar', TgpBarChart],
  ['legacy area', TgpAreaChart],
  ['sparkline', TgpSparkline],
])('%s draws only lines or bars, never a filled path', async (_name, Chart) => {
  const node = await render(<Chart data={SAMPLE} height={100} />);
  expect(node.queryAllByTestId('Path')).toHaveLength(0);
  const lines = node.queryAllByTestId('Polyline');
  lines.forEach((line) => expect(line.props.fill).toBe('none'));
  expect(lines.length + node.queryAllByTestId('Rect').length).toBeGreaterThan(0);
});

// Search-backed full list: shared chart primitives, inline charts and callers.
// Rendering tests above and in the feature suites prove the output; this table
// prevents a filled path/gradient/halo from returning on an unmounted branch.
it.each([
  'ui/charts/TgpLineChart.tsx',
  'ui/charts/TgpBarChart.tsx',
  'ui/charts/TgpAreaChart.tsx',
  'ui/charts/TgpSparkline.tsx',
  'components/progress/WeightTrendChart.tsx',
  'screens/client/progress/ProgressChartCard.tsx',
  'screens/client/wearables/charts/RevolutGlowChart.tsx',
  'screens/client/wearables/cards/HeartCard.tsx',
  'screens/client/wearables/cards/BodyCard.tsx',
  'screens/client/wearables/cards/HrvTrendCard.tsx',
  'screens/client/wearables/cards/FitnessTrendCard.tsx',
  'screens/client/wearables/cards/ActivityBars.tsx',
  'screens/client/wearables/cards/SleepStagesCard.tsx',
  'screens/client/wearables/MetricDetailScreen.tsx',
  'screens/client/wearables/HealthFitnessScreen.tsx',
  'screens/client/wearables/SleepRecoveryScreen.tsx',
  'screens/client/ProgressScreen.tsx',
  'screens/coach/client-detail/HealthFitnessTab.tsx',
  'screens/coach/client-detail/SleepRecoveryTab.tsx',
  'screens/client/WorkoutScreen.tsx',
  'screens/coach/client-detail/WorkoutsTab.tsx',
  'screens/client/wearables/charts/smoothPath.ts',
])('%s follows the no-area/no-gradient/no-glow rule', (file) => {
  const source = fs.readFileSync(path.join(ROOT, 'src', file), 'utf8');
  expect(source).not.toMatch(/[aA]reaPath|LinearGradient|fillOpacity|shadowRadius|progress-pr-glow|styles\.glow/);
  if (file.endsWith('SleepStagesCard.tsx')) {
    expect(source).not.toMatch(/#[0-9a-f]{6}/i);
  }
  if (file.endsWith('SleepRecoveryTab.tsx')) {
    expect(source.slice(source.indexOf('anomalyWrap:'))).not.toMatch(/#[0-9a-f]{6}/i);
  }
});

// ─── charts/index.ts export surface ───────────────────────────────────────────

const contrastOf = (a: string, b: string) => {
  const luminance = (hex: string) => {
    const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
  };
  const pair = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (pair[1] + 0.05) / (pair[0] + 0.05);
};

// Rule: a chart that encodes categories by colour keeps neighbours apart. Marks
// touch at 3:1, or sit apart on a card gap / ring with each mark 3:1 on it.
// Rows walk every such chart: [chart, mark, what the mark touches].
it.each([
  ['single-series lines and bars', palette.forest, palette.bone],
  ['single-series lines and bars', palette.forest, palette.cream],
  ['latest or scrubbed flare, gapped bar or bone ring', FLARE, palette.bone],
  ['latest or scrubbed flare, gapped bar or bone ring', FLARE, palette.cream],
  // SLEEP-TONES-A: the sleep card is white for the client and the coach; Awake is hollow, its edge is the mark.
  ...Object.entries({ ...STAGE_COLORS, awake: AWAKE_EDGE }).map(([stage, mark]) => [`sleep stage ${stage}, 2 px card gap`, mark, lightTokens.bgSurface]),
  ['coach deviation band on its track', brand[400], brand[100]],
  ['coach marker on the track', palette.forest, brand[100]],
  ['coach marker on the track', gold[800], brand[100]],
  ['coach marker in its card ring', palette.forest, palette.cream],
  ['coach marker in its card ring', gold[800], palette.cream],
  ['record star edge', gold[800], palette.cream],
  ['weekly volume, earlier weeks, gapped bars', lightTokens.textMuted, lightTokens.bgPrimary],
  ['weekly volume, latest week, gapped bars', lightTokens.accent, lightTokens.bgPrimary],
])('%s: %s is at least 3:1 on %s', (_chart, mark, ground) => {
  expect(contrastOf(mark, ground)).toBeGreaterThanOrEqual(3);
});

it('sleep stages use four distinct tokens', () => {
  expect(new Set(Object.values(STAGE_COLORS)).size).toBe(4);
});

// SLEEP-TONES-A: for somebody who sees no colour only light and dark are left, so the filled stages differ in that too.
it.each([['rem', 'deep'], ['deep', 'light'], ['rem', 'light']] as const)('sleep stages %s and %s differ without colour', (a, b) => {
  expect(contrastOf(STAGE_COLORS[a], STAGE_COLORS[b])).toBeGreaterThanOrEqual(1.7);
});

describe('charts/index.ts — export surface', () => {
  it('exports TgpLineChart', () => {
    expect(INDEX_SRC).toMatch(/export.*TgpLineChart/);
  });
  it('exports TgpBarChart', () => {
    expect(INDEX_SRC).toMatch(/export.*TgpBarChart/);
  });
  it('exports TgpAreaChart', () => {
    expect(INDEX_SRC).toMatch(/export.*TgpAreaChart/);
  });
  it('exports TgpSparkline', () => {
    expect(INDEX_SRC).toMatch(/export.*TgpSparkline/);
  });
  it('re-exports ChartDataPoint type', () => {
    expect(INDEX_SRC).toMatch(/export type.*ChartDataPoint/);
  });
});
