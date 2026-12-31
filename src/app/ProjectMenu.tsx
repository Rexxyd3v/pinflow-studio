import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, FilePlus, FolderOpen, BookOpen, ChevronRight, Save, SaveAll, Download } from 'lucide-react';
import { desktop } from './desktop.ts';
import { recoveryBench } from '../circuit/bench.ts';

const exampleGroups = [
  ['Basics', [
    ['blink','Blink example'], ['power','5V example'], ['nano','Arduino Nano Blink'],
    ['unoWifi','UNO R4 WiFi · Heartbeat'],
    ['keypad','Uno · 4×4 keypad'],
    ['scale','Uno · HX711 scale'], ['rain','Uno · Rain garden'], ['irrigation','Water pump · Irrigation'],
    ['mega','Mega 2560 · Blink D53'], ['espDev','ESP32 DevKit Blink'], ['nodeMcu','NodeMCU Blink'],
  ]],
  ['LCD displays', [
    ['oled','Uno OLED · I²C'], ['oledSpi','Uno OLED · SPI'],
    ['lcd','Uno LCD'], ['nanoLcd','Arduino Nano LCD'], ['espLcd','ESP32 DevKit LCD'],
    ['nodeLcd','NodeMCU LCD'], ['wroomLcd','ESP32-WROOM-32U LCD'],
  ]],
  ['Robotics', [
    ['carTwo','2WD Robot Car'], ['lineCar','2WD Line Tracer'], ['usbCar','2WD USB Controller'], ['carFour','4WD Robot Car'], ['arm','4-DOF Robot Arm'],
  ]],
  ['Communication', [
    ['router','ESP32 · Wi-Fi router'],
    ['uart','Hybrid UART example'], ['i2c','Hybrid I²C example'], ['spi','Hybrid SPI example'], ['wireless','Wireless servo example'],
  ]],
  ['ESP32-CAM', [
    ['espCam','ESP32-CAM · Capture'], ['gestures','ESP32-CAM · Hand gestures'],
    ['gestureLcd','Hand gestures + I²C LCD'], ['cameraCar','ESP32-CAM 2WD'],
  ]],
] as const;
export type ExampleId = typeof exampleGroups[number][1][number][0];

function Flyout({label, children, close}: {label:string; children:ReactNode; close:()=>void}) {
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    const el = panel.current!;
    const anchor = el.previousElementSibling as HTMLButtonElement;
    const place = () => {
      const row = anchor.getBoundingClientRect();
      const edge = anchor.closest('.file-menu, .example-flyout')!.getBoundingClientRect().right - 1;
      el.style.left = Math.max(8, Math.min(edge, window.innerWidth - el.offsetWidth - 8))+'px';
      el.style.top = Math.max(8, Math.min(row.top - 7, window.innerHeight - el.offsetHeight - 8))+'px';
    };
    place();
    window.addEventListener('resize',place);
    window.addEventListener('scroll',place,true);
    return ()=>{
      window.removeEventListener('resize',place);
      window.removeEventListener('scroll',place,true);
    };
  },[label]);
  return <div className="example-flyout" role="group" aria-label={label} ref={panel} onKeyDown={e=>{
    if(e.key==='Escape'||e.key==='ArrowLeft'){
      e.preventDefault();
      e.stopPropagation();
      (e.currentTarget.previousElementSibling as HTMLButtonElement).focus();
      close();
    } else if(e.key==='ArrowDown'||e.key==='ArrowUp'){
      e.preventDefault();
      e.stopPropagation();
      const buttons=Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>(':scope > button'));
      const index=buttons.indexOf(e.target as HTMLButtonElement);
      buttons[(index+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length]?.focus();
    }
  }}>{children}</div>;
}

function Examples({choose, locked}: {choose:Props['example']; locked:boolean}) {
  const [open,setOpen]=useState(false);
  const [group,setGroup]=useState('');
  const [search,setSearch]=useState('');
  const query=search.trim().toLowerCase();
  const results=exampleGroups.flatMap(([category,entries])=>entries.map(([id,label])=>({category,id,label})))
    .filter(({category,id,label})=>query.split(/\s+/).every(word=>(category+' '+label+' '+id).toLowerCase().includes(word)));
  const pending=useRef<number | undefined>(undefined);
  const lastX=useRef(0);
  const cancelPending=()=>window.clearTimeout(pending.current);
  useEffect(()=>cancelPending,[]);
  const close=()=>{cancelPending();setOpen(false);setGroup('');setSearch('')};
  function branch(name:string,expanded:boolean,show:()=>void,hide:()=>void,icon?:ReactNode){
    return <button className="quiet" aria-expanded={expanded} disabled={locked}
      onPointerEnter={e=>{
        if(locked || e.pointerType!=='mouse')return;
        cancelPending();
        if(expanded)return;
        // Let the pointer cross adjacent rows diagonally on its way to a submenu.
        if(group && e.clientX>lastX.current) pending.current=window.setTimeout(show,200);
        else show();
      }}
      onPointerLeave={cancelPending}
      onClick={e=>{
        cancelPending();
        if(expanded && (e.detail===0 || (e.nativeEvent instanceof PointerEvent && e.nativeEvent.pointerType!=='mouse')))hide();
        else show();
      }}
      onKeyDown={e=>{
        if(e.key!=='ArrowRight')return;
        e.preventDefault();
        const button=e.currentTarget;
        show();
        requestAnimationFrame(()=>button.nextElementSibling?.querySelector('button')?.focus());
      }}>{icon}{name}<ChevronRight className="branch-arrow"/></button>;
  }
  return <div className="project-examples"
    onPointerMove={e=>{lastX.current=e.clientX}}
    onPointerEnter={cancelPending}
    onPointerLeave={e=>{
      if(e.pointerType!=='mouse' || e.currentTarget.querySelector(':focus-visible'))return;
      cancelPending();
      pending.current=window.setTimeout(close,250);
    }}
    onKeyDownCapture={cancelPending}
    onBlur={e=>{
    if(e.relatedTarget&&!e.currentTarget.contains(e.relatedTarget))close();
  }} onKeyDown={e=>{
    if(e.key==='Escape'&&open){e.stopPropagation();close()}
  }}>
    {branch('Examples',open,()=>setOpen(true),close,<BookOpen/>)}
    {open&&<Flyout label="Examples" close={close}>
      <input type="search" aria-label="Search examples" placeholder="Search examples" value={search}
        onChange={e=>{setSearch(e.target.value);setGroup('')}}
        onKeyDown={e=>{
          if(e.key==='ArrowLeft'||e.key==='ArrowRight')e.stopPropagation();
          if(e.key==='Enter'&&query&&results.length&&!locked){e.preventDefault();choose(results[0].id)}
        }}/>
      {query&&!results.length&&<small role="status">No matching examples</small>}
      {query?results.map(({id,label})=><button className="quiet" key={id} disabled={locked} onClick={()=>choose(id)}>{label}</button>):exampleGroups.map(([name,entries])=><Fragment key={name}>
        {branch(name,group===name,()=>setGroup(name),()=>setGroup(''))}
        {group===name&&<Flyout label={name} close={()=>setGroup('')}>
          {entries.map(([id,label])=><button className="quiet" key={id} disabled={locked} onClick={()=>choose(id)}>{label}</button>)}
        </Flyout>}
      </Fragment>)}
    </Flyout>}
  </div>;
}

interface Props {
  updates:()=>void;
  restorePrevious:()=>void;
  preferences:()=>void;history:()=>void;
  exportPack:()=>void; importPack:()=>void;
  recover?: () => void;
  name: string; rename: (value: string) => void; dirty: boolean; locked: boolean;
  create: () => void; open: () => void; example: (id: ExampleId) => void; save: (as: boolean) => void;
}

export function ProjectMenu({ updates, restorePrevious, preferences, history, exportPack, importPack, name, rename, dirty, locked, create, open, recover, example, save }: Props) {
  const [shown, toggle] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const outside = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node)) toggle(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && shown) {
        toggle(false);
        trigger.current?.focus();
      }
    };
    window.addEventListener('pointerdown', outside);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointerdown', outside);
      window.removeEventListener('keydown', key);
    };
  }, [shown]);
  const items = [
    { name: 'New project', icon: FilePlus, action: create },
    { name: 'Open project', icon: FolderOpen, action: open },
    { name: 'Examples', icon: BookOpen, action: null },
    { name: 'Restore previous autosave…', icon: FolderOpen, action: restorePrevious },
    { name: 'Version history…', icon: FolderOpen, action: history },
    ...(shown && recover && recoveryBench() ? [{name:'Recover last circuit only',icon:FolderOpen,action:recover}] : []),
    { name: desktop ? 'Save' : 'Export project', icon: Save, action: () => save(false) },
    ...(desktop ? [{ name: 'Save as…', icon: SaveAll, action: () => save(true) }] : []),
    { name: 'Export project with SD…', icon: SaveAll, action: exportPack },
    { name: 'Open project with SD…', icon: FolderOpen, action: importPack },
    { name: 'Preferences…', icon: BookOpen, action: preferences },
    ...(desktop?[{name:'Software updates…',icon:Download,action:updates}]:[]),
  ];
  return <div className="project" ref={menu} onBlur={e=>{if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) toggle(false);}}>
    <button className="quiet file-name" ref={trigger} aria-label="Project menu" title={name+' · Project menu'} aria-expanded={shown} onClick={()=>toggle(!shown)}>
      <span className="truncate">{name || 'Untitled'}</span>{dirty && <i className="dot dirty" title="Unsaved changes" />}<ChevronDown />
    </button>
    {shown && <div className="file-menu">
      <label>Project name<input aria-label="Project name" value={name} maxLength={120} onChange={e=>rename(e.target.value)} disabled={locked} /></label>
      {items.map(({name,icon:Icon,action})=>action===null
        ? <Examples key={name} locked={locked} choose={id=>{toggle(false);example(id)}}/>
        : <button key={name} className="quiet" disabled={locked} onClick={()=>{toggle(false);action();}}><Icon />{name}</button>)}
    </div>}
    <button className="quiet save-file" disabled={locked} title={dirty?'Unsaved changes · Save project (Ctrl+S)':'Save project (Ctrl+S)'} aria-label="Save project" aria-description={dirty?'Unsaved changes':undefined} onClick={()=>save(false)}><Save /></button>
  </div>;
}
