// Audio manager: file-based SFX + a synthesised paper stamp, with mute toggles.
const SFX = {
  move: "/assets/sfx_move.mp3",
  attack: "/assets/sfx_gun.mp3",
  bomb: "/assets/sfx_bomb.mp3",
  explosion: "/assets/sfx_explosion.mp3",
  boomlow: "/assets/sfx_boom_low.mp3",
  victory: "/assets/sfx_victory.mp3",
  defeat: "/assets/sfx_defeat.mp3",
} as const;
export type SfxName = keyof typeof SFX | "stamp";

/** Background music: ultra low, a bed under the sound effects. */
const MUSIC_VOLUME = 0.03;

const VOLUME: Partial<Record<SfxName, number>> = { boomlow: 1, explosion: 0.85, attack: 0.8 };

class SoundManager {
  private enabled = true;
  private musicEnabled = true;
  private musicStarted = false;
  private music: HTMLAudioElement | null = null;
  private ctx: AudioContext | null = null;

  setSfx(on: boolean) {
    this.enabled = on;
  }
  setMusic(on: boolean) {
    this.musicEnabled = on;
    if (!on && this.music) this.music.pause();
    if (on) {
      if (this.music && this.musicStarted) void this.music.play().catch(() => {});
      else this.startMusic();
    }
  }
  startMusic() {
    if (!this.musicEnabled || this.musicStarted) return;
    this.musicStarted = true;
    this.music = new Audio("/assets/sfx_music.mp3");
    this.music.loop = true;
    this.music.volume = MUSIC_VOLUME;
    this.music.play().catch(() => {});
  }
  play(name: SfxName) {
    if (!this.enabled) return;
    if (name === "stamp") return this.stamp();
    const a = new Audio(SFX[name]);
    a.volume = VOLUME[name] ?? 1;
    a.play().catch(() => {});
  }

  /** Heavy rubber stamp on paper: a low thump plus a short papery slap. No file needed. */
  private stamp() {
    try {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx ??= new AC();
      const c = this.ctx;
      const t = c.currentTime;
      const out = c.createGain();
      out.gain.value = 0.9;
      out.connect(c.destination);

      const thump = c.createOscillator();
      const tg = c.createGain();
      thump.type = "sine";
      thump.frequency.setValueAtTime(130, t);
      thump.frequency.exponentialRampToValueAtTime(42, t + 0.16);
      tg.gain.setValueAtTime(0.0001, t);
      tg.gain.exponentialRampToValueAtTime(1, t + 0.008);
      tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      thump.connect(tg).connect(out);
      thump.start(t);
      thump.stop(t + 0.25);

      const len = Math.floor(c.sampleRate * 0.09);
      const buf = c.createBuffer(1, len, c.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
      const slap = c.createBufferSource();
      slap.buffer = buf;
      const bp = c.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 1400;
      const sg = c.createGain();
      sg.gain.value = 0.55;
      slap.connect(bp).connect(sg).connect(out);
      slap.start(t);
    } catch {
      /* audio blocked: stay silent */
    }
  }
}

export const sound = new SoundManager();
