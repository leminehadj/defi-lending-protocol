import { chartData } from "../data";

function makePath(data: number[], width: number, height: number) {
  if (data.length < 2) return "";
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = Math.max(max - min, 1);
  return data
    .map((value, index) => {
      const x = (index / (data.length - 1)) * width;
      const y = height - ((value - min) / range) * (height - 12) - 6;
      return `${index === 0 ? "M" : "L"} ${x.toFixed(2)} ${y.toFixed(2)}`;
    })
    .join(" ");
}

export function PortfolioChart() {
  const path = makePath(chartData, 640, 150);

  return (
    <div className="chart">
      <svg viewBox="0 0 640 170" preserveAspectRatio="none" role="img" aria-label="Portfolio value increased over 30 days">
        <defs>
          <linearGradient id="chart-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#d7ff5f" stopOpacity=".26" />
            <stop offset="100%" stopColor="#d7ff5f" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={`${path} L 640 170 L 0 170 Z`} fill="url(#chart-fill)" />
        <path d={path} fill="none" stroke="#d7ff5f" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="chart__axis"><span>Jun 24</span><span>Jul 01</span><span>Jul 08</span><span>Jul 15</span><span>Today</span></div>
    </div>
  );
}
