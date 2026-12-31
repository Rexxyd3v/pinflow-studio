import {readFileSync} from 'node:fs';
import {Group,Vector3,Scene,type WebGLRenderer} from 'three';
import {carExample,driveSpeed} from '../src/robotics/car.ts';
import {connectCamera,poseCameraPart,flexPoint} from '../src/circuit/scene/onboardCamera.ts';
import {registerSceneCamera,roverPreview,previewPacer} from '../src/boards/esp/cameraBridge.ts';
import {jumperSeat} from '../src/circuit/bench.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {cameraKit,emptyBench,place,parseBench,removePart,rotatePart,snapMount,nudgePart,accessory,byId,available} from '../src/circuit/bench.ts';
import {duplicateSelection} from '../src/circuit/selection.ts';
import {espPins} from '../src/boards/esp/espPins.ts';
import {CameraBridge,cameraQuery,cameraUSB,gestureInputAvailable} from '../src/boards/esp/cameraBridge.ts';

test('rover preview yields only after sustained delay and returns to normal after recovery',()=>{
  const pace=previewPacer();
  assert.deepEqual([0,33,66,145,180,245,310,375,500,534,568,602,636,1100,2050].map(pace),
    [0,0,0,0,0,0,0,11,16,6,0,0,0,0,0]);
});

test('rover preview accepts network configuration changes but never bypasses custom handlers',()=>{
  const ino=readFileSync('examples/ESP32-CAM-2WD/ESP32-CAM-2WD.ino','utf8');
  assert.ok(roverPreview(ino.replace('rover2026','another pass'),ino));
  const station=ino.replace('WiFi.softAP("Rover-CAM", "rover2026");',
    'WiFi.begin("PinFlow",""); while(WiFi.status()!=WL_CONNECTED) delay(200);').replace('WiFi.softAPIP()','WiFi.localIP()');
  assert.ok(roverPreview(station,ino));
  assert.equal(roverPreview(station.replace('void sendFrame() {','void sendFrame() { if(!authorized()) return;'),ino),false);
  assert.equal(roverPreview(ino.replace('frame->buf','filtered'),ino),false);
});
test('the virtual camera bounds live GPU work and never replaces a still with a late frame',async()=>{
  const layout=cameraKit(),camera=new CameraBridge('espCam');
  const scene=new Scene(),lens=new Group();
  scene.add(lens);
  const key=accessory(layout,'espCam','ovLens')!;
  const frames:number[]=[];
  let rev=1,requests=0,finish=()=>{};
  const canvas={width:320,height:240,getContext:():CanvasRenderingContext2D=>ctx,
    toDataURL:()=>'data:image/jpeg;base64,abcd'};
  const ctx={canvas,drawImage(){},createImageData:()=>({data:new Uint8Array(320*240*4)}),
    putImageData:(image:ImageData)=>frames.push(image.data[0])} as unknown as CanvasRenderingContext2D;
  const renderer={
    getContext:()=>({isContextLost:()=>false,bindBuffer(){}}),shadowMap:{needsUpdate:true},
    getRenderTarget:()=>null,setRenderTarget(){},render(){},
    readRenderTargetPixels(...args:unknown[]){(args[5] as Uint8Array).fill(rev);},
    readRenderTargetPixelsAsync(...args:unknown[]){
      requests++;
      const value=rev;
      return new Promise<void>(resolve=>{finish=()=>{(args[5] as Uint8Array).fill(value);resolve();};});
    }
  } as unknown as WebGLRenderer;
  const off=connectCamera(renderer,scene,{[key]:lens},()=>layout,()=>rev);
  const prev=Object.getOwnPropertyDescriptor(globalThis,'document');
  Object.defineProperty(globalThis,'document',{value:{createElement:()=>canvas},configurable:true});
  try{
    camera.request('open',layout,true);
    camera.useScene();
    assert.ok(camera.live(ctx));
    for(rev=2;rev<=3;rev++){
      await new Promise(r=>setTimeout(r,40));
      assert.ok(camera.live(ctx));
    }
    assert.equal(requests,1);
    assert.ok(camera.request('frame|320|12|1024',layout,true));
    finish();
    await new Promise(r=>setTimeout(r,40));
    assert.ok(camera.live(ctx));
    assert.deepEqual(frames,[1,4]);
    assert.ok(lens.visible&&renderer.shadowMap.needsUpdate);
    assert.equal(scene.background,null);
  }finally{
    camera.reset();off();
    if(prev)Object.defineProperty(globalThis,'document',prev);
    else Reflect.deleteProperty(globalThis,'document');
  }
});
import {gestureLcdKit} from '../src/circuit/bench.ts';
import {espFirmware} from '../src/boards/esp/espFirmware.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {boardFor} from '../src/editor/sketchTabs.ts';
import {peripheralHeaders} from '../src/boards/esp/peripheralHeaders.ts';

test('gesture LCD kit powers both devices, exposes UART0 and requires the correct Wire pins',()=>{
  const kit=parseBench(JSON.parse(JSON.stringify(gestureLcdKit())));
  assert.equal(cameraUSB(kit,'espCam'),false);
  assert.ok(gestureInputAvailable(kit,'espCam'));
  assert.ok(gestureInputAvailable(cameraKit(),'espCam'));
  const bus=(pins:string)=>{
    const cpu=espFirmware('espCam');
    cpu.receive(['bus '+pins]);
    return cpu.circuit(kit,new Set()).input.split('\n')[0];
  };
  assert.equal(bus('13 14'),'bus 3342 1');
  assert.equal(bus('14 13'),'bus 3597 0');
  assert.equal(bus('21 22'),'bus 5398 0');
  kit.wires=kit.wires.filter(w=>w.a!=='LCD VCC');
  assert.equal(bus('13 14'),'bus 3342 0');
  kit.wires.push({a:'BB B10',b:'CAM RX0',color:'#777777'});
  assert.equal(gestureInputAvailable(kit,'espCam'),false);
});

test('webcam waits for fresh frames and drops pending preview on disconnect',async()=>{
  const l=cameraKit(),camera=new CameraBridge('espCam');
  let next!:()=>void,frames=1;
  const video={readyState:4,videoWidth:640,videoHeight:480,
    srcObject:{getVideoTracks:()=>[{readyState:'live',enabled:true}],getTracks:()=>[]},
    getVideoPlaybackQuality:()=>({totalVideoFrames:frames}),
    requestVideoFrameCallback:(cb:()=>void)=>{next=cb;return 1;},
    cancelVideoFrameCallback:()=>{}
  } as unknown as HTMLVideoElement;
  const canvas={width:320,height:240,getContext:():unknown=>({canvas,drawImage(){}}),
    toDataURL:()=>('data:image/jpeg;base64,frame'+frames)};
  const prev=Object.getOwnPropertyDescriptor(globalThis,'document');
  Object.defineProperty(globalThis,'document',{value:{createElement:()=>canvas},configurable:true});
  try{
    camera.request('open',l,true);
    camera.attach(video);
    assert.equal(await camera.nextJpeg(),'frame1');
    const fresh=camera.nextJpeg();
    frames++;next();
    assert.equal(await fresh,'frame2');
    const pending=camera.nextJpeg();
    camera.disconnect();next();
    assert.equal(await pending,undefined);
  }finally{
    camera.reset();
    if(prev)Object.defineProperty(globalThis,'document',prev);
    else Reflect.deleteProperty(globalThis,'document');
  }
});
const origin={x:0,z:0};
const sketch=readFileSync('examples/ESP32-CAM-2WD/ESP32-CAM-2WD.ino','utf8');
test('2WD camera, SD and lens all move with the chassis and face forward',()=>{
  const l=parseBench(carExample('cameraCar',sketch).circuit);
  for(const id of ['espCam','ovLens','microSd'])assert.equal(l.parts[id].deck,'chassisTwo');
  const board=l.parts.espCam;
  assert.equal(board.upright,true);
  assert.equal(board.tilt,18);
  assert.deepEqual(jumperSeat(board,byId.get('CAM D12')!).direction,{x:1,y:0,z:0});
  const eye=new Group();
  poseCameraPart(l,'espCam',eye,'ovLens',13.02);
  assert.ok(new Vector3(0,1,0).applyQuaternion(eye.quaternion).x<-.999);
  const tip=flexPoint(new Vector3(0,6.68,-5.5),Math.PI/2);
  assert.ok(tip.y>15&&tip.z>15);
  const rotated=parseBench(rotatePart(l,'chassisTwo')!);
  assert.equal(rotated.parts.espCam.turn,2);
  assert.equal(rotated.parts.microSd.reader,'espCam');
  assert.equal(rotated.parts.ovLens.host,'espCam');
  assert.equal(rotated.parts.espCam.tilt,18);
  assert.ok(sketch.includes(readFileSync('examples/ESP32-CAM-2WD/index.html','utf8').trim()));
});
test('2WD uses the buck output, retains SD in 1-bit mode and can steer independently',()=>{
  const l=carExample('cameraCar',sketch).circuit;
  function run(a:boolean,b:boolean,reverse=false){
    l.parts.espCam.gpio={12:a?'high':'low',13:b?'high':'low',4:reverse?'high':'low'};
    let charges={};
    const step=()=>solveDC(l,0,0,undefined,undefined,undefined,{},charges,.02);
    for(let i=0;i<35;i++)charges=step().charges;
    const r=step();
    assert.ok(r.esp[0].enabled);
    assert.equal(r.storageCards.get('espCam:254'),l.parts.microSd.cardId);
    return driveSpeed(l,'chassisTwo',key=>r.devices.find(d=>d.key===key)?.rpm??0);
  }
  assert.equal(run(false,false).linear,0);
  assert.ok(run(true,true).linear>200);
  assert.ok(run(false,true).yaw>0);
  assert.ok(run(true,false).yaw<0);
  assert.ok(run(false,false,true).linear< -200);
  assert.ok(!solveDC(removePart(l,'batteryPair')).esp[0].power);
});
test('live feed requires an active sensor, selected source and mounted renderer',()=>{
  const l=cameraKit(),camera=new CameraBridge('espCam');
  let paints=0,encodes=0;
  const canvas={width:320,height:240,getContext:():CanvasRenderingContext2D=>ctx,
    toDataURL:()=>{encodes++;return 'data:image/jpeg;base64,abcd';}};
  const ctx={canvas,drawImage(){}} as unknown as CanvasRenderingContext2D;
  camera.request('open',l,true);
  const off=registerSceneCamera((board,dest)=>{paints++;return board==='espCam'&&dest===ctx;});
  const prev=Object.getOwnPropertyDescriptor(globalThis,'document');
  Object.defineProperty(globalThis,'document',{value:{createElement:()=>canvas},configurable:true});
  try{
    assert.equal(camera.live(ctx),false);
    camera.useScene();
    assert.equal(camera.live(ctx),true);
    assert.equal(camera.liveJpeg(),'abcd');
    assert.equal(camera.liveJpeg(),'abcd');
    assert.deepEqual([paints,encodes],[1,1]);
    camera.request('frame|320|12|1024',l,true);
    camera.request('read|0',l,true);
    assert.equal(camera.openStream('data:image/jpeg;base64,abcd'),undefined,'process every frame by default');
    camera.fastMjpeg=true;
    assert.equal(camera.openStream('different JPEG'),undefined);
    const live=camera.openStream('data:image/jpeg;base64,abcd')!;
    assert.equal(live(),'data:image/jpeg;base64,abcd');
    const before=encodes;
    assert.equal(live(),'data:image/jpeg;base64,abcd');
    assert.equal(encodes,before,'avoid encoding the same frame per subscriber');
    camera.useScene();
    assert.equal(live(),undefined);
    off();
    assert.equal(camera.live(ctx),false);
    camera.reset();
    assert.equal(camera.liveJpeg(),undefined);
    assert.equal(camera.source,'');
  }finally{
    off();
    if(prev)Object.defineProperty(globalThis,'document',prev);
    else Reflect.deleteProperty(globalThis,'document');
  }
});
test('JPEG capture respects the firmware heap budget and retries at lower quality',()=>{
  const camera=new CameraBridge('espCam'),layout=cameraKit();
  const qualities:number[]=[];
  const canvas={width:640,height:480,getContext:()=>ctx,toDataURL:(_type:string,q:number)=>{
    qualities.push(q);
    return 'data:image/jpeg;base64,'+btoa('x'.repeat(q>.7?90000:70000));
  }};
  const ctx={canvas,drawImage(){}} as unknown as CanvasRenderingContext2D;
  const old=Object.getOwnPropertyDescriptor(globalThis,'document');
  Object.defineProperty(globalThis,'document',{value:{createElement:()=>canvas},configurable:true});
  const off=registerSceneCamera(()=>true);
  try{
    camera.request('open',layout,true);
    camera.useScene();
    const length=camera.request('frame|640|12|80000',layout,true)!;
    assert.equal(new DataView(length.buffer,length.byteOffset).getUint32(0,true),70000);
    assert.ok(qualities.length>1);
    assert.equal(camera.request('frame|640|12|100',layout,true),null);
    assert.equal(camera.request('frame|640|12|9999999',layout,true),null);
  }finally{
    off();camera.reset();
    if(old)Object.defineProperty(globalThis,'document',old);
    else Reflect.deleteProperty(globalThis,'document');
  }
});
test('ESP32-CAM pin order, programmer, boot, reset, and onboard white flash',()=>{
  const pins=espPins('espCam');
  assert.equal(boardFor('espCam2'),'esp32cam');
  assert.equal(pins.length,16);
  assert.equal(pins[8].x-pins[0].x,22.86);
  assert.deepEqual(pins.map(p=>p.gpio??p.name),['5V','GND1',12,13,15,14,2,4,'3V3',16,0,'GND2','VCC',3,1,'GND3']);
  const bare=place(emptyBench(),'espCam',origin)!;
  assert.equal(solveDC(bare).esp[0].power,false);
  assert.ok(available(bare,byId.get('CAM D4')!));
  const kit=cameraKit();
  assert.ok(!available(kit,byId.get('CAM D4')!));
  assert.ok(cameraUSB(kit,'espCam'));
  assert.ok(solveDC(kit).esp[0].enabled);
  const press=(name:string)=>solveDC(kit,0,0,undefined,{},new Set(['camMb:'+name])).esp[0];
  assert.ok(press('Boot').bootLow);
  assert.ok(!press('Reset').enabled);
  assert.ok(!solveDC(kit).esp[0].io2);
  kit.parts.espCam.gpio={4:'high'};
  assert.ok(solveDC(kit).esp[0].io2);
  assert.ok(!solveDC(removePart(kit,'camMb')).esp[0].power);
});
test('Camera, lens and SD follow the socket through movement, rotation and save',()=>{
  const layout=place(cameraKit(),'microSd',origin)!;
  const rotated=rotatePart(layout,'espCam')!;
  const moved=parseBench(place(rotated,'espCam',{x:40,z:52}));
  assert.equal(moved.parts.ovLens.x,40);
  assert.equal(moved.parts.camMb.turn,1);
  assert.equal(moved.parts.microSd.reader,'espCam');
  const duplicate=parseBench(duplicateSelection(moved,['espCam'])!.layout);
  assert.equal(accessory(duplicate,'espCam2','ovLens'),'ovLens2');
  assert.equal(accessory(duplicate,'espCam2','camMb'),'camMb2');
  const loose=place(moved,'ovLens',{x:100,z:52})!;
  assert.ok(!loose.parts.ovLens.host);
  assert.equal(accessory(loose,'espCam','ovLens'),undefined);
  const stacked=place(place(emptyBench(),'camMb',origin)!,'espCam',origin)!;
  assert.equal(stacked.parts.camMb.host,'espCam');
  assert.equal(place(stacked,'camMb2',origin),undefined);
});
test('ESP32-CAM breadboard insertion requires detaching the programmer',()=>{
  const layout=cameraKit();
  layout.parts.halfboard={x:100,z:0};
  const at={x:100,z:0};
  assert.ok(!snapMount(layout,'espCam',at));
  const seated=parseBench(snapMount(removePart(layout,'camMb'),'espCam',at));
  assert.equal(seated.parts.espCam.holes?.length,16);
  parseBench(nudgePart(seated,'espCam','ArrowRight'));
});
test('Camera sensor and SD_MMC require attachments, power and available pins',()=>{
  const kit=cameraKit();
  const bridge=new CameraBridge('espCam');
  assert.equal(cameraQuery('radio 63616d7c6f70656e'),'open');
  assert.equal(bridge.request('open',kit,false),null);
  assert.equal(bridge.request('open',kit,true)?.length,0);
  assert.equal(bridge.request('frame|1000000|1',kit,true),null);
  assert.equal(bridge.request('frame|320|12',kit,true),null,'Never save synthetic images when the webcam is off');
  let stopped=false;
  bridge.attach({srcObject:{getTracks:()=>[{stop(){stopped=true}}]}} as unknown as HTMLVideoElement);
  bridge.reset();
  assert.ok(stopped);
  assert.equal(bridge.active,false);
  assert.equal(bridge.request('open',kit,true)?.length,0);
  assert.equal(bridge.request('read|0',removePart(kit,'ovLens'),true),null);
  assert.equal(solveDC(kit).storageCards.size,0);
  const card=place(kit,'microSd',origin)!;
  assert.equal(solveDC(card).storageCards.size,2);
  card.parts.espCam.gpio={4:'high'};
  assert.equal(solveDC(card).storageCards.size,1);
  assert.equal(solveDC(card).storageCards.get('espCam:254'),card.parts.microSd.cardId);
  assert.equal(solveDC(removePart(card,'camMb')).storageCards.size,0);
  const code=peripheralHeaders('#include <esp_camera.h>\n#include "SD_MMC.h"\n#include <SD.h>','sdcode','camcode');
  assert.equal(code.match(/#define PINFLOW_SIM_STORAGE_INCLUDED\nsdcode/g)?.length,2);
  assert.ok(code.includes('camcode')&&code.includes('PFMMC'));
});
