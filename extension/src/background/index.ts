import type { BackgroundRequest, BackgroundResponse, SiteRulePatch } from '../shared/types';
import { SiteRuleStore, type KeyValueStorage } from '../content/site-rules';

const store = new SiteRuleStore(chrome.storage.local as unknown as KeyValueStorage);

function isPatch(value: unknown): value is SiteRulePatch {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const patch = value as Record<string, unknown>;
  const validEnabled = patch.enabled === undefined || typeof patch.enabled === 'boolean';
  const validSpeed = patch.speed === undefined || typeof patch.speed === 'number';
  return validEnabled && validSpeed;
}

function isBackgroundRequest(value: unknown): value is BackgroundRequest {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.hostname !== 'string') {
    return false;
  }
  if (candidate.type === 'site-rule/get') {
    return true;
  }
  if (candidate.type === 'site-rule/update') {
    return isPatch(candidate.patch);
  }
  return false;
}

async function handleRequest(request: BackgroundRequest): Promise<BackgroundResponse> {
  if (request.type === 'site-rule/get') {
    return { ok: true, rule: await store.getRule(request.hostname) };
  }
  return { ok: true, rule: await store.updateRule(request.hostname, request.patch) };
}

chrome.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
  if (!isBackgroundRequest(message)) {
    return false;
  }
  void handleRequest(message)
    .then((response) => {
      sendResponse(response satisfies BackgroundResponse);
    })
    .catch((error: unknown) => {
      const response: BackgroundResponse = {
        ok: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
      sendResponse(response);
    });
  return true;
});
