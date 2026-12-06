import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { applyTheme } from './app/Theme';
import { mountShell, sayPageUp, keepFresh } from './app/scale';
import { initTelemetry } from './telemetry';

applyTheme(); // light or dark, before the first paint
keepFresh(); // a newer copy on the server replaces this one at once (src/app/scale.ts)

function mountPage(): void {
  const el = document.getElementById('app');
  if (el) createRoot(el).render(<App />);
  initTelemetry(); // SPEC section 29: off from disk and under "do not track"
  sayPageUp();
}

// As the top window this file is only the shell: the page is shown in a frame zoomed to fill the
// window (src/app/scale.ts). Inside that frame, and under the check scripts, it is the page.
if (!mountShell(mountPage)) mountPage();
