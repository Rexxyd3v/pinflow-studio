// Run from the repository root with Playwright Core and Chromium installed.
// PINFLOW_CHROMIUM overrides the bundled browser path.
import {mkdirSync,readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {build} from 'esbuild';

const {chromium}=createRequire(import.meta.url)('playwright-core');
mkdirSync('.verification',{recursive:true});
const js=await build({stdin:{contents:"import {createBench} from './src/circuit/scene/benchScene.ts';import {emptyBench} from './src/circuit/bench.ts';import {solveDC} from './src/electronics/dc.ts';window.solveDC=solveDC;window.createBench=createBench;window.emptyBench=emptyBench;",resolveDir:process.cwd()},bundle:true,write:false,format:'esm',resolveExtensions:['.ts','.js','.tsx','.mjs']});
// Optional Uno and Nano Blink hex paths enable a simultaneous AVR worker run.
const firmware=process.argv.slice(2).map(path=>readFileSync(path,'utf8'));
if(firmware.length&&firmware.length!==2)throw Error('Pass both Uno and Nano Blink hex files.');
const worker=firmware.length?await build({entryPoints:['src/boards/avr/uno.worker.ts'],bundle:true,write:false}):null;
const browser=await chromium.launch({
  executablePath:process.env.PINFLOW_CHROMIUM||undefined,
  args:['--enable-unsafe-swiftshader']
});
try{
const page=await browser.newPage({viewport:{width:920,height:550}});
const errors=[];
page.on('pageerror',e=>errors.push(e.message));
page.on('console',c=>{if(c.type()==='error')console.log(c.text().slice(0,150))});
await page.route('http://localhost/**',r=>{
 const file=decodeURIComponent(new URL(r.request().url()).pathname);
 if(/^\/PinFlow-3D\/[^/]+\.glb$/.test(file))return r.fulfill({body:readFileSync('.'+file)});
 if(file==='/scene.js')return r.fulfill({body:js.outputFiles[0].text,contentType:'text/javascript'});
 return r.fulfill({body:'<body style="margin:0"><canvas style="width:920px;height:550px"></canvas><script type=module src="/scene.js"></script></body>',contentType:'text/html'});
});
await page.goto('http://localhost/');
await page.evaluate(async()=>{
 const l=emptyBench();
 Object.assign(l.parts,{fullboard:{x:42,z:0},uno:{x:-90,z:-38},nano:{x:-90,z:36}});
 const canvas=document.querySelector('canvas');
 await new Promise((resolve,reject)=>{
   window.model=createBench(canvas,l,resolve,()=>reject(Error('asset error')));
   setTimeout(()=>reject(Error('load timeout')),45000);
 });
 window.model.fit();
 window.layout=l;
});
if(worker)await page.evaluate(async({src,firmware})=>{
 const url=URL.createObjectURL(new Blob([src],{type:'text/javascript'}));
 window.samples=[0,0];
 window.lights=[false,false];
 await Promise.all(firmware.map((hex,i)=>new Promise((resolve,reject)=>{
   const cpu=new Worker(url);
   cpu.onerror=event=>reject(Error(event.message));
   cpu.onmessage=({data})=>{
     if(data.error)return reject(Error(data.error));
     if(data.outputs===undefined)return;
     const on=!!(data.outputs&(1<<13));
     if(on!==lights[i])samples[i]++;
     lights[i]=on;
     if(i)model.espLamps([{key:'nano',kind:'nano',power:true,enabled:true,aux:on}],true);
     else model.illuminate(on,new Map(),new Set());
     if(samples[i]>=2)resolve();
   };
   cpu.postMessage({hex});
 })));
 URL.revokeObjectURL(url);
},{src:worker.outputFiles[0].text,firmware});
for(const background of ['#191a1d','#f9fafb']){
 const elapsed=await page.evaluate(async bg=>{
   document.body.style.background=bg;
   model.zoom(.99);await new Promise(requestAnimationFrame);const start=performance.now();
   for(let i=0;i<8;i++){model.zoom(i%2?.99:1/.99);await new Promise(requestAnimationFrame);}
   return (performance.now()-start)/8;
 },background);
 console.log(background,elapsed,await page.evaluate(()=>document.querySelector('canvas').width));
 await page.waitForTimeout(550);await page.waitForFunction(()=>document.querySelector("canvas").width===920);
 await page.evaluate(()=>new Promise(requestAnimationFrame));
 console.log('settled',await page.evaluate(()=>document.querySelector('canvas').width));
 await page.screenshot({path:'.verification/render-'+(worker?'live-':'')+background.slice(1)+'.png'});
}
if(worker){
 const changes=await page.evaluate(()=>samples);
 if(changes.some(n=>n<3))throw Error('Blink did not continue through zoom.');
 console.log('D13 changes during live test',changes);
}else console.log('idle QA',await page.evaluate(async()=>{
 const gl=document.querySelector('canvas').getContext('webgl2');
 let draws=0;
 for(const name of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced']){
   const original=gl[name];
   gl[name]=function(...args){draws++;return original.apply(this,args)};
 }
 const next=()=>new Promise(requestAnimationFrame);
 function tick(on){
   model.espLamps([{key:'nano',kind:'nano',power:true,enabled:true,aux:on}],true);
   model.powerDevices([],true);
   model.illuminate(on,new Map(),new Set());
   model.pressButtons(new Set());
   model.paintRgb(new Map());
 }
 tick(false);await next();draws=0;
 for(let i=0;i<12;i++){tick(false);model.positionLabels();await next();}
 const idle=draws;
 tick(true);await next();const active=draws-idle;
 if(idle||!active)throw Error(JSON.stringify({idle,active}));
 return {idle,active};
}));
if(!worker)console.log('dense wiring',await page.evaluate(async()=>{
 const l={...layout,flat:true,wires:Array.from({length:30},(_,i)=>({
   a:'BBF A'+(i*2+1),b:'BBF J'+(i*2+1),color:'#1266ee'
 }))};
 const next=()=>new Promise(requestAnimationFrame);
 const preview=i=>model.update(l,{wire:{a:'BBF A62',b:'',color:'#bb1321'},point:model.position('BBF J'+(i+1))});
 preview(0);await next();
 const begin=performance.now();
 for(let i=1;i<=12;i++)preview(i*2);
 const dragMs=(performance.now()-begin)/12;
 await next();
 model.update(l);model.mark(0);await next();
 model.mark(-1);model.update({...l,wires:[]});await next();
 return {wires:l.wires.length,dragMs};
}));
if(!worker)console.log('animation',await page.evaluate(async l=>{
  model.update(l);model.fit();
  const next=()=>new Promise(requestAnimationFrame);
  await next();await new Promise(r=>setTimeout(r,500));await next();
  const targets=new Map([['servo',130],['servo2',30],['servo3',155],['servo4',10]]);
  const start=performance.now();
  model.driveServos(targets);
  let frames=0;
  while([...targets].some(([key,value])=>model.servoAngle(key)!==value)){
    if(++frames>45)throw Error('Servo animation stalled');
    await next();
  }
  const msPerFrame=(performance.now()-start)/frames;
  const settle=async predicate=>{
    for(let i=0;i<45;i++){await next();if(predicate())return;}
    throw Error('Arm failed to reach target or obstacle');
  };
  await settle(()=>document.querySelector('canvas').width===920);
  const pose=new Map([['servo',90],['servo2',90],['servo3',90],['servo4',90]]);
  model.driveServos(pose);
  await settle(()=>[...pose].every(([key,value])=>model.servoAngle(key)===value));
  model.update({...l,parts:{...l.parts,wheel:{x:-78,z:-22}}});
  pose.set('servo3',0);model.driveServos(pose);
  await settle(()=>model.motionState().armContacts.get(2)==='wheel');
  const stopped=model.servoAngle('servo3');
  if(stopped<=0)throw Error('Elbow passed through wheel');
  pose.set('servo3',90);model.driveServos(pose);
  await settle(()=>model.servoAngle('servo3')===90&&!model.motionState().armContacts.size);
  model.update(l);
  pose.set('servo3',0);model.driveServos(pose);
  await settle(()=>model.servoAngle('servo3')===0);
  return {frames,msPerFrame,stopped,cleared:true};
},JSON.parse(readFileSync('examples/4dof-robot-arm.pinflow.json')).circuit));
if(!worker){
 const {duplicateSelection}=await import('../src/circuit/selection.ts');
 const {parseBench}=await import('../src/circuit/bench.ts');
 const kit=JSON.parse(readFileSync('examples/2wd-robot-car.pinflow.json')).circuit;
 const twin=duplicateSelection(parseBench(kit),['chassisTwo']).layout;
 console.log('fleet',await page.evaluate(async l=>{
   l.physics={lineTrack:true};
   model.update(l);model.fit(true);
   const frame=()=>new Promise(requestAnimationFrame);
   await frame();
   const points=()=>['SCL','U2 SCL'].map(k=>model.position(k).x);
   const start=points();
   const signals=[1,2,3,4].map(n=>({key:n===1?'ttMotor':'ttMotor'+n,kind:'ttMotor',rpm:n<3?30:-60}));
   model.powerDevices(signals,true);
   for(let i=0;i<20;i++)model.stepTrack(.01,signals);
   await frame();
   const travel=points().map((x,i)=>x-start[i]);
   if(travel[0]>=-10||travel[1]<=20)throw Error('Independent drives failed '+travel);
   const cars=model.motionState().vehicles;
   if(cars.size!==2)throw Error('Expected two vehicle frames');
   for(const v of cars.values()){
     if(v.root.children.filter(c=>c.isMesh&&c.geometry.type==='TubeGeometry').length!==l.wires.length/2)
       throw Error('Jumper did not travel with its chassis');
   }
   model.update({...l,parts:{...l.parts,led2:{x:500,z:500}}});
   if(points().some((x,i)=>Math.abs(x-start[i]-travel[i])>1e-6))throw Error('Pose lost on edit');
   model.resetMotion();await frame();
   if(points().some((x,i)=>Math.abs(x-start[i])>1e-6))throw Error('Reset failed');
   const wired={...l,wires:[...l.wires,{a:'D10',b:'U2 D10',color:'#aa0044'}]};
   model.update(wired);
   model.stepTrack(.1,signals);
   if(points().some((x,i)=>Math.abs(x-start[i])>1e-6))throw Error('Cross-deck cable ignored');
   model.update(l);model.stepTrack(.1,signals);
   if(points().some((x,i)=>Math.abs(x-start[i])<1))throw Error('Failed to release tether');
   for(let i=0;i<120;i++)model.stepTrack(.02,signals);
   model.fit(true,'',true);
   const inFrame=()=>['SCL','U2 SCL'].map(id=>model.position(id).project(model.controls.object));
   if(inFrame().some(p=>Math.max(Math.abs(p.x),Math.abs(p.y))>1))throw Error('Fit missed a moving vehicle');
   model.fit(true,'chassisTwo2');
   const followed=model.controls.target.x;
   model.stepTrack(.1,signals);
   if(model.controls.target.x<=followed)throw Error('Did not follow vehicle 2');
   const other=points()[1];
   model.resetMotion('chassisTwo');
   if(Math.abs(points()[0]-start[0])>.001||points()[1]!==other)throw Error('Selective reset failed');
   model.powerDevices([],false);await frame();
   if(points().some((x,i)=>Math.abs(x-start[i])>1e-6))throw Error('Stop failed');
   model.update(emptyBench());await frame();
   if(model.motionState().vehicles.size)throw Error('Stale vehicle');
   return {travel,reset:true,tether:true};
 },twin));
 console.log('drive regression',await page.evaluate(async l=>{
   l.physics={lineTrack:true};
   l.parts.parcel={x:-150,z:0};
   model.update(l);
   const car=()=>model.motionState().vehicles.get('chassisTwo');
   let charge={};
   const tick=()=>{
     const result=solveDC(l,0,0,undefined,{},undefined,{},charge,.02,undefined,undefined,[{key:'uno',driven:184,outputs:40}]);
     model.stepTrack(.02,result.devices);
     charge={...result.charges,'chassisTwo:blocked':Number(car().collision)};
   };
   for(let i=0;i<35;i++)tick();
   if(!car().collision)throw Error('Expected collision');
   const before=car().pose.x;
   l={...l,parts:{...l.parts}};
   delete l.parts.parcel;
   model.update(l);
   for(let i=0;i<25;i++)tick();
   if(car().collision||car().pose.x>before-10)throw Error('Motor remained stalled');
   model.powerDevices([],false);
   model.update({...l,physics:{}});
   await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
   const raf=window.requestAnimationFrame,queue=[];
   window.requestAnimationFrame=callback=>queue.push(callback);
   await new Promise(r=>raf(r));
   let time=performance.now();
   performance.now=()=>time;
   function trial(fps){
     model.resetMotion();
     const signals=['ttMotor','ttMotor2'].map(key=>({key,kind:'ttMotor',rpm:120}));
     model.powerDevices(signals,true);
     const start=car().pose.x;
     for(let i=0;i<fps;i++){
       time+=1000/fps;
       for(const cb of queue.splice(0))cb(time);
     }
     return start-car().pose.x;
   }
   try{
     const fast=trial(25),slow=trial(10);
     if(fast<100||Math.abs(fast-slow)>1)throw Error('FPS-dependent drive '+fast+' / '+slow);
     return {unstalled:true,mm25fps:fast,mm10fps:slow};
   }finally{
     delete performance.now;window.requestAnimationFrame=raf;
     model.powerDevices([],false);
     for(const cb of queue.splice(0))raf(cb);
   }
 },parseBench(kit)));
}
await page.evaluate(()=>model.dispose());
if(errors.length)throw new Error(errors.join('\n'));
}finally{await browser.close();}
