import {CardFiles} from '../storage/CardFiles';
import type {Layout} from '../circuit/bench';
import {VirtualDesktop,DesktopSettings,DesktopDevices,useDesktop} from './VirtualDesktop';
import {wifiPage,type WifiPage} from './radio/wifiPage';
import {WifiView,type WifiNavigation} from './radio/WifiView';
import type {RadioNetwork} from './radio/radio';
import {NetworkRow,chooseHtml,WifiPanel,BluetoothPanel} from './radio/RadioPanel';
import {useEffect,useMemo,useLayoutEffect,useRef,useState} from 'react';
import {invoke} from '@tauri-apps/api/core';
import {listen} from '@tauri-apps/api/event';
import {Monitor,Smartphone,Wifi,ArrowLeft,ArrowRight,Globe,Maximize2,Minimize2,Minus,RotateCw,X} from 'lucide-react';
import {desktop} from '../app/desktop';
import {browserAddress} from './webProject';
import {viewFrame,type ViewFrame} from './viewFrame';
import './web.css';
import {RoverController} from './RoverController';
import {VirtualUsb} from './VirtualUsb';
import type {Simulation} from '../simulation/useSimulation';

// Serialize native creation, resizing and disposal even during rapid tab changes.
let pending=Promise.resolve();
function command(action:string, frame?:ViewFrame, address?:string) {
  const result=pending.then(()=>invoke<void>('browser_action',{action,...frame,address}));
  pending=result.catch(()=>{});
  return result;
}

type Visit={url:string;page?:WifiPage};

function VirtualSite({air,visit,location,navigation}:{
  air:RadioNetwork;visit:Visit;location:(url:string)=>void;navigation:{current:WifiNavigation|null}
}){
  const {hostname,port}=new URL(visit.url);
  const network=air.wifiNetworkFor(hostname);
  const [,refresh]=useState(0);
  const device=[...air.devices.values()].find(d=>d.addresses.includes(hostname));
  const serving=device?.ports.has(Number(port||80));
  const connected=network?.connected;
  const page=useMemo(()=>{
    if(!connected||!serving||!device)return;
    return visit.page??wifiPage(air,visit.url);
  },[visit,air,connected,serving,device]);
  if(page)return <WifiView page={page} navigation={navigation} location={location}/>;
  return <div className="radio-panel browser-join">
    {!air.wifiEnabled?<button className="enable-radio" onClick={()=>{air.setWifiEnabled(true);refresh(n=>n+1)}}>Turn on Wi-Fi</button>:!network?<p>Virtual board offline. Start its simulation to reconnect.</p>:
      connected?<p>Waiting for the web server on port {port||80}…</p>:<>
        <strong>Connect to Wi-Fi</strong>
        <p>Join the virtual network to open {hostname}.</p>
        <NetworkRow key={network.name} air={air} network={network} changed={()=>refresh(n=>n+1)}/>
      </>}
  </div>;
}

export function WebPreview({usbRover,layout,hidden,minimize,close,board,sim}:{usbRover?:string;layout:Layout;hidden:boolean;minimize:()=>void;close:()=>void;board:string;sim:Simulation}) {
  const workspace=useDesktop();
  const {tab,openApp}=workspace;
  const [phone,setPhone]=useState(false);
  const [theme,setTheme]=useState(0);
  const [,refresh]=useState(0);
  const changed=()=>refresh(n=>n+1);
  const [local,setLocal]=useState<Visit>();
  const [localAddress,setLocalAddress]=useState('');
  const virtual=useRef(false);
  virtual.current=!!local;
  const browsing=tab==='Browser';
  const [draft,setDraft]=useState('');
  const [url,setUrl]=useState('');
  const [error,report]=useState('');
  const [expanded,expand]=useState(false);
  const [width,setWidth]=useState<number>();
  const [space,setSpace]=useState(window.innerWidth);
  const maximum=Math.max(330,space-330);
  const clamp=(n:number)=>Math.min(maximum,Math.max(330,Math.round(n)));
  const size=clamp(width??Math.max(440,space*.44));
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
  useEffect(()=>{
    if(!desktop)return;
    const stop=listen<string>('browser-location',({payload})=>{
      setUrl(payload);
      if(!virtual.current&&document.activeElement!==input.current)setDraft(payload);
    });
    return ()=>{void stop.then(off=>off());void command('close')};
  },[]);
  useLayoutEffect(()=>{
    if(!desktop||!url)return;
    if(hidden||!browsing||local){void command('hide');return;}
    let last='',frame=0;
    function sync(){
      const rect=viewFrame(host.current!);
      const key=rect.bounds.join()+':'+rect.zoom;
      if(key!==last){
        last=key;
        void command('bounds',rect);
      }
      frame=requestAnimationFrame(sync);
    }
    sync();
    void command('show');
    return ()=>cancelAnimationFrame(frame);
  },[url,hidden,browsing,local]);
  const [,refreshNetwork]=useState(0);
  useEffect(()=>sim.air.onRouterChange(()=>refreshNetwork(n=>n+1)),[sim.air]);
  const navigation=useRef<WifiNavigation|null>(null);
  const knownHosts=useRef(new Set<string>());
  for(const d of sim.air.devices.values())for(const address of d.addresses)knownHosts.current.add(address);
  const address=local?localAddress:url;
  const network=local?sim.air.wifiNetworkFor(new URL(local.url).hostname):undefined;
  function updateLocal(next:string){
    setLocalAddress(next);
    if(document.activeElement!==input.current)setDraft(next);
  }
  function openVirtual(next:string,page?:WifiPage){
    const target=new URL(next);
    if(target.protocol!=='http:'){report('Virtual servers use HTTP.');return;}
    openApp('Browser');
    report('');input.current?.blur();
    updateLocal(next);
    if(local&&!page&&navigation.current&&target.origin===new URL(local.url).origin){
      navigation.current('navigate',target.pathname+target.search+target.hash);
    }else setLocal({url:next,page});
  }
  function closeWindow(){
    if(tab==='Browser'){
      if(desktop)void command('close');
      setUrl('');setDraft('');setLocal(undefined);setLocalAddress('');
      report('');select(-1);indexHistory([]);
    }
    workspace.closeApp();
  }
  function go() {
    try{
      const address=browserAddress(draft);
      if(desktop&&knownHosts.current.has(new URL(address).hostname)){
        openVirtual(address);return;
      }
      report('');setLocal(undefined);setDraft(address);setUrl(address);input.current?.blur();
      if(desktop) requestAnimationFrame(()=>{
        if(host.current)void command('go',viewFrame(host.current),address).catch(e=>report(String(e)));
      });
      else {
        indexHistory([...history.slice(0,index+1),address]);select(index+1);
        reload(v=>v+1);
      }
    }catch(e){report(String(e))}
  }
  function navigate(action:'back'|'forward'|'reload'){
    report('');
    if(local){
      if(action==='back'&&(!navigation.current||localAddress===local.url)){
        setLocal(undefined);setDraft(url);return;
      }
      if(action==='reload'&&(!navigation.current||local.page&&!local.page.active())){
        setLocal({url:localAddress});return;
      }
      navigation.current?.(action);return;
    }
    if(desktop)void command(action).catch(e=>report(String(e)));
    else {
      const next=index+(action==='back'?-1:action==='forward'?1:0);
      select(next);setUrl(history[next]);setDraft(history[next]);reload(v=>v+1);
    }
  }
  return <section ref={pane} style={phone||expanded?undefined:{flexBasis:size}} hidden={hidden}
    className={'web-pane'+(phone?' phone-mode':expanded?' expanded':'')} aria-label="Web Preview">
    {!phone&&!expanded&&<div className="web-divider" role="separator" aria-label="Resize Web Preview"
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
    <div className="preview-head">
      <strong>Web preview</strong>
      <nav className="preview-switch" aria-label="Preview device">
        <button aria-pressed={!phone} onClick={()=>setPhone(false)}><Monitor/>Desktop</button>
        <button aria-pressed={phone} onClick={()=>setPhone(true)}><Smartphone/>Phone</button>
      </nav>
      <button type="button" title="Minimize Web Preview" aria-label="Minimize Web Preview" onClick={minimize}><Minus/></button>
      {!phone&&<button type="button" title={expanded?'Restore':'Expand'} onClick={()=>expand(!expanded)}>{expanded?<Minimize2/>:<Maximize2/>}</button>}
      <button type="button" title="Close Web Preview" onClick={close}><X/></button>
    </div>
    <VirtualDesktop phone={phone} back={()=>navigate('back')} state={workspace} air={sim.air} theme={theme} close={closeWindow}
      subtitle={local?.page?.title|| (address?new URL(address).host:'New tab')}>
        {(['Files','Notepad','Sheets'] as const).map(app=>workspace.running.includes(app)&&
          <div key={app} style={{display:tab===app?'contents':'none'}}><CardFiles layout={layout} mode={app}/></div>)}
        {tab==='Settings'&&<DesktopSettings air={sim.air} open={openApp} theme={theme} setTheme={setTheme} changed={changed}/>}
        {tab==='Devices'&&<DesktopDevices air={sim.air} open={openApp} changed={changed}/>}
        {desktop&&<div hidden={tab!=='Wi-Fi'} className="radio-view"><WifiPanel air={sim.air} open={openVirtual}/></div>}
        <div hidden={tab!=='Bluetooth'} className="radio-view"><BluetoothPanel air={sim.air} ble={false}/></div>
        <div hidden={tab!=='BLE'} className="radio-view"><BluetoothPanel air={sim.air} ble/></div>
        <div style={{display:browsing?'contents':'none'}}>
          <form className="browser-toolbar" onSubmit={e=>{e.preventDefault();go()}}>
            <button type="button" title="Back" disabled={!address||(!desktop&&index<=0)} onClick={()=>navigate('back')}><ArrowLeft/></button>
            <button type="button" title="Forward" disabled={!address||(!desktop&&index>=history.length-1)} onClick={()=>navigate('forward')}><ArrowRight/></button>
            <button type="button" title="Reload" disabled={!address} onClick={()=>navigate('reload')}><RotateCw/></button>
            <label><Globe/><input ref={input} aria-label="Web address" autoFocus autoComplete="off" spellCheck={false}
              placeholder="Search or enter URL" value={draft} onFocus={e=>e.target.select()}
              onKeyDown={e=>{if(e.key==='Escape'){setDraft(address);report('');e.currentTarget.blur()}}}
              onChange={e=>{setDraft(e.target.value);report('')}}/>
              <button title="Go" disabled={!draft.trim()}><ArrowRight/></button></label>
          </form>
          {local&&network?.connected&&<div className="desk-server">
            <Wifi/><span>{network.name}</span>
            <button onClick={()=>chooseHtml(sim.air,local.url,page=>openVirtual(page.origin+page.path,page),report)}>Open HTML</button>
          </div>}
          <div style={{display:local?'none':'contents'}}>
            {desktop&&url&&<VirtualUsb url={url} sim={sim} board={board} hidden={hidden||!browsing||!!local}/>}
          </div>
          {error&&<small role="alert">{error}</small>}
          {!desktop&&url&&<small>Some sites block embedded pages. <a href={url} target="_blank" rel="noopener noreferrer">Open in a new tab</a></small>}
          {local&&<VirtualSite air={sim.air} visit={local} navigation={navigation} location={updateLocal}/>}
          <div ref={host} className="web-content" hidden={!!local}>
            {!url&&usbRover&&!hidden&&browsing&&!local?<RoverController sim={sim} board={usbRover}/>:
              !url?<div><i className="desk-chrome"/><strong>New tab</strong><span>Search or enter a website or virtual board address above.</span>
              {desktop&&[...sim.air.devices.values()].flatMap(d=>d.addresses.flatMap(ip=>[...d.ports].map(port=>{
                const target='http://'+ip+(port===80?'':':'+port)+'/';
                return <div className="usb-bar" key={target}><button onClick={()=>openVirtual(target)}>{d.label} · {ip}{port===80?'':':'+port}</button></div>;
              })))}
            </div>:!desktop&&<iframe title="Website" key={revision} src={url} sandbox="allow-scripts allow-forms" referrerPolicy="no-referrer"/>}
          </div>
        </div>
    </VirtualDesktop>
  </section>
}
