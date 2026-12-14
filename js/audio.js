/*
 * Tumblewright sounds, all made on the fly with the Web Audio API (no sound files).
 */
(function (root) {
  'use strict';

  class Sounds {
    constructor() {
      this.on = true;
      this.ctx = null;
      this.last = {};
    }

    /** Browsers only allow audio after a click or key press, so this is called from input handlers. */
    wake() {
      if (!this.ctx) {
        const AC = root.AudioContext || root.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.5;
        this.master.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
    }

    tone(freq, start, dur, type, vol, slideTo) {
      const c = this.ctx;
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, start);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, start + dur);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(vol || 0.3, start + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      o.connect(g).connect(this.master);
      o.start(start);
      o.stop(start + dur + 0.02);
    }

    noise(start, dur, vol, lowpass) {
      const c = this.ctx;
      const len = Math.max(1, Math.floor(c.sampleRate * dur));
      const buf = c.createBuffer(1, len, c.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = c.createBufferSource();
      src.buffer = buf;
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = lowpass || 2000;
      const g = c.createGain();
      g.gain.value = vol || 0.3;
      src.connect(f).connect(g).connect(this.master);
      src.start(start);
    }

    play(name) {
      if (!this.on || !this.ctx || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      // keep busy sounds from piling up
      const gap = { tap: 0.05, boing: 0.06, release: 0.05 }[name] || 0;
      if (gap && this.last[name] && now - this.last[name] < gap) return;
      this.last[name] = now;
      switch (name) {
        case 'click': this.tone(660, now, 0.05, 'square', 0.08); break;
        case 'place': this.noise(now, 0.06, 0.35, 900); this.tone(180, now, 0.08, 'triangle', 0.25); break;
        case 'turn': this.tone(520, now, 0.04, 'triangle', 0.15); this.tone(780, now + 0.03, 0.04, 'triangle', 0.12); break;
        case 'remove': this.tone(300, now, 0.09, 'triangle', 0.2, 150); break;
        case 'deny': this.tone(140, now, 0.12, 'sawtooth', 0.1); break;
        case 'release': this.tone(1200, now, 0.05, 'sine', 0.08, 900); break;
        case 'tap': this.tone(1500 + Math.random() * 400, now, 0.03, 'sine', 0.05); break;
        case 'boing': this.tone(220, now, 0.22, 'sine', 0.25, 620); break;
        case 'scored':
          this.tone(880, now, 0.18, 'sine', 0.2);
          this.tone(1320, now + 0.06, 0.22, 'sine', 0.16);
          break;
        case 'ground': this.noise(now, 0.18, 0.35, 3000); this.tone(90, now, 0.15, 'square', 0.1); break;
        case 'lost': this.tone(400, now, 0.2, 'triangle', 0.12, 200); break;
        case 'win':
          [523, 659, 784, 1047].forEach((f, i) => this.tone(f, now + i * 0.11, 0.3, 'triangle', 0.22));
          break;
        case 'fail':
          [392, 330, 262].forEach((f, i) => this.tone(f, now + i * 0.14, 0.26, 'triangle', 0.18));
          break;
        default: break;
      }
    }
  }

  root.TWSounds = Sounds;
})(typeof self !== 'undefined' ? self : this);
