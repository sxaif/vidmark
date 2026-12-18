import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  OVERLAY_AUTO_HIDE_MS,
  OVERLAY_HOST_ID,
  SpeedOverlay,
} from './overlay';

describe('SpeedOverlay', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    document.documentElement.querySelectorAll(`#${OVERLAY_HOST_ID}`).forEach((el) => el.remove());
    vi.useRealTimers();
  });

  it('renders a shadow-DOM status badge and auto-hides it', () => {
    vi.useFakeTimers();
    const overlay = new SpeedOverlay(document);
    expect(overlay.isVisible()).toBe(false);

    overlay.show(1.25);
    const host = document.getElementById(OVERLAY_HOST_ID);
    expect(host).toBe(overlay.host);
    expect(host?.style.opacity).toBe('1');
    expect(overlay.isVisible()).toBe(true);
    expect(overlay.getText()).toBe('1.25x');
    const badge = overlay.host.shadowRoot?.querySelector('[role="status"]');
    expect(badge?.textContent).toBe('1.25x');

    vi.advanceTimersByTime(OVERLAY_AUTO_HIDE_MS - 1);
    expect(overlay.isVisible()).toBe(true);
    vi.advanceTimersByTime(1);
    expect(overlay.isVisible()).toBe(false);
    expect(host?.style.opacity).toBe('0');
  });

  it('resets the hide timer on repeated shows', () => {
    vi.useFakeTimers();
    const overlay = new SpeedOverlay(document);
    overlay.show(1);
    vi.advanceTimersByTime(1000);
    overlay.show(2);
    vi.advanceTimersByTime(1000);
    expect(overlay.isVisible()).toBe(true);
    expect(overlay.getText()).toBe('2x');
    vi.advanceTimersByTime(500);
    expect(overlay.isVisible()).toBe(false);
  });

  it('destroys the host element and timer', () => {
    vi.useFakeTimers();
    const overlay = new SpeedOverlay(document);
    overlay.show(1.5);
    overlay.destroy();
    expect(document.getElementById(OVERLAY_HOST_ID)).toBeNull();
    expect(overlay.isVisible()).toBe(false);
    vi.advanceTimersByTime(OVERLAY_AUTO_HIDE_MS);
  });
});
