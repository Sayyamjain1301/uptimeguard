import fs from 'node:fs';
import path from 'node:path';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as api from '../api/client';
import OpenTabsModal from '../components/OpenTabsModal';
import * as bridge from '../utils/extensionBridge';
import { renderWithProviders } from './renderHelpers';

vi.mock('../api/client', async (importOriginal) => ({
  ...(await importOriginal()),
  exportServices: vi.fn(),
  importServices: vi.fn(),
}));
vi.mock('../utils/extensionBridge', () => ({
  isExtensionInstalled: vi.fn(),
  fetchOpenTabs: vi.fn(),
}));

beforeEach(() => vi.resetAllMocks());

const tabs = [
  { title: 'Docs', url: 'https://docs.example.com/' },
  { title: 'Docs again', url: 'https://docs.example.com/#x' },
  { title: 'Mine', url: 'https://mine.dev' },
  { title: 'Settings', url: 'chrome://settings' },
  { title: 'Dev', url: 'http://localhost:3000/' },
  { title: 'Blog', url: 'https://blog.example.org/post' },
];

describe('fetch open tabs', () => {
  it('explains how to install the extension when it is missing', async () => {
    bridge.isExtensionInstalled.mockResolvedValue(false);
    renderWithProviders(<OpenTabsModal onClose={() => {}} onDone={() => {}} />);
    expect(
      await screen.findByText(/Install the UptimeGuard extension once/)
    ).toBeInTheDocument();
    expect(screen.getByText('brave://extensions')).toBeInTheDocument();
    expect(bridge.fetchOpenTabs).not.toHaveBeenCalled();
    bridge.isExtensionInstalled.mockResolvedValue(true);
    bridge.fetchOpenTabs.mockResolvedValue([]);
    api.exportServices.mockResolvedValue({ services: [] });
    await userEvent.click(screen.getByRole('button', { name: /I installed it/ }));
    expect(await screen.findByText('No web pages are open')).toBeInTheDocument();
  });

  it('lists the tabs, greys out monitored and local ones, and adds the ticked ones', async () => {
    bridge.isExtensionInstalled.mockResolvedValue(true);
    bridge.fetchOpenTabs.mockResolvedValue(tabs);
    api.exportServices.mockResolvedValue({ services: [{ url: 'https://mine.dev/' }] });
    api.importServices.mockResolvedValue({ created: 1, skipped: [] });
    const onDone = vi.fn();
    renderWithProviders(<OpenTabsModal onClose={() => {}} onDone={onDone} />);
    expect(await screen.findByText('2 of 2 selected')).toBeInTheDocument();
    expect(screen.getAllByRole('checkbox', { name: /./ }).length).toBeGreaterThan(3);
    expect(screen.getByText('already monitored')).toBeInTheDocument();
    expect(screen.getByText('local address')).toBeInTheDocument();
    expect(screen.queryByText('Settings')).not.toBeInTheDocument();
    expect(screen.getAllByText('Docs')).toHaveLength(1);
    await userEvent.click(screen.getByRole('checkbox', { name: /Blog/ }));
    expect(screen.getByText('1 of 2 selected')).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Check every'), '15');
    await userEvent.click(screen.getByRole('button', { name: 'Monitor 1 selected' }));
    await waitFor(() =>
      expect(api.importServices).toHaveBeenCalledWith([
        { name: 'Docs', url: 'https://docs.example.com', intervalMinutes: 15 },
      ])
    );
    await waitFor(() => expect(onDone).toHaveBeenCalledWith({ created: 1, skipped: [] }));
  });

  it('can select all and fetches again when other windows are included', async () => {
    bridge.isExtensionInstalled.mockResolvedValue(true);
    bridge.fetchOpenTabs.mockResolvedValue(tabs);
    api.exportServices.mockResolvedValue({ services: [] });
    renderWithProviders(<OpenTabsModal onClose={() => {}} onDone={() => {}} />);
    await screen.findByText('3 of 3 selected');
    await userEvent.click(screen.getByLabelText('Select all tabs'));
    expect(screen.getByText('0 of 3 selected')).toBeInTheDocument();
    await userEvent.click(screen.getByLabelText('Select all tabs'));
    expect(screen.getByText('3 of 3 selected')).toBeInTheDocument();
    await userEvent.click(screen.getByLabelText('Include other windows'));
    await waitFor(() => expect(bridge.fetchOpenTabs).toHaveBeenLastCalledWith(true));
  });

  it('shows errors from the server', async () => {
    bridge.isExtensionInstalled.mockResolvedValue(true);
    bridge.fetchOpenTabs.mockResolvedValue([
      { title: 'A site', url: 'https://a.example.com' },
    ]);
    api.exportServices.mockResolvedValue({ services: [] });
    api.importServices.mockRejectedValue({
      response: { data: { message: 'Too many requests' } },
    });
    renderWithProviders(<OpenTabsModal onClose={() => {}} onDone={() => {}} />);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Monitor 1 selected' })
    );
    expect(await screen.findByText('Too many requests')).toBeInTheDocument();
  });
});

// jsdom does not fill in event.source for window.postMessage like a real browser does, so the
// tests deliver messages themselves with source set to the window.
const fakePostMessage = (answer) => {
  const original = window.postMessage.bind(window);
  vi.spyOn(window, 'postMessage').mockImplementation((data, origin) => {
    if (data?.source === 'uptimeguard-app') {
      answer(data).forEach((reply) =>
        setTimeout(
          () =>
            window.dispatchEvent(
              new MessageEvent('message', {
                data: reply,
                source: window,
                origin: window.location.origin,
              })
            ),
          0
        )
      );
      return;
    }
    original(data, origin);
  });
};

describe('extension bridge (page side)', () => {
  it('rejects quickly when no extension answers', async () => {
    const real = await vi.importActual('../utils/extensionBridge');
    expect(await real.isExtensionInstalled()).toBe(false);
  });

  it('gets tabs when an extension answers', async () => {
    const real = await vi.importActual('../utils/extensionBridge');
    fakePostMessage((d) => [
      {
        source: 'uptimeguard-extension',
        requestId: d.requestId,
        ...(d.type === 'PING'
          ? { type: 'PONG' }
          : { type: 'TABS', tabs: [{ title: 'T', url: 'https://t.com' }] }),
      },
    ]);
    expect(await real.isExtensionInstalled()).toBe(true);
    expect(await real.fetchOpenTabs(true)).toEqual([
      { title: 'T', url: 'https://t.com' },
    ]);
  });

  it('ignores answers to other requests and passes errors on', async () => {
    const real = await vi.importActual('../utils/extensionBridge');
    fakePostMessage((d) => [
      { source: 'uptimeguard-extension', requestId: 'someone-else', type: 'PONG' },
      {
        source: 'uptimeguard-extension',
        requestId: d.requestId,
        type: 'ERROR',
        message: 'boom',
      },
    ]);
    await expect(real.fetchOpenTabs()).rejects.toThrow('boom');
  });

  it('ignores messages that do not come from the extension', async () => {
    const real = await vi.importActual('../utils/extensionBridge');
    fakePostMessage((d) => [
      { source: 'some-other-script', requestId: d.requestId, type: 'PONG' },
    ]);
    expect(await real.isExtensionInstalled()).toBe(false);
  });
});

describe('the two copies of the tab helpers', () => {
  it('stay identical (the client cannot import from ../extension in the Docker build)', () => {
    const root = path.resolve(__dirname, '../../..');
    const a = fs.readFileSync(path.join(root, 'extension/lib.js'), 'utf8');
    const b = fs.readFileSync(path.join(root, 'client/src/utils/tabs.js'), 'utf8');
    expect(b.replace(/\s+/g, ' ')).toBe(a.replace(/\s+/g, ' '));
  });
});
