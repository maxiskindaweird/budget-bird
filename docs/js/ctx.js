// The running app, shared by pages and sheets. app.js fills in the functions at boot.
export const app = {
  /** Current state (read-only by convention: change it through commit). */
  state: null,
  /** Today as 'YYYY-MM-DD' in the device's calendar. */
  today: '',
  /** The current budget month { start, end, startDay }. */
  bm: null,
  route: 'home',
  commit: () => {},
  go: () => {},
  toast: () => {},
  open: {},
};
