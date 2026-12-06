/* The page fits itself to the window (UX.md section 5: "The page fills the window").

   The layout is drawn for windows from 1512 to 2200 px wide. In a wider window everything used to
   stay the same size in the middle of the screen: on a 3840 px screen at 100% that is 12 px type
   with 800 px of nothing either side. Now the page is shown in a frame the size of the window, and
   the frame is zoomed so that the layout is 2200 px wide there (or 1512 px wide in a window narrower
   than that). To the page inside, a zoomed frame is exactly the browser's own zoom: its window is
   2200 px wide, its device pixel ratio is higher, text and the 3D figure are sharp, and a press
   lands where it is made. So nothing inside the page knows or needs to know.

   The same file is both: opened as the top window it is the shell (it mounts no page, only the
   frame, whose address is its own); inside the frame it is the page. The check scripts drive the
   page directly: under automation (navigator.webdriver) there is no shell, unless the address ends
   in "#scale". "#noscale" switches the shell off for anyone. */

/** The layout's widest form: `.wrap{max-width}` in src/app/styles.css. */
export const WIDEST = 2200;
/** The narrowest window the layout is drawn for (the laptop). */
export const NARROWEST = 1512;

/** How much the page is zoomed in a window `w` px wide: 1 where the layout fits as it is. */
export function scaleFor(w: number): number {
  if (w > WIDEST) return w / WIDEST;
  if (w < NARROWEST) return Math.max(0.5, w / NARROWEST);
  return 1;
}

/** Is this document the shell (the top window, showing the page in a zoomed frame)? */
function isShell(): boolean {
  let top = true;
  try { top = window.top === window; } catch { top = false; }
  if (!top) return false;
  const hash = location.hash;
  if (hash.includes('noscale')) return false;
  if (hash.includes('scale')) return true;
  return !navigator.webdriver;
}

/** What the page in the frame tells the shell once it is up. */
const HELLO = 'donut-sim:page-up';

/** Called by the page as it mounts: inside a frame, tell the shell it is there. */
export function sayPageUp(): void {
  try { if (window.parent !== window) window.parent.postMessage(HELLO, '*'); } catch { /* not framed */ }
}

/** Make this document the shell if it should be one. True when it did: the caller mounts nothing
 *  now. If the page in the frame has not said it is up after six seconds (a server that forbids
 *  framing, a browser that will not load it), the frame is taken away and `fallback` mounts the
 *  page here, unscaled: never a blank window. */
export function mountShell(fallback: () => void): boolean {
  if (!isShell()) return false;
  const frame = document.createElement('iframe');
  frame.title = document.title;
  frame.className = 'scale-frame';
  frame.setAttribute('style', 'position:fixed;left:0;top:0;border:0;display:block;transform-origin:0 0');
  const fit = () => {
    const k = scaleFor(window.innerWidth);
    frame.style.setProperty('zoom', String(k));
    frame.style.width = `${window.innerWidth / k}px`;
    frame.style.height = `${window.innerHeight / k}px`;
    frame.dataset.scale = k.toFixed(4);
  };
  fit();
  window.addEventListener('resize', fit);
  // the keyboard goes to the page, not to the shell
  const focus = () => { try { frame.contentWindow?.focus(); } catch { /* conveniences only */ } };
  frame.addEventListener('load', focus);
  window.addEventListener('focus', focus);
  // The dark page is the light one inverted (dark.css), and the page in the frame inverts itself: the
  // shell must not invert it a second time. It only shows the dark page's ground while the frame loads.
  const root = document.documentElement;
  root.style.filter = 'none';
  if (root.dataset.theme === 'dark') root.style.background = '#0f0f0f';
  document.documentElement.style.overflow = 'hidden';
  document.body.style.margin = '0';
  let up = false;
  window.addEventListener('message', (e) => { if (e.data === HELLO && e.source === frame.contentWindow) up = true; });
  window.setTimeout(() => {
    if (up) return;
    window.removeEventListener('resize', fit);
    window.removeEventListener('focus', focus);
    frame.remove();
    root.style.overflow = '';
    root.style.filter = '';
    root.style.background = '';
    fallback();
  }, 6000);
  // The frame's address carries the outer document's own date, so the browser cannot show an older
  // copy of the page from its cache inside a newer shell (a server may let it keep a copy for minutes:
  // on a reload the outer document is asked for again, a frame made by script is not).
  const inner = new URL(location.href);
  inner.searchParams.set('v', document.lastModified.replace(/\D/g, ''));
  frame.src = inner.href;
  document.body.appendChild(frame);
  return true;
}
