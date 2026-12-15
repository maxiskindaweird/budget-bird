// One critically damped spring (no overshoot), solved exactly rather than stepped.
// `to()` retargets from the current on-screen value and velocity, so every motion
// can be interrupted and redirected without a jump.
const now = () => performance.now();

// `driven` springs schedule no frames of their own: a caller with its own frame loop (the
// bird's flight) reads them with step(t), so two springs (x and y) stay on the same frame.
export function createSpring(value, { response = 0.35, precision = 0.01, onUpdate, onRest, driven = false } = {}) {
  let w = (2 * Math.PI) / response;
  let eps = precision;
  let x = value, v = 0, target = value, x0 = value, v0 = 0, t0 = 0, raf = 0;

  function sample(t) {
    const s = Math.max(0, t - t0) / 1000, d0 = x0 - target, c = v0 + w * d0, e = Math.exp(-w * s);
    x = target + (d0 + c * s) * e;
    v = (v0 - w * c * s) * e;
  }
  function frame(t) {
    sample(t);
    if (Math.abs(x - target) < eps && Math.abs(v) < eps * 10) {
      x = target; v = 0; raf = 0;
      onUpdate?.(x);
      return onRest?.(x);
    }
    onUpdate?.(x);
    raf = requestAnimationFrame(frame);
  }
  return {
    get value() { return x; },
    get target() { return target; },
    get moving() { return raf !== 0; },
    get velocity() { return v; },
    /** Spring to `next` from where it is now. `velocity` (units/s) hands off a gesture; `precision` sets when it rests;
     *  `response` changes how quickly it gets there from now on. */
    to(next, { velocity, precision: p, response: r } = {}) {
      if (raf || driven) sample(now());
      x0 = x; v0 = velocity ?? v; target = next; t0 = now(); eps = p ?? precision;
      if (r) w = (2 * Math.PI) / r;
      if (!raf && !driven) raf = requestAnimationFrame(frame);
    },
    /** Driven springs: move to time t (ms, a frame's timestamp) and say whether it has come to rest. */
    step(t) {
      sample(t);
      return Math.abs(x - target) < eps && Math.abs(v) < eps * 10;
    },
    /** Jump without motion (also used by Reduce Motion). */
    set(next) {
      if (raf) cancelAnimationFrame(raf);
      raf = 0; x = target = x0 = next; v = v0 = 0;
      onUpdate?.(x);
    },
    stop() { if (raf) { sample(now()); cancelAnimationFrame(raf); raf = 0; v = 0; } },
  };
}
