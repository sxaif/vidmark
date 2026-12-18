import {
  DEFAULT_PLAYBACK_SPEED,
  PLAYBACK_SPEED_STEP,
  clampSpeed,
  stepSpeed,
} from '../shared/speed';

export interface PlayerControllerOptions {
  initialSpeed?: number;
  onChange?: (speed: number) => void;
}

type VideoWithPitchPrefix = HTMLVideoElement & {
  webkitPreservesPitch?: boolean;
};

export class PlayerController {
  private speed: number;
  private readonly onChange: ((speed: number) => void) | undefined;
  private readonly handleRateChange = (): void => {
    const previous = this.speed;
    const observed = Number.isFinite(this.video.playbackRate)
      ? this.video.playbackRate
      : DEFAULT_PLAYBACK_SPEED;
    const normalized = clampSpeed(observed);
    this.speed = normalized;
    if (observed !== normalized) {
      this.video.playbackRate = normalized;
    }
    if (normalized !== previous) {
      this.notify();
    }
  };

  constructor(
    private readonly video: HTMLVideoElement,
    options: PlayerControllerOptions = {},
  ) {
    this.onChange = options.onChange;
    this.speed = clampSpeed(options.initialSpeed ?? this.video.playbackRate);
    this.applyToVideo();
    this.video.addEventListener('ratechange', this.handleRateChange);
  }

  getSpeed(): number {
    return this.speed;
  }

  setSpeed(nextSpeed: number): number {
    this.speed = clampSpeed(nextSpeed);
    this.applyToVideo();
    this.notify();
    return this.speed;
  }

  increase(step = PLAYBACK_SPEED_STEP): number {
    return this.setSpeed(stepSpeed(this.speed, 1, step));
  }

  decrease(step = PLAYBACK_SPEED_STEP): number {
    return this.setSpeed(stepSpeed(this.speed, -1, step));
  }

  reset(): number {
    return this.setSpeed(DEFAULT_PLAYBACK_SPEED);
  }

  destroy(): void {
    this.video.removeEventListener('ratechange', this.handleRateChange);
  }

  private applyToVideo(): void {
    this.video.preservesPitch = true;
    (this.video as VideoWithPitchPrefix).webkitPreservesPitch = true;
    if (this.video.playbackRate !== this.speed) {
      this.video.playbackRate = this.speed;
    }
  }

  private notify(): void {
    this.onChange?.(this.speed);
  }
}
