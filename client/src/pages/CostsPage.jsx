import { useState } from "react";
import { costsApi, servicesApi } from "../api/endpoints";
import useLoad from "../hooks/useLoad";
import { EmptyState, ErrorState, Loading, PageHeader } from "../components/States";

const now = new Date();
const defaultForm = { serviceId: "", year: now.getFullYear(), month: now.getMonth() + 1, amount: "", currency: "USD", category: "compute" };
const serviceFilter = (serviceId) => (
  typeof serviceId === "string" && /^[a-f\d]{24}$/i.test(serviceId) ? { serviceId } : {}
);

export default function CostsPage() {
  const [year, setYear] = useState(now.getFullYear());
  const [filters, setFilters] = useState({ serviceId: "" });
  const [form, setForm] = useState(defaultForm);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(null);
  const [importErrors, setImportErrors] = useState([]);
  const { data, loading, error, reload } = useLoad(async () => {
    const selectedService = serviceFilter(filters.serviceId);
    const [records, services, monthly] = await Promise.all([
      costsApi.list({ ...selectedService, limit: 100 }),
      servicesApi.list({ limit: 100 }),
      costsApi.monthly({ year, ...selectedService }),
    ]);
    let anomalies = [];
    if (now.getFullYear() === year) {
      const result = await costsApi.anomalies({ year, month: now.getMonth() + 1, ...selectedService });
      anomalies = result.data || [];
    }
    return { records: records.data || [], services: services.data || [], monthly, anomalies };
  }, [year, filters]);

  async function create(event) {
    event.preventDefault(); setBusy(true); setNotice("");
    try {
      if (editing) {
        await costsApi.update(editing, { year: Number(form.year), month: Number(form.month), amount: Number(form.amount), currency: form.currency, category: form.category });
        setNotice("Cost record updated.");
      } else {
        await costsApi.create({ ...form, year: Number(form.year), month: Number(form.month), amount: Number(form.amount) });
        setNotice("Cost record added.");
      }
      setEditing(null); setForm({ ...defaultForm, serviceId: form.serviceId }); await reload();
    }
    catch (requestError) { setNotice(requestError.message); }
    finally { setBusy(false); }
  }

  async function upload(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusy(true); setNotice(""); setImportErrors([]);
    try {
      const result = await costsApi.importCsv(file);
      setNotice(`Imported ${result.createdCount} rows; ${result.rejectedCount} rejected.`);
      setImportErrors(result.errors || []);
      await reload();
    } catch (requestError) { setNotice(requestError.message); }
    finally { setBusy(false); event.target.value = ""; }
  }

  function editCost(record) {
    setEditing(record._id);
    setForm({ serviceId: record.service?._id || record.service || "", year: record.year, month: record.month, amount: record.amount, currency: record.currency, category: record.category });
  }

  const currencies = [...new Set(data?.monthly.map((item) => item.currency) || [])];
  const totalsByMonth = new Map();
  for (const row of data?.monthly || []) {
    const key = `${row.month}-${row.currency}`;
    totalsByMonth.set(key, (totalsByMonth.get(key) || 0) + row.total);
  }

  return (
    <>
      <PageHeader eyebrow="FINOPS" title="Cloud costs" description="Track monthly cloud spend, spot anomalies and keep costs accountable." action={<label className="period-select">Year <select value={year} onChange={(event) => setYear(Number(event.target.value))}>{[now.getFullYear(), now.getFullYear() - 1, now.getFullYear() - 2].map((value) => <option key={value}>{value}</option>)}</select></label>} />
      {notice && <div role="status" className={`alert ${notice.startsWith("Cost record") || notice.startsWith("Imported") ? "alert-success" : "alert-error"}`}>{notice}</div>}
      <section className="panel cost-summary">
        <div className="panel-heading"><div><h2>Monthly spend summary</h2><p className="muted">Totals are grouped by currency and category.</p></div><label className="inline-filter">Service<select value={filters.serviceId} onChange={(event) => setFilters({ serviceId: event.target.value })}><option value="">All services</option>{data?.services.map((service) => <option key={service._id} value={service._id}>{service.name}</option>)}</select></label></div>
        {loading ? <Loading label="Loading cost data…" /> : error ? <ErrorState error={error} onRetry={reload} /> : data?.monthly.length ? <div className="month-grid">{Array.from({ length: 12 }, (_, index) => index + 1).map((month) => <div className="month-card" key={month}><span>{new Date(2000, month - 1).toLocaleString("en", { month: "short" })}</span>{currencies.length ? currencies.map((currency) => <strong key={currency}>{currency} {Number(totalsByMonth.get(`${month}-${currency}`) || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>) : <strong>—</strong>}<small>{data.anomalies.some((item) => item.month === month && item.isAnomaly) ? <span className="anomaly-label">Anomaly</span> : "Monthly total"}</small></div>)}</div> : <EmptyState title="No cost data for this year">Add a record manually or import your monthly cost CSV.</EmptyState>}
      </section>
      <section className="content-grid cost-entry-grid">
        <article className="panel form-panel">
          <div className="panel-heading"><div><h2>Add monthly cost</h2><p className="muted">Record spend by service, period and category.</p></div></div>
          <form onSubmit={create} className="stack">
            <label>Service<select required value={form.serviceId} onChange={(event) => setForm({ ...form, serviceId: event.target.value })}><option value="">Choose service</option>{data?.services.map((service) => <option key={service._id} value={service._id}>{service.name}</option>)}</select></label>
            <div className="form-row"><label>Year<input type="number" min="2000" max="9999" required value={form.year} onChange={(event) => setForm({ ...form, year: event.target.value })} /></label><label>Month<select value={form.month} onChange={(event) => setForm({ ...form, month: Number(event.target.value) })}>{Array.from({ length: 12 }, (_, index) => <option value={index + 1} key={index}>{new Date(2000, index).toLocaleString("en", { month: "long" })}</option>)}</select></label></div>
            <div className="form-row"><label>Amount<input type="number" min="0" step="0.01" required value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} placeholder="0.00" /></label><label>Currency<input required pattern="[A-Za-z]{3}" maxLength="3" value={form.currency} onChange={(event) => setForm({ ...form, currency: event.target.value.toUpperCase() })} /></label></div>
            <label>Category<select value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>{["compute", "storage", "network", "database", "other"].map((item) => <option key={item}>{item}</option>)}</select></label>
            <div className="form-actions"><button className="button button-primary" disabled={busy || !data?.services.length}>{busy ? "Saving…" : editing ? "Save cost changes" : "Add cost record"}</button>{editing && <button type="button" className="button button-outline" onClick={() => { setEditing(null); setForm(defaultForm); }}>Cancel</button>}</div>
          </form>
        </article>
        <article className="panel form-panel import-panel">
          <div className="panel-heading"><div><h2>Import cost CSV</h2><p className="muted">Upload up to 1,000 validated rows.</p></div><span className="upload-icon">↑</span></div>
          <p className="muted">Required columns, in order: <code>serviceId,year,month,amount,currency,category</code></p>
          <label className="upload-drop"> <span>↑</span><strong>{busy ? "Importing…" : "Choose a CSV file"}</strong><small>CSV files only · Row errors are reported</small><input type="file" accept=".csv,text/csv" disabled={busy} onChange={upload} /></label>
          <div className="import-note"><i>i</i><span>Currency totals stay separate so different currencies are never combined.</span></div>
        </article>
      </section>
      {importErrors.length > 0 && <section className="panel import-errors" aria-label="CSV row errors"><div className="panel-heading"><div><h2>Rows needing attention</h2><p className="muted">{importErrors.length} row(s) were rejected. Correct them and upload again.</p></div></div><div className="row-error-list">{importErrors.map((item) => <div key={item.row}><strong>Row {item.row}</strong><span>{item.errors.map((entry) => `${entry.field}: ${entry.message}`).join("; ")}</span></div>)}</div></section>}
      <section className="panel table-panel">
        <div className="panel-heading"><div><h2>Cost records</h2><p className="muted">Recent records for {year}</p></div></div>
        {loading ? <Loading /> : error ? null : data?.records.length ? <div className="table-scroll"><table><thead><tr><th>Service</th><th>Period</th><th>Category</th><th>Amount</th><th>Currency</th><th /></tr></thead><tbody>{data.records.filter((row) => row.year === year).map((row) => <tr key={row._id}><td>{data.services.find((service) => service._id === String(row.service?._id || row.service))?.name || `…${String(row.service?._id || row.service).slice(-8)}`}</td><td>{new Date(2000, row.month - 1).toLocaleString("en", { month: "long" })} {row.year}</td><td><span className="env-pill">{row.category}</span></td><td>{Number(row.amount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td><td>{row.currency}</td><td><button className="button button-quiet" onClick={() => editCost(row)}>Edit</button></td></tr>)}</tbody></table></div> : <EmptyState title="No records to display">Cost records will appear here after you add or import them.</EmptyState>}
      </section>
    </>
  );
}
