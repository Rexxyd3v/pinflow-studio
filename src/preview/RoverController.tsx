import {useEffect,useRef,useState} from 'react';
import controller from '../../examples/ESP32-CAM-2WD/index.html?raw';
import {baudMatches} from '../simulation/hybrid';
import type {Simulation} from '../simulation/useSimulation';

// Reuse the controller's markup, keeping all scripts out of the app iframe.
// Only this module can claim a simulated board. No Web Serial permission needed.
const markup=controller.split('<script>')[0]+'</body></html>';
const keys:Record<string,string>={w:'F',s:'B',a:'L',d:'R',arrowup:'F',arrowdown:'B',arrowleft:'L',arrowright:'R'};
const names:Record<string,string>={F:'FORWARD',B:'REVERSE',L:'LEFT',R:'RIGHT',S:'STOP'};

export function RoverController({sim,board}:{sim:Simulation;board:string}){
  const [doc,setDoc]=useState<Document|null>(null);
  const live=useRef(sim);
  live.current=sim;
  const {id,listening}=sim.portFor(board);
  useEffect(()=>{
    if(!doc?.defaultView||!doc.getElementById('panel'))return;
    const ownerWindow=doc.defaultView;
    const el=(key:string)=>doc.getElementById(key)!;
    el('camera').hidden=true;
    el('usb').hidden=false;
    el('panel').classList.add('usb');
    const buttons=Array.from(doc.querySelectorAll<HTMLButtonElement>('.control'));
    let channel:ReturnType<Simulation['claim']>;
    let heartbeat:number|undefined,owner:string|number='';
    const write=(cmd:string)=>channel?.send(Uint8Array.of(cmd.charCodeAt(0)));
    function show(cmd:string){
      el('command').textContent=names[cmd];
      for(const b of buttons)b.classList.toggle('active',cmd!=='S'&&b.dataset.command===cmd);
    }
    function stop(){
      clearInterval(heartbeat);
      owner='';
      if(channel?.active())write('S');
      show('S');
    }
    function start(cmd:string,source:string|number){
      if(!channel?.active()||cmd==='S')return stop();
      owner=source;
      show(cmd);
      write(cmd);
      clearInterval(heartbeat);
      heartbeat=window.setInterval(()=>write(cmd),150);
    }
    function status(){
      el('state').textContent=channel?'Connected':'Disconnected';
      el('dot').classList.toggle('connected',!!channel);
      el('connectBtn').textContent=channel?'DISCONNECT USB':'CONNECT USB';
    }
    function disconnect(){
      stop();
      channel?.close();
      channel=undefined;
      status();
    }
    status();
    const events=new AbortController();
    const options={signal:events.signal};
    el('connectBtn').addEventListener('click',()=>{
      if(channel)return disconnect();
      const port=live.current.portFor(board);
      if(port.listening&&baudMatches(port.baud,115200)&&port.id!==undefined)
        channel=live.current.claim(board,port.id,()=>{});
      status();
      if(!channel)el('state').textContent=port.owned?'Port busy':port.listening?'Use 115200 baud':'Start the Uno sketch';
    },options);
    for(const b of buttons){
      b.addEventListener('contextmenu',e=>e.preventDefault(),options);
      b.addEventListener('pointerdown',e=>{
        if(e.button!==0)return;
        e.preventDefault();
        b.focus();
        b.setPointerCapture(e.pointerId);
        start(b.dataset.command!,e.pointerId);
      },options);
      for(const name of ['pointerup','pointercancel','lostpointercapture'] as const)
        b.addEventListener(name,e=>{if(owner===e.pointerId)stop()},options);
      if(b.dataset.command==='S')b.addEventListener('click',stop,options);
    }
    doc.addEventListener('keydown',e=>{
      if(e.ctrlKey||e.altKey||e.metaKey)return;
      const cmd=keys[e.key.toLowerCase()]||(e.code==='Space'?'S':'');
      if(!cmd)return;
      e.preventDefault();
      if(!e.repeat)start(cmd,e.code);
    },options);
    doc.addEventListener('keyup',e=>{if(owner===e.code)stop()},options);
    doc.addEventListener('visibilitychange',()=>{if(doc.hidden)stop()},options);
    ownerWindow.addEventListener('blur',stop,options);
    return ()=>{events.abort();disconnect()};
  },[board,id,listening,doc]);
  return <iframe title="2WD USB controller" sandbox="allow-same-origin" srcDoc={markup}
    onLoad={e=>setDoc(e.currentTarget.contentDocument)}/>;
}
