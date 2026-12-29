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
    const timer = window.setTimeout(finish, 1900);
    return () => {
      clearTimeout(timer);
      motion.removeEventListener('change', finish);
      el.close();
    };
  }, [visible]);

  if (!visible) return null;
  return <dialog className="pf-intro" ref={dialog} aria-label="PinFlow"
    onKeyDown={e => {
      e.stopPropagation();
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setVisible(false);
      }
    }}
    onClick={() => setVisible(false)} onCancel={() => setVisible(false)}
    onAnimationEnd={e => { if (e.target === e.currentTarget) setVisible(false); }}>
    <div className="pf-brand" aria-hidden="true">
      <div className="pf-mark">
        <img src="/pinflow.svg" alt="" />
        {/* Illuminate the two traces on the existing mark, from pins to pads. */}
        <svg viewBox="0 0 44 44" fill="#5ae5a3">
          <g transform="translate(8.5 7.5)">
            <g fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
              <path pathLength="1" d="M2 27V7Q2 2 7 2H16Q25 2 25 11Q25 20 16 20H15" />
              <path pathLength="1" d="M9 27V9H16Q18 9 18 11Q18 13 16 13H15" />
            </g>
            <circle cx="15" cy="20" r="2.7" />
            <circle cx="15" cy="13" r="2.7" />
          </g>
        </svg>
      </div>
      <span className="pf-name"><span>PinFlow</span></span>
    </div>
  </dialog>;
}
