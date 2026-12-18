import {
  DEFAULT_PLAYBACK_SPEED,
  LOCAL_FILE_HOSTNAME,
  SITE_RULES_STORAGE_KEY,
  clampSpeed,
} from '../shared/speed';
import type { SiteRule, SiteRulePatch } from '../shared/types';

export interface KeyValueStorage {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

interface StoredSiteRules {
  version: 1;
  sites: Record<string, SiteRule>;
}

export function normalizeHostname(hostname: string): string {
  const normalized = hostname.trim().toLowerCase().replace(/\.$/, '');
  return normalized || LOCAL_FILE_HOSTNAME;
}

export function createDefaultRule(hostname: string): SiteRule {
  return {
    hostname: normalizeHostname(hostname),
    enabled: true,
    speed: DEFAULT_PLAYBACK_SPEED,
  };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function parseStoredRule(hostname: string, value: unknown): SiteRule | null {
  const candidate = asRecord(value);
  if (!candidate) {
    return null;
  }
  if (typeof candidate.enabled !== 'boolean' || typeof candidate.speed !== 'number') {
    return null;
  }
  return {
    hostname,
    enabled: candidate.enabled,
    speed: clampSpeed(candidate.speed),
  };
}

function parseStoredRules(value: unknown): Record<string, SiteRule> {
  const container = asRecord(value);
  if (!container || container.version !== 1) {
    return {};
  }
  const sites = asRecord(container.sites);
  if (!sites) {
    return {};
  }
  const parsed: Record<string, SiteRule> = {};
  for (const [rawHostname, rawRule] of Object.entries(sites)) {
    const hostname = normalizeHostname(rawHostname);
    if (!hostname) {
      continue;
    }
    const rule = parseStoredRule(hostname, rawRule);
    if (rule) {
      parsed[hostname] = rule;
    }
  }
  return parsed;
}

export class SiteRuleStore {
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(private readonly storage: KeyValueStorage) {}

  async getRule(hostname: string): Promise<SiteRule> {
    const normalized = normalizeHostname(hostname);
    await this.writeQueue;
    const sites = await this.readSites();
    return sites[normalized] ?? createDefaultRule(normalized);
  }

  async getAllRules(): Promise<SiteRule[]> {
    await this.writeQueue;
    const sites = await this.readSites();
    return Object.values(sites).sort((left, right) => left.hostname.localeCompare(right.hostname));
  }

  updateRule(hostname: string, patch: SiteRulePatch): Promise<SiteRule> {
    const normalized = normalizeHostname(hostname);
    const operation = this.writeQueue.then(async () => {
      const sites = await this.readSites();
      const current = sites[normalized] ?? createDefaultRule(normalized);
      const next: SiteRule = {
        hostname: normalized,
        enabled: typeof patch.enabled === 'boolean' ? patch.enabled : current.enabled,
        speed: typeof patch.speed === 'number' ? clampSpeed(patch.speed) : current.speed,
      };
      sites[normalized] = next;
      await this.writeSites(sites);
      return next;
    });
    this.writeQueue = operation.then(
      () => undefined,
      () => undefined,
    );
    return operation;
  }

  removeRule(hostname: string): Promise<void> {
    const normalized = normalizeHostname(hostname);
    const operation = this.writeQueue.then(async () => {
      const sites = await this.readSites();
      if (!(normalized in sites)) {
        return;
      }
      delete sites[normalized];
      await this.writeSites(sites);
    });
    this.writeQueue = operation.then(
      () => undefined,
      () => undefined,
    );
    return operation;
  }

  private async readSites(): Promise<Record<string, SiteRule>> {
    const stored = await this.storage.get(SITE_RULES_STORAGE_KEY);
    return parseStoredRules(stored[SITE_RULES_STORAGE_KEY]);
  }

  private async writeSites(sites: Record<string, SiteRule>): Promise<void> {
    const value: StoredSiteRules = { version: 1, sites };
    await this.storage.set({ [SITE_RULES_STORAGE_KEY]: value });
  }
}
