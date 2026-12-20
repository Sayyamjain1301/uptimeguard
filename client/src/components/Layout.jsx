import { NavLink, Outlet } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  ExternalLink,
  History,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Moon,
  Sun,
  UserRound,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import useTheme from '../hooks/useTheme';

function Layout() {
  const { user, logout } = useAuth();
  const { theme, toggle } = useTheme();

  return (
    <div className="shell">
      <aside className="sidebar">
        <NavLink to="/" className="brand" aria-label="UptimeGuard home">
          <span className="brand-mark">
            <Activity size={18} />
          </span>
          <span className="brand-text">UptimeGuard</span>
        </NavLink>
        <nav className="nav" aria-label="Main">
          <NavLink to="/" end>
            <LayoutDashboard size={18} /> <span>Dashboard</span>
          </NavLink>
          <NavLink to="/incidents">
            <AlertTriangle size={18} /> <span>Incidents</span>
          </NavLink>
          <NavLink to="/maintenance">
            <Wrench size={18} /> <span>Maintenance</span>
          </NavLink>
          <NavLink to="/reports">
            <BarChart3 size={18} /> <span>Reports</span>
          </NavLink>
          <NavLink to="/api-keys">
            <KeyRound size={18} /> <span>API keys</span>
          </NavLink>
          <NavLink to="/activity">
            <History size={18} /> <span>Activity</span>
          </NavLink>
          <NavLink to="/account">
            <UserRound size={18} /> <span>Account</span>
          </NavLink>
          <a href={`/status/${user.statusSlug}`} target="_blank" rel="noreferrer">
            <ExternalLink size={18} /> <span>Status page</span>
          </a>
        </nav>
        <div className="sidebar-spacer" />
        <nav className="nav" aria-label="Preferences">
          <button type="button" className="nav-btn" onClick={toggle}>
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            <span>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
          </button>
        </nav>
        <div className="user-box">
          <div className="avatar" aria-hidden="true">
            {user.name.charAt(0).toUpperCase()}
          </div>
          <div className="user-name">{user.name}</div>
          <button
            type="button"
            className="btn btn-small btn-icon"
            aria-label="Log out"
            title="Log out"
            onClick={logout}
            style={{ marginLeft: 'auto' }}
          >
            <LogOut size={16} />
          </button>
        </div>
      </aside>
      <main className="main">
        <Outlet />
      </main>
    </div>
  );
}

export default Layout;
