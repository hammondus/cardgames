// Sound effects, generated in code: there are no audio files. The first half
// is arithmetic that works out the samples of each sound, with no access to
// the page, so the tests can check it. The second half plays them with the
// Web Audio API.

// ----- The sounds -------------------------------------------------------------

const TAU = 2 * Math.PI;

// Each sound is a list of parts, added together. Every part has a start `at`
// and a length `for`, in seconds, and a `peak` level from 0 to 1.
//
// - A noise part is random samples, limited to the band from `low` to `high`
//   Hz. With `decay`, it starts at once and dies away, like a card's snap.
//   Without, it swells and fades, like a card sliding on felt.
// - A tone part is a sine wave at `hz` that dies away. `overtone` is the level
//   of a second wave an octave up, which makes the tone brighter.
//
// `decay` is the time in seconds in which the level falls to about a third.
const snap = (at, peak) => [
  { at, for: 0.07, peak, decay: 0.012, low: 900, high: 5000 },
  { at, for: 0.09, peak: peak * 0.7, decay: 0.02, hz: 170 },
];
const note = (at, length, peak, hz) => ({ at, for: length, peak, decay: length / 4, hz, overtone: 0.25 });

export const SOUNDS = {
  place: snap(0, 0.45),
  foundation: [...snap(0, 0.35), note(0.005, 0.28, 0.16, 784)],
  slide: [{ at: 0, for: 0.13, peak: 0.3, low: 700, high: 3500 }],
  redeal: [0, 0.045, 0.085, 0.12, 0.15, 0.18].flatMap((at) => snap(at, 0.25)),
  refused: [note(0, 0.12, 0.35, 196), note(0.09, 0.16, 0.35, 165)],
  won: [note(0, 0.5, 0.22, 523), note(0.12, 0.5, 0.22, 659), note(0.24, 0.5, 0.22, 784), note(0.36, 1.1, 0.26, 1047)],
  dead: [note(0, 0.45, 0.28, 330), note(0.22, 0.8, 0.28, 247)],
};

// The samples of one sound, from -1 to 1. `rand` returns numbers in [0, 1).
export function samples(parts, rate, rand = Math.random) {
  const seconds = Math.max(...parts.map((p) => p.at + p.for));
  const out = new Float32Array(Math.ceil(seconds * rate));
  for (const part of parts) {
    const n = Math.floor(part.for * rate);
    const wave = part.hz ? tone(part, n, rate) : noise(part, n, rate, rand);
    const start = Math.floor(part.at * rate);
    for (let i = 0; i < n; i++) out[start + i] += part.peak * wave[i] * level(part, i / rate);
  }
  return out;
}

// The level of a part, t seconds after it starts. It always starts and ends
// at zero, because a sudden step in the samples is heard as a click.
function level(part, t) {
  if (!part.decay) return Math.sin((Math.PI * t) / part.for) ** 2;
  const attack = Math.min(1, t / 0.001);
  const release = Math.min(1, (part.for - t) / 0.01);
  return attack * release * Math.exp(-t / part.decay);
}

function tone({ hz, overtone = 0 }, n, rate) {
  return Float32Array.from({ length: n }, (_, i) => {
    const phase = (TAU * hz * i) / rate;
    return (Math.sin(phase) + overtone * Math.sin(2 * phase)) / (1 + overtone);
  });
}

// A one-pole low-pass filter at `high`, less another at `low`, leaves the band
// between them. The result is scaled to reach 1, so `peak` means the same for
// every band.
function noise({ low, high }, n, rate, rand) {
  const a = 1 - Math.exp((-TAU * high) / rate);
  const b = 1 - Math.exp((-TAU * low) / rate);
  let upper = 0;
  let lower = 0;
  const out = Float32Array.from({ length: n }, () => {
    upper += a * (2 * rand() - 1 - upper);
    lower += b * (upper - lower);
    return upper - lower;
  });
  const loudest = out.reduce((m, v) => Math.max(m, Math.abs(v)), 0) || 1;
  return out.map((v) => v / loudest);
}

// ----- Playing them -----------------------------------------------------------

// A sound that can't start within this time is dropped. While the browser
// holds audio back, sounds would otherwise pile up and all play at once.
const LATE_MS = 300;
// Card sounds repeat often, so each one varies a little in pitch and level.
const VARIED = new Set(['place', 'foundation', 'slide']);

let on = false;
let context = null;
const buffers = new Map(); // name -> AudioBuffer

export function setUpSound(enabled) {
  on = enabled;
  // Browsers start audio only from a tap or a key press, and iOS can stop it
  // again, for example for a phone call. So every tap checks. Capture on the
  // window runs this before the board acts on the same tap.
  for (const type of ['pointerup', 'keydown', 'click']) {
    window.addEventListener(type, wake, { capture: true });
  }
  // A running context keeps the audio hardware on. The next tap wakes it.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) context?.suspend().catch(() => {});
  });
}

// Call this from a tap or a key press, so that the browser lets audio start.
export function setSound(enabled) {
  on = enabled;
  if (on) wake();
  else context?.suspend().catch(() => {});
}

function wake() {
  if (!on || !window.AudioContext) return;
  if (!context) {
    // Ambient sound mixes with music from other apps instead of stopping it,
    // and obeys the silent switch. Only Safari has this setting.
    if (navigator.audioSession) navigator.audioSession.type = 'ambient';
    context = new AudioContext({ latencyHint: 'interactive' });
    for (const [name, parts] of Object.entries(SOUNDS)) {
      const data = samples(parts, context.sampleRate);
      const buffer = context.createBuffer(1, data.length, context.sampleRate);
      buffer.copyToChannel(data, 0);
      buffers.set(name, buffer);
    }
  }
  if (context.state !== 'running') context.resume().catch(() => {});
}

// Play a sound `delayMs` from now. It does nothing when sound is off or the
// browser hasn't let audio start.
export async function playSound(name, delayMs = 0) {
  if (!on || !context) return;
  if (context.state !== 'running') {
    const asked = performance.now();
    try {
      await context.resume();
    } catch {
      return;
    }
    if (!on || performance.now() - asked > LATE_MS) return;
  }
  const source = context.createBufferSource();
  const gain = context.createGain();
  source.buffer = buffers.get(name);
  if (VARIED.has(name)) {
    source.playbackRate.value = 0.94 + 0.12 * Math.random();
    gain.gain.value = 0.8 + 0.2 * Math.random();
  }
  source.connect(gain).connect(context.destination);
  source.start(context.currentTime + delayMs / 1000);
}
