import { afterEach, describe, expect, it, vi } from 'vitest';
import { SITE_RULES_STORAGE_KEY } from '../shared/speed';
import { createFakeChrome, type FakeChrome } from '../test/fake-chrome';
import { initPlaybackSpeed } from './index';
import { OVERLAY_HOST_ID } from './overlay';
import { normalizeHostname } from './site-rules';

type VideoWithPitchPrefix = HTMLVideoElement & { webkitPreservesPitch?: boolean };
type StoredRule = { enabled: boolean; speed: number };
type PersistedRule = StoredRule & { hostname: string };

let cleanup: (() => void) | null = null;

function storedRules(hostname: string, rule: StoredRule): Record<string, unknown> {
  return {
    [SITE_RULES_STORAGE_KEY]: {
      version: 1,
      sites: {
        [hostname]: { hostname, ...rule },
      },
    },
  };
}

function installChrome(initial: Record<string, unknown> = {}): FakeChrome {
  const fake = createFakeChrome(initial);
  vi.stubGlobal('chrome', fake.chrome);
  return fake;
}

function readStoredRule(fake: FakeChrome, hostname: string): PersistedRule | undefined {
  const container = fake.storageData[SITE_RULES_STORAGE_KEY] as
    | { version?: unknown; sites?: Record<string, PersistedRule> }
    | undefined;
  return container?.sites?.[hostname];
}

function addVideo(): VideoWithPitchPrefix {
  const video = document.createElement('video') as VideoWithPitchPrefix;
  document.body.append(video);
  return video;
}

function keydown(key: string, options: KeyboardEventInit = {}): KeyboardEvent {
  return new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
    ...options,
  });
}

async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

afterEach(() => {
  cleanup?.();
  cleanup = null;
  delete window.__vidmarkSpeedLoaded__;
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
  document.documentElement
    .querySelectorAll(`#${OVERLAY_HOST_ID}`)
    .forEach((element) => element.remove());
});

describe('playback-speed content script', () => {
  it('loads the stored site rule and applies it to the primary video', async () => {
    const host = normalizeHostname(window.location.hostname);
    installChrome(storedRules(host, { enabled: true, speed: 1.5 }));
    const video = addVideo();

    cleanup = initPlaybackSpeed(document, window);
    await settle();

    expect(window.__vidmarkSpeedLoaded__).toBe(true);
    expect(video.playbackRate).toBe(1.5);
    expect(video.preservesPitch).toBe(true);
    expect(video.webkitPreservesPitch).toBe(true);
    expect(document.getElementById(OVERLAY_HOST_ID)).not.toBeNull();
  });

  it('wires keyboard shortcuts to speed changes, the overlay, and storage', async () => {
    const host = normalizeHostname(window.location.hostname);
    const fake = installChrome(storedRules(host, { enabled: true, speed: 2 }));
    const video = addVideo();

    cleanup = initPlaybackSpeed(document, window);
    await settle();
    expect(video.playbackRate).toBe(2);

    const decrease = keydown('[');
    document.body.dispatchEvent(decrease);
    expect(decrease.defaultPrevented).toBe(true);
    expect(video.playbackRate).toBe(1.75);
    const overlay = document.getElementById(OVERLAY_HOST_ID);
    expect(overlay?.style.opacity).toBe('1');
    expect(overlay?.shadowRoot?.querySelector('[role="status"]')?.textContent).toBe('1.75x');
    await settle();
    expect(readStoredRule(fake, host)).toEqual({ hostname: host, enabled: true, speed: 1.75 });

    const reset = keydown('\\');
    document.body.dispatchEvent(reset);
    expect(reset.defaultPrevented).toBe(true);
    expect(video.playbackRate).toBe(1);
    await settle();
    expect(readStoredRule(fake, host)).toEqual({ hostname: host, enabled: true, speed: 1 });

    const increase = keydown(']');
    document.body.dispatchEvent(increase);
    expect(increase.defaultPrevented).toBe(true);
    expect(video.playbackRate).toBe(1.25);
    expect(overlay?.shadowRoot?.querySelector('[role="status"]')?.textContent).toBe('1.25x');
    await settle();
    expect(readStoredRule(fake, host)).toEqual({ hostname: host, enabled: true, speed: 1.25 });
  });

  it('ignores shortcuts from editable targets and modified key presses', async () => {
    const host = normalizeHostname(window.location.hostname);
    const fake = installChrome(storedRules(host, { enabled: true, speed: 1.5 }));
    const video = addVideo();
    const input = document.createElement('input');
    document.body.append(input);

    cleanup = initPlaybackSpeed(document, window);
    await settle();

    const editableEvent = keydown(']');
    input.dispatchEvent(editableEvent);
    expect(editableEvent.defaultPrevented).toBe(false);

    const editableOverlayEvent = keydown('v');
    input.dispatchEvent(editableOverlayEvent);
    expect(editableOverlayEvent.defaultPrevented).toBe(false);

    const modifiedEvent = keydown(']', { ctrlKey: true });
    document.body.dispatchEvent(modifiedEvent);
    expect(modifiedEvent.defaultPrevented).toBe(false);

    const pasteEvent = keydown('v', { ctrlKey: true });
    document.body.dispatchEvent(pasteEvent);
    expect(pasteEvent.defaultPrevented).toBe(false);

    const shiftedEvent = keydown('V', { shiftKey: true });
    document.body.dispatchEvent(shiftedEvent);
    expect(shiftedEvent.defaultPrevented).toBe(false);

    await settle();
    expect(video.playbackRate).toBe(1.5);
    expect(readStoredRule(fake, host)).toEqual({ hostname: host, enabled: true, speed: 1.5 });
  });

  it('shows the current speed with V without changing playback or storage', async () => {
    const host = normalizeHostname(window.location.hostname);
    const fake = installChrome(storedRules(host, { enabled: true, speed: 1.75 }));
    const video = addVideo();

    cleanup = initPlaybackSpeed(document, window);
    await settle();

    const overlay = document.getElementById(OVERLAY_HOST_ID);
    const badge = overlay?.shadowRoot?.querySelector<HTMLElement>('[role="status"]');
    if (!overlay || !badge) {
      throw new Error('overlay was not created');
    }
    overlay.style.opacity = '0';
    badge.textContent = 'stale';

    const show = keydown('v');
    document.body.dispatchEvent(show);

    expect(show.defaultPrevented).toBe(true);
    expect(overlay.style.opacity).toBe('1');
    expect(badge.textContent).toBe('1.75x');
    expect(video.playbackRate).toBe(1.75);
    await settle();
    expect(readStoredRule(fake, host)).toEqual({ hostname: host, enabled: true, speed: 1.75 });
  });

  it('shows the current speed with V without applying the saved rule when no controller exists', async () => {
    const host = normalizeHostname(window.location.hostname);
    const fake = installChrome(storedRules(host, { enabled: true, speed: 1.75 }));

    cleanup = initPlaybackSpeed(document, window);
    await settle();
    expect(document.getElementById(OVERLAY_HOST_ID)).toBeNull();

    const video = addVideo();
    video.playbackRate = 1.25;

    const show = keydown('v');
    document.body.dispatchEvent(show);

    expect(show.defaultPrevented).toBe(true);
    expect(video.playbackRate).toBe(1.25);
    const overlay = document.getElementById(OVERLAY_HOST_ID);
    expect(overlay?.style.opacity).toBe('1');
    expect(overlay?.shadowRoot?.querySelector('[role="status"]')?.textContent).toBe('1.25x');
    await settle();
    expect(video.playbackRate).toBe(1.25);
    expect(readStoredRule(fake, host)).toEqual({ hostname: host, enabled: true, speed: 1.75 });
  });

  it('leaves normal YouTube keyboard controls and speed keys unhandled', async () => {
    const host = normalizeHostname(window.location.hostname);
    const fake = installChrome(storedRules(host, { enabled: true, speed: 1.5 }));
    const video = addVideo();

    cleanup = initPlaybackSpeed(document, window);
    await settle();

    const controls: Array<[string, KeyboardEventInit]> = [
      [' ', {}],
      ['k', {}],
      ['j', {}],
      ['l', {}],
      ['m', {}],
      ['f', {}],
      ['t', {}],
      ['i', {}],
      ['c', {}],
      ['ArrowLeft', {}],
      ['ArrowRight', {}],
      ['ArrowUp', {}],
      ['ArrowDown', {}],
      ['0', {}],
      [',', {}],
      ['.', {}],
      ['<', { shiftKey: true }],
      ['>', { shiftKey: true }],
      ['/', {}],
    ];
    for (const [keyValue, options] of controls) {
      const event = keydown(keyValue, options);
      document.body.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    }

    await settle();
    expect(video.playbackRate).toBe(1.5);
    expect(readStoredRule(fake, host)).toEqual({ hostname: host, enabled: true, speed: 1.5 });
  });

  it('applies external storage changes and respects site disable and re-enable', async () => {
    const host = normalizeHostname(window.location.hostname);
    const fake = installChrome(storedRules(host, { enabled: false, speed: 2 }));
    const video = addVideo();

    cleanup = initPlaybackSpeed(document, window);
    await settle();

    expect(video.playbackRate).toBe(1);
    expect(document.getElementById(OVERLAY_HOST_ID)).toBeNull();
    const ignored = keydown(']');
    document.body.dispatchEvent(ignored);
    expect(ignored.defaultPrevented).toBe(false);
    expect(video.playbackRate).toBe(1);

    fake.setStored(storedRules(host, { enabled: true, speed: 2 }));
    await settle();
    expect(video.playbackRate).toBe(2);
    expect(document.getElementById(OVERLAY_HOST_ID)?.style.opacity).toBe('1');

    fake.setStored(storedRules(host, { enabled: true, speed: 3 }));
    await settle();
    expect(video.playbackRate).toBe(3);
    expect(
      document
        .getElementById(OVERLAY_HOST_ID)
        ?.shadowRoot?.querySelector('[role="status"]')?.textContent,
    ).toBe('3x');

    fake.setStored(storedRules(host, { enabled: false, speed: 3 }));
    await settle();
    expect(video.playbackRate).toBe(3);
    expect(document.getElementById(OVERLAY_HOST_ID)).toBeNull();
    const disabledEvent = keydown('[');
    document.body.dispatchEvent(disabledEvent);
    expect(disabledEvent.defaultPrevented).toBe(false);
    expect(video.playbackRate).toBe(3);

    fake.setStored(storedRules(host, { enabled: true, speed: 4 }));
    await settle();
    expect(video.playbackRate).toBe(4);
    expect(document.getElementById(OVERLAY_HOST_ID)?.style.opacity).toBe('1');
  });

  it('attaches to a video when playback starts after initialization', async () => {
    const host = normalizeHostname(window.location.hostname);
    installChrome(storedRules(host, { enabled: true, speed: 1.5 }));

    cleanup = initPlaybackSpeed(document, window);
    await settle();
    expect(document.getElementById(OVERLAY_HOST_ID)).toBeNull();

    const video = addVideo();
    video.dispatchEvent(new Event('play', { bubbles: true }));
    await settle();

    expect(video.playbackRate).toBe(1.5);
    expect(video.preservesPitch).toBe(true);
    expect(document.getElementById(OVERLAY_HOST_ID)).not.toBeNull();
  });

  it('mirrors external playback-rate changes into the overlay and storage', async () => {
    const host = normalizeHostname(window.location.hostname);
    const fake = installChrome(storedRules(host, { enabled: true, speed: 1 }));
    const video = addVideo();

    cleanup = initPlaybackSpeed(document, window);
    await settle();

    video.playbackRate = 1.75;
    video.dispatchEvent(new Event('ratechange'));
    await settle();

    const overlay = document.getElementById(OVERLAY_HOST_ID);
    expect(overlay?.style.opacity).toBe('1');
    expect(overlay?.shadowRoot?.querySelector('[role="status"]')?.textContent).toBe('1.75x');
    expect(readStoredRule(fake, host)).toEqual({ hostname: host, enabled: true, speed: 1.75 });
  });

  it('removes listeners, the overlay, and the initialization guard on cleanup', async () => {
    const host = normalizeHostname(window.location.hostname);
    const fake = installChrome(storedRules(host, { enabled: true, speed: 1.5 }));
    const video = addVideo();

    cleanup = initPlaybackSpeed(document, window);
    await settle();
    document.body.dispatchEvent(keydown(']'));
    await settle();
    expect(video.playbackRate).toBe(1.75);

    cleanup();
    cleanup = null;

    expect(window.__vidmarkSpeedLoaded__).toBeUndefined();
    expect(document.getElementById(OVERLAY_HOST_ID)).toBeNull();
    expect(fake.storageListeners.size).toBe(0);

    const afterCleanupKey = keydown('[');
    document.body.dispatchEvent(afterCleanupKey);
    expect(afterCleanupKey.defaultPrevented).toBe(false);
    expect(video.playbackRate).toBe(1.75);

    fake.setStored(storedRules(host, { enabled: true, speed: 4 }));
    await settle();
    expect(video.playbackRate).toBe(1.75);

    const nextVideo = addVideo();
    nextVideo.dispatchEvent(new Event('play', { bubbles: true }));
    await settle();
    expect(nextVideo.playbackRate).toBe(1);
  });
});
