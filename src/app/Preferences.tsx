import {useLayoutEffect,useState,useRef,useEffect} from 'react';
import {X} from 'lucide-react';
import type {Project} from './projects.ts';
import {readSession} from './session.ts';
import {versionDiff} from './versionDiff.ts';
import {loadVersion,versions,type VersionLabel} from './projectHistory.ts';
import type {RenderQuality} from '../circuit/scene/motionQuality.ts';

const keys=['','F2','F4','F5','F6','F7','F8','F9','F10'];
const actions={run:'Run / stop',compile:'Compile',pause:'Pause / resume',step:'Step 20 ms',serial:'Serial monitor',debug:'Circuit debugger'};
export type KeyAction=keyof typeof actions;
export const defaults={quality:'auto' as RenderQuality,font:14,help:true,guides:true,alignment:true,
  keys:{run:'F5',compile:'F7',pause:'F6',step:'F10',serial:'',debug:''}};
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
export function Preferences({mode,options,change,restore,close,snapshot}:{snapshot:()=>Project|undefined;mode:'settings'|'history';options:Options;
  change:(value:Options)=>void;restore:(id:number)=>void;close:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [history,set]=useState<VersionLabel[]>();
  const [query,search]=useState('');
  const matches=(text:string)=>text.toLowerCase().includes(query.trim().toLowerCase());
  const [compare,choose]=useState<number>();
  const [diff,show]=useState<ReturnType<typeof versionDiff>>();
  const [compareError,report]=useState(false);
  const [failure,fail]=useState(false);
  useLayoutEffect(()=>{const el=dialog.current!;el.showModal();return ()=>el.close();},[]);
  useEffect(()=>{if(mode==='history')versions().then(set).catch(()=>fail(true));},[mode]);
  const current=useRef(snapshot);
  current.current=snapshot;
  useEffect(()=>{
    show(undefined);report(false);
    if(compare===undefined)return;
    let live=true;
    loadVersion(compare).then(record=>{
      if(!live)return;
      const workspace=current.current();
      if(!workspace)throw Error();
      show(versionDiff(readSession(record).project,workspace));
    }).catch(()=>{if(live)report(true)});
    return ()=>{live=false};
  },[compare]);
  const update=(patch:Partial<Options>)=>change({...options,...patch});
  return <dialog ref={dialog} className="studio-dialog options-dialog" aria-labelledby="options-title" onCancel={close}>
    <section><h2 id="options-title">{mode==='settings'?'Preferences':'Version history'}<button onClick={close} aria-label="Close"><X/></button></h2>
    {mode==='history'?<>
      <p>Select an autosave to compare it with this workspace. Restoring opens a copy. SD card contents stay unchanged.</p>
      {failure?'Version history unavailable.':!history?'Loading…':!history.length?'No versions saved yet.':
        history.map(v=><div className="version-row" key={v.id}>
          <button className="saved-version" aria-expanded={compare===v.id} onClick={()=>choose(compare===v.id?undefined:v.id)}>
          <span className="truncate">{v.name} · {v.board}</span><small>{new Date(v.saved).toLocaleString()}</small></button>
          <button onClick={()=>{close();restore(v.id)}}>Restore</button>
          {compare===v.id&&<div className="version-comparison" role="status">
            {compareError?'Cannot compare this version.':!diff?'Comparing…':<>
              <strong>Saved → Current</strong>
              {diff.counts.map(c=><div key={c.name}>{c.name} · {c.old} → {c.now}</div>)}
              {diff.changes.length>0&&<p>{diff.changes.join(', ')}</p>}
              {diff.wiring&&<p>Wiring changed</p>}{diff.blocks&&<p>Blocks changed</p>}
              {!diff.edits.length?'Code unchanged':diff.edits.map(e=><div key={e.path}>{e.path} · First difference at line {e.line}
                <pre><del>− {e.before||'—'}</del><ins>+ {e.after||'—'}</ins></pre></div>)}
            </>}
          </div>}
        </div>)}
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
      <label>Filter<input type="search" aria-label="Search shortcuts" placeholder="Action or key" value={query} onChange={e=>search(e.target.value)}/></label>
      {Object.entries({'Save':'Ctrl+S','Save as':'Ctrl+Shift+S','Command palette':'Ctrl+Shift+P','Search components':'Ctrl+K','Group':'Ctrl+G','Ungroup':'Ctrl+Shift+G','Duplicate':'Ctrl+D','Rotate':'R','Find in code':'Ctrl+F','Code completion':'Ctrl+Space'}).filter(([action,key])=>matches(action+' '+key)).map(([action,key])=><label key={action}>{action}<kbd>{key}</kbd></label>)}
      {(Object.keys(actions) as KeyAction[]).filter(k=>matches(actions[k]+' '+options.keys[k])).map(k=><label key={k}>{actions[k]}
        <select value={options.keys[k]} onChange={e=>update({keys:{...options.keys,[k]:e.target.value}})}>
          {keys.map(key=><option key={key} value={key} disabled={!!key&&options.keys[k]!==key&&Object.values(options.keys).includes(key)}>{key||'None'}</option>)}
        </select></label>)}
      <button onClick={()=>change(defaults)}>Restore defaults</button>
    </>}</section>
  </dialog>;
}
