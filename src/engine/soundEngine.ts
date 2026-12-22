/**
 * Zero-dependency procedural Web Audio 8-bit retro sound effects engine.
 */
class RetroSoundEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private lastPlayedAt: Record<string, number> = {};

  isEnabled(): boolean {
    return this.enabled;
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
  }

  private getCtx(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (Ctx) this.ctx = new Ctx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private throttled(key: string, minGapMs: number): boolean {
    const now = performance.now();
    if (now - (this.lastPlayedAt[key] ?? 0) < minGapMs) return true;
    this.lastPlayedAt[key] = now;
    return false;
  }

  private tone(freq: number, durSec: number, type: OscillatorType, gainVal: number, delaySec = 0, slideTo?: number): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), now + durSec);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durSec + 0.01);
  }

  playCacheHit(): void {
    if (this.throttled('hit', 90)) return;
    this.tone(880, 0.06, 'triangle', 0.055);
    this.tone(1320, 0.07, 'triangle', 0.045, 0.04);
  }

  playColdStart(): void {
    if (this.throttled('cold', 200)) return;
    this.tone(240, 0.16, 'sawtooth', 0.04, 0, 620);
  }

  playSqlWrite(): void {
    if (this.throttled('sql', 110)) return;
    this.tone(520, 0.05, 'square', 0.035);
    this.tone(680, 0.06, 'square', 0.03, 0.045);
  }

  playBlocked(): void {
    if (this.throttled('block', 120)) return;
    this.tone(190, 0.1, 'square', 0.045, 0, 130);
  }

  playCrash(): void {
    if (this.throttled('crash', 250)) return;
    this.tone(220, 0.18, 'sawtooth', 0.06, 0, 65);
    this.tone(140, 0.22, 'square', 0.05, 0.06, 48);
  }

  playWireSnap(): void {
    if (this.throttled('wire', 60)) return;
    this.tone(600, 0.04, 'triangle', 0.05, 0, 920);
  }

  playWin(): void {
    const notes = [523, 659, 784, 1046];
    notes.forEach((n, i) => this.tone(n, 0.14, 'triangle', 0.06, i * 0.09));
  }
}

export const soundEngine = new RetroSoundEngine();
