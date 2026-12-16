import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { BoardId } from './boards.ts';
import { desktop } from './desktop.ts';
import './lab.css';

const ModelStage = lazy(() => import('./ModelStage.tsx'));
const parts = [
  { name: 'Arduino Uno R3', detail: 'DIP-28 · ATmega328P', eye: [-.51, .96, 1],
    model: new URL('../PinFlow-3D/arduino-uno-r3-dip.glb', import.meta.url).href,
    image: new URL('../PinFlow-3D/arduino-uno-r3-dip.png', import.meta.url).href },
  { name: 'Red LED', detail: '5 mm · Flat edge marks the cathode', eye: [.48, .41, 1],
    model: new URL('../PinFlow-3D/led-red-5mm.glb', import.meta.url).href,
    image: new URL('../PinFlow-3D/led-red-5mm.png', import.meta.url).href },
  { name: 'Jumper wires', detail: 'Male to male · Set of three', eye: [-.55, .57, 1],
    model: new URL('../PinFlow-3D/jumper-wires.glb', import.meta.url).href,
    image: new URL('../PinFlow-3D/jumper-wires.png', import.meta.url).href },
  { name: '220 Ω resistor', detail: '±5% · Red, red, brown, gold', eye: [-.60, .54, 1],
    model: new URL('../PinFlow-3D/resistor-220-ohm.glb', import.meta.url).href,
    image: new URL('../PinFlow-3D/resistor-220-ohm.png', import.meta.url).href },
];

type Props = {
  board: BoardId;
  firmware: () => Promise<string | null | undefined>;
  close: () => void;
};

export function Lab({ board, firmware, close }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const worker = useRef<Worker | null>(null);
  const [selected, select] = useState(0);
  const [manual, setManual] = useState(false);
  const [pin, setPin] = useState(13);
  const [outputs, setOutputs] = useState<number | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');
  const part = parts[selected];
  const activePin = selected === 1 ? pin : 13;
  const running = outputs !== null;
  const lit = running ? Boolean(outputs & (1 << activePin)) : manual;
  const unavailable = board !== 'uno' ? 'Select Arduino Uno in the editor to simulate.'
    : !desktop ? 'Open the Windows app to simulate your blocks.' : '';

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => {
      worker.current?.terminate();
      element.close();
    };
  }, []);

  function stop() {
    worker.current?.terminate();
    worker.current = null;
    setStarting(false);
    setOutputs(null);
    setManual(false);
  }

  async function start() {
    setStarting(true);
    setManual(false);
    setError('');
    try {
      const hex = await firmware();
      if (!dialog.current?.open) return;
      if (!hex) throw new Error('Could not compile. Return to blocks and check Build Output.');
      const cpu = new Worker(new URL('./uno.worker.ts', import.meta.url), { type: 'module' });
      worker.current = cpu;
      cpu.onmessage = ({ data }: MessageEvent<number>) => {
        if (worker.current !== cpu) return;
        setStarting(false);
        setOutputs(data);
      };
      cpu.onerror = () => {
        if (worker.current !== cpu) return;
        stop();
        setError('Could not run this firmware. Try the Uno Blink example.');
      };
      cpu.postMessage(hex);
    } catch (failure) {
      stop();
      setError(String(failure));
    }
  }

  return <dialog className="lab" ref={dialog} aria-label="3D Lab" onCancel={close}>
    <div className="lab-bar">
      <strong>3D Lab</strong>
      <button onClick={close}>Back to blocks</button>
    </div>
    <div className="lab-body">
      <nav aria-label="Components">
        {parts.map(({ name, image }, i) =>
          <button key={name} aria-pressed={i === selected} onClick={() => { select(i); setManual(false); }}>
            <img src={image} alt="" />{name}
          </button>)}
      </nav>
      <div className="lab-view">
        <div className="lab-tools">
          <div><strong>{part.name}</strong><div className="muted">{part.detail}</div></div>
          {selected === 1 && <label>Uno pin
            <select value={pin} onChange={event => setPin(Number(event.target.value))}>
              {Array.from({ length: 14 }, (_, i) => <option key={i} value={i}>D{i}</option>)}
            </select>
          </label>}
          {selected < 2 && <span className="lab-signal" data-lit={lit}>
            {running ? 'D' + activePin + (lit ? ' HIGH' : ' LOW') : lit ? 'LED on' : 'LED off'}
          </span>}
          {selected < 2 && !running && <button disabled={starting} onClick={() => setManual(!manual)}>
            {lit ? 'Turn LED off' : 'Turn LED on'}
          </button>}
        </div>
        <Suspense fallback={<div className="lab-stage">Loading viewer…</div>}>
          <ModelStage part={part} lit={lit} />
        </Suspense>
      </div>
    </div>
    <div className="lab-bar">
      <div role="status">
        <strong>{running ? 'Running · Arduino Uno' : starting ? 'Preparing Uno firmware…' : 'Uno simulation'}</strong>
        <div className={error ? 'inline-error' : 'muted'}>{error || unavailable ||
          (selected > 1 ? 'View only. Select the Uno or red LED to see pin activity.'
            : running ? 'Showing digital output on D' + activePin + '. No hardware connected to the simulation.'
              : 'Run your blocks without a COM port. Try the Blink example on D13.')}</div>
      </div>
      <button className="primary" disabled={starting || !!unavailable} onClick={running ? stop : start}>
        {running ? 'Stop simulation' : starting ? 'Starting…' : 'Run simulation'}
      </button>
    </div>
  </dialog>;
}
