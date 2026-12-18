import { describe, expect, it, vi } from 'vitest';
import { PlayerController } from './player-controller';

type TestVideo = HTMLVideoElement & { webkitPreservesPitch?: boolean };

function makeVideo(rate = 1): TestVideo {
  const video = document.createElement('video') as TestVideo;
  video.playbackRate = rate;
  return video;
}

describe('PlayerController', () => {
  it('applies speed and preserves pitch on construction', () => {
    const video = makeVideo();
    const controller = new PlayerController(video, { initialSpeed: 1.5 });
    expect(video.playbackRate).toBe(1.5);
    expect(video.preservesPitch).toBe(true);
    expect(video.webkitPreservesPitch).toBe(true);
    expect(controller.getSpeed()).toBe(1.5);
  });

  it('steps, resets and clamps speed', () => {
    const video = makeVideo();
    const changes: number[] = [];
    const controller = new PlayerController(video, {
      onChange: (speed) => {
        changes.push(speed);
      },
    });

    expect(controller.increase()).toBe(1.25);
    expect(controller.decrease()).toBe(1);
    expect(controller.decrease()).toBe(0.75);
    expect(controller.setSpeed(100)).toBe(16);
    expect(controller.increase()).toBe(16);
    expect(controller.reset()).toBe(1);
    expect(changes).toEqual([1.25, 1, 0.75, 16, 16, 1]);
    expect(video.playbackRate).toBe(1);
  });

  it('supports custom step sizes within bounds', () => {
    const video = makeVideo();
    const controller = new PlayerController(video);
    expect(controller.increase(0.1)).toBe(1.1);
    expect(controller.decrease(0.5)).toBe(0.6);
    expect(controller.increase(100)).toBe(16);
    expect(controller.decrease(100)).toBe(0.1);
  });

  it('mirrors external playbackRate changes and normalizes them', () => {
    const video = makeVideo();
    const changes: number[] = [];
    const controller = new PlayerController(video, {
      onChange: (speed) => {
        changes.push(speed);
      },
    });

    video.playbackRate = 1.75;
    video.dispatchEvent(new Event('ratechange'));
    expect(controller.getSpeed()).toBe(1.75);
    expect(changes).toEqual([1.75]);

    video.playbackRate = 50;
    video.dispatchEvent(new Event('ratechange'));
    expect(controller.getSpeed()).toBe(16);
    expect(video.playbackRate).toBe(16);
  });

  it('stops reacting after destroy', () => {
    const video = makeVideo();
    const onChange = vi.fn();
    const controller = new PlayerController(video, { onChange });
    controller.destroy();
    video.playbackRate = 2;
    video.dispatchEvent(new Event('ratechange'));
    expect(controller.getSpeed()).toBe(1);
    expect(onChange).not.toHaveBeenCalled();
  });
});
