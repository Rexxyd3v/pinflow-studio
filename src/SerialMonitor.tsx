import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { desktop, message, native } from './desktop.ts';

import type { Simulation } from './useSimulation.ts';

const baudRates = [9600, 19200, 38400, 57600, 115200];
const tail = (value: string) => value.slice(-80000);

interface Props {
  sim: Simulation;
  circuit: boolean;
  hidden: boolean;
  lock: boolean;
  port: string;
  connected: boolean;
  setConnected: (connected: boolean) => void;
}

export function SerialMonitor({ sim, circuit, hidden, lock, port, connected, setConnected }: Props) {
  const [baud, setBaud] = useState(9600);
  const [output, setOutput] = useState('');
  const [paused, setPaused] = useState(false);
  const [source, setSource] = useState<'auto'|'uno'|'port'>('auto');
  const virtual=source==='auto' ? (circuit || sim.running || !desktop) && !connected : source==='uno';
  const [drafts,setDrafts]=useState({uno:'',port:''});
  const target=virtual?'uno':'port';
  const command=drafts[target];
  const setCommand=(text:string)=>setDrafts(old=>({...old,[target]:text}));
  const [frozen,freeze]=useState<string>();
  const display=virtual?frozen??sim.serialOutput:output;
  const isPaused=virtual?frozen!==undefined:paused;
  const ready=virtual?!sim.webOwnsPort && !!sim.latest?.listening && (sim.latest.queued??0)<4096:connected&&!lock;
  useEffect(()=>{if(sim.starting) freeze(undefined);},[sim.starting]);
  const [newline, setNewline] = useState('\n');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pausedRef = useRef(false);
  const pending = useRef('');
  const screen = useRef<HTMLPreElement>(null);

  useEffect(() => {
    if (!connected) return;
    const decoder = new TextDecoder();
    let cancelled = false;
    let timeout: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const bytes = await native.serialRead();
        if (cancelled) return;
        const text = decoder.decode(Uint8Array.from(bytes), { stream: true });
        if (text && pausedRef.current) pending.current = tail(pending.current + text);
        else if (text) setOutput((previous) => tail(previous + text));
        timeout = setTimeout(poll, bytes.length >= 8192 ? 0 : 22);
      } catch (failure) {
        if (cancelled) return;
        setError(message(failure));
        setConnected(false);
      }
    }
    poll();
    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [connected, setConnected]);

  useEffect(() => {
    if (!hidden && screen.current) screen.current.scrollTop = screen.current.scrollHeight;
  }, [display, hidden, virtual]);

  async function toggleConnection() {
    setError('');
    setBusy(true);
    try {
      if (connected) {
        await native.serialDisconnect();
        setConnected(false);
      } else {
        await native.serialConnect(port, baud);
        setConnected(true);
      }
    } catch (failure) {
      setError(message(failure));
    } finally {
      setBusy(false);
    }
  }

  function togglePause() {
    if(virtual) {
      freeze(isPaused?undefined:sim.serialOutput);
      return;
    }
    if (paused && pending.current) {
      const captured = pending.current;
      pending.current = '';
      setOutput((previous) => tail(previous + captured));
    }
    pausedRef.current = !paused;
    setPaused(!paused);
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(!ready || (!command && !newline)) return;
    if(virtual) {
      sim.sendSerial(command+newline);
      setCommand('');
      return;
    }
    setError('');
    try {
      await native.serialWrite(command + newline);
      setCommand('');
    } catch (failure) {
      setError(message(failure));
    }
  }

  return (
    <section className="serial-monitor" role="tabpanel" id="panel-serial" aria-labelledby={circuit?'circuit-serial':'tab-serial'} hidden={hidden}>
      <div className="serial-toolbar">
        <select aria-label="Serial source" value={target} onChange={e=>setSource(e.target.value==='uno'?'uno':'port')}>
          <option value="uno">Simulated board</option>
          <option value="port" disabled={!desktop}>{port || 'Hardware port'}</option>
        </select>
        {!virtual && <><label>Baud <select value={baud} onChange={(e) => setBaud(Number(e.target.value))} disabled={connected || busy}>
          {baudRates.map((rate) => <option key={rate}>{rate}</option>)}
        </select></label>
        <button onClick={toggleConnection} disabled={!desktop || !port || lock || busy}>
          {busy ? 'Working…' : connected ? 'Disconnect' : 'Connect'}
        </button>
        </>}
        <button onClick={togglePause} disabled={!(virtual?sim.running:connected) && !isPaused}>{isPaused ? 'Resume' : 'Pause'}</button>
        <button onClick={() => {
          if(virtual) {sim.clearSerial(); if(isPaused) freeze('');}
          else {pending.current = ''; setOutput('');}
        }} disabled={!display && !isPaused}>Clear</button>
        <span className="muted">
          {virtual ? (sim.starting?'Starting…':!sim.running?'Run a sketch with Serial.begin()':
            sim.webOwnsPort?'Virtual USB · Read only':!sim.latest?.listening?'Waiting for Serial.begin()':!ready?'Sending…':'Listening · Auto baud') :
            connected ? `${port} connected` : 'Disconnected'}
          {isPaused && ' · Display paused'}
        </span>
      </div>
      {!virtual && error && <div className="inline-error" role="alert">{error}</div>}
      <pre className="console-body" ref={screen} tabIndex={0} aria-label="Serial output">{display || (ready ? 'Waiting for serial output…' : '')}</pre>
      <form className="serial-toolbar" onSubmit={send}>
        <input aria-label="Serial message" placeholder={virtual?'Send a command to the simulated board':'Text to send'} value={command} maxLength={1000}
          disabled={!ready} onChange={(event) => setCommand(event.target.value)} />
        <select aria-label="Line ending" value={newline} onChange={(event) => setNewline(event.target.value)}>
          <option value="">No ending</option>
          <option value={'\n'}>New line</option>
          <option value={'\r'}>Carriage return</option>
          <option value={'\r\n'}>CR + LF</option>
        </select>
        <button type="submit" disabled={!ready || (!command && !newline)}>Send</button>
      </form>
    </section>
  );
}
