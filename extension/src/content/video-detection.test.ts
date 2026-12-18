import { describe, expect, it } from 'vitest';
import { detectPrimaryVideo } from './video-detection';

function makeVideo(width: number, height: number): HTMLVideoElement {
  const video = document.createElement('video');
  video.getBoundingClientRect = () =>
    ({
      x: 0,
      y: 0,
      width,
      height,
      top: 0,
      left: 0,
      right: width,
      bottom: height,
      toJSON: () => ({}),
    }) as DOMRect;
  return video;
}

describe('detectPrimaryVideo', () => {
  it('returns null without videos', () => {
    const root = document.createElement('div');
    expect(detectPrimaryVideo(root)).toBeNull();
  });

  it('selects the largest visible video', () => {
    const root = document.createElement('div');
    const small = makeVideo(320, 180);
    const large = makeVideo(1280, 720);
    root.append(small, large);
    expect(detectPrimaryVideo(root)).toBe(large);
  });

  it('keeps the first video when areas tie', () => {
    const root = document.createElement('div');
    const first = makeVideo(640, 360);
    const second = makeVideo(640, 360);
    root.append(first, second);
    expect(detectPrimaryVideo(root)).toBe(first);
  });
});
