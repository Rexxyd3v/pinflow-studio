import {useEffect,useMemo,useRef,useState,type PointerEvent} from 'react';
import {Eraser,PenTool,Undo2,Redo2,X} from 'lucide-react';
import * as T from 'three';
import {kindOf,type Layout} from './bench.ts';
import {padAt,padName,padId,padPath,perfKind,perfSpecs,pitch,solderStroke,type Joint} from './perfboard.ts';
import {createPerf,disposePerf,syncSolder} from './scene/perfModel.ts';
import {solderGuide} from './solderGuide.ts';
import {partName,thumbnail} from './componentCatalog.ts';
import './solder.css';

type Draft=Record<string,Joint[]>;
type Props={
  layout:Layout;boards:string[];start:string;close:()=>void;
  apply:(next:Layout)=>boolean;
  saveProject?:(as:boolean,circuit:Layout)=>Promise<string>;
};

function sameJoints(a:Joint[],b:Joint[]){
  if(a===b)return true;
  if(a.length!==b.length)return false;
  const pairs=new Set(a.map(([x,y])=>x+','+y));
  return b.every(([x,y])=>pairs.has(x+','+y));
}

function UnderSide({board,joints}:{board:string,joints:Joint[]}){
  const canvas=useRef<HTMLCanvasElement>(null);
  const draw=useRef<(j:Joint[])=>void>(()=>{});
  const kind=perfKind(board)!;
  useEffect(()=>{
    const {width:w,depth:d}=perfSpecs[kind];
    const renderer=new T.WebGLRenderer({canvas:canvas.current!,alpha:true,antialias:true});
    renderer.setSize(w*20,d*20,false);
    const scene=new T.Scene(),model=createPerf(kind);
    const eye=new T.OrthographicCamera(-w/2,w/2,d/2,-d/2,.1,200);
    // Flip over the horizontal edge. Columns keep their order and row A is at the bottom.
    eye.position.set(0,-100,0);eye.up.set(0,0,1);eye.lookAt(0,0,0);
    const key=new T.DirectionalLight(0xfff8ed,2.3),rim=new T.DirectionalLight(0xbde0ff,1.2);
    key.position.set(-4,-8,4);rim.position.set(8,-3,-6);
    scene.add(model,new T.AmbientLight(0xffffff,1.36),key,rim);
    draw.current=next=>{syncSolder(model,kind,next);renderer.render(scene,eye)};
    return ()=>{disposePerf(model);renderer.dispose()};
  },[kind]);
  useEffect(()=>draw.current(joints),[board,joints]);
  return <canvas ref={canvas} aria-label="Perfboard solder side"/>;
}

export function SolderEditor({layout,boards,start,close,apply,saveProject}:Props){
  const dialog=useRef<HTMLDialogElement>(null);
  const discard=useRef<HTMLDialogElement>(null);
  const [message,notify]=useState('');
  const [saving,setSaving]=useState(false);
  const [board,setBoard]=useState(start);
  const [erase,setErase]=useState(false);
  // Keep the opening state so Undo also works across a project save.
  const [steps,setSteps]=useState<{board:string;draft:Draft}[]>(()=>[{
    board:start,draft:Object.fromEntries(boards.map(key=>[key,layout.parts[key].solder??empty]))
  }]);
  const [index,setIndex]=useState(0);
  const [hover,setHover]=useState(-1);
  const [stroke,setStroke]=useState<number[]>([]);
  const kind=perfKind(board)!,spec=perfSpecs[kind];
  const {width:w,depth:d,rows,columns}=spec;
  const {draft}=steps[index];
  const joints=draft[board];
  const changes=useMemo(()=>Object.entries(draft).filter(([key,next])=>
    !sameJoints(next,layout.parts[key].solder??empty)),[draft,layout.parts]);
  function requestClose(){
    if(changes.length)discard.current?.showModal();
    else close();
  }
  function commit(){
    if(!changes.length)return layout;
    const parts={...layout.parts};
    for(const [key,solder] of changes)parts[key]={...parts[key],solder};
    const next={...layout,parts};
    if(apply(next))return next;
    notify('Could not apply solder. Check the wire connections.');
  }
  async function save(as:boolean){
    if(saving||discard.current?.open)return;
    if(!saveProject){notify('Project busy. Try saving again shortly.');return;}
    const next=commit();
    if(!next)return;
    setSaving(true);
    // The parent state update is batched. Export this exact circuit now.
    try{notify(await saveProject(as,next))}
    finally{setSaving(false)}
  }
  const {mounts,at}=useMemo(()=>solderGuide(layout,board),[layout,board]);
  const [locked,lock]=useState(-1);
  const [peek,setPeek]=useState(-1);
  const [guide,setGuide]=useState(true);
  const focus=peek>=0?peek:hover>=0?hover:locked;
  const active=at.get(focus);
  const marked=active?.mount.key??at.get(locked)?.mount.key;
  const leads=useMemo(()=>new Set(joints.flat()),[joints]);
  useEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  function push(next:Joint[]){
    if(sameJoints(next,joints))return;
    notify('');
    const history=[...steps.slice(0,index+1),{board,draft:{...draft,[board]:next}}];
    setSteps(history);setIndex(history.length-1);
  }
  function showBoard(key:string){
    setBoard(key);setHover(-1);lock(-1);setPeek(-1);setStroke([]);
  }
  function moveHistory(delta:-1|1){
    const next=index+delta;
    if(next<0||next>=steps.length)return;
    notify('');
    // Undo belongs to the stroke being removed, redo to the one being restored.
    const target=steps[Math.max(index,next)].board;
    if(target!==board)showBoard(target);
    else setStroke([]);
    setIndex(next);
  }
  function hit(e:PointerEvent){
    const r=e.currentTarget.getBoundingClientRect();
    const col=Math.round(((e.clientX-r.left)/r.width-.5)*w/pitch+(columns-1)/2);
    const row=Math.round((.5-(e.clientY-r.top)/r.height)*d/pitch+(rows-1)/2);
    return col>=0&&row>=0&&col<columns&&row<rows?row*columns+col:-1;
  }
  function extend(i:number){
    const last=stroke.at(-1);
    return last===undefined||i<0||last===i?stroke:[...stroke,...padPath(spec,last,i).slice(1)];
  }
  const xy=(i:number)=>{const p=padAt(spec,i);return {cx:w/2+p.x,cy:d/2-p.z}};
  const tip=focus>=0?[padName(spec,focus),active?.mount.name,active?.lead.terminal].filter(Boolean).join(' · '):'Row A at bottom';
  return <dialog ref={dialog} className="solder-editor" aria-label="Solder perfboard"
    onCancel={e=>{if(e.target===dialog.current){e.preventDefault();requestClose()}}}
    onKeyDown={e=>{
      if(discard.current?.open)return;
      const key=e.key.toLowerCase();
      if((e.ctrlKey||e.metaKey)&&key==='s'){
        e.preventDefault();e.stopPropagation();
        if(!e.repeat)void save(e.shiftKey);
        return;
      }
      if((e.ctrlKey||e.metaKey)&&(key==='z'||key==='y')){
        e.preventDefault();e.stopPropagation();
        moveHistory(key==='y'||e.shiftKey?1:-1);
      }
    }}>
    <header>
      <strong>Solder side</strong>
      <select aria-label="Perfboard" value={board} onChange={e=>showBoard(e.target.value)}>
        {boards.map(k=><option key={k} value={k}>{partName(perfKind(k)!)} · {padId(k,0).split(' ')[0]}</option>)}
      </select>
      <button aria-label="Close" onClick={requestClose}><X/></button>
    </header>
    <section>
      <button aria-pressed={!erase} onClick={()=>setErase(false)}><PenTool/>Solder</button>
      <button aria-pressed={erase} onClick={()=>setErase(true)}><Eraser/>Desolder</button>
      {/* Keep focus inside the dialog when the last undo or redo is used. */}
      <button title="Undo" aria-disabled={!index} onClick={()=>moveHistory(-1)}><Undo2/></button>
      <button title="Redo" aria-disabled={index===steps.length-1} onClick={()=>moveHistory(1)}><Redo2/></button>
      <button disabled={!joints.length} onClick={()=>push([])}>Clear solder</button>
      {!!mounts.length&&<button aria-pressed={guide} onClick={()=>setGuide(!guide)}>Pin guide</button>}
      <output>{tip}</output>
    </section>
    <div className="solder-body">
    <div className="solder-stage">
      <div style={{aspectRatio:w+'/'+d,width:'min(100%, '+(w/d*56)+'vh)'}}>
        <UnderSide board={board} joints={joints}/>
        <svg viewBox={'0 0 '+w+' '+d} onPointerDown={e=>{
          const i=hit(e);
          if(i<0||e.button!==0||!e.isPrimary)return;
          e.currentTarget.setPointerCapture(e.pointerId);setStroke([i]);setHover(i);
        }} onPointerMove={e=>{
          if(!e.isPrimary)return;
          const i=hit(e);setHover(i);
          if(e.currentTarget.hasPointerCapture(e.pointerId))setStroke(extend(i));
        }} onPointerUp={e=>{
          if(!stroke.length||!e.currentTarget.hasPointerCapture(e.pointerId))return;
          push(solderStroke(spec,joints,extend(hit(e)),erase));setStroke([]);
        }} onLostPointerCapture={()=>setStroke([])} onPointerLeave={()=>setHover(-1)}>
          {guide&&mounts.map(m=>{
            const points=m.leads.map(l=>xy(l.index));
            const x=points.map(p=>p.cx),y=points.map(p=>p.cy);
            const x0=Math.min(...x),y0=Math.min(...y);
            const selected=marked===m.key;
            return <g key={m.key} opacity={marked&&!selected?.55:1}>
              {points.length>1&&<rect x={x0-1.26} y={y0-1.26} rx=".75"
                width={Math.max(...x)-x0+2.52} height={Math.max(...y)-y0+2.52}
                stroke={m.color} strokeWidth={selected?.18:.11} strokeDasharray={selected?'none':'.5 .3'}
                fill={m.color} fillOpacity={selected?.14:.03}/>}
              {m.leads.map(({index})=><circle key={index} {...xy(index)} r="1.03" stroke={m.color}
                strokeWidth={selected?.28:.2} fill="none"/>)}
            </g>
          })}
          {Array.from(at.keys(),i=><circle key={i} {...xy(i)} r={leads.has(i)?.25:.39} stroke="#343539" strokeWidth=".09" fill="#dadbdf"/>)}
          <polyline points={stroke.map(i=>{const {cx,cy}=xy(i);return cx+','+cy}).join(' ')}
            fill="none" stroke={erase?'#ff625a':'#c5f8ff'} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round"/>
          {guide&&locked>=0&&locked!==focus&&<circle {...xy(locked)} r="1.13" strokeWidth=".26" stroke="white" fill="none"/>}
          {focus>=0&&<circle {...xy(focus)} r="1.18" strokeWidth=".24" stroke={erase?'#ff625a':'white'} fill="none"/>}
          {guide&&active&&(()=>{
            const {cx,cy}=xy(focus);
            const text=active.mount.name+' · '+active.lead.terminal+' · '+active.lead.pad;
            const width=text.length*.92+1.6;
            return <g transform={'translate('+Math.min(w-width/2,Math.max(width/2,cx))+' '+(cy<5?cy+3.5:cy-3.5)+')'}>
              <rect x={-width/2} y="-1.4" width={width} height="2.8" rx=".48" fill="#101817" stroke={active.mount.color} strokeWidth=".11"/>
              <text textAnchor="middle" y=".49" fontFamily="monospace" fontSize="1.42" fill="white">{text}</text>
            </g>
          })()}
        </svg>
      </div>
    </div>
    {guide&&mounts.length>0&&<div className="solder-pins">
      <strong>Mounted parts</strong>
      {mounts.map(m=>{
        const item=m.key.startsWith('wire-')?'wire':kindOf(m.key);
        return <div key={m.key} className="pin-group" data-active={marked===m.key}>
          <div><img src={thumbnail(item)} alt=""/><b>{m.name}</b>{m.name!==partName(item)&&partName(item)}</div>
          <div className="pin-list">{m.leads.map(l=><button key={l.index} aria-pressed={locked===l.index}
            onPointerEnter={()=>setPeek(l.index)} onPointerLeave={()=>setPeek(-1)}
            onClick={()=>lock(locked===l.index?-1:l.index)}>
            <i style={{background:m.color}}/>{l.terminal}<b>{l.pad}</b></button>)}</div>
        </div>
      })}
    </div>}
    </div>
    <footer>
      <span role="status">{saving?'Saving project…':message||(
        erase?'Click a pad to remove its joints or drag along a bridge.':'Drag to bridge pads or click to tin a pad. Row A is at the bottom.'
      )}</span>
      <button onClick={requestClose}>Cancel</button>
      <button disabled={saving||!saveProject} aria-keyshortcuts="Control+s" title="Apply solder and save the project (Ctrl+S)" onClick={()=>void save(false)}>Save project</button>
      <button className="solder-save" title="Apply solder to the circuit and close" onClick={()=>{if(commit())close()}}>Apply</button>
    </footer>
    <dialog className="solder-discard" ref={discard} aria-labelledby="discard-title"
      onKeyDown={e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s')e.preventDefault()}}>
      <h2 id="discard-title">Discard solder changes?</h2>
      <p>Changes to {changes.length===1?'this perfboard':changes.length+' perfboards'} haven’t been applied to the circuit.</p>
      <div>
        <button onClick={()=>discard.current?.close()}>Keep editing</button>
        <button onClick={close}>Discard changes</button>
      </div>
    </dialog>
  </dialog>;
}
const empty:Joint[]=[];
