import { useState } from "react";
import { servicesApi } from "../api/endpoints";
import useLoad from "../hooks/useLoad";
import { EmptyState, ErrorState, Loading, PageHeader } from "../components/States";

const emptyForm = { name: "", description: "", repositoryUrl: "" };

export default function ServicesPage() {
  const { data, loading, error, reload } = useLoad(async () => {
    const result = await servicesApi.list({ limit: 100 });
    return result.data || [];
  }, []);
  const [form, setForm] = useState(emptyForm);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");

  async function submit(event) {
    event.preventDefault();
    setSaving(true); setNotice("");
    try {
      const payload = { ...form, repositoryUrl: form.repositoryUrl || null };
      if (editing) await servicesApi.update(editing, payload);
      else await servicesApi.create(payload);
      setForm(emptyForm); setEditing(null); setNotice(editing ? "Service updated." : "Service created.");
      await reload();
    } catch (requestError) { setNotice(requestError.message); }
    finally { setSaving(false); }
  }

  function edit(service) {
    setEditing(service._id);
    setForm({ name: service.name || "", description: service.description || "", repositoryUrl: service.repositoryUrl || "" });
  }

  async function remove(service) {
    if (!window.confirm(`Deactivate ${service.name}?`)) return;
    try { await servicesApi.remove(service._id); setNotice(`${service.name} deactivated.`); await reload(); }
    catch (requestError) { setNotice(requestError.message); }
  }

  return (
    <>
      <PageHeader eyebrow="CATALOG" title="Services" description="Manage the services and environments your team operates." action={<span className="count-chip">{data?.length ?? 0} services</span>} />
      {notice && <div role="status" className={`alert ${notice.includes("created") || notice.includes("updated") || notice.includes("deactivated") ? "alert-success" : "alert-error"}`}>{notice}</div>}
      <section className="content-grid">
        <article className="panel form-panel">
          <div className="panel-heading"><div><h2>{editing ? "Edit service" : "Add a service"}</h2><p className="muted">Keep your service catalog up to date.</p></div></div>
          <form onSubmit={submit} className="stack">
            <label>Service name<input required minLength={2} maxLength={100} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="payments-api" /></label>
            <label>Description<textarea maxLength={1000} rows="3" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="What does this service do?" /></label>
            <label>Repository URL<input type="url" value={form.repositoryUrl} onChange={(event) => setForm({ ...form, repositoryUrl: event.target.value })} placeholder="https://github.com/org/repo" /></label>
            <div className="form-actions"><button className="button button-primary" disabled={saving}>{saving ? "Saving…" : editing ? "Save changes" : "Create service"}</button>{editing && <button type="button" className="button button-outline" onClick={() => { setEditing(null); setForm(emptyForm); }}>Cancel</button>}</div>
          </form>
        </article>
        <article className="panel list-panel">
          <div className="panel-heading"><div><h2>Your services</h2><p className="muted">Services visible to your account</p></div></div>
          {loading ? <Loading /> : error ? <ErrorState error={error} onRetry={reload} /> : !data?.length ? <EmptyState title="No services yet">Add your first service to get started.</EmptyState> : <div className="service-list">{data.map((service) => <div className="service-item" key={service._id}><div className="service-avatar">{service.name?.slice(0, 1).toUpperCase()}</div><div className="service-main"><strong>{service.name}</strong><span>{service.description || service.repositoryUrl || "No description"}</span><small>{service.isActive ? "Active" : "Inactive"}</small></div><div className="service-actions"><button className="button button-quiet" onClick={() => edit(service)}>Edit</button><button className="button button-quiet danger-text" onClick={() => remove(service)}>Deactivate</button></div></div>)}</div>}
        </article>
      </section>
    </>
  );
}
