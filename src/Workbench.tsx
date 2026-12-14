import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Moon, Sun } from 'lucide-react';

export function Appearance() {
  const [dark, setDark] = useState(() => localStorage.getItem('pinflow.theme') === 'dark');
  useEffect(() => {
    const theme = dark ? 'dark' : 'light';
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('pinflow.theme',theme);
  }, [dark]);
  const label = dark ? 'Use light theme' : 'Use dark theme';
  return <button onClick={() => setDark(!dark)} aria-label={label} title={label}>{dark ? <Sun /> : <Moon />}</button>;
}

export function OutputDivider() {
  const handle = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number>();
  const [maximum, setMaximum] = useState(500);
  const [minimum, setMinimum] = useState(100);
  useEffect(() => {
    const panel = handle.current!.parentElement!;
    const area = panel.parentElement!;
    const measure = () => {
      const serial = panel.classList.contains('serial');
      const height=area.closest('.circuit-terminal')?window.innerHeight:area.clientHeight;
      setMaximum(Math.max(serial ? 186 : 170, height - 220));
      setMinimum(serial ? 186 : 100);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(area);
    observer.observe(panel);
    return () => observer.disconnect();
  }, []);

  function resize(value: number | undefined) {
    setHeight(value);
    const panel = handle.current!.parentElement!;
    if (value === undefined) panel.style.removeProperty('--output-height');
    else panel.style.setProperty('--output-height', value+'px');
  }

  function drag(e: PointerEvent<HTMLDivElement>) {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const bottom = e.currentTarget.parentElement!.getBoundingClientRect().bottom;
    resize(Math.max(minimum, Math.min(maximum, Math.round(bottom - e.clientY))));
  }
  function step(e: KeyboardEvent<HTMLDivElement>) {
    if (!['ArrowUp','ArrowDown','Home','End','Enter'].includes(e.key)) return;
    e.preventDefault();
    const previous = e.currentTarget.parentElement!.clientHeight;
    if (e.key === 'Enter') resize(undefined);
    else if (e.key === 'Home') resize(minimum);
    else if (e.key === 'End') resize(maximum);
    else resize(Math.max(minimum,Math.min(maximum,previous+(e.key==='ArrowUp'?24:-24))));
  }
  return <div role="separator" ref={handle} aria-orientation="horizontal" aria-label="Resize output"
    tabIndex={0} className="output-divider" aria-valuemin={minimum} aria-valuemax={maximum}
    aria-valuenow={Math.min(maximum,Math.max(minimum,height ?? handle.current?.parentElement?.clientHeight ?? 130))}
    title="Drag to resize · Double-click to reset" onDoubleClick={() => resize(undefined)}
    onPointerDown={e => e.currentTarget.setPointerCapture(e.pointerId)} onPointerMove={drag} onKeyDown={step} />;
}
