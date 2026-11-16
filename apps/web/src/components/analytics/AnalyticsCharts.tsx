import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AnalyticsDashboard, FunnelStage } from '@gm/shared';

const COLORS = ['#2f6f5e', '#c9a24b', '#8aa6a3', '#b4634a', '#6b7a8f'];

export function KpiCard({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-box border border-line bg-card p-4">
      <p className="text-xs text-ink-3">{label}</p>
      <p className="num mt-1 text-2xl font-extrabold text-brand">{value}</p>
      {hint && <p className="mt-1 text-xs text-ink-3">{hint}</p>}
    </div>
  );
}

export function TrendChart({ data }: { data: AnalyticsDashboard['trend'] }) {
  if (data.length === 0) return <p className="text-sm text-ink-3">—</p>;
  return (
    <div className="h-56 w-full" data-testid="trend-chart">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis dataKey="date" tick={{ fontSize: 11 }} />
          <YAxis yAxisId="gmv" tick={{ fontSize: 11 }} />
          <YAxis yAxisId="orders" orientation="right" tick={{ fontSize: 11 }} allowDecimals={false} />
          <Tooltip />
          <Line yAxisId="gmv" type="monotone" dataKey="gmv" name="GMV" stroke="#2f6f5e" strokeWidth={2} dot={false} />
          <Line yAxisId="gmv" type="monotone" dataKey="aov" name="AOV" stroke="#8aa6a3" strokeDasharray="4 3" strokeWidth={1.5} dot={false} />
          <Line yAxisId="orders" type="monotone" dataKey="orders" name="orders" stroke="#c9a24b" strokeWidth={2} dot={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function CategoryDonut({ data }: { data: AnalyticsDashboard['categorySales'] }) {
  return (
    <div className="h-48 w-full" data-testid="category-donut">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={data} dataKey="value" nameKey="name" innerRadius={40} outerRadius={70}>
            {data.map((entry, index) => (
              <Cell key={entry.name} fill={COLORS[index % COLORS.length]} />
            ))}
          </Pie>
          <Tooltip />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ChannelBars({ data }: { data: AnalyticsDashboard['paymentChannels'] }) {
  return (
    <div className="h-48 w-full" data-testid="channel-bars">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis dataKey="channel" tick={{ fontSize: 11 }} />
          <YAxis tick={{ fontSize: 11 }} />
          <Tooltip />
          <Bar dataKey="amount" name="amount" fill="#2f6f5e" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function FunnelBars({
  data,
  labels,
  conversionLabel,
  lossLabel,
}: {
  data: FunnelStage[];
  labels: Record<FunnelStage['stage'], string>;
  conversionLabel: string;
  lossLabel: string;
}) {
  const max = Math.max(...data.map((stage) => stage.count), 1);
  return (
    <ul className="space-y-2">
      {data.map((stage, index) => {
        const previous = index === 0 ? null : data[index - 1]!.count;
        const conversion = previous === null || previous === 0 ? null : Math.round((stage.count / previous) * 1000) / 10;
        const loss = conversion === null ? null : Math.round((100 - conversion) * 10) / 10;
        return (
          <li key={stage.stage} className="text-sm">
            <div className="flex justify-between text-ink-2">
              <span>{labels[stage.stage]}</span>
              <span className="num">{stage.count}</span>
            </div>
            <div className="mt-1 h-2 rounded-pill bg-line-soft">
              <div className="h-2 rounded-pill bg-brand" style={{ width: `${Math.round((stage.count / max) * 100)}%` }} />
            </div>
            {conversion !== null && (
              <p className="mt-0.5 text-xs text-ink-3">
                {conversionLabel} {conversion}% · {lossLabel} {loss}%
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function RegistrationLine({ data }: { data: AnalyticsDashboard['users']['registrations'] }) {
  return (
    <div className="h-48 w-full" data-testid="registration-line">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis dataKey="date" tick={{ fontSize: 11 }} />
          <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
          <Tooltip />
          <Line type="monotone" dataKey="count" name="registrations" stroke="#c9a24b" strokeWidth={2} dot={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}