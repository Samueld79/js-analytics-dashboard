/**
 * Shared chart palette for Agency OS
 * Single source of truth for all Recharts components.
 */
export const CHART = {
  cyan:   'var(--cyan)',
  violet: 'var(--orange)',
  green:  'var(--success)',
  orange: '#ff6d00',
  amber:  '#ffab40',
  grid:   'color-mix(in srgb, var(--fg) 6%, transparent)',
  axis:   'color-mix(in srgb, var(--fg) 40%, transparent)',
} as const;

/** Ordered palette for multi-series charts */
export const CHART_PALETTE = [
  CHART.cyan,
  CHART.violet,
  CHART.green,
  CHART.orange,
  CHART.amber,
];

/** Standard tooltip contentStyle for all charts */
export const TOOLTIP_STYLE = {
  background: 'rgba(15,15,25,0.95)',
  border: '1px solid color-mix(in srgb, var(--fg) 10%, transparent)',
  borderRadius: 8,
  fontFamily: 'JetBrains Mono, monospace',
  fontSize: 11,
  boxShadow: '0 4px 24px rgba(0,0,0,0.4)',
};
