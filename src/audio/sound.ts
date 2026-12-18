// Audio manager: file-based SFX + a synthesised paper stamp, with mute toggles.
const SFX = {
  move: "/assets/sfx_move.mp3",
  attack: "/assets/sfx_gun.mp3",
  bomb: "/assets/sfx_bomb.mp3",
  explosion: "/assets/sfx_explosion.mp3",
  boomlow: "/assets/sfx_boom_low.mp3",
  victory: "/assets/jingle_victory.mp3",
  defeat: "/assets/jingle_defeat.mp3",
} as const;
export type SfxName = keyof typeof SFX | "stamp" | "pulse" | "rank" | "flip" | "unlock" | "warn" | "swoosh";

/** Two music beds. The match track stays ultra low under the sound effects; the menu track is livelier and sits
 *  low but clearly audible. The two crossfade when the player moves between menus and a match. */
const MUSIC = {
  play: { src: "/assets/sfx_music.mp3", volume: 0.03 },
  menu: { src: "/assets/music_menu.mp3", volume: 0.16 },
} as const;
export type MusicScene = keyof typeof MUSIC;
const FADE_MS = 1400;

/** Commander voice lines. Short, quiet, one at a time. */
const VOICE = {
  start: "/assets/voice/v_start.mp3",
  briefing: "/assets/voice/v_briefing.mp3",
  capture: "/assets/voice/v_capture.mp3",
  officer: "/assets/voice/v_officer.mp3",
  victory: "/assets/voice/v_victory.mp3",
} as const;
export type VoiceName = keyof typeof VOICE;

/** Distant gunfire for the menus only: rare, random, far apart. */
const AMBIENT = ["/assets/amb/shot1.mp3", "/assets/amb/shot2.mp3", "/assets/amb/shot3.mp3"];
const AMBIENT_MIN_MS = 25000;
const AMBIENT_MAX_MS = 70000;

const VOLUME: Partial<Record<SfxName, number>> = { boomlow: 0.8, explosion: 0.7, attack: 0.65, victory: 0.7, defeat: 0.7 };
const isFile = (n: SfxName): n is keyof typeof SFX => n in SFX;

class SoundManager {
  private enabled = true;
  private musicEnabled = true;
  private musicStarted = false;
  private scene: MusicScene = "menu";
  private tracks: Partial<Record<MusicScene, HTMLAudioElement>> = {};
  private fades: Partial<Record<MusicScene, number>> = {};
  private ctx: AudioContext | null = null;
  private voiceEl: HTMLAudioElement | null = null;
  private ambientTimer = 0;

  setSfx(on: boolean) {
    this.enabled = on;
  }
  setMusic(on: boolean) {
    this.musicEnabled = on;
    if (!on) {
      for (const t of Object.values(this.tracks)) t?.pause();
      return;
    }
    if (this.musicStarted) this.fadeTo(this.scene, true);
    else this.startMusic();
  }
  /** Which bed should be playing: "menu" outside a match, "play" during one. */
  setScene(scene: MusicScene) {
    if (scene === this.scene && this.musicStarted) return;
    this.scene = scene;
    if (this.musicStarted && this.musicEnabled) this.fadeTo(scene, false);
    this.scheduleAmbient();
  }
  /** One commander line at a time; a new line replaces an unfinished one. `delayMs` waits for a jingle to settle. */
  voice(name: VoiceName, delayMs = 0) {
    if (!this.enabled) return;
    const go = () => {
      try {
        this.voiceEl?.pause();
        const a = new Audio(VOICE[name]);
        a.volume = 0.9;
        this.voiceEl = a;
        a.play().catch(() => {});
      } catch {
        /* audio blocked: stay silent */
      }
    };
    if (delayMs > 0) window.setTimeout(go, delayMs);
    else go();
  }
  /** Menu-only background gunfire: one far-off burst, a long silence, then another at a random moment. */
  private scheduleAmbient() {
    window.clearTimeout(this.ambientTimer);
    if (this.scene !== "menu" || !this.musicStarted) return;
    const wait = AMBIENT_MIN_MS + Math.random() * (AMBIENT_MAX_MS - AMBIENT_MIN_MS);
    this.ambientTimer = window.setTimeout(() => {
      if (this.scene === "menu" && this.enabled && !document.hidden) {
        const a = new Audio(AMBIENT[Math.floor(Math.random() * AMBIENT.length)]);
        a.volume = 0.6;
        a.play().catch(() => {});
      }
      this.scheduleAmbient();
    }, wait);
  }
  startMusic() {
    if (!this.musicEnabled || this.musicStarted) return;
    this.musicStarted = true;
    this.fadeTo(this.scene, true);
    this.scheduleAmbient();
  }
  private track(scene: MusicScene): HTMLAudioElement {
    let t = this.tracks[scene];
    if (!t) {
      t = new Audio(MUSIC[scene].src);
      t.loop = true;
      t.volume = 0;
      this.tracks[scene] = t;
    }
    return t;
  }
  /** Fade the wanted bed in and the other out. */
  private fadeTo(scene: MusicScene, instant: boolean) {
    for (const name of Object.keys(MUSIC) as MusicScene[]) {
      const want = name === scene;
      const t = want ? this.track(name) : this.tracks[name];
      if (!t) continue;
      const target = want ? MUSIC[name].volume : 0;
      window.clearInterval(this.fades[name]);
      if (want) void t.play().catch(() => {});
      if (instant) {
        t.volume = target;
        if (!want) t.pause();
        continue;
      }
      const from = t.volume;
      const t0 = performance.now();
      this.fades[name] = window.setInterval(() => {
        const k = Math.min(1, (performance.now() - t0) / FADE_MS);
        t.volume = Math.max(0, Math.min(1, from + (target - from) * k));
        if (k >= 1) {
          window.clearInterval(this.fades[name]);
          if (!want) t.pause();
        }
      }, 50);
    }
  }
  play(name: SfxName) {
    if (!this.enabled) return;
    if (name === "stamp") return this.stamp();
    if (isFile(name)) {
      const a = new Audio(SFX[name]);
      a.volume = VOLUME[name] ?? 1;
      a.play().catch(() => {});
      return;
    }
    this.synth(name);
  }

  /** Small synthesised cues for the clash stage, so no new audio files are needed. */
  private synth(name: "pulse" | "rank" | "flip" | "unlock" | "warn" | "swoosh") {
    try {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx ??= new AC();
      const c = this.ctx;
      const t = c.currentTime;
      const out = c.createGain();
      out.connect(c.destination);
      const tone = (type: OscillatorType, f0: number, f1: number, at: number, len: number, vol: number) => {
        const o = c.createOscillator();
        const g = c.createGain();
        o.type = type;
        o.frequency.setValueAtTime(f0, t + at);
        o.frequency.exponentialRampToValueAtTime(f1, t + at + len);
        g.gain.setValueAtTime(0.0001, t + at);
        g.gain.exponentialRampToValueAtTime(vol, t + at + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, t + at + len);
        o.connect(g).connect(out);
        o.start(t + at);
        o.stop(t + at + len + 0.02);
      };
      if (name === "pulse") {
        // deep tension pulse: two slow thumps
        out.gain.value = 0.8;
        tone("sine", 78, 46, 0, 0.34, 0.9);
        tone("sine", 70, 42, 0.2, 0.4, 0.7);
      } else if (name === "rank") {
        // short tonal confirmation as the rank shield lands
        out.gain.value = 0.35;
        tone("triangle", 620, 640, 0, 0.14, 0.8);
        tone("triangle", 930, 950, 0.07, 0.2, 0.7);
      } else if (name === "flip") {
        // card flip: a quick papery swish and a rising shimmer
        out.gain.value = 0.5;
        const len = Math.floor(c.sampleRate * 0.12);
        const buf = c.createBuffer(1, len, c.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.sin((i / len) * Math.PI);
        const n = c.createBufferSource();
        n.buffer = buf;
        const bp = c.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.value = 2600;
        n.connect(bp).connect(out);
        n.start(t);
        tone("sine", 520, 1500, 0.04, 0.26, 0.25);
      } else if (name === "unlock") {
        // achievement unlocked: a rising three-note salute, a chime on top, and a soft medal stamp
        out.gain.value = 0.62;
        tone("triangle", 523, 526, 0, 0.26, 0.75);
        tone("triangle", 659, 662, 0.11, 0.28, 0.75);
        tone("triangle", 784, 788, 0.22, 0.46, 0.85);
        tone("sine", 1046, 1050, 0.33, 0.75, 0.45);
        tone("sine", 1568, 1572, 0.36, 0.6, 0.16);
        tone("sine", 96, 44, 0.3, 0.2, 0.7);
      } else if (name === "warn") {
        // the enemy is about to act: a low brass warning, short and quiet
        out.gain.value = 0.3;
        tone("sawtooth", 196, 185, 0, 0.2, 0.5);
        tone("sine", 98, 92, 0, 0.24, 0.6);
      } else {
        // swoosh: a light sweep passing over the artwork
        out.gain.value = 0.16;
        const len = Math.floor(c.sampleRate * 0.5);
        const buf = c.createBuffer(1, len, c.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.sin((i / len) * Math.PI);
        const n = c.createBufferSource();
        n.buffer = buf;
        const bp = c.createBiquadFilter();
        bp.type = "bandpass";
        bp.Q.value = 1.2;
        bp.frequency.setValueAtTime(900, t);
        bp.frequency.exponentialRampToValueAtTime(4200, t + 0.5);
        n.connect(bp).connect(out);
        n.start(t);
      }
    } catch {
      /* audio blocked: stay silent */
    }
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
