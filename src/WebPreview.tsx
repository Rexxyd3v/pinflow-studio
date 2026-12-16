import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {invoke} from '@tauri-apps/api/core';
import {listen} from '@tauri-apps/api/event';
import {ArrowLeft,ArrowRight,Globe,Maximize2,Minimize2,Minus,RotateCw,X} from 'lucide-react';
import {desktop} from './desktop';
import {browserAddress} from './webProject';
import './web.css';
import type {BoardId} from './boards';
import {VirtualUsb} from './VirtualUsb';
import type {Simulation} from './useSimulation';

// Serialize native creation, resizing and disposal even during rapid tab changes.
let pending=Promise.resolve();
function command(action:string, bounds?:number[], address?:string) {
  const result=pending.then(()=>invoke<void>('browser_action',{action,bounds,address}));
  pending=result.catch(()=>{});
  return result;
}

export function WebPreview({hidden,minimize,close,board,sim,example}:{hidden:boolean;minimize:()=>void;close:()=>void;board:string;sim:Simulation;example:(board:BoardId)=>void}) {
  const [draft,setDraft]=useState('');
  const [url,setUrl]=useState('');
  const [error,report]=useState('');
  const [expanded,expand]=useState(false);
  const [width,setWidth]=useState<number>();
  const [space,setSpace]=useState(window.innerWidth);
  const maximum=Math.max(330,space-330);
  const clamp=(n:number)=>Math.min(maximum,Math.max(330,Math.round(n)));
  const size=clamp(width??Math.max(350,space*.4));
  const drag=useRef({x:0,width:0,pointer:-1});
  const pane=useRef<HTMLElement>(null);
  useLayoutEffect(()=>{
    const layout=pane.current!.parentElement!;
    const measure=()=>{if(layout.clientWidth)setSpace(layout.clientWidth)};
    measure();
    const observer=new ResizeObserver(measure);
    observer.observe(layout);
    return ()=>observer.disconnect();
  },[]);
  const host=useRef<HTMLDivElement>(null);
  const input=useRef<HTMLInputElement>(null);
  const [history,indexHistory]=useState<string[]>([]);
  const [index,select]=useState(-1);
  const [revision,reload]=useState(0);
  function bounds(){
    const r=host.current!.getBoundingClientRect();
    return [r.left,r.top,r.width,r.height].map(n=>Math.max(0,Math.round(n*devicePixelRatio)));
  }
  useEffect(()=>{
    if(!desktop)return;
    const stop=listen<string>('browser-location',({payload})=>{
      setUrl(payload);
      if(document.activeElement!==input.current)setDraft(payload);
    });
    return ()=>{void stop.then(off=>off());void command('close')};
  },[]);
  useLayoutEffect(()=>{
    if(!desktop||!url)return;
    if(hidden){void command('hide');return;}
    let last='',frame=0;
    function sync(){
      const rect=bounds();
      if(rect.join()!==last){
        last=rect.join();
        void command('bounds',rect);
      }
      frame=requestAnimationFrame(sync);
    }
    sync();
    void command('show');
    return ()=>cancelAnimationFrame(frame);
  },[url,hidden]);
  function go() {
    try{
      const address=browserAddress(draft);
      report(''); setDraft(address); setUrl(address); input.current?.blur();
      if(desktop) void command('go',bounds(),address).catch(e=>report(String(e)));
      else {
        indexHistory([...history.slice(0,index+1),address]);select(index+1);
        reload(v=>v+1);
      }
    }catch(e){report(String(e))}
  }
  function navigate(action:'back'|'forward'|'reload'){
    report('');
    if(desktop)void command(action).catch(e=>report(String(e)));
    else {
      const next=index+(action==='back'?-1:action==='forward'?1:0);
      select(next);setUrl(history[next]);setDraft(history[next]);reload(v=>v+1);
    }
  }
  return <section ref={pane} style={expanded?undefined:{flexBasis:size}} hidden={hidden} className={'web-pane'+(expanded?' expanded':'')} aria-label="Web Preview">
    {!expanded&&<div className="web-divider" role="separator" aria-label="Resize Web Preview"
      aria-orientation="vertical" aria-valuenow={size} aria-valuemin={330} aria-valuemax={maximum}
      title="Drag to resize · Double-click to reset" tabIndex={0}
      onDoubleClick={()=>setWidth(undefined)}
      onPointerDown={e=>{
        if(e.button!==0)return;
        drag.current={x:e.clientX,width:size,pointer:e.pointerId};
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onLostPointerCapture={()=>{drag.current.pointer=-1}}
      onPointerMove={e=>{
        if(drag.current.pointer===e.pointerId && (e.buttons&1) && e.currentTarget.hasPointerCapture(e.pointerId))
          setWidth(clamp(drag.current.width+drag.current.x-e.clientX));
      }}
      onKeyDown={e=>{
        if(!['ArrowLeft','ArrowRight','Enter','Home','End'].includes(e.key))return;
        e.preventDefault();e.stopPropagation();
        if(e.key==='Enter')setWidth(undefined);
        else if(e.key==='Home')setWidth(330);
        else if(e.key==='End')setWidth(maximum);
        else setWidth(clamp(size+(e.key==='ArrowLeft'?24:-24)));
      }}/>}
    <form onSubmit={e=>{e.preventDefault();go()}}>
      <button type="button" title="Back" disabled={!url||(!desktop&&index<=0)} onClick={()=>navigate('back')}><ArrowLeft/></button>
      <button type="button" title="Forward" disabled={!url||(!desktop&&index>=history.length-1)} onClick={()=>navigate('forward')}><ArrowRight/></button>
      <button type="button" title="Reload" disabled={!url} onClick={()=>navigate('reload')}><RotateCw/></button>
      <label><Globe/><input ref={input} aria-label="Web address" autoFocus autoComplete="off" spellCheck={false}
        placeholder="Search or enter URL" value={draft} onFocus={e=>e.target.select()}
        onKeyDown={e=>{if(e.key==='Escape'){setDraft(url);report('');e.currentTarget.blur()}}}
        onChange={e=>{setDraft(e.target.value);report('')}}/>
        <button title="Go" disabled={!draft.trim()}><ArrowRight/></button></label>
      <button type="button" title="Minimize Web Preview" aria-label="Minimize Web Preview" onClick={minimize}><Minus/></button>
      <button type="button" title={expanded?'Restore':'Expand'} onClick={()=>expand(!expanded)}>{expanded?<Minimize2/>:<Maximize2/>}</button>
      <button type="button" title="Close Web Preview" onClick={close}><X/></button>
    </form>
    {desktop&&url&&<VirtualUsb url={url} sim={sim} board={board}/>}
    {error&&<small role="alert">{error}</small>}
    {!desktop&&url&&<small>Some sites block embedded pages. <a href={url} target="_blank" rel="noopener noreferrer">Open in a new tab</a></small>}
    <div ref={host} className="web-content">
      {!url?<div><Globe/><strong>Web Preview</strong><span>Search the web or enter a website or localhost URL.</span>{desktop&&<><strong>Robot arm example</strong><div className="usb-bar"><button onClick={()=>example('uno')}>Uno</button><button onClick={()=>example('nano')}>Nano</button>
        <button onClick={()=>example('esp32')}>ESP32 DevKit</button>
        <button onClick={()=>example('nodemcu')}>ESP-32S</button>
        <button onClick={()=>example('esp8266')}>ESP8266</button></div></>}</div>
        :!desktop&&<iframe title="Website" key={revision} src={url} sandbox="allow-scripts allow-forms" referrerPolicy="no-referrer"/>}
    </div>
  </section>
}
