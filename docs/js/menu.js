// A pop-up menu that grows out of its button and shrinks back into it, as iOS menus do
// (MOTION-PASS.md #16): the category picker in the entry sheet, the range in Trends, and
// Budgets' Set a limit (an action menu: its button keeps its own words and holds no value).
// The menu is a manual popover, so it sits above an open sheet; a tap anywhere outside it
// closes it. The chosen item lines up with the button, and the menu never reaches into the
// top quarter of the screen.
import { h, icon } from './dom.js';
import { createSpring } from './spring.js';
import { reduced, MS, SPRING } from './motion.js';

const ITEM = 44;
const PAD = 4;
let seq = 0;

/**
 * menuButton({ label, options: [{ value, label }], value, onChange, divideAfter, id, action })
 *   → { el, value(), set(v) }. `divideAfter` draws a rule after that many items. Give an `id`
 * when onChange redraws the page: focus then goes back to the new button with that id.
 * `action` is the text of an action menu: a secondary button that keeps its words and holds no value.
 */
export function menuButton({ label, options, value, onChange, divideAfter = 0, id = `menu-${++seq}`, action = null }) {
  let current = action ? null : value;
  const nameOf = (v) => options.find((o) => o.value === v)?.label ?? '';
  const text = h('span.menu-value', action ?? nameOf(current));
  const btn = h(
    action ? 'button.btn.secondary.wide.menu-action' : 'button.menu-btn',
    { type: 'button', id, aria: { haspopup: 'listbox', expanded: 'false' }, onclick: () => open() },
    text,
    icon('chevron', 'icon menu-chevron'),
  );

  function set(v, fromUser) {
    if (action) return fromUser && onChange?.(v);
    if (v === current) return;
    current = v;
    text.textContent = nameOf(v);
    if (fromUser) onChange?.(v);
  }

  function open() {
    if (btn.getAttribute('aria-expanded') === 'true') return;
    btn.setAttribute('aria-expanded', 'true');
    const items = options.map((o, i) =>
      h(
        'button.menu-item',
        {
          type: 'button',
          role: 'option',
          aria: { selected: String(o.value === current) },
          class: divideAfter && i === divideAfter - 1 && options.length > divideAfter ? 'divide' : '',
          onclick: () => {
            set(o.value, true);
            close();
          },
        },
        h('span', o.label),
        o.value === current ? icon('check', 'icon menu-check') : null,
      ),
    );
    const panel = h('div.menu', { role: 'listbox', aria: { label } }, items);
    const layer = h('div.menu-layer', panel);
    if (typeof layer.showPopover === 'function') layer.popover = 'manual';
    // Inside an open sheet it must be the sheet's own child: a modal sheet makes the rest inert.
    (btn.closest('dialog') || document.body).append(layer);
    layer.showPopover?.();

    // Where it opens: the chosen item over the button, within the screen's lower three quarters.
    const b = btn.getBoundingClientRect();
    const W = innerWidth;
    const H = innerHeight;
    const width = Math.min(W - 32, Math.max(b.width, 220));
    const height = options.length * ITEM + PAD * 2;
    const chosen = Math.max(0, options.findIndex((o) => o.value === current));
    const top = Math.max(H * 0.25, Math.min(H - height - 16, b.top - PAD - chosen * ITEM + (b.height - ITEM) / 2));
    const left = Math.max(16, Math.min(W - width - 16, b.left));
    Object.assign(panel.style, { left: `${left}px`, top: `${top}px`, width: `${width}px` });

    // The morph: the panel starts as the button's box and springs out to its own.
    const sx = b.width / width;
    const sy = b.height / height;
    const dx = b.left - left;
    const dy = b.top - top;
    const quiet = reduced();
    const draw = (p) => {
      if (quiet) {
        panel.style.opacity = String(p);
        return;
      }
      panel.style.transform = `translate(${(dx * (1 - p)).toFixed(2)}px, ${(dy * (1 - p)).toFixed(2)}px) scale(${(sx + (1 - sx) * p).toFixed(4)}, ${(sy + (1 - sy) * p).toFixed(4)})`;
      const o = String(Math.max(0, Math.min(1, p * 1.6 - 0.3)));
      for (const it of items) it.style.opacity = o;
    };
    let closing = false;
    const spring = createSpring(0, {
      response: quiet ? SPRING.quiet : SPRING.menu,
      precision: 0.002,
      onUpdate: draw,
      onRest: (p) => {
        if (p !== 0 || !closing) return;
        layer.hidePopover?.();
        layer.remove();
      },
    });
    draw(0);
    requestAnimationFrame(() => spring.to(1));
    (items[chosen] || items[0]).focus({ preventScroll: true });

    function close() {
      if (closing) return;
      closing = true;
      layer.classList.add('closing'); // taps pass through while it shrinks back
      btn.setAttribute('aria-expanded', 'false');
      for (const it of items) it.disabled = true;
      spring.to(0);
      (btn.isConnected ? btn : document.getElementById(btn.id))?.focus({ preventScroll: true });
      // If the spring never runs (a hidden tab), the menu still goes.
      setTimeout(() => layer.isConnected && (layer.hidePopover?.(), layer.remove()), MS.flight);
    }
    layer.addEventListener('pointerdown', (e) => e.target === layer && (e.preventDefault(), close()));
    layer.addEventListener('keydown', (e) => {
      const i = items.indexOf(document.activeElement);
      if (e.key === 'Escape' || e.key === 'Tab') {
        e.preventDefault();
        e.stopPropagation();
        close();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus();
      }
    });
  }

  return { el: btn, value: () => current, set: (v) => set(v, false) };
}
