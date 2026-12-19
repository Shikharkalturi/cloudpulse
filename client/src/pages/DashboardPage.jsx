import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { costsApi, deploymentsApi, incidentsApi, metricsApi, servicesApi } from "../api/endpoints";
import useLoad from "../hooks/useLoad";
import { EmptyState, ErrorState, Loading, PageHeader } from "../components/States";

const iso = (date) => date.toISOString();

export default function DashboardPage() {
  const [period, setPeriod] = useState(30);
  const range = useMemo(() => {
    const to = new Date();
    const from = new Date(to.getTime() - period * 86400000);
    return { from: iso(from), to: iso(to) };
  }, [period]);
  const { data, loading, error, reload } = useLoad(async () => {
    const year = new Date().getFullYear();
    const [metrics, deployments, incidents, services, monthly, anomalies] = await Promise.all([
      metricsApi.dora(range),
      deploymentsApi.list({ limit: 6 }),
      incidentsApi.list({ status: "open", limit: 5 }),
      servicesApi.list({ limit: 100 }),
      costsApi.monthly({ year }),
      costsApi.anomalies({ year, month: new Date().getMonth() + 1 }),
    ]);
    return { metrics, deployments: deployments.data || [], incidents: incidents.data || [], services: services.data || [], serviceCount: services.pagination?.total ?? 0, monthly, anomalies };
  }, [range]);

  if (loading) return <><PageHeader eyebrow="OPERATIONS OVERVIEW" title="Good to see you" description="Your engineering health, at a glance." /><Loading label="Loading workspace metrics…" /></>;
  if (error) return <><PageHeader eyebrow="OPERATIONS OVERVIEW" title="Good to see you" description="Your engineering health, at a glance." /><ErrorState error={error} onRetry={reload} /></>;

  const { metrics, deployments, incidents, services, serviceCount, monthly, anomalies } = data;
  const activeAnomalies = anomalies.data.filter((item) => item.isAnomaly).length;
  const costSeries = monthly.reduce((months, row) => {
    const month = months.find((entry) => entry.month === row.month);
    if (month) month[row.currency] = (month[row.currency] || 0) + row.total;
    else months.push({ month: row.month, [row.currency]: row.total });
    return months;
  }, []).sort((a, b) => a.month - b.month);
  const currencies = [...new Set(monthly.map((row) => row.currency))];

  return (
    <>
      <PageHeader eyebrow="OPERATIONS OVERVIEW" title="Good to see you" description="Your engineering health, at a glance." action={<label className="period-select">Period <select value={period} onChange={(event) => setPeriod(Number(event.target.value))}><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option></select></label>} />
      <section className="metric-grid">
        <MetricCard label="Deployment frequency" value={metrics.deploymentFrequency.value} unit="per day" detail={`${metrics.deploymentFrequency.successfulDeployments} successful deployments`} icon="↗" tone="blue" />
        <MetricCard label="Change failure rate" value={`${metrics.changeFailureRate.valuePercent}%`} detail={`${metrics.changeFailureRate.failedDeployments} failed / ${metrics.changeFailureRate.completedDeployments} completed`} icon="◉" tone="rose" />
        <MetricCard label="Lead time for changes" value={formatDuration(metrics.leadTimeForChanges.valueMinutes)} detail="Deployment duration proxy" icon="◷" tone="violet" />
        <MetricCard label="Mean time to restore" value={formatDuration(metrics.meanTimeToRestore.valueMinutes)} detail={`${metrics.meanTimeToRestore.includedIncidents} resolved incidents`} icon="⟳" tone="green" />
      </section>
      <section className="dashboard-grid">
        <article className="panel chart-panel">
          <div className="panel-heading"><div><h2>Cloud spend</h2><p className="muted">Monthly totals by currency</p></div><Link to="/costs" className="text-link">View costs →</Link></div>
          {costSeries.length ? <div className="chart-area"><ResponsiveContainer width="100%" height="100%"><LineChart data={costSeries} margin={{ top: 12, right: 12, left: -12, bottom: 0 }}><CartesianGrid stroke="#edf0f5" vertical={false} /><XAxis dataKey="month" tickFormatter={(value) => new Date(2000, value - 1).toLocaleString("en", { month: "short" })} axisLine={false} tickLine={false} /><YAxis axisLine={false} tickLine={false} /><Tooltip formatter={(value, name) => [`${name} ${Number(value).toFixed(2)}`, "Spend"]} /><Line type="monotone" dataKey={currencies[0]} stroke="#5865f2" strokeWidth={3} dot={{ r: 4, fill: "#5865f2" }} activeDot={{ r: 6 }} />{currencies.slice(1).map((currency, index) => <Line key={currency} type="monotone" dataKey={currency} stroke={["#16a985", "#e79a37", "#d05e7d"][index % 3]} strokeWidth={2} dot={false} />)}</LineChart></ResponsiveContainer></div> : <EmptyState title="No cost data yet">Add or import monthly cloud costs to see trends here.</EmptyState>}
        </article>
        <article className="panel health-panel">
          <div className="panel-heading"><div><h2>Workspace health</h2><p className="muted">Current operational snapshot</p></div><span className="health-chip"><i /> Healthy</span></div>
          <div className="health-list"><HealthRow label="Active services" value={serviceCount} /><HealthRow label="Open incidents" value={incidents.length} alert={incidents.length > 0} /><HealthRow label="Cost anomalies" value={activeAnomalies} alert={activeAnomalies > 0} /><HealthRow label="Deployment records" value={deployments.length} /></div>
          <Link to="/services" className="button button-outline full-width">Explore workspace</Link>
        </article>
      </section>
      <section className="panel table-panel">
        <div className="panel-heading"><div><h2>Recent deployments</h2><p className="muted">Latest activity across your services</p></div><Link to="/deployments" className="text-link">All deployments →</Link></div>
        {deployments.length ? <DeploymentRows items={deployments} services={services} /> : <EmptyState title="No deployments recorded">Deployments will appear here when they are created.</EmptyState>}
      </section>
      <p className="metric-note">Lead time uses deployment start-to-finish duration; commit timestamps are not stored by the API.</p>
    </>
  );
}

function MetricCard({ label, value, unit, detail, icon, tone }) {
  return <article className="metric-card"><div className="metric-card-top"><span>{label}</span><span className={`metric-icon ${tone}`}>{icon}</span></div><div className="metric-value">{value}<small>{unit}</small></div><div className="metric-detail">{detail}</div><div className={`metric-spark ${tone}`} /></article>;
}

function HealthRow({ label, value, alert }) {
  return <div className="health-row"><span><i className={alert ? "status-dot status-alert" : "status-dot"} />{label}</span><strong>{value}</strong></div>;
}

function DeploymentRows({ items, services }) {
  return <div className="table-scroll"><table><thead><tr><th>Service</th><th>Version</th><th>Environment</th><th>Status</th><th>Started</th></tr></thead><tbody>{items.map((item) => <tr key={item._id}><td><strong>{services.find((service) => service._id === String(item.service))?.name || `…${String(item.service).slice(-8)}`}</strong></td><td><code>{item.version}</code></td><td><span className="env-pill">{item.environment}</span></td><td><StatusBadge status={item.status} /></td><td>{formatDate(item.startedAt || item.createdAt)}</td></tr>)}</tbody></table></div>;
}

export function StatusBadge({ status }) {
  return <span className={`status-badge status-${status}`}>{status}</span>;
}

export function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
}

function formatDuration(minutes) {
  if (!Number.isFinite(minutes) || minutes <= 0) return "0m";
  if (minutes < 60) return `${Math.round(minutes)}m`;
  const hours = minutes / 60;
  return hours < 24 ? `${hours.toFixed(1)}h` : `${(hours / 24).toFixed(1)}d`;
}
