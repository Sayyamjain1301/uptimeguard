import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';
import EmptyState from '../components/EmptyState';

function NotFound() {
  return (
    <div className="status-wrap">
      <EmptyState icon={Compass} title="Page not found">
        This page does not exist. <Link to="/">Go to dashboard</Link>
      </EmptyState>
    </div>
  );
}

export default NotFound;
