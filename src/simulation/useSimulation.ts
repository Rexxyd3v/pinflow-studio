import {matrixPacket,r4Channels,r4Signals} from '../boards/unoWifi.ts';
import type {AudioLoad} from '../electronics/speaker.ts';
import {persistCard,pendingCardWrites} from '../storage/cardStorage.ts';
import type {CardWrite} from '../storage/sdSpi.ts';
import {PlayerAudio} from '../audio/dfAudio.ts';
import {EspPlayer} from '../boards/esp/espPlayer.ts';
import type {PlayerEvent} from '../audio/dfSerial.ts';
import sdHeader from '../storage/PinFlowSD.h?raw';
import {SdBridge,radioQuery,radioReply} from '../storage/sdBridge.ts';
import roverSketch from '../../examples/ESP32-CAM-2WD/ESP32-CAM-2WD.ino?raw';
import cameraHeader from '../boards/esp/Camera.h?raw';
import {cameraExchange} from '../boards/esp/cameraExchange.ts';
import {CameraBridge,cameraUSB,cameraQuery,gestureInputAvailable,roverPreview} from '../boards/esp/cameraBridge.ts';
import {sdInclude,peripheralHeaders} from '../boards/esp/peripheralHeaders.ts';
function simulationCode(code:string){return peripheralHeaders(code,sdHeader,cameraHeader);}
import {RadioNetwork} from '../preview/radio/radio.ts';
import {SpiHub,spiBus,spiCommand,spiEvent,type SpiEvent} from './spi.ts';
import {WireHub,wireCommand,wireEvent,type WireEvent} from './i2c.ts';
import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {isAvr,type BoardId} from '../boards/boards.ts';
import {emptyDigitalWiring} from '../electronics/digital.ts';
import {baudMatches} from './hybrid.ts';
import {boardFor,tabLabel} from '../editor/sketchTabs.ts';
import {buildSources,type SketchFolder} from '../editor/sketchFolder.ts';
import {accessory,type Layout} from '../circuit/bench.ts';
import {espFirmware,type BenchFeedback} from '../boards/esp/espFirmware.ts';
import {desktop,message,native} from '../app/desktop.ts';
import {invoke} from '@tauri-apps/api/core';
import {solveDC} from '../electronics/dc.ts';
import {stepSeconds} from '../electronics/powerParts.ts';
import {boardFrame,stableBoardFrame,type Sample} from './simulationFrame.ts';
export type {Sample} from './simulationFrame.ts';
export type Simulation=ReturnType<typeof useSimulation>;
export type TrackFrame=Pick<ReturnType<typeof solveDC>,'devices'|'charges'>;
export type CircuitFeedback=BenchFeedback&{
  advancePaused?:()=>void;
  stepTrack?:(frame?:TrackFrame)=>BenchFeedback['charge'];
  snapshot?:{layout:Layout;pressed:ReadonlySet<string>;drives:ReturnType<typeof boardFrame>['drives'];result:ReturnType<typeof solveDC>};
};

type Session={
  track?:{pending:boolean;charge?:BenchFeedback['charge']};
  poll?:number;
  interactiveUntil?:number;
  controlInFlight?:boolean;
  poweredFrame?:{layout:Layout;time:number};
  camera?:CameraBridge;
  uartPlayer?:EspPlayer;
  key:string;board:BoardId;source:string;folder?:SketchFolder;id:number;mounted:boolean;
  players:Map<string,PlayerAudio>;audioLoad:Record<string,AudioLoad>;sd?:SdBridge;worker?:Worker;cpu?:ReturnType<typeof espFirmware>;
  state:Sample;history:Sample[];log:string;phase:string;
  pausedAt?:number;brownout?:number;address?:number;wireInput?:string;lastInputs?:string;cardPins?:string;busy?:boolean;boot?:number;started?:number;
};
type Packet=Sample & {auxBytes?:Uint8Array[];text:string;bytes?:Uint8Array};
let sequence=0;

export function useSimulation(part:string,sources:Record<string,string>,layout:Layout,
  firmware:()=>Promise<string|null|undefined>,log:(line:string)=>void,projectEpoch:number,
  invalidateBuild:()=>void,dc=false,folders:Record<string,SketchFolder|undefined>={}) {
  const sessions=useRef(new Map<string,Session>()).current;
  const [air]=useState(()=>new RadioNetwork(desktop?(url,method,body,headers,tls)=>
    invoke('radio_http',{input:{url,method,body,headers,...tls}}):undefined,
    desktop?input=>invoke('radio_socket',{input}):undefined));
  const routerEpoch=useRef(-1);
  useLayoutEffect(()=>{
    const sync=()=>{
      air.configureRouters(layout.parts,navigator.onLine,routerEpoch.current!==projectEpoch);
      routerEpoch.current=projectEpoch;
    };
    sync();
    window.addEventListener('online',sync);
    window.addEventListener('offline',sync);
    return ()=>{window.removeEventListener('online',sync);window.removeEventListener('offline',sync);};
  },[layout.parts,projectEpoch,air]);
  const [wireHub]=useState(()=>new WireHub((key,wire)=>{
    const s=sessions.get(key);
    if(s?.worker)s.worker.postMessage({wire});
    else if(s?.cpu)s.wireInput=(s.wireInput??'')+wireCommand(wire);
  }));
  const [spiHub]=useState(()=>new SpiHub((key,spi)=>{
    const s=sessions.get(key);
    if(s?.worker)s.worker.postMessage({spi});
    else if(s?.cpu)s.wireInput=(s.wireInput??'')+spiCommand(spi);
  }));
  const [spiStatus,setSpiStatus]=useState('');
  const busRef=useRef(spiBus());
  function spiMessage(s:Session,event:SpiEvent){
    const status=spiHub.receive(s.key,event,busRef.current);
    if(status)setSpiStatus(tabLabel(s.key)+' · '+status);
  }
  const [wireStatus,setWireStatus]=useState('');
  function wireMessage(s:Session,msg:WireEvent){
    if('address' in msg)s.address=msg.address;
    else wireHub.receive(s.key,msg);
  }
  const cache=useRef(new Map<string,{board:BoardId;code:string;folder?:SketchFolder;hex:string}>()).current;
  const dependencies=useRef(0);
  function invalidateFirmware(){
    dependencies.current++;
    cache.clear();
    for(const key of pending.keys())cancelPending(key);
    for(const key of standby.keys())clearWarm(key);
    authorized.clear();
    setPrepared({});
  }
  const authorized=useRef(new Map<string,string>()).current;
  const compiler=useRef(Promise.resolve());
  const standby=useRef(new Map<string,number>()).current;
  const pending=useRef(new Map<string,{source:string;timer:number;id:number}>()).current;
  const [prepared,setPrepared]=useState<Record<string,string>>({});
  const preparing=prepared[part]??'';
  const [error,setError]=useState('');
  const [link,setLink]=useState('');
  const [monitor,setMonitor]=useState('');
  const manualMonitor=useRef(false);
  const sinks=useRef(new Map<string,(bytes:Uint8Array)=>void>()).current;
  const buttons=useRef<ReadonlySet<string>>(new Set());
  const feedback=useRef<CircuitFeedback|undefined>(undefined);
  const circuit=useRef(layout);
  circuit.current=layout;
  const [,refresh]=useState(0);
  const redraw=()=>refresh(n=>n+1);
  const mounted=(key:string)=>!!layout.parts[key]&&!layout.parts[key].hidden;
  const alive=(s:Session)=>sessions.get(s.key)===s;
  const list=[...sessions.values()];
  const ready=list.filter(s=>s.started!==undefined);
  const [paused,setPaused]=useState(false);
  const pausedRef=useRef(paused);
  pausedRef.current=paused;
  const [speed,setSpeed]=useState(1);
  const realtime=list.some(s=>s.cpu);
  const rate=paused?0:realtime?1:speed;
  const rateRef=useRef(rate);
  useLayoutEffect(()=>{
    if(!dc&&!sessions.size)setPaused(false);
  },[dc,list.length]);
  useLayoutEffect(()=>{
    rateRef.current=rate;
    for(const s of sessions.values()){
      s.worker?.postMessage({rate});
      for(const p of s.players.values())p.setRate(rate);
    }
  },[rate]);
  const current=sessions.get(monitor)??sessions.get(part)??ready[0]??list[0];
  const focus=current?.key??part;
  const focusRef=useRef(focus);
  focusRef.current=focus;
  const source=sources[part];
  const selected=boardFor(part)!;
  const qemu=!isAvr(selected);
  const running=ready.length>0,starting=ready.length<list.length;
  const launching=starting?list.find(s=>s.started===undefined&&s.brownout===undefined):undefined;
  const unavailable=!desktop?'Open the Windows app to simulate.':!source?.trim()?'Enter a sketch first.':
    !mounted(part)&&(selected!=='uno'||Object.keys(layout.parts).some(k=>boardFor(k)&&mounted(k)))?'Place '+tabLabel(part)+' in Circuit.':'';

  function release(s:Session){
    if(!alive(s))return;
    clearTimeout(s.poll);
    if(lastCameraPoll.current?.session===s)lastCameraPoll.current=undefined;
    air.remove(s.key);sessions.delete(s.key);sinks.delete(s.key);
    spiHub.remove(s.key);setSpiStatus('');
    wireHub.remove(s.key);setWireStatus('');
    routes.current=routes.current.filter(r=>r.from!==s.key&&r.to!==s.key);
    for(const player of s.players.values())player.stop();
    s.camera?.reset();s.sd?.dispose();s.worker?.terminate();
    if(focusRef.current===s.key){
      manualMonitor.current=false;
      setMonitor('');
    }
    if(s.cpu)return native.espStop(s.id).catch(()=>{});
  }
  function stopBoard(key:string){
    const s=sessions.get(key);
    if(s)void release(s);
    setLink('');redraw();
  }
  function stop(){
    const tasks=[...sessions.values()].map(release);
    setLink('');setError('');redraw();
    return Promise.all(tasks);
  }
  function cancelPending(key:string){
    const task=pending.get(key);
    if(task){window.clearTimeout(task.timer);pending.delete(key);}
    setPrepared(prev=>prev[key]?{...prev,[key]:''}:prev);
  }
  function clearWarm(key:string){
    const id=standby.get(key);
    standby.delete(key);
    if(id!==undefined)void native.espStop(id).catch(()=>{});
  }
  function warmBoard(key:string,board:BoardId,source:string,done:Promise<unknown>){
    clearWarm(key);
    if(standby.size>=2)clearWarm([...standby.keys()][0]);
    const id=++sequence;
    standby.set(key,id);
    void done.then(async()=>{
      if(standby.get(key)!==id||sessions.has(key))return;
      await native.espBoot(id,key,board,simulationCode(source),'standby',()=>{});
      if(standby.get(key)!==id)await native.espStop(id);
    }).catch(()=>{if(standby.get(key)===id)standby.delete(key);});
  }
  function stopAndPrepare(){
    // Limit speculative machines even in projects with many boards.
    const warm=list.filter(s=>s.started&&s.cpu&&!s.folder).slice(0,2);
    const done=stop();
    for(const s of warm)warmBoard(s.key,s.board,s.source,done);
  }
  function fail(s:Session,e:unknown){
    if(!alive(s))return;
    if((e instanceof DOMException&&e.name==='AbortError')||/compilation cancelled/i.test(message(e))){
      stopBoard(s.key);return;
    }
    const detail=tabLabel(s.key)+' · '+message(e);
    log(detail+'\n');setError(detail);stopBoard(s.key);
  }
  function deliver(s:Session,bytes:Uint8Array,usb=false,port=0){
    try{
      if(s.cpu)s.cpu.writeBytes(bytes);
      else if(s.worker)s.worker.postMessage(usb?{usb:bytes}:{bytes,port});
      else return false;
      return true;
    }catch(e){setError(message(e));return false;}
  }
  const routes=useRef<ReturnType<typeof solveDC>['routes']>([]);
  function accept(s:Session,{bytes,auxBytes,text,...sample}:Packet){
    if(!alive(s))return;
    s.state=sample;
    if(text)s.log=(s.log+text).slice(-80000);
    if(bytes?.length)sinks.get(s.key)?.(bytes);
    for(const route of routes.current){
      if(route.from!==s.key||route.issue)continue;
      const payload=route.fromPort?auxBytes?.[route.fromPort-1]:bytes;
      if(!payload?.length)continue;
      const other=sessions.get(route.to);
      const source=route.fromPort?sample.aux?.[route.fromPort-1]:sample;
      const receiver=route.toPort?other?.state.aux?.[route.toPort-1]:other?.state;
      if(other?.started!==undefined&&other.brownout===undefined&&!other.pausedAt&&receiver?.listening&&baudMatches(source?.baud,receiver.baud))deliver(other,payload,false,route.toPort);
    }
    const latest=s.history.at(-1)?.ms;
    if(latest!==undefined&&sample.ms<latest)s.history=[];
    // Several mailbox polls may observe the same simulation instant.
    else if(latest===sample.ms&&s.cpu&&!bytes?.length&&sample.outputs===s.history.at(-1)?.outputs&&sample.esp===s.history.at(-1)?.esp)s.history.pop();
    s.history.push(sample);
    while(s.history.length>1024||(s.history.length>1&&s.history[1].ms<sample.ms-8500))s.history.shift();
  }

  // All engines see the same electrical snapshot on a tick. Serial bytes
  // stay ordered per source. Slow QEMU exchanges never block another board.
  const [sceneFrame]=useState(stableBoardFrame);
  const lastCameraPoll=useRef<{session:Session;time:number;layout:Layout;inputs:CircuitFeedback;
    frame:string;result:ReturnType<typeof solveDC>}|undefined>(undefined);
  function measure(group:Session[],advance=false){
    const {drives,lcd,pwm}=sceneFrame(group);
    const inputs=feedback.current;
    // Keep single-AVR optical feedback in simulation time. Consume one
    // completed PWM frame per physics step, independent of React paints.
    const track=group.length===1?group[0].track:undefined;
    const charge=track?.charge??(advance&&!track&&inputs?.stepTrack?inputs.stepTrack():inputs?.charge);
    // A stationary GPIO/PWM frame often spans multiple electrical ticks.
    // Reuse only the current bench solution. The frame identity changes for
    // any new output, display, audio or peripheral input from firmware.
    const snapshot=inputs?.snapshot;
    if(advance&&!track&&snapshot&&snapshot.drives===drives&&snapshot.layout===circuit.current&&
      snapshot.pressed===buttons.current&&group.every(s=>s.worker&&s.started!==undefined))return snapshot.result;
    // A burst of QVGA packets can share a solve between regular ticks.
    // Never reuse across changes to controls, charge, GPIO, I²C or the layout.
    const camera=group.length===1&&group[0].board==='esp32cam'&&!advance&&inputs&&!Object.keys(lcd).length
      ?group[0]:undefined;
    const prior=lastCameraPoll.current;
    const signature=camera?JSON.stringify([drives,pwm,[...buttons.current]]):'';
    if(camera&&prior&&prior.session===camera&&prior.layout===circuit.current&&prior.inputs===inputs&&
      prior.frame===signature&&performance.now()-prior.time<8)return prior.result;
    const result=solveDC(circuit.current,0,0,inputs?.failed,lcd,buttons.current,inputs?.distances,
      charge,undefined,undefined,undefined,drives,pwm);
    lastCameraPoll.current=camera&&inputs&&!result.wireLinks.length?
      {session:camera,time:performance.now(),layout:circuit.current,inputs,frame:signature,result}:undefined;
    if(advance&&track)track.charge=inputs?.stepTrack?.(result);
    return result;
  }
  const tick=useRef<(target?:Session,manual?:boolean)=>void>(()=>{});
  tick.current=(target,manual=false)=>{
    if(target&&(!alive(target)||target.busy))return;
    const group=[...sessions.values()].filter(s=>s.worker||s.boot!==undefined);
    if(!group.length)return;
    for(const s of group){
      if(!s.cpu||s.busy||s.controlInFlight||s.started===undefined||Boolean(s.pausedAt)===paused)continue;
      const now=performance.now();
      if(paused)s.pausedAt=now;
      else {s.started+=now-s.pausedAt!;s.pausedAt=undefined;}
      s.busy=true;
      void native.espExchange(s.id,paused?'pause\n':'resume\n')
        .catch(e=>{if(alive(s))fail(s,e);}).finally(()=>{s.busy=false;});
    }
    if(paused&&!manual)return;
    if(group.some(s=>s.mounted&&!circuit.current.parts[s.key]))return;
    if(!target){
      if(group.length===1&&group[0].track?.pending)return;
      for(const s of group){
        if(!s.worker||s.started===undefined)continue;
        if(group.length===1&&circuit.current.physics?.lineTrack){
          s.track??={pending:false};
        }else s.track=undefined;
      }
    }
    if(!target)for(const s of group)for(const [k,player] of s.players)s.audioLoad[k]={
      ...player.sample(feedback.current?.charge[(player.output??'')+':temp']),playing:player.playing,dac:player.dac(),dacDisabled:player.dacDisabled
    };
    const result=measure(group,!target);
    const uartRoutes=result.players.flatMap(p=>p.routes);
    const addresses=new Map<string,number[]>();
    // Radio wakes run between full ticks. Recheck power and GPIO, but don't
    // advance unrelated audio and buses for every JPEG chunk or HTTP request.
    if(!target){
      for(const s of group){
        s.uartPlayer?.update(uartRoutes);
        for(const [key,player] of s.players){
          const module=result.players.find(p=>p.key===key);
          if(!module || (module.routes.length && !module.routes.some(r=>r.board===s.key))){
            player.stop();
            s.players.delete(key);
            delete s.audioLoad[key];
          }
        }
      }
      for(const module of result.players){
        const owner=group.find(s=>s.players.has(module.key))??
          group.find(s=>module.routes.some(r=>r.board===s.key))??group.find(s=>s.worker||s.uartPlayer);
        if(!owner)continue;
        let player=owner.players.get(module.key);
        if(!player&&(module.keys.length||owner.uartPlayer&&module.routes.some(r=>r.board===owner.key))){
          player=new PlayerAudio((key,index,cmd)=>{
            if(owner.uartPlayer)owner.uartPlayer.reply(key,index,cmd);
            else owner.worker?.postMessage({ended:{key,index,cmd}});
          },log);
          player.setRate(rate);
          owner.players.set(module.key,player);
        }
        player?.check(module);
        player?.control(module,performance.now());
      }
      busRef.current=spiBus(result.spi);spiHub.expire();
      routes.current=result.routes;
      const links=result.wireLinks;
      for(const r of links){
        const lcd=Object.values(result.ports.get(r.from)?.bus??{});
        if((r.address===39&&lcd.includes('ready'))||lcd.some(d=>typeof d==='number'&&d===r.address))r.issue='LCD address conflict';
        if(!r.issue)addresses.set(r.from,[...(addresses.get(r.from)??[]),r.address]);
      }
      wireHub.update(links);
      const targets=group.filter(s=>s.address);
      setWireStatus(!targets.length?'':targets.map(s=>{
        const peers=links.filter(r=>r.to===s.key);
        const info=peers.some(r=>!r.issue)?'connected':peers[0]?.issue??(group.length<sessions.size?'waiting for controller':'check wiring');
        return tabLabel(s.key)+' · 0x'+s.address!.toString(16).padStart(2,'0')+' · '+info;
      }).join(' / '));
      const status=result.routes.map(r=>{
        const from=sessions.get(r.from)?.state,to=sessions.get(r.to)?.state;
        const a=r.fromPort?from?.aux?.[r.fromPort-1]?.baud:from?.baud;
        const b=r.toPort?to?.aux?.[r.toPort-1]?.baud:to?.baud;
        return r.issue||(!a||!b?'waiting for Serial.begin':!baudMatches(a,b)?'baud mismatch':'');
      }).find(Boolean);
      setLink(group.length<2?'':status?'UART · '+status:result.routes.length?'UART · '+result.routes.length+' active links':'UART · no link');
    }
    for(const s of group){
      if(target&&s!==target)continue;
      if(s.board==='esp32cam'&&!cameraUSB(circuit.current,s.key))sinks.delete(s.key);
      if(s.camera?.active&&!accessory(circuit.current,s.key,'ovLens'))s.camera.reset();
      s.sd?.check(result);
      if(s.worker){
        if(s.started===undefined)continue;
        const view=result.ports.get(s.key)!;
        for(const [k,player] of s.players)player.check(result.players.find(p=>p.key===k));
        const players=result.players.flatMap(p=>p.routes.filter(r=>r.board===s.key));
        const cards=[...result.storageCards].filter(([id])=>id.startsWith(s.key+':')).map(([id,card])=>[Number(id.split(':')[1]),card]);
        const stepMs=s.track?stepSeconds*1000:0;
        const inputs={players,cards,wiring:s.mounted?view.digital:emptyDigitalWiring,bus:view.bus,targets:addresses.get(s.key)??[],stepMs};
        const key=JSON.stringify(inputs);
        const frameMs=manual&&!s.track?stepSeconds*1000:undefined;
        if(manual||s.track||key!==s.lastInputs){
          if(s.track)s.track.pending=true;
          const cardPins=JSON.stringify(cards);
          if(cardPins!==s.cardPins){
            s.cardPins=cardPins;
            // A reinserted card can still have a flush in the persistence
            // queue. Detach it now and wait for that transaction before mount.
            const ready=cards.filter(([,id])=>!pendingCardWrites(String(id)));
            s.worker.postMessage({...inputs,cards:ready,frameMs});
            if(ready.length!==cards.length){
              void Promise.all(cards.map(([,id])=>pendingCardWrites(String(id)))).then(()=>{
                if(alive(s)&&s.cardPins===cardPins)s.worker?.postMessage({cards});
              }).catch(e=>{if(alive(s))fail(s,e);});
            }
          }else{
            s.worker.postMessage({players,wiring:inputs.wiring,bus:view.bus,targets:inputs.targets,stepMs,frameMs});
          }
          s.lastInputs=key;
        }
      }else if(s.cpu&&!s.busy){
        clearTimeout(s.poll);
        s.poll=undefined;
        const r4=s.board==='unoWifi';
        const power=r4?{kind:'unoWifi',bootLow:false,enabled:!!result.uno.find(b=>b.key===s.key)?.enabled}:result.esp.find(b=>b.key===s.key);
        if(power&&!power.enabled){
          if(s.brownout===undefined){
            s.camera?.reset();s.camera=undefined;
            s.sd?.dispose();s.sd=undefined;
            for(const player of s.players.values())player.stop();
            s.players.clear();s.audioLoad={};s.history=[];
            s.phase='Waiting for power or EN';
            log(tabLabel(s.key)+' · '+s.phase+'\n');
            s.started=undefined;
            s.busy=true;
            s.cpu=espFirmware(s.key);
            s.state={ms:0,outputs:0,driven:0,esp:r4?undefined:s.cpu.receive([]).esp};
            air.remove(s.key);spiHub.remove(s.key);wireHub.remove(s.key);
            s.controlInFlight=false;s.poweredFrame=undefined;
            s.wireInput=undefined;
            void native.espStop(s.id).catch(()=>{}).finally(()=>{s.busy=false;});
          }
          s.brownout=performance.now();
          continue;
        }
        if(s.brownout!==undefined){
          if(performance.now()-s.brownout<150||power?.bootLow)continue;
          s.brownout=undefined;
          s.boot=undefined;
          s.id=++sequence;
          s.phase='Restarting after power recovery';
          air.add(s.key,tabLabel(s.key));
          void launch(s,sessions.size===1);
          continue;
        }
        if(s.board==='esp32cam'&&power?.enabled)s.poweredFrame={layout:circuit.current,time:performance.now()};
        const cpu=s.cpu;
        s.busy=true;
        void (async()=>{
          try{
            const {input,levels}=cpu.exchange(result);
            const radioPacket=s.controlInFlight?'':air.take(s.key);
            const control=radioPacket.startsWith('radio 687474707c');
            if(control)s.interactiveUntil=performance.now()+55;
            const outgoing=input+(s.wireInput??'')+radioPacket;s.wireInput='';
            const id=s.id;
            const active=()=>alive(s)&&s.id===id&&s.brownout===undefined;
            let lines=await native.espExchange(id,outgoing);
            if(!active())return;
            if(s.board==='esp32cam'&&lines.some(line=>line.startsWith('radio 63616d7c'))){
              const camera=s.camera??=new CameraBridge(s.key);
              lines=await cameraExchange(lines,input=>native.espExchange(id,input),
                query=>camera.request(query,circuit.current,power?.kind==='espCam'&&power.enabled),active,
                ()=>!!air.devices.get(s.key)?.queue[0]?.startsWith('radio 687474707c'));
              if(!active())return;
            }
            const {panic,...data}=cpu.receive(lines);
            let matrix=s.state.matrix;
            for(const line of lines)if(line.startsWith('radio ')){
              if(r4){
                const frame=matrixPacket(line);
                if(frame){matrix=frame;continue;}
              }
              const request=cameraQuery(line);
              if(request!==undefined){
                const camera=s.camera??=new CameraBridge(s.key);
                const data=camera.request(request,circuit.current,power?.kind==='espCam'&&power.enabled);
                s.wireInput=(s.wireInput??'')+radioReply(data);
                continue;
              }
              const query=s.sd&&radioQuery(line);
              if(s.sd&&query!==undefined){
                const resultBytes=await s.sd.request(query,result);
                if(!alive(s))return;
                s.wireInput=(s.wireInput??'')+radioReply(resultBytes);
              }else air.receive(s.key,line.slice(6));
            }
            else if(line.startsWith('uart ')){
              const event=s.uartPlayer?.receive(line,uartRoutes);
              if(event)void s.players.get(event.key)?.receive(event);
            }else if(line.startsWith('spi-')){
              const event=spiEvent(line);
              if(event)spiMessage(s,event);
            }else if(line.startsWith('wire-')){
              const event=wireEvent(line);
              if(event)wireMessage(s,event);
            }
            const now=performance.now();
            if(!s.started&&lines.includes('ready')){
              s.started=now;s.phase='';
              log(tabLabel(s.key)+' ready in '+Math.round(now-s.boot!)+' ms\n');
            }
            if(!s.started&&now-s.boot!>90000)throw new Error('ESP32 boot timed out.');
            const sample=r4?{...data,...r4Signals(data.esp.gpio),esp:undefined,matrix,
              pwm:r4Channels(data.pwm),rises:r4Channels(data.rises),servoPulseUs:r4Channels(data.servoPulseUs),
              tones:r4Channels(data.tones)}:data;
            accept(s,{...sample,levels,ms:s.started?Math.round(now-s.started):0});
            if(panic)throw new Error('ESP32 firmware panic. Check Serial Monitor.');
            // Mailbox replies unblock the next camera/SD chunk. A late HTTP
            // reply gets one early poll without ticking unrelated boards.
            // A JPEG can span many 1500-byte radio packets. Keep draining
            // the mailbox between UI ticks without polling idle cameras.
            const fragment=lines.some(l=>l.startsWith('radio 62696e6172797c')||l.startsWith('radio 6368756e6b7c'));
            // Unrelated Wi-Fi traffic is not an acknowledgement of a controller request.
            if(lines.some(l=>l.startsWith('gpio '))&&!fragment)s.interactiveUntil=undefined;
            if(fragment||(s.board==='esp32cam'&&s.wireInput)||now<(s.interactiveUntil??0)){
              s.poll=window.setTimeout(()=>{
                s.poll=undefined;
                if(active()&&!s.busy)tick.current(s);
              },s.wireInput||fragment||control?1:2);
            }
            if(control||lines.some(line=>line.startsWith('gpio '))&&s.board==='esp32cam')redraw();
          }catch(e){fail(s,e);}
          finally{
            s.busy=false;
            const radio=air.devices.get(s.key);
            if(alive(s)&&radio?.queue[0]?.startsWith('radio 687474707c')&&radio.wake)
              queueMicrotask(radio.wake);
          }
        })();
      }
    }
    if(!target)redraw();
  };
  useEffect(()=>{
    tick.current();
    const timer=window.setInterval(()=>tick.current(),(layout.physics?.lineTrack?stepSeconds*1000:32)/(rate||1));
    return ()=>window.clearInterval(timer);
  },[projectEpoch,layout.physics?.lineTrack,rate]);
  useEffect(()=>{
    return ()=>{
      for(const s of [...sessions.values()])void release(s);
      for(const key of standby.keys())clearWarm(key);
      for(const task of pending.values())window.clearTimeout(task.timer);
      pending.clear();setPrepared({});
      cache.clear();authorized.clear();routes.current=[];
    };
  },[projectEpoch]);
  // Editing or removing one board must not reset its neighbours.
  useEffect(()=>{
    for(const s of sessions.values()){
      if(s.source!==sources[s.key]||s.folder!==folders[s.key]||mounted(s.key)!==s.mounted)stopBoard(s.key);
    }
  },[sources,layout,folders]);
  useEffect(()=>{
    if(!desktop)return;
    for(const key of cache.keys())if(!Object.hasOwn(sources,key))cache.delete(key);
    for(const key of authorized.keys())if(!Object.hasOwn(sources,key)){
      clearWarm(key);cancelPending(key);authorized.delete(key);
    }
    // Only compile tabs already run by the user. Switching tabs or editing
    // another sketch must not cancel this board's debounce.
    for(const [key,previous] of authorized){
      if(folders[key]){clearWarm(key);cancelPending(key);authorized.delete(key);continue;}
      const code=sources[key], board=boardFor(key);
      if(!board||!mounted(key)||!code?.trim()||previous!==code)clearWarm(key);
      if(!board||!mounted(key)||!code?.trim()||sessions.has(key)||previous===code){
        if(pending.has(key))cancelPending(key);
        continue;
      }
      if(pending.get(key)?.source===code)continue;
      cancelPending(key);
      const id=++sequence;
      const active=()=>pending.get(key)?.id===id;
      const prepare=async()=>{
        if(!active())return;
        setPrepared(prev=>({...prev,[key]:'Preparing firmware…'}));
        try{
          await native.espBoot(id,key,board,simulationCode(code),'prepare',()=>{},pending.size>1);
          if(!active())return;
          authorized.set(key,code);
          pending.delete(key);
          warmBoard(key,board,code,Promise.resolve());
          setPrepared(prev=>({...prev,[key]:'Firmware ready'}));
        }catch(error){
          if(!active())return;
          if(message(error).includes('Compiler busy')){
            pending.get(key)!.timer=window.setTimeout(prepare,1500);
          }else{
            pending.delete(key);
            authorized.set(key,code); // Retry only on edit or an explicit Run.
            setPrepared(prev=>({...prev,[key]:''}));
          }
        }
      };
      pending.set(key,{source:code,id,timer:window.setTimeout(prepare,2000)});
    }
  },[sources,layout,folders,projectEpoch,running,starting]);

  async function launch(s:Session,solo:boolean){
    const {key,source,board}=s;
    const report=(line:string)=>{
      if(!alive(s))return;
      if(s.started===undefined){
        if(/^Linking simulation firmware/.test(line))s.phase='Linking firmware…';
        else if(/^Packing simulation image/.test(line))s.phase='Packing firmware…';
        else if(/^Firmware cache hit|^Booting ESP32 firmware|^Starting UNO R4/.test(line))s.phase='Starting simulation…';
      }
      log(line);
    };
    if(s.cpu&&(sdInclude.test(source)||Object.values(s.folder?.files??{}).some(text=>sdInclude.test(text))))
      s.sd=new SdBridge(key,!!s.cpu,line=>report(line+'\n'));
    try{
      if(s.cpu){
        s.uartPlayer=new EspPlayer(key,data=>{s.wireInput=(s.wireInput??'')+data;});
        s.cpu.exchange(measure([...sessions.values()]),true);
        if(!s.folder) authorized.set(key,source);
        const bundle=buildSources(source,s.folder);
        const files=bundle.files&&Object.fromEntries(Object.entries(bundle.files).map(([path,text])=>[path,simulationCode(text)]));
        await native.espBoot(s.id,key,board,simulationCode(bundle.source),'run',report,!solo,files);
        if(!alive(s)){await native.espStop(s.id);return;}
        const radio=air.devices.get(key);
        if(radio)radio.wake=()=>{
          if(!alive(s)||air.devices.get(key)!==radio||!radio.queue.length||s.controlInFlight||pausedRef.current||s.pausedAt)return;
          const frame=s.poweredFrame;
          // A recent powered rover can forward its next HTTP request while
          // the view is painting. Keep the normal tick for changed wiring,
          // peripherals, pause, cold start and custom sketches.
          if(radio.previewJpeg&&s.started&&!pausedRef.current&&!s.pausedAt&&!s.wireInput&&
             s.brownout===undefined&&frame?.layout===circuit.current&&performance.now()-frame.time<48){
            const packet=air.takeControl(s.key);
            if(packet){
              const id=s.id;
              s.controlInFlight=true;
              s.interactiveUntil=performance.now()+100;
              clearTimeout(s.poll);s.poll=undefined;
              void native.espPost(id,packet).then(()=>{
                if(!alive(s)||s.id!==id)return;
                s.controlInFlight=false;
                // A release can arrive while the previous press crosses IPC.
                // Drain it in order before doing another full circuit solve.
                if(radio.queue[0]?.startsWith('radio 687474707c')&&radio.wake)radio.wake();
                else if(!s.busy)tick.current(s);
              },err=>{if(alive(s)&&s.id===id){s.controlInFlight=false;fail(s,err);}});
              return;
            }
          }
          if(!s.busy)tick.current(s);
        };
        if(radio&&board==='esp32cam'){
          const available=()=>alive(s)&&s.started&&s.brownout===undefined;
          radio.openStream=image=>{
            const read=available()?s.camera?.openStream(image):undefined;
            if(read)return ()=>available()?read():undefined;
          };
          if(roverPreview(source,roverSketch))
            radio.previewJpeg=()=>available()?s.camera?.nextJpeg():undefined;
        }
        s.boot=performance.now();s.phase=board==='unoWifi'?'Starting R4 compatibility simulation…':'Booting ESP32…';
      }else{
        // Arduino CLI shares its build slot with upload. Queue compilations,
        // but run each completed firmware in an independent AVR worker.
        const version=dependencies.current;
        const job=compiler.current.then(async()=>{
          if(!alive(s))return;
          const cached=cache.get(key);
          if(cached?.board===board&&cached.code===source&&cached.folder===s.folder)return cached.hex;
          if(solo&&key===part)return firmware();
          invalidateBuild();
          return (await native.compile(board,source,report,s.folder)).unoHex;
        });
        compiler.current=job.then(()=>{},()=>{});
        const hex=await job;
        if(!alive(s))return;
        if(!hex)throw new Error('Check Build output before running this sketch.');
        if(version!==dependencies.current)throw new Error('Libraries changed. Run again to recompile.');
        cache.set(key,{board,code:source,folder:s.folder,hex});
        s.phase='Starting simulation…';
        const circuit=measure([...sessions.values()]);
        const inputs=circuit.ports.get(key)!;
        const players=circuit.players.flatMap(p=>p.routes.filter(r=>r.board===key));
        const worker=new Worker(new URL('../boards/avr/uno.worker.ts',import.meta.url),{type:'module'});
        s.worker=worker;
        worker.onmessage=({data}:MessageEvent<Packet|{error:string}|{save:CardWrite}|{player:PlayerEvent}|{wire:WireEvent}|{spi:SpiEvent}>)=>{
          if(!alive(s))return;
          if('error' in data){fail(s,new Error(data.error));return;}
          if('save' in data){
            void persistCard(data.save).catch(e=>{if(alive(s))fail(s,e);else report(String(e));});
            return;
          }
          if('player' in data){
            const id=data.player.key;
            let device=s.players.get(id);
            if(!device){
              device=new PlayerAudio((key,index,cmd)=>worker.postMessage({ended:{key,index,cmd}}),report);
              s.players.set(id,device);
            }
            device.check(measure([...sessions.values()]).players.find(p=>p.key===id));
            void device.receive(data.player);
            return;
          }
          if('spi' in data){spiMessage(s,data.spi);return;}
          if('wire' in data){wireMessage(s,data.wire);return;}
          if(s.track)s.track.pending=false;
          s.started??=performance.now();s.phase='';
          accept(s,data);
          if(!rateRef.current)redraw();
        };
        worker.onerror=()=>fail(s,new Error('AVR firmware stopped.'));
        const cards=[...circuit.storageCards].filter(([id])=>id.startsWith(key+':')).map(([id,card])=>[Number(id.split(':')[1]),card]);
        if(cards.length)await Promise.all(cards.map(([,id])=>pendingCardWrites(String(id))));
        if(!alive(s))return;
        s.cardPins=JSON.stringify(cards);
        if(sessions.size===1&&layout.physics?.lineTrack)s.track={pending:true};
        worker.postMessage({hex,rate:rateRef.current,mega:board==='mega',players,cards,bus:inputs.bus,wiring:s.mounted?inputs.digital:emptyDigitalWiring,stepMs:s.track?stepSeconds*1000:0});
      }
    }catch(e){fail(s,e);}
  }
  function start(keys:string[]=[part]){
    if(!desktop)return;
    setError('');setPaused(false);
    const added:Session[]=[];
    for(const key of keys){
      const board=boardFor(key);
      if(!board||sessions.has(key))continue;
      if((!mounted(key)&&(key!==part||!!unavailable))||!sources[key]?.trim()){
        setError(tabLabel(key)+' needs a board and a sketch.');continue;
      }
      const cpu=isAvr(board)?undefined:espFirmware(key);
      const state:Sample={ms:0,outputs:0,driven:0,esp:board==='unoWifi'?undefined:cpu?.receive([]).esp};
      const s:Session={players:new Map(),audioLoad:{},key,board,source:sources[key],folder:folders[key],mounted:mounted(key),cpu,id:++sequence,
        history:[],state,log:'',phase:'Compiling '+tabLabel(key)+'…'};
      if(cpu){
        cancelPending(key);
        standby.delete(key); // Run atomically claims only a matching firmware token.
        air.add(key,tabLabel(key));
      }
      sessions.set(key,s);added.push(s);
    }
    if(!sessions.has(monitor)&&added.length)setMonitor(keys.includes(part)?part:added[0].key);
    for(const s of added)void launch(s,sessions.size===1);
    redraw();
  }
  function resetBoard(key:string){stopBoard(key);start([key]);}
  const frame=sceneFrame(ready);
  const probe=sessions.get(part);
  const probeState={running:!!probe?.started,qemu,samples:probe?.history??[],latest:probe?.history.at(-1)};
  const tracks:Record<string,string>={};
  for(const s of list)for(const p of s.players.values())if(p.output&&p.track)tracks[p.output]=p.track;
  function muteTracks(value:boolean){for(const s of sessions.values())for(const p of s.players.values())p.mute(value);}
  const canStep=paused&&!realtime&&!starting&&(running||dc);
  function stepFrame(){
    if(!canStep||rateRef.current!==0||ready.some(s=>s.track?.pending))return;
    if(!dc)tick.current(undefined,true);
    feedback.current?.advancePaused?.();
  }
  return {canStep,stepFrame,paused,setPaused,rate,speed:realtime?1:speed,setSpeed,realtime,invalidateFirmware,workerFor:(key:string)=>sessions.get(key)?.worker,tracks,muteTracks,air,probeState,start,stop,stopBoard,resetBoard,stopAndPrepare,link,wireStatus,spiStatus,preparing,feedback,buttons,
    activity:launching?{target:tabLabel(launching.key),label:launching.phase.startsWith('Compiling ')?'Compiling sketch':launching.phase.replace(/…$/,'')}:undefined,
    phase:list.find(s=>s.phase)?.phase,unavailable,starting,running,error,clearError:()=>setError(''),
    focus,qemu,
    portFor:(key:string)=>{
      const s=sessions.get(key);
      const ready=s?.started!==undefined&&s.state.listening&&!s.state.loader&&(s.board!=='esp32cam'||cameraUSB(circuit.current,key));
      return {id:s?.id,baud:ready?s.state.baud:undefined,queued:s?.state.queued??0,
        mounted:mounted(key),owned:sinks.has(key),listening:!!ready};
    },
    claim:(key:string,id:number,receive:(bytes:Uint8Array)=>void)=>{
      const s=sessions.get(key);
      if(!s||s.id!==id||!s.state.listening||sinks.has(key)||s.board==='esp32cam'&&!cameraUSB(circuit.current,key))return;
      sinks.set(key,receive);redraw();
      return {
        active:()=>alive(s)&&sinks.get(key)===receive,
        send:(bytes:Uint8Array)=>alive(s)&&s.state.listening&&sinks.get(key)===receive&&deliver(s,bytes,true),
        close:()=>{if(sinks.get(key)===receive){sinks.delete(key);redraw();}}
      };
    },
    manualMonitor:manualMonitor.current,
    selectMonitor:(key:string)=>{if(sessions.has(key)){manualMonitor.current=true;setMonitor(key);}},
    cameras:list.flatMap(s=>{
      if(!s.camera?.active)return [];
      const canSend=()=>alive(s)&&s.started!==undefined&&s.state.listening&&!s.state.loader&&
        !sinks.has(s.key)&&gestureInputAvailable(circuit.current,s.key);
      return [{key:s.key,id:s.id,bridge:s.camera,sendGesture:canSend()?(text:string)=>{
        if(canSend())deliver(s,new TextEncoder().encode(text));
      }:undefined}];
    }),
    keys:list.map(s=>s.key),runningKeys:ready.map(s=>s.key),frame,
    serialOutput:current?.log??'',outputFor:(key:string)=>sessions.get(key)?.log??'',
    samples:current?.history??[],latest:current?.history.at(-1),
    clearSerial:(key=focus)=>{const s=sessions.get(key);if(s)s.log='';redraw();},
    sendSerial:(command:string,key=focus)=>{
      const s=sessions.get(key);
      if(s?.state.listening&&!sinks.has(key))deliver(s,new TextEncoder().encode(command));
    }
  };
}

export function elapsed(ms: number) {
  const pad = (value: number) => String(Math.floor(value)).padStart(2, '0');
  return pad(ms / 60000) + ':' + pad(ms / 1000 % 60) + '.' + pad(ms / 10 % 100);
}
