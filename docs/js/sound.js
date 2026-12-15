// Sounds made in code with Web Audio. No audio files. Quiet (peak gain about 0.15),
// each under 150ms except the chime. Never on taps, tabs, filters or navigation.
let ctx = null;
let enabled = true;
const PEAK = 0.15;

export function setSoundEnabled(on) {
  enabled = on;
}

/** Make or resume the AudioContext on the first tap; iPhone's silent switch mutes "ambient". */
export function armAudio(target = window) {
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'ambient';
  } catch {
    /* not supported */
  }
  const wake = () => {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!ctx) ctx = new AC({ latencyHint: 'interactive' });
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  };
  target.addEventListener('pointerdown', wake, { capture: true, passive: true });
  target.addEventListener('keydown', wake, { capture: true, passive: true });
}

function ready() {
  return enabled && ctx && ctx.state === 'running';
}

/** One soft voice: frequency glide f0→f1 over `dur` seconds, quick attack, smooth decay. */
function voice(f0, f1, dur, { at = 0, type = 'sine', peak = PEAK } = {}) {
  const t = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.8);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(peak, t + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

export const sounds = {
  /** Money in: a short rising tick. */
  tickIn() {
    if (ready()) voice(740, 1110, 0.09);
  },
  /** Money out: a short falling tick. */
  tickOut() {
    if (ready()) voice(990, 660, 0.09);
  },
  /** A budget reaches 100%: one low soft tone. */
  limit() {
    if (ready()) voice(262, 247, 0.14, { type: 'triangle', peak: 0.13 });
  },
  /** A goal is reached: three rising notes. */
  chime() {
    if (!ready()) return;
    voice(784, 784, 0.32, { at: 0, peak: 0.12 });
    voice(988, 988, 0.32, { at: 0.11, peak: 0.12 });
    voice(1319, 1319, 0.5, { at: 0.22, peak: 0.12 });
  },
};
