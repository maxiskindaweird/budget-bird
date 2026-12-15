// The loading screen (#splash in index.html): the sitting bird and the name in the middle,
// painted before any script runs. It stays until the app is ready, its fonts are in and
// MS.splashHold has passed since the app opened. Then the bird and the name lift a little toward
// you and dissolve, and the screen fades a little behind them, so they never sit as a ghost
// over the page coming through. All on the compositor (opacity and transform only); taps go
// through from the first frame of the fade.
// What opens with the app (Get started's first words, the monthly review, limit alerts) is built
// first, while the screen is still fully up, so its one slow frame can't be seen; the fade
// starts a frame later and the new screen plays in view.
import { MS, EASE_OUT, EASE_FADE, reduced } from './motion.js';

const LIFT = 1.04; // how far the bird and the name grow as they go

const el = document.getElementById('splash');
let startFade;
const fading = new Promise((ok) => (startFade = ok));
let lifted = false;

/** Fade the loading screen away once it has been up long enough. */
export function liftSplash() {
  if (!el) return startFade();
  const hold = new Promise((ok) => setTimeout(ok, Math.max(0, MS.splashHold - performance.now())));
  Promise.all([hold, document.fonts.ready]).then(() => {
    lifted = true;
    startFade();
    // Two frames on, what opened behind it has been laid out and painted: now fade.
    requestAnimationFrame(() => requestAnimationFrame(fade));
  });
}

function fade() {
  const quiet = reduced();
  const ms = quiet ? MS.quiet : MS.splashOut;
  const mark = el.querySelector('.splash-mark');
  el.style.pointerEvents = 'none';
  el.style.transition = `opacity ${ms}ms ${EASE_FADE}`;
  el.style.opacity = '0';
  if (!quiet && mark) {
    mark.style.transition = `opacity ${MS.splashMark}ms ${EASE_FADE}, transform ${ms}ms ${EASE_OUT}`;
    mark.style.opacity = '0';
    mark.style.transform = `scale(${LIFT})`;
  }
  const done = () => el.isConnected && el.remove();
  el.addEventListener('transitionend', (e) => e.target === el && done());
  setTimeout(done, ms + 100);
}

/** Run fn just before the loading screen fades (at once if it has gone). */
export const afterSplash = (fn) => fading.then(fn);

/** About how long until the loading screen starts to fade, in ms (0 once it is about to). */
export const splashLeft = () => (el?.isConnected && !lifted ? Math.max(0, MS.splashHold - performance.now()) : 0);

export const splashUp = () => Boolean(el?.isConnected);
