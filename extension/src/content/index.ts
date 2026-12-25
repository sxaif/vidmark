import { LOCAL_FILE_HOSTNAME, SITE_RULES_STORAGE_KEY } from '../shared/speed';
import type { SiteRule } from '../shared/types';
import { decideShortcut } from './keyboard';
import { SpeedOverlay } from './overlay';
import { PlayerController } from './player-controller';
import { SiteRuleStore, createDefaultRule } from './site-rules';
import { detectPrimaryVideo } from './video-detection';

declare global {
  interface Window {
    __vidmarkSpeedLoaded__?: boolean;
  }
}

export function initPlaybackSpeed(
  doc: Document = document,
  win: Window = window,
): () => void {
  if (win.__vidmarkSpeedLoaded__) {
    return () => undefined;
  }
  win.__vidmarkSpeedLoaded__ = true;

  const siteKey = win.location.hostname || LOCAL_FILE_HOSTNAME;
  const store = new SiteRuleStore(chrome.storage.local);
  let rule: SiteRule = createDefaultRule(siteKey);
  let controller: PlayerController | null = null;
  let overlay: SpeedOverlay | null = null;
  let activeVideo: HTMLVideoElement | null = null;
  let applyingExternalRule = false;
  let suppressOverlay = false;
  let disposed = false;

  const deactivate = (): void => {
    controller?.destroy();
    controller = null;
    activeVideo = null;
    overlay?.destroy();
    overlay = null;
  };

  const ensureController = (candidate?: HTMLVideoElement | null): PlayerController | null => {
    if (!rule.enabled) {
      return null;
    }
    const video = candidate ?? (activeVideo?.isConnected ? activeVideo : detectPrimaryVideo(doc));
    if (!video) {
      return null;
    }
    if (controller && activeVideo === video) {
      return controller;
    }
    controller?.destroy();
    activeVideo = video;
    overlay ??= new SpeedOverlay(doc);
    controller = new PlayerController(video, {
      initialSpeed: rule.speed,
      onChange: (speed) => {
        if (!suppressOverlay) {
          overlay?.show(speed);
        }
        if (applyingExternalRule) {
          return;
        }
        rule = { ...rule, speed };
        void store.updateRule(siteKey, { speed }).catch(() => undefined);
      },
    });
    return controller;
  };

  const applySpeedSilently = (target: PlayerController, speed: number): void => {
    applyingExternalRule = true;
    suppressOverlay = true;
    try {
      target.setSpeed(speed);
    } finally {
      applyingExternalRule = false;
      suppressOverlay = false;
    }
  };

  const currentVideo = (): HTMLVideoElement | null =>
    activeVideo?.isConnected ? activeVideo : detectPrimaryVideo(doc);

  const handlePlay = (event: Event): void => {
    if (!rule.enabled) {
      return;
    }
    const target = event.target;
    const candidate =
      typeof target === 'object' &&
      target !== null &&
      'tagName' in target &&
      String((target as { tagName: unknown }).tagName).toLowerCase() === 'video'
        ? (target as HTMLVideoElement)
        : detectPrimaryVideo(doc);
    ensureController(candidate);
  };

  const handleKeyDown = (event: KeyboardEvent): void => {
    if (!rule.enabled) {
      return;
    }
    const decision = decideShortcut(event);
    if (!decision) {
      return;
    }
    const video = currentVideo();
    if (!video) {
      return;
    }
    if (decision.kind === 'show-overlay') {
      event.preventDefault();
      event.stopPropagation();
      overlay ??= new SpeedOverlay(doc);
      overlay.show(video.playbackRate);
      return;
    }
    const activeController = ensureController(video);
    if (!activeController) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (decision.kind === 'increase') {
      activeController.increase();
    } else if (decision.kind === 'decrease') {
      activeController.decrease();
    } else {
      activeController.reset();
    }
  };

  const applyLoadedRule = (next: SiteRule, announce: boolean): void => {
    const wasEnabled = rule.enabled;
    rule = next;
    if (!rule.enabled) {
      deactivate();
      return;
    }
    const video = currentVideo();
    if (!video) {
      return;
    }
    if (controller && activeVideo === video) {
      if (controller.getSpeed() !== rule.speed) {
        if (announce) {
          applyingExternalRule = true;
          try {
            controller.setSpeed(rule.speed);
          } finally {
            applyingExternalRule = false;
          }
        } else {
          applySpeedSilently(controller, rule.speed);
        }
      } else if (announce && !wasEnabled) {
        overlay?.show(rule.speed);
      }
      return;
    }
    ensureController(video);
    if (announce) {
      overlay?.show(rule.speed);
    }
  };

  const handleStorageChanged = (
    changes: Record<string, chrome.storage.StorageChange>,
    areaName: string,
  ): void => {
    if (disposed || areaName !== 'local' || !(SITE_RULES_STORAGE_KEY in changes)) {
      return;
    }
    void store
      .getRule(siteKey)
      .then((next) => {
        if (disposed) {
          return;
        }
        if (next.enabled === rule.enabled && next.speed === rule.speed) {
          return;
        }
        applyLoadedRule(next, true);
      })
      .catch(() => undefined);
  };

  doc.addEventListener('play', handlePlay, true);
  win.addEventListener('keydown', handleKeyDown, true);
  chrome.storage.onChanged.addListener(handleStorageChanged);

  void store
    .getRule(siteKey)
    .then((loaded) => {
      if (disposed) {
        return;
      }
      if (loaded.enabled !== rule.enabled || loaded.speed !== rule.speed || loaded.enabled) {
        applyLoadedRule(loaded, false);
      }
    })
    .catch(() => {
      if (disposed) {
        return;
      }
      const video = currentVideo();
      if (video) {
        ensureController(video);
      }
    });

  return () => {
    if (disposed) {
      return;
    }
    disposed = true;
    deactivate();
    doc.removeEventListener('play', handlePlay, true);
    win.removeEventListener('keydown', handleKeyDown, true);
    chrome.storage.onChanged.removeListener(handleStorageChanged);
    delete win.__vidmarkSpeedLoaded__;
  };
}

if (
  typeof window !== 'undefined' &&
  typeof document !== 'undefined' &&
  typeof chrome !== 'undefined' &&
  chrome.storage?.local
) {
  initPlaybackSpeed();
}
