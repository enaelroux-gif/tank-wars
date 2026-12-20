export class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private lastPlayed: Record<string, number> = {};

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private canPlay(key: string, minIntervalMs: number): boolean {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return false;
    const now = performance.now();
    const prev = this.lastPlayed[key] ?? 0;
    if (now - prev < minIntervalMs) return false;
    this.lastPlayed[key] = now;
    return true;
  }

  private makeNoiseBuffer(durationSec: number): AudioBuffer {
    const length = Math.floor(this.ctx!.sampleRate * durationSec);
    const buffer = this.ctx!.createBuffer(1, length, this.ctx!.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 1.4);
    }
    return buffer;
  }

  public playCannonFire(heavy = false, isPlayer = false): void {
    const key = isPlayer ? 'cannonP' : heavy ? 'cannonH' : 'cannon';
    if (!this.canPlay(key, isPlayer ? 80 : 120) || !this.ctx) return;
    const now = this.ctx.currentTime;

    // Punchy low-end barrel thump
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = 'triangle';
    const startFreq = heavy ? 118 : isPlayer ? 155 : 138;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + (heavy ? 0.28 : 0.19));
    oscGain.gain.setValueAtTime(heavy ? 0.19 : isPlayer ? 0.17 : 0.085, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.3 : 0.2));
    osc.connect(oscGain).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.32);

    // Filtered crack noise burst
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.makeNoiseBuffer(heavy ? 0.24 : 0.15);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(heavy ? 880 : 1250, now);
    filter.frequency.exponentialRampToValueAtTime(220, now + 0.18);
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(heavy ? 0.14 : isPlayer ? 0.12 : 0.055, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    noise.connect(filter).connect(nGain).connect(this.ctx.destination);
    noise.start(now);
  }

  public playAutocannon(): void {
    if (!this.canPlay('auto', 95) || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.06);
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public playExplosion(large = false): void {
    if (!this.canPlay(large ? 'expL' : 'exp', large ? 150 : 95) || !this.ctx) return;
    const now = this.ctx.currentTime;
    const dur = large ? 0.55 : 0.28;

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.makeNoiseBuffer(dur);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(large ? 620 : 920, now);
    filter.frequency.exponentialRampToValueAtTime(110, now + dur);

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(large ? 0.22 : 0.11, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    noise.connect(filter).connect(nGain).connect(this.ctx.destination);
    noise.start(now);

    const sub = this.ctx.createOscillator();
    const sGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(large ? 82 : 110, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + dur * 0.9);
    sGain.gain.setValueAtTime(large ? 0.22 : 0.09, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.92);
    sub.connect(sGain).connect(this.ctx.destination);
    sub.start(now);
    sub.stop(now + dur);
  }

  public playArmorRicochet(): void {
    if (!this.canPlay('ric', 110) || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(780 + Math.random() * 240, now);
    osc.frequency.exponentialRampToValueAtTime(260, now + 0.11);
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  public playRepair(): void {
    if (!this.canPlay('repair', 240) || !this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = [440, 554.37, 659.25];
    notes.forEach((freq, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.06;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.06, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  public playBarrage(): void {
    if (!this.canPlay('barrage', 300) || !this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = [293.66, 369.99, 440];
    notes.forEach((freq, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      filter.type = 'lowpass';
      filter.frequency.value = 1050;
      const t = now + i * 0.05;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.06, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      osc.connect(filter).connect(gain).connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.38);
    });
  }

  public playWaveHorn(): void {
    if (!this.canPlay('waveHorn', 500) || !this.ctx) return;
    const now = this.ctx.currentTime;
    const freqs = [196, 293.66];
    freqs.forEach((f, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(600, now);
      filter.frequency.linearRampToValueAtTime(1020, now + 0.35);
      osc.frequency.setValueAtTime(f * 0.96, now + idx * 0.08);
      osc.frequency.linearRampToValueAtTime(f, now + idx * 0.08 + 0.2);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.08, now + 0.16);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.0);
      osc.connect(filter).connect(gain).connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 1.05);
    });
  }

  public playOutpostFall(bothDead: boolean): void {
    if (!this.canPlay('outpostFall', 300) || !this.ctx) return;
    this.playExplosion(true);
    const now = this.ctx.currentTime;
    // Urgent low warning klaxon / war horn
    const freqs = bothDead ? [98, 130.81, 164.81] : [116.54, 155.56];
    freqs.forEach((f, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      filter.type = 'lowpass';
      filter.frequency.value = bothDead ? 580 : 480;
      const t = now + i * 0.05;
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 0.82, t + (bothDead ? 1.55 : 0.95));
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(bothDead ? 0.1 : 0.08, t + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, t + (bothDead ? 1.6 : 1.0));
      osc.connect(filter).connect(gain).connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 1.65);
    });
  }

  public playVictory(): void {
    if (!this.canPlay('victory', 500) || !this.ctx) return;
    const now = this.ctx.currentTime;
    const chord = [261.63, 329.63, 392.0, 523.25, 659.25];
    chord.forEach((freq, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      filter.type = 'lowpass';
      filter.frequency.value = 1800;
      const t = now + i * 0.1;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.09, t + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 1.15);
      osc.connect(filter).connect(gain).connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 1.2);
    });
  }

  public playDefeat(): void {
    if (!this.canPlay('defeat', 500) || !this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = [220, 196, 164.81, 130.81];
    notes.forEach((freq, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 480;
      const t = now + i * 0.22;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.07, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.72);
      osc.connect(filter).connect(gain).connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.78);
    });
  }
}
