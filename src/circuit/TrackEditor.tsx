import {useEffect,useRef,useState,type PointerEvent} from 'react';
import {Check,MousePointer2,Pencil,Redo2,Route,Trash2,Undo2,X} from 'lucide-react';
import {isChassis,kindOf,worldPoint,type Layout} from './bench.ts';
import {matSizes,matPoint} from './mat.ts';
import {lineTrack,templateTrack} from '../robotics/lineTrack.ts';
import {maxTrackPoints,simplifyStroke,trackInset,trackLimit,validTrack,type TrackDesign,type TrackPoint} from '../robotics/trackDesign.ts';
import {tcrtSpec} from '../electronics/sensors.ts';
import './trackEditor.css';

type Draft=TrackDesign|undefined; // undefined selects the original PinFlow course
type Gesture={id:number;before:Draft;index:number;stroke:TrackPoint[];last:TrackDesign;changed:boolean};
const empty=():TrackDesign=>({points:[],closed:false,width:16.6});
const distance=(a:TrackPoint,b:TrackPoint)=>Math.hypot(a.x-b.x,a.z-b.z);
const coords=(points:TrackPoint[])=>points.map(p=>p.x+','+p.z).join(' ');

export function TrackEditor({layout,close,save}:{
  layout:Layout;close:()=>void;save:(visible:boolean,track?:TrackDesign)=>void;
}){
  const modal=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const dialog=modal.current!;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  const size=layout.matSize??'full';
  const cars=Object.entries(layout.parts).filter(([key,p])=>!p.hidden&&isChassis(key));
  const [car,setCar]=useState(cars.find(([key])=>Object.entries(layout.parts).some(([id,p])=>p.deck===key&&kindOf(id)==='tcrt'))?.[0]??cars[0]?.[0]);
  const [draft,setDraft]=useState<Draft>(()=>layout.physics?.trackDesign??(layout.physics?.lineTrack?undefined:empty()));
  const [past,setPast]=useState<Draft[]>([]),[future,setFuture]=useState<Draft[]>([]);
  const [selected,select]=useState(-1);
  const [drawing,setDrawing]=useState(!!draft&&!draft.closed);
  const [message,tell]=useState('');
  const gesture=useRef<Gesture|undefined>(undefined);
  const design=draft??templateTrack(size);
  const {points,closed,width}=design;
  const pad=trackInset(size);
  const [extent]=useState(()=>{
    if(matSizes[size])return matSizes[size];
    const all=[...points,...cars.map(([,p])=>p)];
    return {width:Math.max(1800,...all.map(p=>Math.ceil((Math.abs(p.x)+200)/100)*200)),
      depth:Math.max(1200,...all.map(p=>Math.ceil((Math.abs(p.z)+200)/100)*200))};
  });
  const w=extent.width,h=extent.depth;
  const unit=Math.max(w/1800,h/1200);
  const ok=!draft||validTrack(draft,size);
  const course=ok?lineTrack(size,draft):undefined;
  const path=course?.path??points;
  const scale=course?.verge??pad-2;
  const length=path.reduce((n,p,i)=>n+(!i&&!closed?0:distance(p,path.at(i-1)!)),0);
  function commit(before:Draft,next:Draft){
    setPast(old=>[...old.slice(-49),before]);setFuture([]);setDraft(next);tell('');
  }
  function change(next:Draft){commit(draft,next)}
  function replace(next:Draft){
    change(next);select(-1);setDrawing(!!next&&!next.closed);
  }
  function undo(redo=false){
    const list=redo?future:past;
    if(!list.length||gesture.current)return;
    (redo?setPast:setFuture)(old=>[...old,draft]);
    (redo?setFuture:setPast)(list.slice(0,-1));
    const next=list.at(-1);
    setDraft(next);select(-1);setDrawing(!!next&&!next.closed);tell('');
  }
  function removePoint(){
    if(selected<0||gesture.current)return;
    const rest=points.filter((_,i)=>i!==selected);
    change({...design,points:rest,closed:closed&&rest.length>=3});select(-1);
    if(rest.length<2)setDrawing(true);
  }
  function startAtCar(){
    const p=layout.parts[car];
    const eyes=Object.entries(layout.parts).filter(([k,q])=>!q.hidden&&q.deck===car&&kindOf(k)==='tcrt')
      .map(([,q])=>worldPoint(q,{x:0,z:tcrtSpec.eyeZ}));
    const eye=eyes.length?{x:eyes.reduce((s,e)=>s+e.x,0)/eyes.length,z:eyes.reduce((s,e)=>s+e.z,0)/eyes.length}:worldPoint(p,{x:-100,z:0});
    const start=[110,-135].map(x=>matPoint(size,worldPoint({...eye,turn:p.turn},{x,z:0}),pad,pad));
    if(distance(start[1],eye)<40||distance(start[0],eye)<35||
      Math.abs(distance(start[0],start[1])-distance(start[0],eye)-distance(start[1],eye))>1){
      tell('Move the car further inside the mat first.');return;
    }
    replace({...empty(),points:start,width});
  }
  function position(e:PointerEvent<SVGSVGElement>){
    const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(e.currentTarget.getScreenCTM()!.inverse());
    const clamp=(v:number,max:number)=>Math.round(Math.max(-max,Math.min(max,v)));
    return {x:clamp(p.x,Math.min(trackLimit,w/2-pad)),z:clamp(p.y,Math.min(trackLimit,h/2-pad))};
  }
  function begin(e:PointerEvent<SVGSVGElement>){
    if(e.button!==0||gesture.current)return;
    const local=new DOMPoint(e.clientX,e.clientY).matrixTransform(e.currentTarget.getScreenCTM()!.inverse());
    if(Math.abs(local.x)>w/2||Math.abs(local.y)>h/2)return;
    const p=position(e);
    const hit=(e.target as SVGElement).getAttribute('data-point');
    let i=hit===null?-1:Number(hit);
    tell('');
    if(i===0&&drawing&&!closed&&points.length>=3){replace({...design,closed:true});return}
    let next=design;
    if(i<0){
      if(points.length>=maxTrackPoints){tell('Point limit reached. Delete a point to continue.');return}
      if(!drawing||closed){
        // Insert into the nearest control segment without breaking the loop.
        let best=Infinity;
        for(let j=closed?0:1;j<points.length;j++){
          const a=points.at(j-1)!,b=points[j],dx=b.x-a.x,dz=b.z-a.z;
          const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.z-a.z)*dz)/(dx*dx+dz*dz||1)));
          const d=Math.hypot(p.x-a.x-t*dx,p.z-a.z-t*dz);
          if(d<best){best=d;i=j}
        }
        if(i<0)i=points.length;
        next={...design,points:[...points.slice(0,i),p,...points.slice(i)]};
      }else next={...design,points:[...points,p]};
      setDraft(next);
    }
    select(i<0?points.length:i);
    e.currentTarget.setPointerCapture(e.pointerId);
    gesture.current={id:e.pointerId,before:draft,index:i,stroke:[p],last:next,changed:hit===null};
  }
  function move(e:PointerEvent<SVGSVGElement>){
    const g=gesture.current;
    if(!g||g.id!==e.pointerId)return;
    const p=position(e);
    if(g.index<0){
      if(distance(g.stroke.at(-1)!,p)<Math.max(5,8*unit))return;
      g.stroke.push(p);
      const base=g.before?.points??[];
      const stroke=simplifyStroke(g.stroke,Math.max(7,16*unit));
      const joined=[...base,...stroke.slice(0,maxTrackPoints-base.length)];
      g.last={...g.last,points:joined};
      select(joined.length-1);
    }else{
      if(!g.changed&&distance(g.stroke[0],p)<4*unit)return;
      g.changed=true;
      g.last={...g.last,points:g.last.points.map((q,i)=>i===g.index?p:q)};
    }
    setDraft(g.last);
  }
  function finish(e:PointerEvent<SVGSVGElement>){
    const g=gesture.current;
    if(!g||g.id!==e.pointerId)return;
    gesture.current=undefined;
    if(e.type==='pointercancel'){setDraft(g.before);select(-1);return}
    const pts=g.last.points;
    if(g.index<0&&pts.length>3&&distance(pts[0],pts.at(-1)!)<30*unit){
      g.last={...g.last,closed:true,points:pts.slice(0,-1)};setDrawing(false);select(0);
    }
    if(g.changed)commit(g.before,g.last);
  }
  const hint=message||(!ok&&points.length>=2?'Separate the overlapping points.':
    drawing?'Click to add points or drag to draw. Click the first point to close the loop.':
    'Drag a point to reshape the track. Click to insert a point. Delete removes the selected point.');
  const carMarkers=Object.entries(layout.parts).filter(([k,p])=>!p.hidden&&kindOf(k)==='tcrt');
  return <dialog className="track-editor" aria-labelledby="track-title" ref={modal} onCancel={close} onKeyDown={e=>{
    e.stopPropagation();
    if((e.ctrlKey||e.metaKey)&&['y','z'].includes(e.key.toLowerCase())){
      e.preventDefault();undo(e.shiftKey||e.key.toLowerCase()==='y');
    }else if((e.key==='Backspace'||e.key==='Delete')&&selected>=0){e.preventDefault();removePoint()}
  }}>
    <header><Route/><h2 id="track-title">Line tracer track</h2>
      <span>{w/10} × {h/10} cm</span><button aria-label="Close track editor" onClick={close}><X/></button>
    </header>
    <div className="track-tools">
      <button onClick={()=>replace(empty())}>New</button>
      <button onClick={()=>replace(undefined)} aria-pressed={!draft}>Default track</button>
      {cars.length>1&&<select aria-label="Start car" value={car} onChange={e=>setCar(e.target.value)}>
        {cars.map(([key],i)=><option key={key} value={key}>Car {i+1}</option>)}</select>}
      {car&&<button onClick={startAtCar} title="Begin a new straight through the car sensors">Start at car</button>}
      <i/>
      <button title="Draw an open path" aria-pressed={drawing} onClick={()=>{
        if(closed)change({...design,closed:false});
        setDrawing(true);tell('');
      }}><Pencil/>Draw</button>
      <button aria-pressed={!drawing} onClick={()=>{setDrawing(false);tell('')}}><MousePointer2/>Edit</button>
      <button aria-label="Delete point" title="Delete point" disabled={selected<0} onClick={removePoint}><Trash2/></button>
      <button title="Undo" aria-label="Undo track edit" disabled={!past.length} onClick={()=>undo()}><Undo2/></button>
      <button title="Redo" aria-label="Redo track edit" disabled={!future.length} onClick={()=>undo(true)}><Redo2/></button>
    </div>
    <div className="track-preview">
      <svg role="application" aria-label="Draw line track" viewBox={[-w/2,-h/2,w,h].join(' ')}
        onPointerDown={begin} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish}>
        <defs>
          <pattern id="track-grid" width="100" height="100" patternUnits="userSpaceOnUse">
            <path d="M100 0H0V100" fill="none" stroke="#64b09d" strokeWidth={2*unit} opacity=".4"/>
            <path d="M0 50H100 M50 0V100" stroke="#64b09d" strokeWidth={unit} opacity=".14"/>
          </pattern>
        </defs>
        <rect x={-w/2} y={-h/2} width={w} height={h} fill="#0d514c"/>
        <rect x={-w/2} y={-h/2} width={w} height={h} fill="url(#track-grid)" stroke="#80b6a9" strokeWidth={unit*3}/>
        {path.length>1&&<g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d={'M'+coords(path)+(closed?'Z':'')} stroke="#f5f5ee" strokeWidth={scale*2}/>
          <path d={'M'+coords(path)+(closed?'Z':'')} stroke="#131719" strokeWidth={width}/>
          <polyline points={coords(closed?[...points,points[0]]:points)} stroke="#359d86" strokeDasharray="9 9" strokeWidth={3*unit}/>
        </g>}
        {cars.map(([key,p])=>{
          const len=kindOf(key)==='chassisFour'?250:200;
          return <g key={key} transform={`translate(${p.x} ${p.z}) rotate(${(p.turn??0)*90})`}>
            <rect x={-len/2} y="-70" width={len} height="140" rx="32" fill="#123933" fillOpacity=".62" stroke="#81f6c8" strokeWidth="5"/>
            <path d="M-58 0L-3 -32V-11H43V11H-3V32Z" fill="#86fbd1"/>
          </g>
        })}
        {carMarkers.map(([k,p])=>{
          const eye=worldPoint(p,{x:0,z:tcrtSpec.eyeZ});
          return <circle key={k} cx={eye.x} cy={eye.z} r={6} fill="#ffb72f" stroke="#422a00" strokeWidth={2}/>;
        })}
        {points.map((p,i)=><g key={i} transform={`translate(${p.x} ${p.z})`}>
          <circle r={16*unit} fill={i===selected?'#ffba49':i===0?'#69ffc3':'white'} stroke="#052f2b" strokeWidth={5*unit}/>
          <circle data-point={i} r={26*unit} fill="transparent" style={{cursor:'grab'}}/>
        </g>)}
      </svg>
    </div>
    <div className="track-options">
      <label><input type="checkbox" disabled={points.length<3} checked={closed} onChange={e=>{
        change({...design,closed:e.target.checked});setDrawing(!e.target.checked);
      }}/>Closed loop</label>
      <label>Line width <select value={width} onChange={e=>change({...design,width:Number(e.target.value)})}>
        {[10,12,16.6,20,25,30].map(n=><option key={n} value={n}>{n} mm</option>)}
      </select></label>
      <output>{points.length} points · {(length/1000).toFixed(2)} m</output>
    </div>
    <p role="status">{hint}</p>
    <footer>
      {layout.physics?.lineTrack&&<button className="track-remove" onClick={()=>save(false)}>Remove track</button>}
      <button onClick={close}>Cancel</button>
      <button className="track-save" disabled={!ok} onClick={()=>save(true,draft)}><Check/>Apply track</button>
    </footer>
  </dialog>
}
