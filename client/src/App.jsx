import { lazy, Suspense, useState } from "react";
import { NavLink, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "./context/AuthContext";
import { Loading } from "./components/States";

const DashboardPage = lazy(() => import("./pages/DashboardPage"));
const ServicesPage = lazy(() => import("./pages/ServicesPage"));
const DeploymentsPage = lazy(() => import("./pages/DeploymentsPage"));
const IncidentsPage = lazy(() => import("./pages/IncidentsPage"));
const CostsPage = lazy(() => import("./pages/CostsPage"));

const links = [
  { to: "/", label: "Overview", icon: "◫", end: true },
  { to: "/services", label: "Services", icon: "◈" },
  { to: "/deployments", label: "Deployments", icon: "↗" },
  { to: "/incidents", label: "Incidents", icon: "△" },
  { to: "/costs", label: "Cloud costs", icon: "$" },
];

export default function App() {
  const { user, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  const active = links.find((link) => link.end ? location.pathname === link.to : location.pathname.startsWith(link.to));

  function signOut() {
    logout();
    window.location.assign("/login");
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${menuOpen ? "sidebar-open" : ""}`}>
        <div className="sidebar-brand"><div className="brand-mark">CP</div><div><strong>CloudPulse</strong><small>OPERATIONS</small></div></div>
        <p className="nav-caption">WORKSPACE</p>
        <nav className="main-nav" aria-label="Main navigation">
          {links.map((link) => <NavLink key={link.to} to={link.to} end={link.end} onClick={() => setMenuOpen(false)} className={({ isActive }) => `nav-link ${isActive ? "nav-link-active" : ""}`}><span>{link.icon}</span>{link.label}{link.to === "/incidents" && <i className="nav-indicator" />}</NavLink>)}
        </nav>
        <div className="sidebar-bottom">
          <div className="system-status"><span className="status-dot" /> All systems operational</div>
          <div className="profile">
            <div className="avatar">{user?.email?.slice(0, 1).toUpperCase() || "U"}</div>
            <div className="profile-info"><strong>{user?.email}</strong><small>{user?.role || "member"}</small></div>
            <button title="Sign out" aria-label="Sign out" className="icon-button" onClick={signOut}>↪</button>
          </div>
        </div>
      </aside>
      {menuOpen && <button className="mobile-backdrop" aria-label="Close navigation" onClick={() => setMenuOpen(false)} />}
      <main className="main-area">
        <header className="topbar"><button className="menu-toggle" aria-label="Open navigation" onClick={() => setMenuOpen(!menuOpen)}>☰</button><div className="breadcrumb">Workspace <span>/</span> <strong>{active?.label || "Overview"}</strong></div><div className="topbar-right"><span className="live-label"><i /> Live workspace</span><span className="topbar-avatar">{user?.email?.slice(0, 1).toUpperCase()}</span></div></header>
        <div className="page-content">
          <Suspense fallback={<Loading label="Loading workspace…" />}>
            <Routes>
              <Route index element={<DashboardPage />} />
              <Route path="services" element={<ServicesPage />} />
              <Route path="deployments" element={<DeploymentsPage />} />
              <Route path="incidents" element={<IncidentsPage />} />
              <Route path="costs" element={<CostsPage />} />
              <Route path="*" element={<DashboardPage />} />
            </Routes>
          </Suspense>
        </div>
      </main>
    </div>
  );
}
