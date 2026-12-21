/** Where the player is. Players report this several times a second. */
export interface PlaybackSample {
  /** Seconds into the video. */
  position: number;
  /** Length in seconds; 0 while unknown. */
  duration: number;
  playing: boolean;
}

// Longest believable gap between two samples of continuous playback
const MAX_GAP_SECONDS = 2;
// Players go up to 2x speed; the slack covers uneven sampling
const MAX_SPEED = 2.5;
const SLACK_SECONDS = 0.5;

/**
 * Adds up one viewing from player samples.
 *
 * Time counts only while the position moves forward at playing speed, so
 * pauses, buffering, ads and seeking add nothing. `portion` is the share of
 * the video's seconds that were really played: skipping to the end is not
 * watching it, and looping a Short adds time but not portion.
 */
export class WatchMeter {
  seconds = 0;
  private duration = 0;
  private seen = new Set<number>();
  private last: { position: number; at: number } | null = null;

  /** `now` in milliseconds, from a clock that never goes backwards. */
  add({ position, duration, playing }: PlaybackSample, now: number) {
    if (duration > 0 && Number.isFinite(duration)) this.duration = duration;
    const last = this.last;
    this.last = playing ? { position, at: now } : null;
    if (!last) return;

    const elapsed = (now - last.at) / 1000;
    const moved = position - last.position;
    if (moved <= 0) {
      // Some players repeat a position: keep measuring from the first time
      if (moved === 0 && playing && elapsed < MAX_GAP_SECONDS) this.last = last;
      return;
    }
    if (elapsed > MAX_GAP_SECONDS || moved > elapsed * MAX_SPEED + SLACK_SECONDS) return;

    this.seconds += elapsed;
    for (let s = Math.floor(last.position); s <= Math.floor(position); s++) this.seen.add(s);
  }

  /** Stops measuring until the next sample, e.g. when the page is hidden. */
  break() {
    this.last = null;
  }

  get portion(): number {
    if (this.duration <= 0) return 0;
    return Math.min(1, this.seen.size / Math.ceil(this.duration));
  }
}
