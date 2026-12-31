// node scripts/verify-camera.mjs --prepare .verification/Camera.ino
// Compile the prepared sketch with esp-speed and PINFLOW_BENCH_BOARD=espCam.
// node scripts/verify-camera.mjs <runner> <PICSimLab folder> <camera + SD_MMC merged.bin>
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';
// Add --rover to either command for the 2WD Wi-Fi example.
const [runner,runtime,firmware]=process.argv.slice(2);
const gestureLcd=process.argv.includes('--gesture-lcd');
const gestures=gestureLcd||process.argv.includes('--gestures');
const rover=process.argv.includes('--rover');
const controller=rover&&process.argv.includes('--controller');
if(runner==='--prepare'){
 const {readFileSync:read,writeFileSync:write}=await import('node:fs');
 const {peripheralHeaders}=await import('../src/boards/esp/peripheralHeaders.ts');
 const name=gestureLcd?'ESP32-CAM-Gestures-LCD':gestures?'ESP32-CAM-Gestures':rover?'ESP32-CAM-2WD':'ESP32-CAM';
 const example=read(`examples/${name}/${name}.ino`,'utf8');
 const source=example.replace('esp_camera_fb_return(frame);',`
    if(frame->len>4 && frame->buf[0]==255 && frame->buf[1]==216 && frame->buf[frame->len-1]==217)
      Serial.println("FRAME PASS");
    esp_camera_fb_return(frame);
    if(SD_MMC.begin("/sdcard",true))Serial.println("CARD PASS");`);
 write(runtime,peripheralHeaders(rover?example:source,read('src/storage/PinFlowSD.h','utf8'),read('src/boards/esp/Camera.h','utf8')));
 process.exit(0);
}
const {chromium}=createRequire(import.meta.url)('playwright-core');
const browser=await chromium.launch({executablePath:process.env.PINFLOW_CHROMIUM,args:['--use-fake-device-for-media-stream=fps=30','--use-fake-ui-for-media-stream']});
const key='espCam';let child;
try{
 const page=await browser.newPage();
 await page.route('http://localhost/**',r=>r.fulfill({body:'<html></html>',contentType:'text/html'}));
 page.on('console',c=>console.log(c.text()));
 await page.goto('http://localhost/');
 const js=await build({stdin:{resolveDir:process.cwd(),contents:`

 import {cardDirectory,readCardFile} from './src/storage/cardStorage.ts';
 import {wifiPage} from './src/preview/radio/wifiPage.ts';
 import {carExample,driveSpeed} from './src/robotics/car.ts';
 import {RadioNetwork} from './src/preview/radio/radio.ts';
 import {cameraKit,gestureLcdKit,parseBench,place} from './src/circuit/bench.ts';
 import {cameraExchange} from './src/boards/esp/cameraExchange.ts';
 import {CameraBridge,cameraQuery,cameraPreview} from './src/boards/esp/cameraBridge.ts';
 import {espFirmware} from './src/boards/esp/espFirmware.ts';
 import {solveDC} from './src/electronics/dc.ts';
 import {SdBridge,radioQuery,radioReply} from './src/storage/sdBridge.ts';
 window.init=async key=>{
   const rover=${rover};
   const l=parseBench(${gestureLcd}?gestureLcdKit():${gestures}?cameraKit():rover?carExample("cameraCar","test").circuit:place(cameraKit(),'microSd',{x:0,z:0}));
   window.rows=()=>cpu.receive([]).lcd.lcd?.rows;
   const air=new RadioNetwork();
   air.add(key,key);
   let moved=false,reversed=false,yaw=0;
   window.motorStatus=()=>({moved,reversed,yaw});
   window.connect=()=>{
     if(!air.connectWifi('Rover-CAM','rover2026'))return false;
     const view=wifiPage(air,'http://192.168.4.1/');
     air.devices.get(key).previewJpeg=()=>camera.nextJpeg();
     air.devices.get(key).wake=()=>window.wakeBench(air.takeControl(key));
     window.handleRequest=(path,method)=>view.request(method,path,'');
     return true;
   };
   window.listening=()=>air.devices.get(key).ports.has(80);
   window.startWeb=async()=>{
     const url="http://192.168.4.1/";
     if(!air.connectWifi("Rover-CAM","rover2026"))throw Error("No AP");
     const home=await air.request(url);
     if(!home.body.includes("Camera feed"))throw Error("Missing index: "+home.body.slice(0,90));
     for(let i=0;i<2;i++){
       const response=await air.request(url+"frame?n="+i);
       if(response.status!==200||'data:image/jpeg;base64,'+response.body!==cameraPreview(key))
          throw Error("Invalid JPEG response "+response.status+" "+response.body.slice(0,32));
       const cmd=i?"B":"F";
       const drive=await air.request(url+"drive?dir="+cmd,"POST");
       if(drive.status!==200||drive.body!==cmd)throw Error("Drive failed");
       await new Promise(resolve=>setTimeout(resolve,140));
       const stop=await air.request(url+"drive?dir=S","POST");
       if(stop.body!=="S")throw Error("Stop failed");
       const photo=await air.request(url+"photo","POST");
       if(photo.body!=="Saved /capture-"+(i+1)+".jpg")throw Error("Snapshot: "+photo.body);
     }
     if(!moved||!reversed)throw Error('Missing motor direction '+moved+'/'+reversed);
     window.complete=true;
   };
   const camera=new CameraBridge(key),sd=new SdBridge(key,true,console.log);
   const video=document.createElement('video');
   video.muted=true;
   video.srcObject=await navigator.mediaDevices.getUserMedia({audio:false,video:true});
   await video.play();
   const cpu=espFirmware(key),drive={key,esp:cpu.receive([]).esp,outputs:0,driven:0};
   window.gesture=()=>cpu.writeBytes(new TextEncoder().encode("GESTURE:Thumb_Up\\n"));
   window.verify=async()=>{
     const img=new Image();
     const files=await cardDirectory(l.parts.microSd.cardId);
     if(rover&&files.length!==2)throw Error('Expected two files');
     const photo=files.find(f=>f.name===(rover?'capture-2.jpg':'capture.jpg'));
     if(!photo)throw Error('Photo missing on SD');
     const blob=await readCardFile(photo);
     const bytes=new Uint8Array(await blob.arrayBuffer());
     if(!${controller}&&'data:image/jpeg;base64,'+btoa(String.fromCharCode(...bytes))!==cameraPreview(key))throw Error('Saved file and camera frame differ');
     img.src=URL.createObjectURL(new Blob([bytes],{type:'image/jpeg'}));
     await img.decode();
     return [img.naturalWidth,img.naturalHeight];
   };
   window.tick=async lines=>{
     if(camera.active&&lines.some(line=>cameraQuery(line)!==undefined)){
       lines=await cameraExchange(lines,window.pumpCamera,query=>camera.request(query,l,true),()=>true);
     }
     drive.esp=cpu.receive(lines).esp;
     const result=solveDC(l,0,0,undefined,{},undefined,{}, {},undefined,undefined,undefined,[drive]);
     if(rover)yaw=driveSpeed(l,'chassisTwo',id=>result.devices.find(d=>d.key===id)?.rpm??0).yaw;
     if(result.devices.filter(d=>d.kind==="ttMotor"&&d.rpm>0).length===2)moved=true;
     if(result.devices.filter(d=>d.kind==="ttMotor"&&d.rpm<0).length===2)reversed=true;
     let out='';
     for(const line of lines){
       const query=cameraQuery(line),card=radioQuery(line);
       if(query!==undefined){
         out+=radioReply(camera.request(query,l,result.esp[0]?.enabled));
         if(query==='open'){
           if(camera.request('frame|320|12',l,true)!==null)throw Error('Unexpected frame before consent');
           camera.attach(video);
         }
       }
       if(card!==undefined)out+=radioReply(await sd.request(card,result));
       else if(query===undefined&&line.startsWith('radio '))air.receive(key,line.slice(6));
     }
     return out+cpu.exchange(result).input+air.take(key);
   }
 }`},bundle:true,write:false});
 await page.addScriptTag({content:js.outputFiles[0].text});
 const lines=[],edges=[];
 let notify,urgent=false;
 function wake(){
   urgent=true;
   notify?.();
 }
 await page.exposeFunction('wakeBench',packet=>{
   if(packet)child.stdin.write(packet);
   wake();
 });
 await page.exposeFunction('pumpCamera',input=>{
   if(input)child.stdin.write(input);
   return lines.splice(0);
 });
 await page.evaluate(k=>window.init(k),key);
 const start=Date.now();
 let text='';
 child=spawn(resolve(runner),['--pinflow-qemu',resolve(runtime),resolve(firmware)],{stdio:['pipe','pipe','inherit']});
 createInterface({input:child.stdout}).on('line',line=>{
   if(line.startsWith('serial '))text+=String.fromCharCode(parseInt(line.slice(7),16));
   if(controller&&/^gpio (12|13) [01]$/.test(line))edges.push({line,time:Date.now()});
   if(controller&&line.startsWith('radio '))wake();
   if(gestures&&launched){
     if(line==='gpio 4 1')lit=true;
     if(lit&&line==='gpio 4 0')pulse=true;
   }
   lines.push(line);
 });
 async function runController(){
   const web=await browser.newPage({viewport:{width:420,height:740}});
   const requests=[];
   assert.ok(await page.evaluate(()=>window.connect()));
   await web.route('http://192.168.4.1/**',async route=>{
     const req=route.request(),url=new URL(req.url());
     const path=url.pathname+url.search;
     const r=await page.evaluate(([path,method])=>window.handleRequest(path,method),[path,req.method()]);
     requests.push([path,r.status]);
     await route.fulfill({status:r.status,contentType:r.type,body:r.body});
   });
   await web.goto('http://192.168.4.1/');
   await web.locator('#state[data-live=true]').waitFor();
   await web.evaluate(()=>{
     window.timing={};
     window.frames=[];
     // Count decoded frames rather than completed network requests.
     const view=document.querySelector('#view');
     let last='';
     view.addEventListener('load',()=>{
       window.frames.push({time:Date.now(),changed:last!==view.src});
       last=view.src;
     });
     for(const kind of ['keydown','keyup'])document.addEventListener(kind,e=>{
       window.timing[kind+e.key]=Date.now();
     },true);
   });
   const fw=web.locator('[data-command="F"]');
   await fw.hover();await web.mouse.down();
   await page.waitForFunction(()=>window.motorStatus().moved);
   await web.mouse.up();
   assert.equal(await web.locator('#command').innerText(),'STOP');
   await web.keyboard.down('s');
   await page.waitForFunction(()=>window.motorStatus().reversed);
   await web.keyboard.press('Space');await web.keyboard.up('s');
   assert.equal(await web.locator('#command').innerText(),'STOP');
   const turns=process.argv.includes('--sustained')?60:process.argv.includes('--stress')?12:2;
   const measurements=[];
   for(let n=0;n<turns;n++){
     const i=n%2,arrow=i?'ArrowRight':'ArrowLeft';
     const t=performance.now();
     const firstEdge=edges.length;
     await web.keyboard.down(arrow);
     await page.waitForFunction(sign=>window.motorStatus().yaw*sign>0,i===0?-1:1,{timeout:3000});
     const latency=performance.now()-t;
     await delay(900);
     await web.keyboard.up(arrow);
     const released=performance.now();
     await page.waitForFunction(()=>window.motorStatus().yaw===0,null,{timeout:2000});
     const {timing,frames}=await web.evaluate(()=>({timing:window.timing,frames:window.frames.splice(0)}));
     const startTime=timing['keydown'+arrow],endTime=timing['keyup'+arrow];
     const active=frames.filter(f=>f.time>=startTime&&f.time<endTime);
     const fps=1000*active.length/(endTime-startTime);
     measurements.push({duration:endTime-startTime,frames:active.length,fresh:active.filter(f=>f.changed).length});
     const pin=i===0?12:13;
     const changes=edges.slice(firstEdge);
     const rise=changes.findIndex(e=>e.line==='gpio '+pin+' 1');
     const fall=changes.findIndex((e,n)=>n>rise&&e.line==='gpio '+pin+' 0');
     assert.ok(rise!==-1&&fall>rise,'Expected GPIO edges on pin '+pin);
     Object.assign(measurements[n],{down:changes[rise].time-startTime,up:changes[fall].time-endTime});
     console.log(arrow,'DOM to QEMU GPIO',changes[rise].time-timing['keydown'+arrow],'ms, release',changes[fall].time-timing['keyup'+arrow],'ms');
     console.log(arrow,Math.round(latency),'ms to steer,',Math.round(performance.now()-released),'ms release,',fps.toFixed(1),'preview fps');
     if(n>=2)continue;
     await web.locator('#photo').click();
     await web.locator('#message').filter({hasText:'Saved /capture-'+(i+1)+'.jpg'}).waitFor({timeout:14000});
   }
   assert.ok(requests.filter(([path])=>path.startsWith('/frame')).length>=2);
   assert.ok(requests.every(([,status])=>status===200),JSON.stringify(requests));
   if(process.argv.includes('--stale')){
     await page.evaluate(async()=>{
       await window.handleRequest('/drive?dir=S&from=qa&seq=2','POST');
       const late=await window.handleRequest('/drive?dir=L&from=qa&seq=1','POST');
       if(late.body!=='Ignored'||window.motorStatus().yaw!==0)throw Error('Stale heartbeat moved rover');
     });
   }
   const samples=measurements.flatMap(m=>[m.down,m.up]).sort((a,b)=>a-b);
   const sum=k=>measurements.reduce((acc,m)=>acc+m[k],0);
   console.log('Control samples',samples.length,'p50',samples[Math.ceil(samples.length*.5)-1],'p95',samples[Math.ceil(samples.length*.95)-1],'max',samples.at(-1),'ms. Decoded FPS',(1000*sum('frames')/sum('duration')).toFixed(2),'changed FPS',(1000*sum('fresh')/sum('duration')).toFixed(2));
   console.log('Live controller PASS',requests.length,'requests');
   await web.unrouteAll({behavior:'ignoreErrors'});
   await web.close();
   await page.evaluate(()=>{window.complete=true});
 }
 let launched=false,webError,lit=false,pulse=false;
 const timeout=process.argv.includes('--sustained')?180000:60000;
 while(Date.now()-start<timeout && child.exitCode===null && !/CARD PASS|Guru Meditation/.test(text)){
   if(gestures){
     if(!launched&&text.includes('Waiting for GESTURE lines')){
       launched=true;
       await page.evaluate(()=>window.gesture());
     }
     if(pulse&&text.includes('Hand: Thumb_Up'))break;
   }
   if(rover&&!launched&&await page.evaluate(()=>window.listening())){
     launched=true;
     await delay(80);
     void (controller?runController():page.evaluate(()=>window.startWeb())).catch(e=>{webError=e});
   }
   if(webError)throw webError;
   if(launched&&await page.evaluate(()=>window.complete))break;
   urgent=false;
   const data=await page.evaluate(lines=>window.tick(lines),lines.splice(0));
   if(data)child.stdin.write(data);
   if(!urgent)await new Promise(resolve=>{
     const timer=setTimeout(resolve,15);
     notify=()=>{clearTimeout(timer);resolve();};
   });
   notify=undefined;
 }
 console.log(key,text.slice(-270));

 if(gestures){
   assert.match(text,/Hand: Thumb_Up/);
   if(gestureLcd){
     const rows=await page.evaluate(()=>window.rows());
     console.log('LCD',rows);
     assert.equal(rows?.[1]?.trim(),'Thumb Up');
   }
   assert.ok(pulse,'Missing flash pulse on GPIO4');
 }else if(rover)assert.ok(await page.evaluate(()=>window.complete),'Web test timed out');
 else assert.match(text,/Camera ready[\s\S]*JPEG 320x240[\s\S]*Saved \/capture.jpg[\s\S]*FRAME PASS[\s\S]*CARD PASS/);
 if(!gestures)assert.deepEqual(await page.evaluate(()=>window.verify()),[320,240]);
}finally{
  child?.kill();
  // Pending frames can outlive their source page and hide the assertion that failed.
  for(const context of browser.contexts()){
    for(const p of context.pages())await p.unrouteAll({behavior:'ignoreErrors'});
  }
  await browser.close();
}
