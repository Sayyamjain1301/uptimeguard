import { Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import PublicIncident from './pages/PublicIncident';
import ProtectedRoute from './components/ProtectedRoute';
import AuthPage from './pages/AuthPage';
import Dashboard from './pages/Dashboard';
import Account from './pages/Account';
import Activity from './pages/Activity';
import ApiKeys from './pages/ApiKeys';
import Incidents from './pages/Incidents';
import Maintenance from './pages/Maintenance';
import Reports from './pages/Reports';
import NotFound from './pages/NotFound';
import ServiceDetail from './pages/ServiceDetail';
import StatusPage from './pages/StatusPage';
import { ConfirmSubscription, Unsubscribe } from './pages/SubscriptionPages';

function App() {
  return (
    <Routes>
      <Route path="/login" element={<AuthPage mode="login" />} />
      <Route path="/register" element={<AuthPage mode="register" />} />
      <Route path="/status/:slug" element={<StatusPage />} />
      <Route path="/status/:slug/incidents/:id" element={<PublicIncident />} />
      <Route path="/subscribe/confirm/:token" element={<ConfirmSubscription />} />
      <Route path="/unsubscribe/:token" element={<Unsubscribe />} />
      <Route
        element={
          <ProtectedRoute>
            <Layout />
          </ProtectedRoute>
        }
      >
        <Route path="/" element={<Dashboard />} />
        <Route path="/services/:id" element={<ServiceDetail />} />
        <Route path="/incidents" element={<Incidents />} />
        <Route path="/maintenance" element={<Maintenance />} />
        <Route path="/reports" element={<Reports />} />
        <Route path="/api-keys" element={<ApiKeys />} />
        <Route path="/activity" element={<Activity />} />
        <Route path="/account" element={<Account />} />
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}

export default App;
