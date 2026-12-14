type SoundKind = 'pawn' | 'wall' | 'invalid' | 'win' | 'defeat' | 'draw' | 'undo' | 'click' | 'tick';
export type SoundPackId = 'tactical' | 'wood' | 'synth' | 'minimal';

class SoundManager {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private pack: SoundPackId = 'tactical';

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  setPack(pack: SoundPackId): void {
    this.pack = pack;
  }

  private getContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  play(kind: SoundKind): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    const pitchMult =
      this.pack === 'wood' ? 0.78 : this.pack === 'synth' ? 1.28 : this.pack === 'minimal' ? 0.92 : 1.0;
    const volMult = this.pack === 'minimal' ? 0.55 : 1.0;
    const waveForPawn: OscillatorType =
      this.pack === 'synth' ? 'triangle' : this.pack === 'wood' ? 'sine' : 'sine';

    switch (kind) {
      case 'pawn': {
        osc.type = waveForPawn;
        osc.frequency.setValueAtTime(340 * pitchMult, now);
        osc.frequency.exponentialRampToValueAtTime(520 * pitchMult, now + 0.06);
        gain.gain.setValueAtTime(0.12 * volMult, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
        osc.start(now);
        osc.stop(now + 0.09);
        break;
      }
      case 'wall': {
        osc.type = this.pack === 'synth' ? 'square' : 'triangle';
        osc.frequency.setValueAtTime(210 * pitchMult, now);
        osc.frequency.exponentialRampToValueAtTime(115 * pitchMult, now + 0.09);
        gain.gain.setValueAtTime(0.16 * volMult, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
        osc.start(now);
        osc.stop(now + 0.12);
        break;
      }
      case 'invalid': {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(170, now);
        osc.frequency.linearRampToValueAtTime(125, now + 0.13);
        gain.gain.setValueAtTime(0.09 * volMult, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
        osc.start(now);
        osc.stop(now + 0.16);
        break;
      }
      case 'undo': {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(420 * pitchMult, now);
        osc.frequency.exponentialRampToValueAtTime(260 * pitchMult, now + 0.07);
        gain.gain.setValueAtTime(0.09 * volMult, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
        osc.start(now);
        osc.stop(now + 0.09);
        break;
      }
      case 'click': {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(600 * pitchMult, now);
        gain.gain.setValueAtTime(0.05 * volMult, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
        osc.start(now);
        osc.stop(now + 0.04);
        break;
      }
      case 'tick': {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(880, now);
        osc.frequency.exponentialRampToValueAtTime(660, now + 0.03);
        gain.gain.setValueAtTime(0.06 * volMult, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
        osc.start(now);
        osc.stop(now + 0.05);
        break;
      }
      case 'win': {
        const notes = [440, 554.37, 659.25, 880];
        notes.forEach((freq, idx) => {
          const o = ctx.createOscillator();
          const g = ctx.createGain();
          o.type = this.pack === 'synth' ? 'sawtooth' : 'triangle';
          o.frequency.setValueAtTime(freq * pitchMult, now + idx * 0.08);
          g.gain.setValueAtTime(0.11 * volMult, now + idx * 0.08);
          g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.25);
          o.connect(g);
          g.connect(ctx.destination);
          o.start(now + idx * 0.08);
          o.stop(now + idx * 0.08 + 0.26);
        });
        break;
      }
      case 'defeat': {
        // Subtle, calm descending minor cadence — never harsh
        const notes = [392.0, 349.23, 293.66];
        notes.forEach((freq, idx) => {
          const o = ctx.createOscillator();
          const g = ctx.createGain();
          o.type = 'sine';
          o.frequency.setValueAtTime(freq * pitchMult, now + idx * 0.11);
          g.gain.setValueAtTime(0.075 * volMult, now + idx * 0.11);
          g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.11 + 0.28);
          o.connect(g);
          g.connect(ctx.destination);
          o.start(now + idx * 0.11);
          o.stop(now + idx * 0.11 + 0.3);
        });
        break;
      }
      case 'draw': {
        // Balanced neutral two-tone chime
        const notes = [440.0, 523.25];
        notes.forEach((freq, idx) => {
          const o = ctx.createOscillator();
          const g = ctx.createGain();
          o.type = 'triangle';
          o.frequency.setValueAtTime(freq * pitchMult, now + idx * 0.1);
          g.gain.setValueAtTime(0.08 * volMult, now + idx * 0.1);
          g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.1 + 0.22);
          o.connect(g);
          g.connect(ctx.destination);
          o.start(now + idx * 0.1);
          o.stop(now + idx * 0.1 + 0.24);
        });
        break;
      }
    }
  }
}

export const soundManager = new SoundManager();
