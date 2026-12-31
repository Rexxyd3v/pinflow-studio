import {useLayoutEffect,useState,useRef,useEffect} from 'react';
import {X} from 'lucide-react';
import {versions,type VersionLabel} from './projectHistory.ts';
import type {RenderQuality} from '../circuit/scene/motionQuality.ts';

const keys=['','F2','F4','F5','F6','F7','F8','F9','F10'];
const actions={run:'Run / stop',compile:'Compile',pause:'Pause / resume',step:'Step 20 ms'};
export type KeyAction=keyof typeof actions;
export const defaults={quality:'auto' as RenderQuality,font:14,help:true,guides:true,alignment:true,
  keys:{run:'F5',compile:'F7',pause:'F6',step:'F10'}};
export type Options=typeof defaults;
export function preferences():Options{
  try{
    const p=JSON.parse(localStorage.getItem('pinflow.options')??'{}');
    const quality=localStorage.getItem('pinflow.renderQuality')??p.quality;
    const result=structuredClone(defaults);
    if(quality==='performance'||quality==='high')result.quality=quality;
    if([13,14,16,18].includes(p.font))result.font=p.font;
    for(const k of ['help','guides','alignment'] as const)if(typeof p[k]==='boolean')result[k]=p[k];
    for(const k of Object.keys(actions) as KeyAction[])if(keys.includes(p.keys?.[k]))result.keys[k]=p.keys[k];
    return result;
  }catch{return defaults;}
}
export function Preferences({mode,options,change,restore,close}:{mode:'settings'|'history';options:Options;
  change:(value:Options)=>void;restore:(id:number)=>void;close:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [history,set]=useState<VersionLabel[]>();
  const [failure,fail]=useState(false);
  useLayoutEffect(()=>{const el=dialog.current!;el.showModal();return ()=>el.close();},[]);
  useEffect(()=>{if(mode==='history')versions().then(set).catch(()=>fail(true));},[mode]);
  const update=(patch:Partial<Options>)=>change({...options,...patch});
  return <dialog ref={dialog} className="studio-dialog options-dialog" aria-labelledby="options-title" onCancel={close}>
    <section><h2 id="options-title">{mode==='settings'?'Preferences':'Version history'}<button onClick={close} aria-label="Close"><X/></button></h2>
    {mode==='history'?<>
      <p>Last 16 autosaves on this device. Restoring opens a copy. SD card contents stay unchanged.</p>
      {failure?'Version history unavailable.':!history?'Loading…':!history.length?'No versions saved yet.':
        history.map(v=><button className="saved-version" key={v.id} onClick={()=>{close();restore(v.id);}}>
          <span className="truncate">{v.name} · {v.board}</span><small>{new Date(v.saved).toLocaleString()}</small></button>)}
    </>:<>
      <h3>Workspace</h3>
      <label>Rendering quality<select value={options.quality} onChange={e=>update({quality:e.target.value as RenderQuality})}>
        <option value="auto">Automatic</option><option value="performance">Performance</option><option value="high">High quality</option></select></label>
      <label>Alignment guides<input type="checkbox" checked={options.alignment} onChange={e=>update({alignment:e.target.checked})}/></label>
      <h3>Code editor</h3>
      <label>Font size<select value={options.font} onChange={e=>update({font:Number(e.target.value)})}>
        {[13,14,16,18].map(n=><option key={n} value={n}>{n} px</option>)}</select></label>
      <label>Hover help<input type="checkbox" checked={options.help} onChange={e=>update({help:e.target.checked})}/></label>
      <label>Indent guides<input type="checkbox" checked={options.guides} onChange={e=>update({guides:e.target.checked})}/></label>
      <h3>Keyboard shortcuts</h3>
      {(Object.keys(actions) as KeyAction[]).map(k=><label key={k}>{actions[k]}
        <select value={options.keys[k]} onChange={e=>update({keys:{...options.keys,[k]:e.target.value}})}>
          {keys.map(key=><option key={key} value={key} disabled={!!key&&options.keys[k]!==key&&Object.values(options.keys).includes(key)}>{key||'None'}</option>)}
        </select></label>)}
      <button onClick={()=>change(defaults)}>Restore defaults</button>
    </>}</section>
  </dialog>;
}
