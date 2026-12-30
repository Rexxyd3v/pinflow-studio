const root = document.getElementById('root')!;
const intro = document.getElementById('launch')!;
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const events = new AbortController();
let fallback: number | undefined;

function dismiss() {
  if (!intro.isConnected) return;
  events.abort();
  clearTimeout(fallback);
  intro.remove();
  root.inert = false;
}

function reveal() {
  if (!intro.isConnected) return;
  // Schedule the fade as soon as the editor mounts. It can then run on the
  // compositor even if the 3D scene is still occupying the main thread.
  const delay = Math.max(0, 1370 - performance.now());
  intro.style.animationDelay = delay + 'ms';
  intro.addEventListener('animationend', event => {
    if (event.target === intro) dismiss();
  }, {signal: events.signal});
  intro.classList.add('leaving');
  fallback = window.setTimeout(dismiss, delay + 240);
}

const options = {signal: events.signal};
intro.addEventListener('click', dismiss, options);
window.addEventListener('keydown', event => {
  event.stopImmediatePropagation();
  if (event.key === 'Escape' || event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    dismiss();
  }
}, {...options, capture: true});
motion.addEventListener('change', dismiss, options);
if (motion.matches) dismiss();

document.documentElement.dataset.theme = localStorage.getItem('pinflow.theme') === 'dark' ? 'dark' : 'light';

function showMessage(text: string, role = 'status') {
  const message = document.getElementById('opening')!;
  message.setAttribute('role', role);
  message.textContent = text;
  dismiss();
}

async function openWorkspace() {
  try {
    const {mountWorkspace} = await import('./app/workspace.tsx');
    mountWorkspace(root, reveal);
  } catch (error) {
    console.error(error);
    showMessage('Could not load the workspace. Reopen PinFlow to retry.', 'alert');
  }
}

// Do not read the autosave until the other editor has flushed its last edits.
if (navigator.locks) {
  const waiting = window.setTimeout(() => {
    showMessage('PinFlow is already open. Close the other editor to continue here.');
  }, 400);
  void navigator.locks.request('pinflow.session.1', async () => {
    clearTimeout(waiting);
    await openWorkspace();
    // WebView2 releases this lock when the document is destroyed.
    await new Promise<never>(() => {});
  }).catch(() => {
    clearTimeout(waiting);
    showMessage('Could not lock the autosave. Reopen PinFlow to retry.', 'alert');
  });
} else {
  void openWorkspace();
}
