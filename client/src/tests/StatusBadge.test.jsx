import { render, screen } from '@testing-library/react';
import StatusBadge from '../components/StatusBadge';

describe('StatusBadge', () => {
  it.each([
    ['UP', 'Up', 'badge-up'],
    ['DOWN', 'Down', 'badge-down'],
    ['UNKNOWN', 'Unknown', 'badge-unknown'],
    ['OPEN', 'Open', 'badge-open'],
    ['RESOLVED', 'Resolved', 'badge-resolved'],
  ])('renders %s as "%s"', (status, label, className) => {
    render(<StatusBadge status={status} />);
    const badge = screen.getByText(label);
    expect(badge).toBeInTheDocument();
    expect(badge).toHaveClass(className);
  });
});
