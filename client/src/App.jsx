import { NavLink, Route, Routes } from 'react-router-dom';
import Dashboard from './pages/Dashboard';
import Incidents from './pages/Incidents';
import NotFound from './pages/NotFound';
import ServiceDetail from './pages/ServiceDetail';

function App() {
  return (
    <>
      <header className="topbar">
        <span className="brand">UptimeGuard</span>
        <nav>
          <NavLink to="/" end>
            Dashboard
          </NavLink>
          <NavLink to="/incidents">Incidents</NavLink>
        </nav>
      </header>
      <main className="container">
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/services/:id" element={<ServiceDetail />} />
          <Route path="/incidents" element={<Incidents />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
    </>
  );
}

export default App;
