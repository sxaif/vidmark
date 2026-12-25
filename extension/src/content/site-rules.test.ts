import { describe, expect, it } from 'vitest';
import { LOCAL_FILE_HOSTNAME, SITE_RULES_STORAGE_KEY } from '../shared/speed';
import {
  SiteRuleStore,
  createDefaultRule,
  normalizeHostname,
  type KeyValueStorage,
} from './site-rules';

function createMemoryStorage(initial: Record<string, unknown> = {}): KeyValueStorage & {
  data: Record<string, unknown>;
} {
  const data: Record<string, unknown> = { ...initial };
  return {
    data,
    get(key: string) {
      return Promise.resolve(key in data ? { [key]: data[key] } : {});
    },
    set(items: Record<string, unknown>) {
      Object.assign(data, items);
      return Promise.resolve();
    },
  };
}

describe('SiteRuleStore', () => {
  it('returns disabled-free default rules for unknown sites', async () => {
    const store = new SiteRuleStore(createMemoryStorage());
    await expect(store.getRule('Example.com.')).resolves.toEqual({
      hostname: 'example.com',
      enabled: true,
      speed: 1,
    });
  });

  it('normalizes empty and file hostnames', () => {
    expect(normalizeHostname('  ')).toBe(LOCAL_FILE_HOSTNAME);
    expect(normalizeHostname('WWW.Example.COM.')).toBe('www.example.com');
  });

  it('creates and persists site rules', async () => {
    const storage = createMemoryStorage();
    const store = new SiteRuleStore(storage);
    const updated = await store.updateRule('example.com', { enabled: true, speed: 1.5 });
    expect(updated).toEqual({ hostname: 'example.com', enabled: true, speed: 1.5 });
    expect(storage.data[SITE_RULES_STORAGE_KEY]).toEqual({
      version: 1,
      sites: { 'example.com': { hostname: 'example.com', enabled: true, speed: 1.5 } },
    });
    await expect(store.getRule('example.com')).resolves.toEqual(updated);
  });

  it('clamps speeds from updates and stored values', async () => {
    const storage = createMemoryStorage();
    const store = new SiteRuleStore(storage);
    await expect(store.updateRule('a.test', { speed: 100 })).resolves.toMatchObject({ speed: 16 });
    await expect(store.updateRule('a.test', { speed: 0 })).resolves.toMatchObject({ speed: 0.1 });
  });

  it('keeps existing fields when patching', async () => {
    const store = new SiteRuleStore(createMemoryStorage());
    await store.updateRule('a.test', { enabled: false, speed: 2 });
    await expect(store.updateRule('a.test', { speed: 3 })).resolves.toEqual({
      hostname: 'a.test',
      enabled: false,
      speed: 3,
    });
    await expect(store.updateRule('a.test', { enabled: true })).resolves.toEqual({
      hostname: 'a.test',
      enabled: true,
      speed: 3,
    });
  });

  it('serializes concurrent updates without losing writes', async () => {
    const store = new SiteRuleStore(createMemoryStorage());
    await Promise.all([
      store.updateRule('a.test', { enabled: false }),
      store.updateRule('a.test', { speed: 2 }),
      store.updateRule('b.test', { speed: 3 }),
    ]);
    await expect(store.getAllRules()).resolves.toEqual([
      { hostname: 'a.test', enabled: false, speed: 2 },
      { hostname: 'b.test', enabled: true, speed: 3 },
    ]);
  });

  it('removes rules and tolerates missing rules', async () => {
    const storage = createMemoryStorage();
    const store = new SiteRuleStore(storage);
    await store.updateRule('a.test', { speed: 2 });
    await store.removeRule('a.test');
    await store.removeRule('missing.test');
    await expect(store.getRule('a.test')).resolves.toEqual(createDefaultRule('a.test'));
  });

  it('ignores malformed stored payloads', async () => {
    const storage = createMemoryStorage({
      [SITE_RULES_STORAGE_KEY]: {
        version: 1,
        sites: {
          'good.test': { hostname: 'ignored', enabled: false, speed: 1.5 },
          'bad.test': { enabled: 'yes', speed: 1 },
          'broken.test': null,
        },
      },
    });
    const store = new SiteRuleStore(storage);
    await expect(store.getAllRules()).resolves.toEqual([
      { hostname: 'good.test', enabled: false, speed: 1.5 },
    ]);

    storage.data[SITE_RULES_STORAGE_KEY] = { version: 2, sites: {} };
    await expect(store.getAllRules()).resolves.toEqual([]);
  });

  it('waits for pending writes before reading', async () => {
    const storage = createMemoryStorage();
    const store = new SiteRuleStore(storage);
    const pending = store.updateRule('a.test', { speed: 2 });
    await expect(store.getRule('a.test')).resolves.toMatchObject({ speed: 2 });
    await pending;
  });
});
