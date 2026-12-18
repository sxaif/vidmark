import { formatSpeed } from '../shared/speed';

export const OVERLAY_HOST_ID = 'vidmark-speed-indicator-host';
export const OVERLAY_AUTO_HIDE_MS = 1500;

export class SpeedOverlay {
  readonly host: HTMLDivElement;
  private readonly root: ShadowRoot;
  private readonly badge: HTMLDivElement;
  private hideTimer: ReturnType<typeof setTimeout> | null = null;
  private visible = false;

  constructor(private readonly doc: Document = document) {
    this.host = doc.createElement('div');
    this.host.id = OVERLAY_HOST_ID;
    this.host.style.position = 'fixed';
    this.host.style.right = '16px';
    this.host.style.bottom = '16px';
    this.host.style.zIndex = '2147483647';
    this.host.style.pointerEvents = 'none';
    this.host.style.opacity = '0';
    this.host.style.transition = 'opacity 120ms ease';

    this.root = this.host.attachShadow({ mode: 'open' });
    const style = doc.createElement('style');
    style.textContent =
      '.badge{background:rgba(17,24,39,.92);color:#fff;font:600 14px/1.2 system-ui,sans-serif;padding:6px 10px;border-radius:8px;letter-spacing:.01em}';
    this.badge = doc.createElement('div');
    this.badge.className = 'badge';
    this.badge.setAttribute('role', 'status');
    this.badge.setAttribute('aria-live', 'polite');
    this.root.append(style, this.badge);
    (doc.documentElement ?? doc.body).appendChild(this.host);
  }

  show(speed: number): void {
    this.badge.textContent = formatSpeed(speed);
    this.host.style.opacity = '1';
    this.visible = true;
    this.clearTimer();
    this.hideTimer = setTimeout(() => {
      this.hide();
    }, OVERLAY_AUTO_HIDE_MS);
  }

  hide(): void {
    this.clearTimer();
    this.host.style.opacity = '0';
    this.visible = false;
  }

  getText(): string {
    return this.badge.textContent ?? '';
  }

  isVisible(): boolean {
    return this.visible;
  }

  destroy(): void {
    this.clearTimer();
    this.host.remove();
    this.visible = false;
  }

  private clearTimer(): void {
    if (this.hideTimer !== null) {
      clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
  }
}
