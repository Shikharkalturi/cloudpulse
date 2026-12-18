import { useState } from "react";
import { deploymentsApi, servicesApi } from "../api/endpoints";
import useLoad from "../hooks/useLoad";
import { EmptyState, ErrorState, Loading, PageHeader } from "../components/States";
import { formatDate, StatusBadge } from "./DashboardPage";

export default function DeploymentsPage() {
  const [filters, setFilters] = useState({ environment: "", status: "", serviceId: "" });
  const [detail, setDetail] = useState(null);
  const { data, loading, error, reload } = useLoad(async () => {
    const params = Object.fromEntries(Object.entries(filters).filter(([, value]) => value));
    if (filters.from) params.from = new Date(`${filters.from}T00:00:00.000Z`).toISOString();
    if (filters.to) params.to = new Date(`${filters.to}T23:59:59.999Z`).toISOString();
    const [deployments, services] = await Promise.all([deploymentsApi.list({ ...params, limit: 100 }), servicesApi.list({ limit: 100 })]);
    return { deployments: deployments.data || [], services: services.data || [] };
  }, [filters]);

  return (
    <>
      <PageHeader eyebrow="DELIVERY" title="Deployments" description="Track releases and delivery outcomes across environments." />
      <section className="panel">
        <div className="filter-bar">
          <label>Service<select value={filters.serviceId} onChange={(event) => setFilters({ ...filters, serviceId: event.target.value })}><option value="">All services</option>{data?.services.map((service) => <option key={service._id} value={service._id}>{service.name}</option>)}</select></label>
          <label>Environment<select value={filters.environment} onChange={(event) => setFilters({ ...filters, environment: event.target.value })}><option value="">All environments</option><option value="dev">Development</option><option value="staging">Staging</option><option value="prod">Production</option></select></label>
          <label>Status<select value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })}><option value="">All statuses</option><option value="started">Started</option><option value="succeeded">Succeeded</option><option value="failed">Failed</option></select></label>
          <label>From<input type="date" value={filters.from || ""} onChange={(event) => setFilters({ ...filters, from: event.target.value })} /></label>
          <label>To<input type="date" value={filters.to || ""} onChange={(event) => setFilters({ ...filters, to: event.target.value })} /></label>
        </div>
        {loading ? <Loading label="Loading deployments…" /> : error ? <ErrorState error={error} onRetry={reload} /> : data?.deployments.length ? <div className="table-scroll"><table><thead><tr><th>Service</th><th>Version</th><th>Commit</th><th>Environment</th><th>Status</th><th>Started</th><th>Finished</th><th /></tr></thead><tbody>{data.deployments.map((deployment) => <tr key={deployment._id}><td>{data.services.find((service) => service._id === String(deployment.service))?.name || `…${String(deployment.service).slice(-8)}`}</td><td><code>{deployment.version}</code></td><td><code>{deployment.commitSha?.slice(0, 8) || "—"}</code></td><td><span className="env-pill">{deployment.environment}</span></td><td><StatusBadge status={deployment.status} /></td><td>{formatDate(deployment.startedAt)}</td><td>{formatDate(deployment.finishedAt)}</td><td><button className="button button-quiet" onClick={async () => { try { setDetail(await deploymentsApi.get(deployment._id)); } catch (requestError) { window.alert(requestError.message); } }}>Details</button></td></tr>)}</tbody></table></div> : <EmptyState title="No deployments found">Deployments created from your CI webhook will show up here.</EmptyState>}
      </section>
      {detail && <div className="modal-backdrop" role="presentation" onClick={() => setDetail(null)}><section className="detail-modal" role="dialog" aria-modal="true" aria-labelledby="deployment-detail-title" onClick={(event) => event.stopPropagation()}><div className="panel-heading"><div><p className="eyebrow">DEPLOYMENT RECORD</p><h2 id="deployment-detail-title">{detail.version}</h2></div><button className="icon-button modal-close" aria-label="Close details" onClick={() => setDetail(null)}>×</button></div><dl className="detail-list"><dt>Deployment ID</dt><dd><code>{detail._id}</code></dd><dt>Service</dt><dd><code>{String(detail.service).slice(-8)}</code></dd><dt>Environment</dt><dd>{detail.environment}</dd><dt>Status</dt><dd><StatusBadge status={detail.status} /></dd><dt>Source</dt><dd>{detail.source}</dd><dt>Commit</dt><dd><code>{detail.commitSha || "—"}</code></dd><dt>Started</dt><dd>{formatDate(detail.startedAt)}</dd><dt>Finished</dt><dd>{formatDate(detail.finishedAt)}</dd></dl></section></div>}
      <p className="metric-note">Deployment records are created by authenticated CI webhooks. This interface is read-only for deployment status.</p>
    </>
  );
}
