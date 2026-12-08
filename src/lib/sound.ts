class SoundEngine {
  private ctx: AudioContext | null = null;
  public enabled = true;

  private ensureContext(): AudioContext | null {
    if (!this.enabled) return null;
    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  public unlock(): void {
    this.ensureContext();
  }

  // Soft brass rangefinder tick as camera crosses logarithmic scale decades
  public playScaleTick(progress01: number): void {
    const ac = this.ensureContext();
    if (!ac) return;
    const now = ac.currentTime;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    // Subtle downward pitch as scale widens — evokes space opening up
    const freq = 640 - progress01 * 280;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.72, now + 0.055);
    gain.gain.setValueAtTime(0.032, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  // Warm two-note acoustic harmonic bell when both people lock into the same frame
  public playAlignmentDetent(): void {
    const ac = this.ensureContext();
    if (!ac) return;
    const now = ac.currentTime;
    const freqs = [392.0, 587.33]; // G4 + D5 open fifth — calm, resonant, non-arcade
    freqs.forEach((f, idx) => {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + idx * 0.035);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.035);
      gain.gain.linearRampToValueAtTime(0.055, now + idx * 0.035 + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.035 + 0.9);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now + idx * 0.035);
      osc.stop(now + idx * 0.035 + 0.95);
    });
  }

  // Mechanical leaf-shutter click when printing the archival postcard
  public playShutterClick(): void {
    const ac = this.ensureContext();
    if (!ac) return;
    const now = ac.currentTime;

    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(980, now);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.045);
    gain.gain.setValueAtTime(0.075, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  }
}

export const soundEngine = new SoundEngine();
