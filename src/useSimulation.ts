import {boards,isAvr} from './boards.ts';
import {espSketch,type EspDrive} from './espSketch.ts';
import {kindOf,type Layout} from './bench.ts';
import {useCallback, useEffect, useRef, useState } from 'react';
import { desktop, message } from './desktop.ts';
import type { BoardId } from './boards.ts';

import {emptyDigitalWiring,type DigitalWiring} from './digital.ts';
import type {LcdBus,LcdFrames} from './lcd.ts';

export type Sample = { baud?:number; pullups?:number; tx?:boolean;rx?:boolean;esp?:EspDrive;levels?:number[];loader?:boolean;ms: number; outputs: number; driven:number;servoPulseUs?:Record<number,number>;pwm?:Record<number,number>;tones?:Record<number,{hz:number;duty:number}>;lcd?:LcdFrames;listening?:boolean;queued?:number };
export type Simulation = ReturnType<typeof useSimulation>;

export function useSimulation(board: BoardId, code: string, layout:Layout, firmware: () => Promise<string | null | undefined>) {
  const [samples, setSamples] = useState<Sample[]>([]);
  const [serialOutput,setSerialOutput]=useState('');
  const circuit=useRef(layout);
  circuit.current=layout;
  const kind={uno:'uno',nano:'nano',esp32:'espDev',nodemcu:'nodeMcu',esp8266:'nodeWifi'}[board];
  const activeKey=Object.keys(layout.parts).find(k=>kindOf(k)===kind && !layout.parts[k].hidden);
  const espKey=isAvr(board)?undefined:activeKey;
  const avrKey=isAvr(board)?activeKey:undefined;
  const buttons=useRef<ReadonlySet<string>>(new Set());
  const espProgram=useRef<ReturnType<typeof espSketch>|undefined>(undefined);
  const espTimer=useRef<number|undefined>(undefined);
  function clearEsp() {
    window.clearInterval(espTimer.current);
    espProgram.current=undefined;
  }
  const serialSink=useRef<((bytes:Uint8Array)=>void)|null>(null);
  const [webOwnsPort,setWebOwnsPort]=useState(false);
  function sendSerial(command:string) {
    if(serialSink.current)return;
    espProgram.current?.send(command);
    if(worker.current && samples.at(-1)?.listening) worker.current.postMessage({command});
  }
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');
  const worker = useRef<Worker | null>(null);
  const bus=useRef<LcdBus>({});
  const setBus=useCallback((next:LcdBus)=>{
    if(JSON.stringify(bus.current)===JSON.stringify(next)) return;
    bus.current=next;
    worker.current?.postMessage({bus:next});
  },[]);
  const wiring=useRef(emptyDigitalWiring);
  const setWiring=useCallback((next:DigitalWiring)=>{
    if(JSON.stringify(wiring.current)===JSON.stringify(next)) return;
    wiring.current=next;
    worker.current?.postMessage({wiring:next});
  },[]);
  const request = useRef(0);
  const running = samples.length > 0;

  function stop() {
    serialSink.current=null;setWebOwnsPort(false);
    clearEsp();
    request.current++;
    worker.current?.terminate();
    worker.current = null;
    setSamples([]);
    setStarting(false);
    setError('');
  }

  // A run belongs to exactly one compiled sketch. Editing blocks invalidates it.
  useEffect(() => {
    stop();
    return () => {
      clearEsp();
      request.current++;
      worker.current?.terminate();
    };
  }, [board, code, activeKey]);

  async function start() {
    if (starting || running || !code) return;
    if(!isAvr(board)) {
      if(!espKey) return;
      setError('');setSerialOutput('');
      const began=performance.now();
      try {
        const program=espSketch(code,espKey);
        espProgram.current=program;
        const tick=()=>{
          try {
            const {text,bytes,...data}=program.tick(Math.round(performance.now()-began),circuit.current,buttons.current);
            if(bytes.length)serialSink.current?.(bytes);
            if(text) setSerialOutput(old=>(old+text).slice(-80000));
            setSamples(old=>[...old.filter(s=>s.ms>data.ms-8500),data]);
          } catch(e) {stop();setError(message(e));}
        };
        espTimer.current=window.setInterval(tick,25);
        tick();
      } catch(e) {stop();setError(message(e));}
      return;
    }
    if(!desktop) return;
    const token = ++request.current;
    setStarting(true);
    setError('');
    try {
      const hex = await firmware();
      if (token !== request.current) return;
      if (!hex) throw new Error('Check Build output before starting the simulation.');
      const cpu = new Worker(new URL('./uno.worker.ts', import.meta.url), { type: 'module' });
      worker.current = cpu;
      setSerialOutput('');
      cpu.onmessage = (event:MessageEvent<Sample & {text:string;bytes?:Uint8Array}>) => {
        if (request.current !== token) return;
        const {text,bytes,...data}=event.data;
        if(bytes?.length)serialSink.current?.(bytes);
        if(text) setSerialOutput(old=>(old+text).slice(-80000));
        setStarting(false);
        setSamples(old => {
          const cutoff = old.findIndex(point => point.ms >= data.ms - 8500);
          return [...old.slice(Math.max(0, cutoff - 1)), data];
        });
      };
      cpu.onerror = () => {
        if (request.current !== token) return;
        stop();
        setError('Could not simulate this firmware. Try the Blink example.');
      };
      cpu.postMessage({hex,bus:bus.current,wiring:wiring.current});
    } catch (failure) {
      if (token !== request.current) return;
      stop();
      setError(message(failure));
    }
  }

  const unavailable = !activeKey && board!=='uno' ? 'Place '+boards[board].name+' in Circuit first.' : !isAvr(board) ? (!code?'Fix block errors first.':'')
    : !desktop ? 'Open the Windows app to simulate.' : !code ? 'Fix the block errors first.' : '';
  return { start, stop,avrKey,activeKey,serialSink,webOwnsPort,setWebOwnsPort,
    writeBytes:(bytes:Uint8Array)=>{
      if(!serialSink.current)return;
      if(espProgram.current)espProgram.current.writeBytes(bytes);
      else worker.current?.postMessage({bytes});
    },buttons,setBus,setWiring, starting, running, error, samples, latest: samples.at(-1), unavailable,
    serialOutput,sendSerial,clearSerial:()=>setSerialOutput('') };
}

export function elapsed(ms: number) {
  const pad = (value: number) => String(Math.floor(value)).padStart(2, '0');
  return pad(ms / 60000) + ':' + pad(ms / 1000 % 60) + '.' + pad(ms / 10 % 100);
}
