import type { LucideIcon } from "lucide-react";

interface MetricCardProps {
  label: string;
  value: string;
  detail: string;
  icon: LucideIcon;
  accent?: boolean;
}

export function MetricCard({ label, value, detail, icon: Icon, accent }: MetricCardProps) {
  return (
    <article className={`metric-card ${accent ? "metric-card--accent" : ""}`}>
      <div className="metric-card__top">
        <span>{label}</span>
        <Icon size={18} strokeWidth={1.8} />
      </div>
      <strong>{value}</strong>
      <small>{detail}</small>
    </article>
  );
}
