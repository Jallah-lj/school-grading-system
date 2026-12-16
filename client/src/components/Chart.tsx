import { Chart as ChartJS, registerables, type ChartConfiguration } from 'chart.js';
import { useEffect, useRef, useState } from 'react';

ChartJS.register(...registerables);
ChartJS.defaults.font.family = '"Public Sans Variable", ui-sans-serif, system-ui, sans-serif';
ChartJS.defaults.font.size = 13;

/** Series colours. `mute` and `accent` separate extra series without a rainbow. */
export const CHART = { main: '#2d5442', mute: '#9ec1ad', accent: '#b8933d' };

/** The deep green disappears on a dark background, so dark mode swaps in lighter steps. */
const DARK_SWAP: Record<string, string> = {
  [CHART.main]: '#9ec1ad',
  [CHART.mute]: '#396852',
  [CHART.accent]: '#dcbd6b',
};

function useIsDark() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  useEffect(() => {
    const root = document.documentElement;
    const observer = new MutationObserver(() => setDark(root.classList.contains('dark')));
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);
  return dark;
}

/** Thin wrapper around Chart.js: re-creates the chart whenever the config or theme changes. */
export function Chart({
  config,
  height = 260,
  label,
}: {
  config: ChartConfiguration;
  height?: number;
  /** Read out by screen readers in place of the canvas. */
  label?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const chartRef = useRef<ChartJS | null>(null);
  const dark = useIsDark();
  let configJson = JSON.stringify(config);
  if (dark)
    configJson = configJson.replace(
      /"(#[0-9a-f]{6})"/g,
      (_m, c: string) => `"${DARK_SWAP[c] ?? c}"`,
    );

  useEffect(() => {
    if (!canvasRef.current) return;
    ChartJS.defaults.color = dark ? '#d6d3d1' : '#57534e';
    ChartJS.defaults.borderColor = dark ? '#292524' : '#e7e5e4';
    chartRef.current?.destroy();
    chartRef.current = new ChartJS(canvasRef.current, JSON.parse(configJson) as ChartConfiguration);
    return () => {
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, [configJson, dark]);

  return (
    <div style={{ height }} className="relative">
      <canvas ref={canvasRef} role="img" aria-label={label} />
    </div>
  );
}

/** GPA per term. One term is a figure, not a trend, so it is shown as one. */
export function GpaTrend({
  points,
  label,
}: {
  points: { term: string; gpa: number }[];
  label: string;
}) {
  const only = points[0];
  if (points.length === 1 && only) {
    return (
      <div className="py-2">
        <div className="text-4xl font-semibold tabular-nums tracking-tight text-stone-900 dark:text-white">
          {only.gpa.toFixed(2)}
        </div>
        <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
          {label} in {only.term}, out of 4.00. The trend line starts once a second term is
          published.
        </p>
      </div>
    );
  }
  return (
    <Chart
      label={`${label} by term: ${points.map((p) => `${p.term} ${p.gpa.toFixed(2)}`).join(', ')}`}
      config={{
        type: 'line',
        data: {
          labels: points.map((p) => p.term),
          datasets: [
            {
              label,
              data: points.map((p) => p.gpa),
              borderColor: CHART.main,
              backgroundColor: CHART.main,
              borderWidth: 2,
              pointRadius: 4,
            },
          ],
        },
        options: {
          maintainAspectRatio: false,
          scales: {
            y: { min: 0, max: 4, ticks: { stepSize: 1 } },
            x: { grid: { display: false } },
          },
          plugins: { legend: { display: false } },
        },
      }}
    />
  );
}
