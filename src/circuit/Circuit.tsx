import { boards, isUnoFamily, type BoardId } from '../boards/boards.ts';
import type { Generation } from '../editor/generator.ts';
import { type Simulation, type Sample } from '../simulation/useSimulation.ts';

export type Probe = {
  sim: Simulation['probeState'];
  board: BoardId;
  pin: string;
  setPin: (pin: string) => void;
  pins: Generation['pins'];
};

function pinLabel(board: BoardId, pin: string) {
  return isUnoFamily(board)?'D'+pin:'GPIO '+pin;
}

function isHigh(sample: Sample | undefined, pin: string) {
  if(sample?.levels) return sample.levels.includes(Number(pin));
  return Boolean(sample && (sample.outputs & (1 << Number(pin))));
}

function Trace({ probe }: { probe: Probe }) {
  const { pin, sim } = probe;
  const pwm=sim.qemu&&!isUnoFamily(probe.board)?sim.latest?.tones?.[Number(pin)]:undefined;
  const end = Math.max(4000, sim.latest?.ms ?? 0);
  const start = end - 4000;
  const samples = sim.samples;
  const x = (ms: number) => Math.max(0, ms-start) / 4000 * 260;
  const y = (sample: Sample) => isHigh(sample,pin) ? 14 : 59;
  const first = Math.max(0, samples.findIndex(s=>s.ms>=start)-1);
  const visible = samples.slice(first);
  const path = visible.map((s, i)=> i === 0 ? 'M0 '+y(s) : 'H'+x(s.ms)+'V'+y(s)).join('');
  const rises: number[] = [];
  const falls: number[] = [];
  samples.forEach((s, i) => {
    if (i && isHigh(s,pin) !== isHigh(samples[i-1],pin)) (isHigh(s,pin) ? rises : falls).push(s.ms);
  });
  const last = rises.at(-1);
  const prev = rises.at(-2);
  const fall = falls.find(t=>prev !== undefined && t>prev);
  const period = last !== undefined && prev !== undefined ? last-prev : 0;
  return <>
    <div className={sim.running?'trace live':'trace'} title="Estimated from sampled digital levels over the last few seconds">
      <svg viewBox="0 0 306 92" role="img" aria-label={sim.running?'Simulated digital output over four seconds':'Run a simulation to display the signal'}>
        <g transform="translate(35,0)">
          <path d="M0 14H260 M0 59H260" className="guides"/>
          {[0,1,2,3,4].map(i=><g key={i}><path className="guides" d={'M'+i*65+' 14v50'} />
            <text x={i*65} y="81" textAnchor={i===4?'end':'middle'}>{(start/1000+i).toFixed(start?1:0)}s</text></g>)}
          {!path && <text className="trace-empty" x="130" y="41" textAnchor="middle">Run to view signal</text>}
          {path && <path d={path} fill="none" stroke="currentColor" strokeWidth="2.2" />}
        </g>
        <text x="5" y="18">H</text><text x="5" y="63">L</text>
      </svg>
    </div>
    <dl className="readings"><dt>Frequency</dt><dd>{pwm?pwm.hz+' Hz':period ? (1000/period).toFixed(2)+' Hz' : '—'}</dd>
      <dt>Duty cycle</dt><dd>{pwm?(pwm.duty*100).toFixed(2)+'%':period && prev !== undefined && fall !== undefined ? Math.round((fall-prev)/period*100)+'%' : '—'}</dd></dl>
  </>;
}

export function Inspector({ probe }: { probe: Probe }) {
  const { sim, board, pin, setPin, pins } = probe;
  const high = isHigh(sim.latest,pin);
  const level = sim.qemu && sim.latest?.tones?.[Number(pin)]?'PWM':sim.running ? high ? 'HIGH' : 'LOW' : 'Idle';
  const options = boards[board].digital.filter(p=>!p.startsWith('A') && !boards[board].inputOnly.includes(p));
  return <>
    <section>
      <h2>Pin monitor</h2>
      <div className="pin-control">
        <select value={pin} onChange={e=>setPin(e.target.value)} aria-label="Monitor pin">
          {options.map(p=><option key={p} value={p}>{pinLabel(board,p)}</option>)}
        </select>
        <span>{pins[pin]?.includes('output')?'Digital output':pins[pin]?'Input':'Unassigned'}</span>
        <code className={high?'level high':'level'}>{level}</code>
      </div>
      <Trace probe={probe} />
      {board==='unoWifi'&&<p className="preview-note">Run uses a QEMU compatibility layer for common sketch APIs. Compile and Upload target the Renesas RA4M1.</p>}
      {!isUnoFamily(board) && <p className="preview-note">QEMU runs compiled ESP32 firmware on the first matching board. The trace shows sampled pin levels.</p>}
    </section>
    <section className="pin-section">
      <h3>Digital pins <small>{board==='unoWifi'?'UNO R4 WiFi':board==='mega'?'Mega 2560':board==='nano'?'Nano':board === 'uno' ? 'UNO R3' : 'ESP32'}</small></h3>
      <div className="pin-bank" role="group" aria-label="Choose a digital pin">
        {options.map(p => <button key={p} aria-pressed={pin===p} onClick={()=>setPin(p)}
          className={pins[p]?.includes('output')?'assigned':''}
          aria-label={pinLabel(board,p)} title={pinLabel(board,p)+' · '+(pins[p]?.join(', ') || 'Unassigned')}>
          <i className={isHigh(sim.latest,p)?'pin-led on':'pin-led'} />{p}</button>)}
      </div>
    </section>
  </>;
}
