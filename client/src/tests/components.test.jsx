import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ConfirmDialog from '../components/ConfirmDialog';
import Modal from '../components/Modal';
import Pagination from '../components/Pagination';
import SslBadge from '../components/SslBadge';
import UptimeBar from '../components/UptimeBar';
import { ToastProvider, useToast } from '../context/ToastContext';

describe('UptimeBar', () => {
  it('colours each day by uptime and marks empty days', () => {
    const days = [
      { date: '2026-12-17', total: 0, up: 0, uptimePercent: null },
      { date: '2026-12-18', total: 10, up: 10, uptimePercent: 100 },
      { date: '2026-12-19', total: 10, up: 9, uptimePercent: 90 },
    ];
    const { container } = render(<UptimeBar days={days} />);
    const bars = container.querySelectorAll('i');
    expect(bars).toHaveLength(3);
    expect(bars[0]).not.toHaveClass('b-up', 'b-down');
    expect(bars[1]).toHaveClass('b-up');
    expect(bars[2]).toHaveClass('b-down');
    expect(bars[0]).toHaveAttribute('title', '2026-12-17: no data');
    expect(screen.getByRole('img')).toHaveAttribute(
      'aria-label',
      expect.stringContaining('3 days')
    );
  });
});

describe('SslBadge', () => {
  const inDays = (n) => new Date(Date.now() + n * 86400000 - 3600000).toISOString();

  it('renders nothing without a date', () => {
    const { container } = render(<SslBadge expiresAt={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it.each([
    [90, 'SSL 90d', 'badge-up'],
    [20, 'SSL 20d', 'badge-warn'],
    [3, 'SSL 3d', 'badge-down'],
  ])('%i days left', (days, label, tone) => {
    render(<SslBadge expiresAt={inDays(days)} />);
    expect(screen.getByText(label).closest('.badge')).toHaveClass(tone);
  });

  it('shows expired certificates', () => {
    render(<SslBadge expiresAt={inDays(-5)} />);
    expect(screen.getByText('SSL expired')).toBeInTheDocument();
  });
});

describe('Modal and ConfirmDialog', () => {
  it('closes on Escape and exposes dialog semantics', async () => {
    const onClose = vi.fn();
    render(
      <Modal title="Edit thing" onClose={onClose}>
        <p>content</p>
      </Modal>
    );
    expect(screen.getByRole('dialog', { name: 'Edit thing' })).toHaveAttribute(
      'aria-modal',
      'true'
    );
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalled();
  });

  it('confirm runs the action, cancel does not', async () => {
    const onConfirm = vi.fn().mockResolvedValue();
    const onCancel = vi.fn();
    render(
      <ConfirmDialog
        title="Sure?"
        message="This is permanent"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />
    );
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onConfirm).toHaveBeenCalled();
  });
});

describe('Pagination', () => {
  it('is hidden for a single page', () => {
    const { container } = render(
      <Pagination meta={{ page: 1, pages: 1 }} onChange={() => {}} />
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('moves between pages and disables the edges', async () => {
    const onChange = vi.fn();
    render(<Pagination meta={{ page: 1, pages: 3 }} onChange={onChange} />);
    expect(screen.getByRole('button', { name: /Previous/ })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: /Next/ }));
    expect(onChange).toHaveBeenCalledWith(2);
    expect(screen.getByText('Page 1 of 3')).toBeInTheDocument();
  });
});

describe('Toasts', () => {
  function Button() {
    const toast = useToast();
    return <button onClick={() => toast.success('Saved!')}>go</button>;
  }

  it('shows a message and lets the user dismiss it', async () => {
    render(
      <ToastProvider>
        <Button />
      </ToastProvider>
    );
    await userEvent.click(screen.getByText('go'));
    expect(screen.getByText('Saved!')).toBeInTheDocument();
    await userEvent.click(screen.getByLabelText('Dismiss'));
    expect(screen.queryByText('Saved!')).not.toBeInTheDocument();
  });
});
