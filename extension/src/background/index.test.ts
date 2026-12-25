import { afterEach, describe, expect, it, vi } from 'vitest';
import { SITE_RULES_STORAGE_KEY } from '../shared/speed';
import { createFakeChrome, type FakeChrome } from '../test/fake-chrome';

async function loadBackground(initial: Record<string, unknown> = {}): Promise<FakeChrome> {
  const fake = createFakeChrome(initial);
  vi.stubGlobal('chrome', fake.chrome);
  vi.resetModules();
  await import('./index');
  return fake;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('background site-rule messages', () => {
  it('returns the normalized default rule for an unknown site', async () => {
    const fake = await loadBackground();

    await expect(
      fake.dispatchMessage({ type: 'site-rule/get', hostname: 'Example.COM.' }),
    ).resolves.toEqual({
      ok: true,
      rule: { hostname: 'example.com', enabled: true, speed: 1 },
    });
  });

  it('persists updates, clamps speed, and returns the rule on later reads', async () => {
    const fake = await loadBackground();

    await expect(
      fake.dispatchMessage({
        type: 'site-rule/update',
        hostname: 'Example.com',
        patch: { enabled: false, speed: 1.5 },
      }),
    ).resolves.toEqual({
      ok: true,
      rule: { hostname: 'example.com', enabled: false, speed: 1.5 },
    });
    expect(fake.storageData[SITE_RULES_STORAGE_KEY]).toEqual({
      version: 1,
      sites: {
        'example.com': { hostname: 'example.com', enabled: false, speed: 1.5 },
      },
    });

    await expect(
      fake.dispatchMessage({
        type: 'site-rule/update',
        hostname: 'example.com',
        patch: { speed: 100 },
      }),
    ).resolves.toEqual({
      ok: true,
      rule: { hostname: 'example.com', enabled: false, speed: 16 },
    });

    await expect(
      fake.dispatchMessage({ type: 'site-rule/get', hostname: 'example.com' }),
    ).resolves.toEqual({
      ok: true,
      rule: { hostname: 'example.com', enabled: false, speed: 16 },
    });
  });

  it('does not respond to malformed requests', async () => {
    const fake = await loadBackground();
    const malformed: unknown[] = [
      null,
      'site-rule/get',
      [],
      { type: 'site-rule/get' },
      { type: 'site-rule/get', hostname: 42 },
      { type: 'site-rule/update', hostname: 'example.com' },
      { type: 'site-rule/update', hostname: 'example.com', patch: null },
      { type: 'site-rule/update', hostname: 'example.com', patch: [] },
      { type: 'site-rule/update', hostname: 'example.com', patch: { speed: '2' } },
      { type: 'site-rule/update', hostname: 'example.com', patch: { enabled: 'yes' } },
      { type: 'unknown', hostname: 'example.com' },
    ];

    for (const message of malformed) {
      await expect(fake.dispatchMessage(message)).resolves.toBeUndefined();
    }
    expect(Object.keys(fake.storageData)).toHaveLength(0);
  });

  it('returns typed error responses when storage reads or writes fail', async () => {
    const fake = await loadBackground();
    const local = fake.chrome.storage.local as unknown as {
      get: (keys?: string | string[] | Record<string, unknown> | null) => Promise<Record<string, unknown>>;
      set: (items: Record<string, unknown>) => Promise<void>;
    };

    vi.spyOn(local, 'get').mockRejectedValueOnce(new Error('storage read unavailable'));
    await expect(
      fake.dispatchMessage({ type: 'site-rule/get', hostname: 'example.com' }),
    ).resolves.toEqual({ ok: false, error: 'storage read unavailable' });

    vi.spyOn(local, 'set').mockRejectedValueOnce(new Error('storage write unavailable'));
    await expect(
      fake.dispatchMessage({
        type: 'site-rule/update',
        hostname: 'example.com',
        patch: { speed: 2 },
      }),
    ).resolves.toEqual({ ok: false, error: 'storage write unavailable' });
  });
});
