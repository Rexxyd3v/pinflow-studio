import { useLayoutEffect, useRef, useState } from 'react';
import './startup.css';

export function Startup() {
  const [visible, setVisible] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches);
  const dialog = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    if (!visible) return;
    const el = dialog.current!;
    const finish = () => setVisible(false);
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    el.showModal();
    motion.addEventListener('change', finish);
    // Also leave the workspace usable when animations are disabled mid-launch.
    const timer = window.setTimeout(finish, 2300);
    return () => {
      clearTimeout(timer);
      motion.removeEventListener('change', finish);
      el.close();
    };
  }, [visible]);

  if (!visible) return null;
  return <dialog className="pf-intro" ref={dialog} aria-label="PinFlow Studio"
    onKeyDown={e => {
      e.stopPropagation();
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setVisible(false);
      }
    }}
    onClick={() => setVisible(false)} onCancel={() => setVisible(false)}
    onAnimationEnd={e => { if (e.target === e.currentTarget) setVisible(false); }}>
    <div className="pf-brand">
      <img src="/pinflow.svg" alt="" />
      <span>PinFlow Studio</span>
    </div>
  </dialog>;
}
