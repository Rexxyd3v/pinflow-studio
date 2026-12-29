import {useEffect,useLayoutEffect,useRef,useState,type ReactNode,type PointerEvent} from 'react';
import {FileSpreadsheet,FileText,Folder,BatteryFull,Bluetooth,ChevronLeft,ChevronRight,Grid2X2,Layers,Minus,Radio,Settings2,Settings,Square,Terminal,Wifi,WifiOff,Check,X,Copy} from 'lucide-react';
import type {RadioNetwork} from './radio/radio';
import './virtual-desktop.css';

const apps={
  Files:{title:'Files',icon:Folder,color:'#be7710'},
  Notepad:{title:'Notepad',icon:FileText,color:'#346892'},
  Sheets:{title:'Sheets',icon:FileSpreadsheet,color:'#117552'},
  Browser:{title:'Chrome'},
  Settings:{title:'Settings',icon:Settings,color:'#576d82'},
  Bluetooth:{title:'BT Serial',icon:Bluetooth,color:'#2968de'},
  BLE:{title:'BLE Terminal',icon:Terminal,color:'#172d3a'},
  'Wi-Fi':{title:'Wi-Fi',icon:Wifi,color:'#007c69'},
  Devices:{title:'Bluetooth',icon:Radio,color:'#634bdd'},
};
export type DesktopApp=keyof typeof apps;
export type Screen=DesktopApp|'Desktop'|'Start';
type Open=(app:Screen)=>void;
const pinned:DesktopApp[]=['Browser','Files','Settings','Bluetooth','BLE','Wi-Fi','Notepad','Sheets'];
const phoneApps:DesktopApp[]=['Files','Notepad','Sheets','Settings'];
const phoneDock:DesktopApp[]=['Browser','Wi-Fi','Bluetooth','BLE'];
const title=(app:DesktopApp)=>app==='Browser'?'Chrome-style browser · WebView2':apps[app].title;

function Icon({app}:{app:DesktopApp}){
  if(app==='Browser')return <i className="desk-chrome" aria-hidden="true"/>;
  const {color,icon:Symbol}=apps[app];
  return <i className="app-glyph" style={{backgroundColor:color}}><Symbol strokeWidth={2}/></i>;
}

export function useDesktop(){
  const [tab,setTab]=useState<Screen>('Desktop');
  const [running,setRunning]=useState<DesktopApp[]>([]);
  const previous=useRef<Screen>('Desktop');
  function openApp(next:Screen){
    if(next==='Start'){
      if(tab==='Start'){setTab(previous.current);return;}
      previous.current=tab;
    }else if(next!=='Desktop')setRunning(old=>[next,...old.filter(a=>a!==next)]);
    setTab(next);
  }
  function closeApp(){
    setRunning(old=>old.filter(a=>a!==tab));
    setTab('Desktop');
  }
  return {tab,openApp,running,closeApp};
}

type Rect={x:number;y:number;w:number;h:number};
const clamp=(v:number,min:number,max:number)=>Math.min(max,Math.max(min,v));
function fit(rect:Rect,width:number,height:number){
  const w=clamp(rect.w,310,width),h=clamp(rect.h,250,height);
  return {w,h,x:clamp(rect.x,0,width-w),y:clamp(rect.y,0,height-h)};
}

export function VirtualDesktop({state,air,theme,close,children,subtitle,phone,back}:{
  phone:boolean;back:()=>void;
  state:ReturnType<typeof useDesktop>;air:RadioNetwork;theme:number;close:()=>void;children:ReactNode;subtitle:string;
}){
  const {tab,openApp,running}=state;
  const current=tab==='Desktop'||tab==='Start'?undefined:tab;
  const area=useRef<HTMLDivElement>(null);
  const stage=useRef<HTMLDivElement>(null);
  const frame=useRef<HTMLDivElement>(null);
  const [date,tick]=useState(()=>new Date());
  const [size,resize]=useState({w:0,h:0});
  const [positions,place]=useState<Record<string,Rect>>({});
  const [maximized,setMax]=useState<Record<string,boolean>>({Browser:true});
  const drag=useRef<{x:number;y:number;rect:Rect;resize:boolean;id:number}|undefined>(undefined);
  const full=phone||!!maximized[tab];
  const w=Math.min(size.w-20,tab==='Browser'?900:526),h=Math.min(size.h-24,600);
  const rect=fit(positions[tab]??{x:(size.w-w)/2,y:(size.h-h)/2,w,h},size.w,size.h);
  const network=air.wifiNetworks.find(n=>n.connected);
  const toggle=()=>setMax(old=>({...old,[tab]:!full}));
  useEffect(()=>{
    const timer=window.setInterval(()=>tick(new Date()),10000);
    return ()=>clearInterval(timer);
  },[]);
  useLayoutEffect(()=>{
    if(!phone)return;
    // Keep the logical screen fixed even when a short workspace needs a smaller view.
    const host=stage.current!,device=frame.current!;
    function fitPhone(){
      if(!host.clientWidth||!host.clientHeight)return;
      const scale=Math.min(1,(host.clientWidth-32)/device.offsetWidth,(host.clientHeight-28)/device.offsetHeight);
      device.style.setProperty('--phone-scale',String(Math.max(.01,scale)));
    }
    fitPhone();
    const observer=new ResizeObserver(fitPhone);
    observer.observe(host);
    return ()=>observer.disconnect();
  },[phone]);
  useLayoutEffect(()=>{
    const host=area.current!;
    const measure=()=>{if(host.clientWidth&&host.clientHeight)resize({w:host.clientWidth,h:host.clientHeight})};
    const observer=new ResizeObserver(measure);
    measure();observer.observe(host);
    return ()=>observer.disconnect();
  },[]);
  function begin(e:PointerEvent,resize=false){
    if(full||e.button!==0||(e.target as HTMLElement).closest('button'))return;
    drag.current={x:e.clientX,y:e.clientY,rect,resize,id:e.pointerId};
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e:PointerEvent){
    const d=drag.current;
    if(!d||d.id!==e.pointerId||!(e.buttons&1))return;
    const dx=e.clientX-d.x,dy=e.clientY-d.y;
    const r=d.resize?{...d.rect,w:Math.min(d.rect.w+dx,size.w-d.rect.x),h:Math.min(d.rect.h+dy,size.h-d.rect.y)}
      :{...d.rect,x:d.rect.x+dx,y:d.rect.y+dy};
    place(prev=>({...prev,[tab]:fit(r,size.w,size.h)}));
  }
  const time=date.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});
  const phoneTime=date.toLocaleTimeString([],{hour:'numeric',minute:'2-digit',hourCycle:'h23'});
  const phoneIcon=(app:DesktopApp)=><button key={app} onClick={()=>openApp(app)}>
    <Icon app={app}/>{app==='Browser'?'Browser':apps[app].title}
  </button>;
  const goBack=()=>{
    if(tab==='Start')openApp('Start');
    else if(tab==='Wi-Fi'||tab==='Devices')openApp('Settings');
    else if(tab==='Browser'&&subtitle!=='New tab')back();
    else openApp('Desktop');
  };
  return <div className="device-stage" ref={stage}>
    <div className="device-frame" ref={frame}>
    {phone&&<div className="phone-keys" aria-hidden="true"><i/><i/><i/><i/></div>}
    <div className={'virtual-desktop'+(phone?' mobile':'')} data-home={phone&&!current}>
    {phone&&<div className={'wallpaper sky-'+theme}/>}
    {phone&&<div className="phone-status">
      <time>{phoneTime}</time>
      <span className="phone-notch" aria-hidden="true"><i/></span>
      {air.bluetoothEnabled&&<Bluetooth/>}
      {network?<Wifi/>:<WifiOff/>}<BatteryFull/>
    </div>}
    <div ref={area} className="desk-area">
      {!phone&&<div className={'wallpaper sky-'+theme}/>}
      {phone?tab==='Desktop'&&<>
        <div className="phone-clock">
          {date.toLocaleDateString([],{weekday:'long',month:'long',day:'numeric'})}
          <time>{phoneTime}</time>
        </div>
        <div className="phone-launcher">
          <div>{phoneApps.map(phoneIcon)}</div>
          <div className="home-dock">{phoneDock.map(phoneIcon)}</div>
        </div>
      </>:<div className="desk-shortcuts" inert={tab==='Start'||full}>
        {pinned.map(app=><button key={app} title={title(app)} onClick={()=>openApp(app)}>
          <Icon app={app}/>{apps[app].title}</button>)}
      </div>}
      {tab==='Start'&&<div className="start-cover" onClick={()=>openApp('Start')}>
        <section className="desk-start" onClick={e=>e.stopPropagation()}>
          <strong>{phone?'Recent apps':'All apps'}</strong>
          {phone&&!running.length&&<p>No recent apps</p>}
          {(phone?running:[...pinned,'Devices' as const]).map(app=><Row key={app} app={app} open={openApp}/>)}
        </section>
      </div>}
      <section key="app-window" hidden={!current} className={'desk-window'+(full?' full':'')} aria-label={current&&apps[current].title}
        style={full?undefined:{left:rect.x,top:rect.y,width:rect.w,height:rect.h}}
        onPointerMove={move} onLostPointerCapture={()=>{drag.current=undefined}}>
        <div hidden={phone} className="desk-caption" onPointerDown={e=>begin(e)}
          onDoubleClick={e=>{if(!(e.target as HTMLElement).closest('button'))toggle()}}>
          {current&&<><Icon app={current}/><span title={title(current)}>{apps[current].title}{current==='Browser'&&subtitle?' · '+subtitle:''}</span></>}
          {(tab==='Devices'||tab==='Wi-Fi')&&<button title="Settings" onClick={()=>openApp('Settings')}><Settings/></button>}
          <button title="Minimize window" onClick={()=>openApp('Desktop')}><Minus/></button>
          <button title={full?'Restore window':'Maximize window'} onClick={toggle}>{full?<Copy/>:<Square/>}</button>
          <button title="Close window" onClick={close}><X/></button>
        </div>
        {phone&&current&&current!=='Browser'&&<header className="phone-app-title">
          <Icon app={current}/>{apps[current].title}
          <button title="Close app" onClick={close}><X/></button>
        </header>}
        {children}
        {!full&&<div className="window-grip" title="Resize window" onPointerDown={e=>begin(e,true)}/>}
      </section>
    </div>
    {phone?<nav className="phone-nav" aria-label="Phone navigation">
      <button title="Back" aria-label="Go back" onClick={goBack}><ChevronLeft/></button>
      <button title="Home" aria-label="Home" onClick={()=>openApp('Desktop')}><span/></button>
      <button title="Recent apps" onClick={()=>openApp('Start')}><Layers/></button>
    </nav>:<nav className="desk-taskbar" aria-label="Taskbar">
      <button title="Start" aria-pressed={tab==='Start'} onClick={()=>openApp('Start')}><Grid2X2/></button>
      {pinned.slice(0,4).map(app=><button key={app} title={title(app)} aria-label={'Switch to '+apps[app].title}
        className={running.includes(app)?'started':''} aria-pressed={tab===app}
        onClick={()=>openApp(tab===app?'Desktop':app)}><Icon app={app}/></button>)}
      <div className="desk-tray">
        <button aria-label="Wi-Fi networks" title={network?.name||'Wi-Fi networks'} onClick={()=>openApp(tab==='Wi-Fi'?'Desktop':'Wi-Fi')}>
          {network?<Wifi/>:<WifiOff/>}
        </button>
        <button aria-label="Bluetooth devices" title="Bluetooth devices" onClick={()=>openApp(tab==='Devices'?'Desktop':'Devices')}><Bluetooth/></button>
        <time>{time}<br/>{date.toLocaleDateString()}</time>
        <button title="Show desktop" className="show-desktop" onClick={()=>openApp('Desktop')}/>
      </div>
    </nav>}
    </div>
    </div>
  </div>;
}

function Row({app,detail,open}:{app:DesktopApp;detail?:string;open:Open}){
  return <button className="desk-item" onClick={()=>open(app)}>
    <Icon app={app}/><b>{apps[app].title}</b><span>{detail}</span><ChevronRight/>
  </button>;
}
export function DesktopSettings({air,open,theme,setTheme,changed}:{
  air:RadioNetwork;open:Open;theme:number;setTheme:(n:number)=>void;changed:()=>void
}){
  const name=air.wifiNetworks.find(n=>n.connected)?.name;
  const count=[...air.devices.values()].filter(d=>d.connected||d.peer==='@phone').length;
  return <div className="desk-settings">
    <h3>Connections</h3>
    <div className="desk-list">
      <div className="setting-row">
        <Row app="Wi-Fi" detail={name||(air.wifiEnabled?'On':'Off')} open={open}/>
        <button className="desk-toggle" role="switch" aria-label="Wi-Fi" aria-checked={air.wifiEnabled}
          onClick={()=>{air.setWifiEnabled(!air.wifiEnabled);changed()}}/>
      </div>
      <div className="setting-row">
        <Row app="Devices" detail={air.bluetoothEnabled?(count?count+' connected':'On'):'Off'} open={open}/>
        <button className="desk-toggle" role="switch" aria-label="Bluetooth" aria-checked={air.bluetoothEnabled}
          onClick={()=>{air.setBluetoothEnabled(!air.bluetoothEnabled);changed()}}/>
      </div>
    </div>
    <h3>Wallpaper</h3>
    <div className="wall-options">
      {['Lagoon','Dusk','Alpine'].map((name,n)=><button key={name} aria-label={name} title={name} aria-pressed={theme===n}
        onClick={()=>setTheme(n)}><span className={'wallpaper sky-'+n}>{theme===n&&<Check/>}</span>{name}</button>)}
    </div>
    <p className="desk-hint"><Settings2/>Phone and Desktop share Wi-Fi and Bluetooth.</p>
  </div>;
}

export function DesktopDevices({air,open,changed}:{air:RadioNetwork;open:Open;changed:()=>void}){
  const devices=[...air.devices.values()];
  const items=devices.flatMap(d=>[
    ...(d.classic&&!d.master?[{name:d.classic,app:'Bluetooth' as const,connected:d.peer==='@phone',board:d.label,key:d.key}]:[]),
    ...(d.ble&&(d.advertising||d.connected)?[{name:d.ble,app:'BLE' as const,connected:d.connected,board:d.label,key:d.key}]:[])
  ]);
  return <div className="desk-settings">
    {!air.bluetoothEnabled?<button className="enable-radio" onClick={()=>{air.setBluetoothEnabled(true);changed()}}>Turn on Bluetooth</button>:<>
      <h3>Nearby devices</h3>
      {items.length?<div className="desk-list">{items.map(item=><button key={item.key+item.app} className="desk-item"
        onClick={()=>open(item.app)}><Icon app={item.app}/><b>{item.name}<small>{item.board} · {apps[item.app].title}</small></b>
        <span>{item.connected?'Connected':'Open'}</span><ChevronRight/></button>)}</div>:<p>Waiting for a simulated board to advertise.</p>}
    </>}
  </div>;
}
