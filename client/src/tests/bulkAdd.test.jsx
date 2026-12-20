import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as api from '../api/client';
import BulkAddModal from '../components/BulkAddModal';
import { parseUrlList } from '../utils/urlList';
import {
  chunk,
  isLocalAddress,
  nameFor,
  normalizeUrl,
  tabsToCandidates,
  toImportPayload,
} from '../../../extension/lib.js';
import { renderWithProviders } from './renderHelpers';

vi.mock('../api/client', async (importOriginal) => ({
  ...(await importOriginal()),
  importServices: vi.fn(),
}));

beforeEach(() => vi.resetAllMocks());

describe('parseUrlList', () => {
  it('finds links separated by lines, spaces and commas', () => {
    const { rows } = parseUrlList(
      'https://a.com\nhttps://b.com, https://c.com  http://d.org/x?y=1'
    );
    expect(rows.map((r) => r.url)).toEqual([
      'https://a.com',
      'https://b.com',
      'https://c.com',
      'http://d.org/x?y=1',
    ]);
  });

  it('adds https:// to bare domains and names rows after the host', () => {
    const { rows } = parseUrlList('www.example.com github.com/features');
    expect(rows).toEqual([
      { url: 'https://www.example.com', name: 'example.com' },
      { url: 'https://github.com/features', name: 'github.com' },
    ]);
  });

  it('shows duplicates once (ignoring #fragment and trailing slash)', () => {
    const { rows } = parseUrlList('https://a.com/ https://a.com https://A.com/#top');
    expect(rows).toHaveLength(1);
  });

  it('ignores things that are not web links', () => {
    const { rows, ignored } = parseUrlList(
      'hello ftp://x.com file:///etc/passwd javascript:alert(1) a.b'
    );
    expect(rows.map((r) => r.url)).toEqual(['https://a.b']);
    expect(ignored).toEqual([
      'hello',
      'ftp://x.com',
      'file:///etc/passwd',
      'javascript:alert(1)',
    ]);
  });

  it('copes with empty and odd input', () => {
    expect(parseUrlList('').rows).toEqual([]);
    expect(parseUrlList(null).rows).toEqual([]);
    expect(parseUrlList('   \n ,, ').rows).toEqual([]);
  });
});

describe('paste links dialog', () => {
  const type = async (text) => {
    const box = screen.getByLabelText('Paste links');
    await userEvent.click(box);
    await userEvent.paste(text);
  };

  it('lists found links as ticked boxes and sends only the ticked ones', async () => {
    api.importServices.mockResolvedValue({ created: 2, skipped: [] });
    const onDone = vi.fn();
    renderWithProviders(<BulkAddModal onClose={() => {}} onDone={onDone} />);
    expect(screen.getByRole('button', { name: /Monitor 0 selected/ })).toBeDisabled();
    await type('https://a.com https://b.com https://c.com');
    expect(screen.getByText('3 of 3 links selected')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('checkbox', { name: /b\.com/ }));
    expect(screen.getByText('2 of 3 links selected')).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Check every'), '15');
    await userEvent.click(screen.getByRole('button', { name: 'Monitor 2 selected' }));
    await waitFor(() =>
      expect(api.importServices).toHaveBeenCalledWith([
        { name: 'a.com', url: 'https://a.com', intervalMinutes: 15 },
        { name: 'c.com', url: 'https://c.com', intervalMinutes: 15 },
      ])
    );
    await waitFor(() => expect(onDone).toHaveBeenCalledWith({ created: 2, skipped: [] }));
  });

  it('sends more than 50 links in several requests', async () => {
    api.importServices.mockResolvedValue({ created: 1, skipped: [] });
    const onDone = vi.fn();
    renderWithProviders(<BulkAddModal onClose={() => {}} onDone={onDone} />);
    await type(Array.from({ length: 120 }, (_, i) => `https://site${i}.com`).join(' '));
    await userEvent.click(screen.getByRole('button', { name: 'Monitor 120 selected' }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(api.importServices).toHaveBeenCalledTimes(3);
    expect(api.importServices.mock.calls.map((c) => c[0].length)).toEqual([50, 50, 20]);
    expect(onDone).toHaveBeenCalledWith({ created: 3, skipped: [] });
  });

  it('mentions links it ignored and shows server errors', async () => {
    api.importServices.mockRejectedValue({
      response: { data: { message: 'Import between 1 and 50 services at a time' } },
    });
    renderWithProviders(<BulkAddModal onClose={() => {}} onDone={() => {}} />);
    await type('https://a.com not-a-link');
    expect(screen.getByText(/Ignored \(not web links\): not-a-link/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Monitor 1 selected' }));
    expect(await screen.findByText(/Import between 1 and 50/)).toBeInTheDocument();
  });
});

describe('browser extension helpers', () => {
  it('normalizeUrl ignores fragments, a trailing slash and host case', () => {
    expect(normalizeUrl('https://Example.com/#top')).toBe('https://example.com');
    expect(normalizeUrl('https://example.com/a/')).toBe('https://example.com/a');
    expect(normalizeUrl('https://example.com/a?x=1#y')).toBe('https://example.com/a?x=1');
    expect(normalizeUrl('not a url')).toBe('');
  });

  it('nameFor uses the title, else the host, within 60 characters', () => {
    expect(nameFor({ title: '  Pay   API  ', url: 'https://pay.com' })).toBe('Pay API');
    expect(nameFor({ title: '', url: 'https://www.pay.com/x' })).toBe('pay.com');
    expect(nameFor({ title: 'x', url: 'https://www.pay.com' })).toBe('pay.com');
    expect(nameFor({ title: 'T'.repeat(100), url: 'https://a.com' })).toHaveLength(60);
  });

  it('tabsToCandidates keeps web pages once and marks monitored ones', () => {
    const tabs = [
      { title: 'Home', url: 'https://example.com/' },
      { title: 'Home again', url: 'https://example.com/#section' },
      { title: 'Settings', url: 'chrome://settings' },
      { title: 'Ext', url: 'chrome-extension://abc/popup.html' },
      { title: 'Local file', url: 'file:///tmp/a.html' },
      { title: 'New tab', url: '' },
      { title: 'GitHub', url: 'https://github.com' },
      { title: 'Mine', url: 'https://mine.dev/app' },
    ];
    const rows = tabsToCandidates(tabs, ['https://mine.dev/app/', 'https://other.com']);
    expect(rows).toEqual([
      { url: 'https://example.com', name: 'Home', already: false, local: false },
      { url: 'https://github.com', name: 'GitHub', already: false, local: false },
      { url: 'https://mine.dev/app', name: 'Mine', already: true, local: false },
    ]);
  });

  it('flags localhost and private network addresses', () => {
    [
      'http://localhost:3000',
      'http://127.0.0.1',
      'http://192.168.1.5/admin',
      'http://10.0.0.2',
      'http://172.20.1.1',
      'http://169.254.169.254',
      'http://myprinter.local',
      'http://app.localhost',
    ].forEach((u) => expect(isLocalAddress(u)).toBe(true));
    [
      'https://example.com',
      'http://172.32.0.1',
      'https://192.169.0.1',
      'https://localhost.example.com',
      'garbage',
    ].forEach((u) => expect(isLocalAddress(u)).toBe(false));
    const [row] = tabsToCandidates([{ title: 'Dev', url: 'http://localhost:8081/' }]);
    expect(row.local).toBe(true);
  });

  it('builds the import payload and splits long lists', () => {
    expect(toImportPayload([{ name: 'A1', url: 'https://a.com' }], 15)).toEqual([
      { name: 'A1', url: 'https://a.com', intervalMinutes: 15 },
    ]);
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunk([], 50)).toEqual([]);
  });
});
