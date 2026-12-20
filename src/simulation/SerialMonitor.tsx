import {tabLabel} from '../editor/sketchTabs.ts';
import {X} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { desktop, message, native } from '../app/desktop.ts';

import type { Simulation } from './useSimulation.ts';

const baudRates = [9600, 19200, 38400, 57600, 115200];
const tail = (value: string) => value.slice(-80000);

interface Props {
  close:()=>void;
  sim: Simulation;
  circuit: boolean;
  hidden: boolean;
  lock: boolean;
  port: string;
  connected: boolean;
  setConnected: (connected: boolean) => void;
}

export function SerialMonitor({ sim, circuit, hidden, lock, port, connected, setConnected, close }: Props) {
  const [baud, setBaud] = useState(9600);
  const [output, setOutput] = useState('');
  const [paused, setPaused] = useState(false);
  const [source, setSource] = useState<'auto'|'uno'|'port'>('auto');
  const virtual=source==='auto' ? (circuit || sim.running || !desktop) && !connected : source==='uno';
  const [drafts,setDrafts]=useState<Record<string,string>>({});
  const target=virtual?'uno':'port';
  const draftKey=virtual?sim.focus:target;
  const command=drafts[draftKey]??'';
  const setCommand=(text:string)=>setDrafts(old=>({...old,[draftKey]:text}));
  const [all,setAll]=useState(true);
  const split=virtual&&all&&sim.keys.length>1;
  const display=output;
  const isPaused=paused;
  const ready=connected&&!lock;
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
    setError('');
    try {
      await native.serialWrite(command + newline);
      setCommand('');
    } catch (failure) {
      setError(message(failure));
    }
  }

  return (
    <section className={"serial-monitor"+(split?" multi":"")} role="tabpanel" id="panel-serial" aria-labelledby={circuit?'circuit-serial':'tab-serial'} hidden={hidden}>
      <div className="serial-toolbar">
        {circuit&&<><strong>Serial monitor</strong><button className="quiet close-serial" aria-label="Close serial monitor" onClick={close}><X/></button></>}
        <select aria-label="Serial source" value={target} onChange={e=>setSource(e.target.value==='uno'?'uno':'port')}>
          <option value="uno">Simulated board</option>
          <option value="port" disabled={!desktop}>{port || 'Hardware port'}</option>
        </select>
        {virtual&&sim.keys.length>1&&<select aria-label="Simulated serial board" value={split?'all':sim.focus}
          onChange={e=>{setAll(e.target.value==='all');if(e.target.value!=='all')sim.selectMonitor(e.target.value);}}>
          <option value="all">All boards</option>
          {sim.keys.map(key=><option key={key} value={key}>{tabLabel(key)}</option>)}
        </select>}
        {!virtual && <><label>Baud <select value={baud} onChange={(e) => setBaud(Number(e.target.value))} disabled={connected || busy}>
          {baudRates.map((rate) => <option key={rate}>{rate}</option>)}
        </select></label>
        <button onClick={toggleConnection} disabled={!desktop || !port || lock || busy}>
          {busy ? 'Working…' : connected ? 'Disconnect' : 'Connect'}
        </button>
        </>}
        {!virtual&&<>
          <button onClick={togglePause} disabled={!connected&&!paused}>{paused?'Resume':'Pause'}</button>
          <button onClick={()=>{pending.current='';setOutput('');}} disabled={!display&&!isPaused}>Clear</button>
          <span className="muted">{connected?port+' connected':'Disconnected'}{paused&&' · Display paused'}</span>
        </>}
      </div>
      {virtual?<div className="serial-streams">
        {(sim.keys.length?sim.keys:[sim.focus]).map(key=>
          <BoardMonitor key={key+':'+sim.portFor(key).id} board={key} sim={sim} hidden={hidden} visible={split||key===sim.focus}/>)}
      </div>:<>
      {!virtual && error && <div className="inline-error" role="alert">{error}</div>}
      <pre className="console-body" ref={screen} tabIndex={0} aria-label="Serial output">{display || (ready ? 'Waiting for serial output…' : '')}</pre>
      <form className="serial-toolbar" onSubmit={send}>
        <input aria-label="Serial message" placeholder="Text to send" value={command} maxLength={1000}
          disabled={!ready} onChange={(event) => setCommand(event.target.value)} />
        <select aria-label="Line ending" value={newline} onChange={(event) => setNewline(event.target.value)}>
          <option value="">No ending</option>
          <option value={'\n'}>New line</option>
          <option value={'\r'}>Carriage return</option>
          <option value={'\r\n'}>CR + LF</option>
        </select>
        <button type="submit" disabled={!ready || (!command && !newline)}>Send</button>
      </form>
      </>}
    </section>
  );
}

function BoardMonitor({sim,board,hidden,visible}:{sim:Simulation;board:string;hidden:boolean;visible:boolean}){
  const port=sim.portFor(board);
  const [draft,setDraft]=useState('');
  const [ending,setEnding]=useState('\n');
  const [paused,freeze]=useState<string>();
  const screen=useRef<HTMLPreElement>(null);
  const output=paused??sim.outputFor(board);
  const ready=port.listening&&!port.owned&&port.queued<4096;
  const label=tabLabel(board);
  useEffect(()=>{
    if(!hidden&&visible&&screen.current)screen.current.scrollTop=screen.current.scrollHeight;
  },[output,hidden,visible]);
  return <section aria-label={label+' serial monitor'} hidden={!visible} className="serial-stream">
    <div className="serial-toolbar">
      <strong>{label}</strong>
      <span className="muted">{port.owned?'Web Preview · Read only':!port.id?'Run simulation':
        !port.listening?'Waiting for Serial.begin()':!ready?'Sending…':'Listening'}</span>
      <button onClick={()=>freeze(paused===undefined?output:undefined)}>{paused===undefined?'Pause':'Resume'}</button>
      <button disabled={!output&&paused===undefined} onClick={()=>{sim.clearSerial(board);if(paused!==undefined)freeze('');}}>Clear</button>
    </div>
    <pre ref={screen} className="console-body" tabIndex={0} aria-label="Serial output">{output||'Waiting for serial output…'}</pre>
    <form className="serial-toolbar" onSubmit={e=>{
      e.preventDefault();
      if(!ready||(!draft&&!ending))return;
      sim.sendSerial(draft+ending,board);
      setDraft('');
    }}>
      <input aria-label="Serial message" placeholder={'Send to '+label} value={draft} maxLength={1000}
        disabled={!ready} onChange={e=>setDraft(e.target.value)}/>
      <select aria-label="Line ending" value={ending} onChange={e=>setEnding(e.target.value)}>
        <option value="">No ending</option><option value={'\n'}>New line</option>
        <option value={'\r'}>Carriage return</option><option value={'\r\n'}>CR + LF</option>
      </select>
      <button type="submit" disabled={!ready||(!draft&&!ending)}>Send</button>
    </form>
  </section>;
}
