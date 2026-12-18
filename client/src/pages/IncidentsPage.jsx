import { useState } from "react";
import { incidentsApi, servicesApi } from "../api/endpoints";
import useLoad from "../hooks/useLoad";
import { EmptyState, ErrorState, Loading, PageHeader } from "../components/States";
import { formatDate } from "./DashboardPage";

export default function IncidentsPage() {
  const [filters, setFilters] = useState({ status: "", severity: "", serviceId: "", from: "", to: "" });
  const { data, loading, error, reload } = useLoad(async () => {
    const query = Object.fromEntries(Object.entries(filters).filter(([, value]) => value && value !== "from" && value !== "to"));
    if (filters.from) query.from = new Date(`${filters.from}T00:00:00.000Z`).toISOString();
    if (filters.to) query.to = new Date(`${filters.to}T23:59:59.999Z`).toISOString();
    const [incidents, services] = await Promise.all([incidentsApi.list({ ...query, limit: 100 }), servicesApi.list({ limit: 100 })]);
    return { incidents: incidents.data || [], services: services.data || [] };
  }, [filters]);
  const [form, setForm] = useState({ serviceId: "", title: "", description: "", severity: "medium" });
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  async function create(event) {
    event.preventDefault(); setBusy(true); setNotice("");
    try { await incidentsApi.create(form); setForm({ ...form, title: "", description: "" }); setNotice("Incident created."); await reload(); }
    catch (requestError) { setNotice(requestError.message); }
    finally { setBusy(false); }
  }

  async function transition(incident, status) {
    setNotice("");
    try { await incidentsApi.update(incident._id, { status }); setNotice(`Incident marked ${status}.`); await reload(); }
    catch (requestError) { setNotice(requestError.message); }
  }

  return (
    <>
      <PageHeader eyebrow="RELIABILITY" title="Incidents" description="Coordinate response, track severity and manage incident lifecycle." action={<span className="count-chip">{data?.incidents.filter((item) => item.status !== "resolved").length ?? "—"} active</span>} />
      {notice && <div role="status" className={`alert ${notice.startsWith("Incident") ? "alert-success" : "alert-error"}`}>{notice}</div>}
      <section className="content-grid">
        <article className="panel form-panel">
          <div className="panel-heading"><div><h2>Report an incident</h2><p className="muted">A clear summary helps responders act quickly.</p></div></div>
          <form onSubmit={create} className="stack">
            <label>Service<select required value={form.serviceId} onChange={(event) => setForm({ ...form, serviceId: event.target.value })}><option value="">Choose service</option>{data?.services.map((service) => <option key={service._id} value={service._id}>{service.name}</option>)}</select></label>
            <label>Incident title<input required maxLength={200} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="Elevated checkout error rate" /></label>
            <label>Description<textarea rows="4" maxLength={5000} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="Describe the impact and current symptoms…" /></label>
            <label>Severity<select value={form.severity} onChange={(event) => setForm({ ...form, severity: event.target.value })}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option><option value="critical">Critical</option></select></label>
            <button className="button button-primary" disabled={busy || !data?.services.length}>{busy ? "Creating…" : "Create incident"}</button>
          </form>
        </article>
        <article className="panel list-panel">
          <div className="panel-heading"><div><h2>Incident timeline</h2><p className="muted">Recent incidents and lifecycle</p></div></div>
          <div className="filter-bar compact"><label>Service<select value={filters.serviceId} onChange={(event) => setFilters({ ...filters, serviceId: event.target.value })}><option value="">All services</option>{data?.services.map((service) => <option key={service._id} value={service._id}>{service.name}</option>)}</select></label><label>Status<select value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })}><option value="">All</option><option value="open">Open</option><option value="acknowledged">Acknowledged</option><option value="resolved">Resolved</option></select></label><label>Severity<select value={filters.severity} onChange={(event) => setFilters({ ...filters, severity: event.target.value })}><option value="">All</option><option value="critical">Critical</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select></label><label>From<input type="date" value={filters.from} onChange={(event) => setFilters({ ...filters, from: event.target.value })} /></label><label>To<input type="date" value={filters.to} onChange={(event) => setFilters({ ...filters, to: event.target.value })} /></label></div>
          {loading ? <Loading label="Loading incidents…" /> : error ? <ErrorState error={error} onRetry={reload} /> : data?.incidents.length ? <div className="incident-list">{data.incidents.map((incident) => <article className="incident-item" key={incident._id}><div className={`severity-bar severity-${incident.severity}`} /><div className="incident-main"><div className="incident-title-row"><strong>{incident.title}</strong><span className={`severity-pill severity-text-${incident.severity}`}>{incident.severity}</span></div><p>{incident.description || "No additional details."}</p><div className="incident-meta"><span>{data.services.find((service) => service._id === String(incident.service))?.name || `Service …${String(incident.service).slice(-8)}`}</span><span>{formatDate(incident.createdAt)}</span><span className={`status-badge status-${incident.status}`}>{incident.status}</span></div></div><div className="incident-actions">{incident.status === "open" && <button className="button button-outline" onClick={() => transition(incident, "acknowledged")}>Acknowledge</button>}{incident.status === "acknowledged" && <button className="button button-primary" onClick={() => transition(incident, "resolved")}>Resolve</button>}</div></article>)}</div> : <EmptyState title="No incidents match">New incidents will be shown here as they are reported.</EmptyState>}
        </article>
      </section>
    </>
  );
}
