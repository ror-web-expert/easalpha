"use client";
// The alert tones of the till and the kitchen display (EASALPHA_POS_SPEC 2.13): made in the browser, no sound files.
/** [frequency, start, length] in Hz and seconds. */
type Note = [number, number, number];
export interface Tone { id: string; name: string; group: string; notes: Note[]; wave?: OscillatorType }

const run = (freqs: number[], step: number, length = step): Note[] => freqs.map((f, i) => [f, i * step, length]);
export const TONES: Tone[] = [
  { id: "chime", name: "Two-note chime", group: "Classic", notes: [[880, 0, 0.12], [1320, 0.13, 0.18]] },
  { id: "bell", name: "Counter bell", group: "Classic", notes: [[1568, 0, 0.7], [3136, 0, 0.35]] },
  { id: "phone", name: "Telephone", group: "Classic", notes: run([950, 750, 950, 750, 950, 750, 950, 750], 0.06) },
  { id: "pop", name: "Pop", group: "Notifications", notes: [[620, 0, 0.07], [930, 0.07, 0.09]] },
  { id: "rise", name: "Rising", group: "Notifications", notes: run([523, 659, 784], 0.12, 0.15) },
  { id: "ding_dong", name: "Ding dong", group: "Chimes", notes: [[784, 0, 0.35], [622, 0.36, 0.5]] },
  { id: "harp", name: "Harp", group: "Chimes", notes: run([523, 659, 784, 1047, 1319], 0.08, 0.3) },
  { id: "beep", name: "Single beep", group: "Beeps", notes: [[1000, 0, 0.18]] },
  { id: "triple", name: "Triple beep", group: "Beeps", notes: [[1200, 0, 0.1], [1200, 0.18, 0.1], [1200, 0.36, 0.1]] },
  { id: "alarm", name: "Alarm", group: "Alarms", notes: run([880, 660, 880, 660], 0.2), wave: "square" },
  { id: "siren", name: "Siren", group: "Alarms", notes: run([600, 750, 900, 1050, 900, 750, 600], 0.11), wave: "triangle" },
  { id: "kitchen_tune", name: "Kitchen tune", group: "Kitchen", notes: run([523, 659, 784, 1047, 784, 1047], 0.18, 0.15) },
  { id: "kitchen", name: "Kitchen call", group: "Kitchen", notes: [[880, 0, 0.15], [1100, 0.18, 0.15]] },
  { id: "order_up", name: "Order up", group: "Kitchen", notes: [[1047, 0, 0.12], [1047, 0.16, 0.12], [1568, 0.32, 0.4]] },
];
export const toneOf = (id: unknown, fallback = "chime"): Tone => TONES.find((t) => t.id === id) ?? TONES.find((t) => t.id === fallback)!;
export const toneLength = (t: Tone): number => Math.max(...t.notes.map(([, at, len]) => at + len));

/** Plays the tone on a page's audio; `volume` is 0 to 100. */
export function playOn(ctx: AudioContext, tone: Tone, { volume = 50, repeat = 1 }: { volume?: number; repeat?: number } = {}) {
  const peak = Math.max(0.0002, 0.25 * (Math.min(100, Math.max(0, volume)) / 100) * (tone.wave === "square" ? 0.4 : 1));
  const every = toneLength(tone) + 0.35;
  for (let r = 0; r < Math.min(5, Math.max(1, Math.round(repeat))); r++) for (const [freq, at, length] of tone.notes) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = tone.wave ?? "sine";
    osc.frequency.value = freq;
    const t0 = ctx.currentTime + r * every + at;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + length);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + length + 0.02);
  }
}
let audio: AudioContext | null = null;
/** Nothing happens where the page has no audio. */
export function playTone(id: unknown, opts?: { volume?: number; repeat?: number }) {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    audio ??= new Ctx();
    if (audio.state === "suspended") void audio.resume();
    playOn(audio, toneOf(id), opts);
  } catch {}
}
