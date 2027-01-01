// Windows smoke test. Requires Playwright Core, the Arduino AVR core and SD library.
// Use a separate WebView2 profile so recovery and virtual files stay isolated.
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {readFileSync,mkdtempSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {createServer} from 'node:net';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright-core');
const exe=resolve(process.argv[2]||'src-tauri/target/release/pinflow-studio-3d.exe');
mkdirSync('.verification',{recursive:true});
const profile=mkdtempSync(resolve('.verification/avr-webview-'));
const errors=[];
async function session(check){
  const server=createServer();
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const {port}=server.address();
  await new Promise(resolve=>server.close(resolve));
  const app=spawn(exe,[],{windowsHide:true,env:{...process.env,WEBVIEW2_USER_DATA_FOLDER:profile,
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:'--remote-debugging-address=127.0.0.1 --remote-debugging-port='+port}});
  let browser,page;
  try{
    for(let i=0;i<100&&!page;i++){
      await wait(350);
      assert.equal(app.exitCode,null);
      if(!browser)browser=await chromium.connectOverCDP('http://127.0.0.1:'+port,{timeout:1800}).catch(()=>null);
      page=browser?.contexts().flatMap(c=>c.pages()).find(p=>p.url().includes('tauri.localhost'));
    }
    assert.ok(page,'WebView2 failed to start');
    await page.bringToFront();
    page.setDefaultTimeout(45000);
    page.on('dialog',d=>d.accept());
    page.on('pageerror',e=>errors.push(e.message));
    const button=name=>page.getByRole('button',{name,exact:true}).first();
    const open=async name=>{
      const path='examples/'+name+'.pinflow.json';
      const project=JSON.parse(readFileSync(path));
      await page.locator('input[type=file][accept*=".json"]').first().setInputFiles(path);
      await page.locator('.file-name').filter({hasText:project.name}).waitFor();
      await page.locator('.bench-view canvas').first().waitFor();
      await page.locator('.bench-status').first().waitFor({state:'hidden'});
      await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true)))));
      console.log('loaded',name);
    };
    await check(page,button,open);
    assert.deepEqual(errors,[]);
  }catch(e){
    if(page)await page.screenshot({path:profile+'/error.png',timeout:5000}).catch(()=>{});
    if(page)console.error((await page.locator('body').innerText({timeout:2500}).catch(()=>'' )).slice(-800));
    throw e;
  }finally{
    await browser?.close().catch(()=>{});
    if(app.exitCode===null)app.kill();
    await wait(1800);
  }
}
async function readLog(page){
  return page.evaluate(async()=>{
    const request=r=>new Promise((res,rej)=>{r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});
    const db=await request(indexedDB.open('pinflow-microsd',1));
    try{
      if(!db.objectStoreNames.contains('contents'))return '';
      const data=await request(db.transaction('contents').objectStore('contents').getAll());
      return (await Promise.all(data.map(blob=>blob.text()))).join('');
    }finally{db.close();}
  });
}
async function showViewControls(page){
  const toggle=page.getByRole('button',{name:'Show view controls',exact:true});
  if(await toggle.isVisible())await toggle.click();
}
async function selectCodeBoard(page,key,name){
  const picker=page.getByRole('combobox',{name:'Board sketch',exact:true});
  if(await picker.isVisible())await picker.selectOption(key);
  else await page.locator('.sketch-tabs [title="'+name+'"]').click();
  await page.locator('.sketch-switch[title="'+name+'"]').waitFor({state:'attached'});
}
async function checkBoards(page,button,open){
  await open('three-avr');
  await button('Hybrid').click();
  const panel=page.locator('dialog.pair-dialog[open]');
  const rows=panel.locator('.board-run');
  const status=async n=>{
    for(let i=0;i<180;i++){
      if(!await panel.count())await button('Hybrid').click();
      const current=await rows.locator('small').allTextContents();
      if(i%40===39)console.log('boards',current);
      if(current.length===3&&current.filter(s=>s==='Running').length===n&&!current.some(s=>s.startsWith('Starting')))return;
      await wait(500);
    }
    throw Error((await panel.innerText()).slice(0,350));
  };
  await panel.getByText('Run all',{exact:true}).click();
  await status(3);
  if(!await panel.locator('details[open]').count())await panel.locator('summary').first().click();
  await page.waitForFunction(()=>{
    const log=document.querySelector('.pair-dialog details').innerText;
    return /UNO [01][01]/.test(log)&&/SECOND [01]/.test(log)&&/NANO [01]/.test(log);
  });
  const outputs=()=>panel.locator('details').first().innerText();
  const initial=await outputs();
  for(const label of [/UNO [01][01]/,/SECOND [01]/,/NANO [01]/])assert.match(initial,label);
  const duration=Number(process.env.PINFLOW_SOAK_SECONDS||0);
  const until=Date.now()+duration*1000;
  let ticks=0;
  while(Date.now()<until){
    const before=await outputs();
    await wait(Math.min(5000,Math.max(1000,until-Date.now())));
    assert.deepEqual(await rows.locator('small').allTextContents(),['Running','Running','Running']);
    await page.waitForFunction(last=>document.querySelector('.pair-dialog details').innerText!==last,before,{timeout:5000});
    assert.deepEqual(errors,[]);
    if(++ticks%6===0)console.log('Live desktop',ticks,'samples, heap MiB',await page.evaluate(()=>Math.round(performance.memory.usedJSHeapSize/1048576)));
  }
  for(let i=0;i<3;i++){
    const row=rows.nth(i);
    const click=text=>row.locator('button').filter({hasText:text}).click();
    await click('Stop');await status(2);
    assert.equal(await row.locator('small').innerText(),'Stopped');
    const before=await outputs();
    await page.waitForFunction(s=>document.querySelector('.pair-dialog details').innerText!==s,before);
    await click('Run');await status(3);
    await click('Reset');await status(3);
    await row.getByText('Running',{exact:true}).waitFor();
    console.log('stop, restart, reset',await row.locator('strong').innerText());
  }
  await button('Done').click();
  await button('Code').click();
  const lit=page.locator('.sketch-switch option').filter({hasText:'· Running'});
  await page.locator('.sketch-switch option').nth(2).waitFor({state:'attached'});
  assert.equal(await lit.count(),3);
  for(const [key,name] of [['uno','Arduino Uno R3'],['uno2','Arduino Uno R3 #2'],['nano','Arduino Nano']]){
    await selectCodeBoard(page,key,name);
    await button('Stop tab').click();
    await button('Run tab').waitFor();
    assert.equal(await lit.count(),2);
    await button('Run tab').click();
    await button('Stop tab').waitFor();
    assert.equal(await lit.count(),3);
    await page.locator('.source-bar .run-tab').click();
    await page.locator('.status .truncate').filter({hasText:'3/3 running'}).waitFor();
    console.log('code tab OK',name);
  }
  await button('Hybrid').click();
  await status(3);
  await panel.getByText('Stop all',{exact:true}).click();await status(0);
  await button('Done').click();
}
async function checkSD(page,button,open){
  await open('SDLog');
  await button('Run simulation').click();
  for(let i=0;i<100;i++){
    await wait(500);
    const ready=await page.evaluate(async()=>!!(await indexedDB.databases()).find(d=>d.name==='pinflow-microsd'));
    if(ready&&(await readLog(page)).includes('Sample'))break;
  }
  assert.match(await readLog(page),/Start\r?\nSample/);
  await button('Stop simulation').click();
  console.log('SDLog committed');
}
async function checkArmUpgrade(page,button){
  const project=JSON.parse(readFileSync('examples/4dof-robot-arm.pinflow.json'));
  const {parts,wires}=project.circuit;
  delete parts.batteryPair;
  delete parts.buck;
  wires.splice(14);
  Object.assign(wires[0],{a:'5V',b:'BBH T+1'});
  await page.locator('input[type=file][accept*=".json"]').first().setInputFiles({
    name:'Original.pinflow.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(project))
  });
  await page.locator('.file-name').filter({hasText:project.name}).waitFor();
  const inspector=button('Toggle inspector');
  if(await inspector.getAttribute('aria-pressed')!=='true')await inspector.click();
  const upgrade=button('Add servo supply');
  await upgrade.waitFor();
  await page.locator('.bench-status').first().waitFor({state:'hidden'});
  await upgrade.click();
  const powerWire=button('Remove BUCK OUT+ to BBH T+25');
  await powerWire.waitFor();
  if(!await button('Undo').isVisible())await button('Show circuit tools').click();
  await page.getByTitle('Undo (Ctrl+Z)').click();
  await upgrade.waitFor();
  await button('Remove 5V to BBH T+1').waitFor();
  await upgrade.click();
  await powerWire.waitFor();
  console.log('old arm project upgraded, undone and upgraded again');
}
async function checkScene(page,button,open){
  await open('4dof-robot-arm');
  const canvas=page.locator('.bench-view canvas').first();
  console.log('adapter',await canvas.evaluate(c=>{
    const gl=c.getContext('webgl2'),ext=gl.getExtension('WEBGL_debug_renderer_info');
    return ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'unknown';
  }));
  const pin=page.locator('[data-socket="D13"]').first();
  await pin.waitFor({state:'visible'});
  await page.waitForFunction(()=>document.querySelector('[data-socket="D13"]')?.style.transform);
  await wait(950);
  const point=await pin.boundingBox();
  console.log('hover coordinates',point);
  assert.ok(point);
  async function hover(x,y){
    await page.mouse.move(x,y);
    await canvas.dispatchEvent('pointermove',{pointerId:1,pointerType:'mouse',clientX:x,clientY:y,bubbles:true});
    await wait(125);
    console.log('hover',await page.locator('[data-socket][data-hover=true]').first().getAttribute('data-caption',{timeout:1200}).catch(()=>null));
  }
  await hover(point.x+point.width/2,point.y+point.height/2);
  await page.locator('[data-socket][data-hover=true]').first().waitFor({timeout:5000});
  await page.screenshot({path:profile+'/hover.png'});
  await pin.focus();
  assert.equal(await pin.getAttribute('data-hover'),'true');
  const selectBoard=async()=>{
    // Target the PCB midway between the two header rows, using the projected pins.
    const a=await pin.boundingBox(),b=await page.locator('[data-socket="A1"]').first().boundingBox();
    const x=(a.x+a.width/2+b.x+b.width/2)/2,y=(a.y+a.height/2+b.y+b.height/2)/2;
    await page.mouse.click(x,y);
    await page.locator('.bench-feedback').filter({hasText:'UNO'}).waitFor({timeout:5000});
    await page.screenshot({path:profile+'/selection.png'});
    await page.keyboard.press('Escape');
  };
  await selectBoard();
  await wait(800);
  const zoom=await page.evaluate(async()=>{
    const socket=document.querySelector('[data-socket="D13"]');
    const coordinates=new Set();
    const canvas=document.querySelector('.bench-view canvas');
    const box=canvas.getBoundingClientRect();
    const tick=()=>new Promise(requestAnimationFrame);
    const begin=performance.now();
    for(let i=0;i<8;i++){
      canvas.dispatchEvent(new WheelEvent('wheel',{clientX:box.left+box.width/2,clientY:box.top+box.height/2,
        bubbles:true,cancelable:true,deltaY:i%2?32:-32}));
      await tick();
      coordinates.add(socket.style.transform);
    }
    if(coordinates.size<2)throw Error('Zoom did not change the projection');
    return (performance.now()-begin)/8;
  });
  console.log('arm zoom ms',zoom);
  await wait(800);
  await open('4wd-robot-car');
  await button('Run simulation').click();
  await page.getByText('Simulation running',{exact:false}).first().waitFor();
  const drag=await page.evaluate(async()=>{
    const frame=()=>new Promise(requestAnimationFrame);
    await frame();
    const t=performance.now();
    for(let i=0;i<12;i++)await frame();
    return (performance.now()-t)/12;
  });
  console.log('moving 4WD, display interval ms',drag);
  const duration=process.env.PINFLOW_LONG_SCENE==='1'?60000:5000;
  const sustained=await page.evaluate(async duration=>{
    const frame=()=>new Promise(requestAnimationFrame);
    const begin=await frame(),intervals=[];
    let now=begin;
    while(now-begin<duration){
      const previous=now;
      now=await frame();
      intervals.push(now-previous);
    }
    intervals.sort((a,b)=>a-b);
    const percentile=p=>intervals[Math.ceil(intervals.length*p)-1].toFixed(1);
    return {callbacksPerSecond:(1000*intervals.length/(now-begin)).toFixed(1),
      medianMs:percentile(.5),p95Ms:percentile(.95)};
  },duration);
  console.log('4WD display callbacks, '+(duration/1000)+' s',sustained);
  await wait(1200);
  await button('Stop simulation').click();
  await open('2wd-robot-car');
  await open('4dof-robot-arm');
  const lead=page.locator('[data-socket="D13"]').first();
  await wait(950);
  await lead.waitFor({state:'visible'});
  const start=await lead.boundingBox();
  const x=start.x+start.width/2,y=start.y+start.height/2;
  await hover(x,y);
  await page.locator('[data-socket="D13"][data-hover=true]').waitFor({timeout:6000});
  // Target an unoccupied socket. A fixed pixel offset can land on a
  // used jumper after refitting the externally powered arm.
  const end=await page.locator('[data-socket="D11"]').first().boundingBox();
  assert.ok(end);
  await page.mouse.down();
  const begin=performance.now();
  await page.mouse.move(end.x+end.width/2,end.y+end.height/2,{steps:10});
  console.log('17 wires plus live drag, ms per pointer event',(performance.now()-begin)/10);
  await page.locator('.bench-feedback').filter({hasText:'mm span'}).waitFor({timeout:6000});
  await page.screenshot({path:profile+'/drag.png'});
  await page.mouse.up();
  await page.keyboard.press('Escape');
}
async function checkInstruments(page,button,open){
  await button('Project menu').click();
  await button('Software updates…').click();
  const updates=page.getByRole('dialog',{name:'Software updates'});
  await updates.waitFor();
  assert.equal(await updates.getByRole('checkbox').isChecked(),false);
  await updates.getByRole('button',{name:'Close'}).click();
  await updates.waitFor({state:'hidden'});
  await open('trimmer-led');
  page.setDefaultTimeout(8500);
  if(await button('Show circuit tools').count())await button('Show circuit tools').click();
  await button('More circuit tools').click();
  await button('Multimeter').click();
  const panel=page.getByLabel('Test instruments');
  const lead=ch=>page.getByLabel('Probe '+ch,{exact:true});
  const meter=panel.locator('output');
  await lead('A').selectOption('5V');
  await lead('COM').selectOption('GND');
  assert.equal(await meter.innerText(),'5.000 V');
  await button('Swap probes').click();
  assert.equal(await meter.innerText(),'-5.000 V');
  await button('Swap probes').click();
  await button('Ω').click();
  assert.equal(await meter.innerText(),'—');
  await button('mA').click();
  await page.getByLabel('Current branch').selectOption('resistor');
  assert.match(await meter.innerText(),/mA$/);
  await button('Oscilloscope').click();
  await lead('B').selectOption('3V3');
  await page.waitForFunction(()=>document.querySelectorAll('.scope-stat')[1]?.innerText.includes('3.300 V'));
  await page.getByLabel('Time per division').selectOption('1000');
  await page.getByLabel('Volts per division').selectOption('5');
  await wait(210);
  await button('Hold scope').click();
  const data=()=>page.locator('.scope-screen path').last().getAttribute('d');
  const snapshot=await data();
  assert.ok(snapshot.length>20);
  await wait(160);assert.equal(await data(),snapshot);
  await button('Resume scope').click();
  await panel.locator('[data-lead=a]').click();
  await page.keyboard.press('Escape');
  assert.equal(await panel.locator('[data-lead=a]').getAttribute('aria-pressed'),'false');
  assert.ok(await panel.evaluate(el=>el.clientWidth>=el.scrollWidth-1));
  await lead('A').selectOption('D9');
  await button('Run simulation').click();
  await panel.getByRole('status').filter({hasText:'Waiting for simulation'}).waitFor();
  assert.equal(await panel.locator('.scope-screen, .scope-stat, output').count(),0);
  await page.getByLabel('Time per division').selectOption('10',{timeout:75000});
  await page.waitForFunction(()=>{
    const first=document.querySelector('.scope-stat');
    return document.querySelector('.instruments')?.innerText.includes('AVR edges')&&
      /49\d\.\d Hz/.test(first?.innerText??'')&&
      (document.querySelectorAll('.scope-screen path')[2]?.getAttribute('d')?.split('V').length??0)>6;
  },null,{timeout:15000});
  console.log('AVR scope',await panel.locator('.scope-stat').first().innerText());
  await button('Stop simulation').click();
  await button('Close instruments').click();
  assert.equal(await panel.count(),0);
  console.log('PASS EXE meter, reverse leads, live resistance guard, current, two channels, timebase, scale, hold, resume, probe cancellation');

}
const only=process.argv[3];
if(only==='r4')await session(async(page,button)=>{
  await button('Project menu').click();
  await button('Examples').hover();
  await button('Basics').hover();
  await button('UNO R4 WiFi · Heartbeat').click();
  await page.locator('.file-name').filter({hasText:'Heartbeat'}).waitFor();
  await page.locator('.bench-status').first().waitFor({state:'hidden'});
  await page.locator('[data-socket="R4 D13"]').first().waitFor({state:'attached'});
  await button('Run simulation').click();
  const monitor=page.locator('#circuit-serial');
  if(await monitor.getAttribute('aria-expanded')!=='true')await monitor.click();
  await page.waitForFunction(()=>/PinFlow-R4 ready at \d+\.\d+\.\d+\.\d+|Access point failed/.test(document.querySelector('#panel-serial')?.innerText??'')||
    /[Cc]ompil(e|ation) failed|build failed|error occurred|error: |1 error\b/.test(document.body.innerText),null,{timeout:240000});
  const body=await page.locator('#panel-serial').first().innerText({timeout:2000}).catch(()=>'');
  if(!body.includes('PinFlow-R4 ready at ')){
    console.log(body.slice(-600));
    await page.getByText("Code",{exact:true}).first().click();
    await wait(400);
    await page.getByText("Build output",{exact:true}).first().click({timeout:2500}).catch(()=>{});
    console.log((await page.locator('body').innerText()).slice(-3500));
  }
  assert.match(body,/PinFlow-R4 ready at \d+\.\d+\.\d+\.\d+/);
  console.log('PASS',body.match(/PinFlow-R4 ready at [\d.]+/)[0]);
  await button('Circuit').click();
  if(await monitor.getAttribute('aria-expanded')==='true')await monitor.click();
  await showViewControls(page);
  await button('Fit all').click();
  const canvas=page.locator('.bench-view canvas').first();
  // Count the visible red pixels in the actual composited viewport. Serial
  // alone cannot verify that the 3D model received both firmware frames.
  const reds=[];
  for(let n=0;n<16;n++){
    const png=await canvas.screenshot({path:profile+'/matrix-'+n+'.png'});
    reds.push(await page.evaluate(async data=>{
      const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
      const image=await createImageBitmap(new Blob([bytes],{type:'image/png'}));
      const context=new OffscreenCanvas(image.width,image.height).getContext('2d');
      context.drawImage(image,0,0);
      const pixels=context.getImageData(0,0,image.width,image.height).data;
      image.close();
      let count=0;
      for(let i=0;i<pixels.length;i+=4)if(pixels[i]>210&&pixels[i+1]<110&&pixels[i+2]<110)count++;
      return count;
    },png.toString('base64')));
    if(reds.length>=4&&Math.max(...reds)>Math.min(...reds)+100)break;
    await wait(83+n*9);
  }
  console.log('Heartbeat intensity samples',reds);
  assert.ok(Math.max(...reds)>Math.min(...reds)+100,'Expected both a lit matrix and a cleared matrix');
  await button('Stop simulation').click();
});
if(only==='esp-clock')await session(async(page,button)=>{
  const sample=JSON.parse(readFileSync('examples/esp32-serial-echo.pinflow.json'));
  sample.code='void setup(){Serial.begin(115200);} void loop(){Serial.print("CLOCK ");Serial.println(millis());delay(100);}';
  await page.locator('input[type=file][accept*=".json"]').first().setInputFiles({
    name:'clock.pinflow.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(sample))});
  await page.locator('.file-name').filter({hasText:sample.name}).waitFor();
  await button('Run simulation').click();
  await button('Serial monitor').click();
  const read=()=>page.evaluate(()=>Array.from(document.body.innerText.matchAll(/CLOCK (\d+)/g),m=>Number(m[1])));
  await page.waitForFunction(()=>document.body.innerText.match(/CLOCK \d+/g)?.length>=4,null,{timeout:155000});
  await wait(1500); // Let the guest finish its boot-time serial backlog.
  await button('Pause simulation').click();
  await wait(250);
  const samples=await read();
  await wait(1100);
  assert.deepEqual(await read(),samples);
  await button('Resume simulation').click();
  await wait(800);
  const after=await read();
  console.log('Guest clock (ms)',samples.slice(-3),after.slice(-8));
  assert.ok(after.at(-1)>samples.at(-1),'QEMU did not resume');
  assert.ok(after.at(-1)-samples.at(-1)<1500,'Guest millis advanced during pause');
  await button('Stop simulation').click();
  console.log('PASS QEMU guest clock',samples.at(-1),after.at(-1));
});
if(only==='fleet')await session(async(page,button)=>{
  const {duplicateSelection}=await import('../src/circuit/selection.ts');
  const {parseBench}=await import('../src/circuit/bench.ts');
  const sample=JSON.parse(readFileSync('examples/2wd-robot-car.pinflow.json'));
  sample.circuit=duplicateSelection(parseBench(sample.circuit),['chassisTwo']).layout;
  sample.name='Two independent 2WD cars';
  const source=sample.code.split('void loop()')[0];
  sample.code=source+'void loop(){ drive(1,1,100); }';
  sample.sketches={uno2:{code:source+'void loop(){ drive(-1,-1,100); }'}};
  await page.locator('input[type=file][accept*=".json"]').first().setInputFiles({
    name:'fleet.pinflow.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(sample))});
  await page.locator('.file-name').filter({hasText:sample.name}).waitFor();
  await page.locator('.bench-view canvas').first().waitFor();
  await page.locator('.bench-status').first().waitFor({state:'hidden'});
  await showViewControls(page);
  await button('Orbit').click();await button('Top').click();
  assert.equal((await page.locator('button[title="Camera views"]').innerText()).trim(),'Top');
  await page.keyboard.press('Control+Shift+p');
  await page.getByRole('combobox',{name:'Search commands'}).fill('diagnostics');
  await page.keyboard.press('Enter');
  await page.getByRole('dialog',{name:'Diagnostics'}).waitFor();
  await page.keyboard.press('Escape');
  await button('Mat size').click();await button('180 × 120 cm').click();
  await wait(500);
  const read=()=>page.evaluate(()=>['SCL','U2 SCL'].map(id=>{
    const box=document.querySelector('[data-socket="'+id+'"]').getBoundingClientRect();
    return box.x+box.width/2;
  }));
  const restoreView=async()=>{
    await showViewControls(page);
    await page.locator('button[title="Camera views"]').click();
    await page.locator('.view-tools .studio-pop button').filter({hasText:/^Top$/}).click();
    await button('Mat size').click();await button('180 × 120 cm').click();
    await wait(400);
  };
  const start=await read();
  await button('Board run options').click();
  await button('Run all boards (2)').click();
  await button('Hybrid').click();
  const panel=page.locator('dialog.pair-dialog[open]');
  for(let i=0;i<150;i++){
    if(!await panel.isVisible())await button('Hybrid').click();
    const status=await panel.innerText({timeout:2500});
    if(status.includes('2 of 2 running'))break;
    if(i%15===0)console.log('Starting fleet',i,status.split('\n')[1]);
    assert.ok(!await panel.locator('[role=alert]').count(),status);
    await wait(1000);
  }
  assert.ok(await panel.getByText('2 of 2 running',{exact:true}).isVisible());
  // The first sketch can start driving while the second is compiling.
  // Restart both from the mat origin once both firmwares are cached.
  await panel.getByText('Stop all',{exact:true}).click();
  await panel.getByText('0 of 2 running',{exact:true}).waitFor();
  await wait(600);
  await button('Close hybrid settings').click();
  await restoreView();
  await button('Hybrid').click();
  await panel.getByText('Run all',{exact:true}).click();
  await panel.getByText('2 of 2 running',{exact:true}).waitFor();
  await button('Close hybrid settings').click();
  await wait(300);
  const before=await read();
  const cadence=await page.evaluate(async()=>{
    const paint=()=>new Promise(requestAnimationFrame);
    let last=await paint();
    const start=last,gaps=[];
    do{
      const now=await paint();
      gaps.push(now-last);
      last=now;
    }while(last-start<700);
    gaps.sort((a,b)=>a-b);
    return {fps:Math.round(1000*gaps.length/(last-start)),p95ms:Math.round(gaps[Math.floor(.95*gaps.length)])};
  });
  console.log('Two live Unos, display cadence',cadence);
  const after=await read();
  console.log('Two live Unos, projected SCL positions',start,before,after);
  await button('Hybrid').click();
  assert.ok(after[0]<before[0]-2&&after[1]>before[1]+2,'Both cars must move in opposite directions in the same interval');
  await panel.getByText('Stop all',{exact:true}).click();
  await panel.getByText('0 of 2 running',{exact:true}).waitFor();
  await wait(550);
  const stopped=await read();
  assert.ok(stopped.every((x,i)=>Math.abs(x-start[i])<2),'Both cars must return to the saved placements');
  await button('Close hybrid settings').click();
  await button('Board run options').click();
  await button('Run selected board').click();
  await button('Hybrid').click();
  await panel.getByText('1 of 2 running',{exact:true}).waitFor();
  await wait(600);
  const single=await read();
  assert.ok(single[0]<start[0]-2&&Math.abs(single[1]-start[1])<2,'Run selected moved the wrong car');
  await button('Close hybrid settings').click();
  await button('Pause simulation').click();
  await wait(240);
  const parked=await read(),time=page.locator('footer .status code');
  const frozen=await time.innerText();
  await wait(500);
  assert.equal(await time.innerText(),frozen,'AVR time must stop');
  assert.deepEqual(await read(),parked);
  await button('Board run options').click();
  await button('0.5×').click();
  await button('Resume simulation').click();
  await wait(580);
  assert.ok((await read())[0]<parked[0]-1);
  const clock=async()=>{const [m,s]= (await time.innerText()).split(':');return (+m*60 + +s);};
  const t=await clock();await wait(1000);
  const diff=await clock()-t;
  assert.ok(diff>.2&&diff<.85,'Expected half speed, got '+diff);
  await button('Board run options').click();
  await button('Restart simulation').click();
  await button('Pause simulation').waitFor({timeout:65000});
  await wait(200);
  assert.ok(await clock()<1.5,'Restart should reset AVR time');
  await button('Board run options').click();
  await button('2×').click();
  const health=page.locator('footer .health');
  await health.filter({hasText:'Mat edge'}).waitFor({timeout:30000});
  assert.equal(await health.evaluate(el=>el.classList.contains('problem')),false,'Mat edge is not an electrical fault');
  await button('Pause simulation').click();
  await health.click();
  const notices=page.getByRole('dialog',{name:'Diagnostics'});
  await notices.getByText(/Reached mat edge/).first().waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.motion-note button').first().click();
  await health.filter({hasText:'Mat edge'}).waitFor({state:'hidden',timeout:4000});
  console.log('PASS mat edge warning and reset');
  await button('Stop simulation').click();
  console.log('PASS pause, resume, speed, restart and command palette');
  console.log('PASS simultaneous 2WD movement, independent motor directions and Stop all');
});
// A disposable local header changes between runs. No user library is touched,
// and both simulations use exactly the same sketch text and board ID.
if(only==='firmware-cache')await session(async(page,button)=>{
  for(const name of ['trimmer-led','three-avr']){
    const sample=JSON.parse(readFileSync('examples/'+name+'.pinflow.json'));
    const header=profile.replaceAll('\\','/')+'/version-'+name+'.h';
    sample.name='Cache check '+name;
    sample.code='#include "'+header+'"\nvoid setup(){Serial.begin(115200);}\nvoid loop(){Serial.println(QA_VERSION);delay(100);}';
    const version=v=>writeFileSync(header,'#define QA_VERSION "QA_VERSION_'+v+'"\n');
    version(1);
    await page.locator('input[type=file][accept*=".json"]').first().setInputFiles({
      name:'cache.pinflow.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(sample))});
    await page.locator('.file-name').filter({hasText:sample.name}).waitFor();
    const run=async n=>{
      if(name==='three-avr'){
        await button('Hybrid').click();
        const panel=page.locator('dialog.pair-dialog[open]');
        await panel.getByText('Run all',{exact:true}).click();
        if(!await panel.locator('details[open]').count())await panel.locator('summary').first().click();
        await panel.locator('details').filter({hasText:'QA_VERSION_'+n}).waitFor({timeout:90000});
        await panel.getByText('Stop all',{exact:true}).click();
        await button('Done').click();
      }else{
        await button('Run simulation').click();
        if(await button('Serial monitor').getAttribute('aria-expanded')!=='true')await button('Serial monitor').click();
        await page.locator('.serial-stream:not([hidden]) pre[aria-label="Serial output"]').filter({hasText:'QA_VERSION_'+n}).waitFor({timeout:60000});
        await button('Stop simulation').click();
      }
      console.log(name,'firmware version',n);
    };
    await run(1);
    version(2);
    await button('Compile').click();
    await page.waitForFunction(()=>document.body.innerText.includes('Build succeeded'),undefined,{timeout:65000});
    await run(2);
  }
  console.log('PASS unchanged AVR source uses rebuilt dependencies in Run and Run all');
});
// A fixed-step solver test alone misses timing differences between the AVR
// worker and the WebView render loop. Track a real socket in the top view.
if(only==='tracer')await session(async(page,button)=>{
  await button('Project menu').click();
  await button('Examples').hover();
  await button('Robotics').hover();
  await button('2WD Line Tracer').click();
  await page.locator('.file-name').filter({hasText:'2WD Line Tracer'}).waitFor();
  await page.locator('.bench-view canvas').first().waitFor();
  await page.locator('.bench-status').first().waitFor({state:'hidden'});
  if(await button('Serial monitor').getAttribute('aria-expanded')!=='true')await button('Serial monitor').click();
  await showViewControls(page);
  await button('Orbit').click();
  await button('Top').click();
  await button('Mat size').click();
  await button('180 × 120 cm').click();
  await button('Run simulation').click();
  const output=page.locator('.serial-stream:not([hidden]) pre[aria-label="Serial output"]');
  await output.filter({hasText:/Left \d+/}).waitFor({timeout:90000});
  const lap=[[-749,308],[-219,0],[-749,-308],[0,-142],[750,-220],[285,290],[-370,462]];
  const milestones=[...lap,...lap];
  const start=Date.now(),timeout=start+360000;
  let next=0;
  while(next<milestones.length&&Date.now()<timeout){
    const {x,z}=await page.evaluate(()=>{
      const b=document.querySelector('.bench-view canvas').getBoundingClientRect();
      const p=document.querySelector('[data-socket="SCL"]').getBoundingClientRect();
      const scale=.84*Math.min(b.width/1800,b.height/1200);
      return {x:(p.x+p.width/2-b.x-b.width/2)/scale,z:(p.y+p.height/2-b.y-b.height/2)/scale};
    });
    const [gx,gz]=milestones[next];
    if(Math.hypot(x-gx,z-gz)<120){
      next++;
      console.log('Gate',next,Math.round(x),Math.round(z),Math.round((Date.now()-start)/1000)+'s');
      if(next===1||next===lap.length+1){
        // Previously, unmounting the renderer returned the car to the
        // starting straight while the firmware timer kept advancing.
        const tab=next===1?'Code':'Blocks';
        const canvas=page.locator('.bench-view canvas').first();
        await button(tab).click();
        await canvas.waitFor({state:'hidden'});
        await wait(1500);
        await button('Circuit').click();
        await canvas.waitFor({state:'visible'});
        await page.locator('.bench-status').first().waitFor({state:'hidden'});
        await wait(500);
        const after=await page.evaluate(()=>{
          const b=document.querySelector('.bench-view canvas').getBoundingClientRect();
          const p=document.querySelector('[data-socket="SCL"]').getBoundingClientRect();
          const scale=.84*Math.min(b.width/1800,b.height/1200);
          return [(p.x+p.width/2-b.x-b.width/2)/scale,(p.y+p.height/2-b.y-b.height/2)/scale];
        });
        assert.ok(Math.hypot(after[0]-x,after[1]-z)<300,'Vehicle jumped after '+tab);
        assert.ok(Math.hypot(after[0]+344,after[1]-421)>200,'Vehicle restarted after '+tab);
        console.log('PASS pose continuity through',tab,after.map(Math.round));
      }
    }
    assert.ok(!/Searching|Line lost/.test(await output.textContent()),'Left the track approaching sector '+(next+1));
    await wait(500);
  }
  assert.equal(next,milestones.length,'Did not complete the lap');
  await button('Stop simulation').click();
  console.log('PASS built-in 2WD Line Tracer completed two laps in WebView2');
});
// Check actual 3D presses and serial decoding in the packaged application.
if(only==='keypad')await session(async(page,button)=>{
  await button('Project menu').click();
  await button('Examples').hover();
  await button('Basics').hover();
  await button('Uno · 4×4 keypad').click();
  await page.locator('.file-name').filter({hasText:'Uno keypad'}).waitFor();
  const canvas=page.locator('.bench-view canvas').first();
  await canvas.waitFor();
  await page.locator('.bench-status').first().waitFor({state:'hidden'});
  if(await button('Serial monitor').getAttribute('aria-expanded')!=='true')await button('Serial monitor').click();
  await button('Run simulation').click();
  await page.waitForFunction(()=>document.body.innerText.includes('Keypad ready'),undefined,{timeout:65000});
  await showViewControls(page);
  await button('Orbit').click();
  await button('Top').click();
  await wait(750);
  await page.screenshot({path:profile+'/keypad.png'});
  // Use two free Uno headers as a ruler so zoom and sidebar width don't matter.
  const keys='123A456B789C*0#D';
  const expectKeys=prefix=>page.waitForFunction(expected=>{
    const output=document.querySelector('.serial-stream:not([hidden]) pre[aria-label="Serial output"]');
    return output?.textContent.replace(/\s/g,'')==='Keypadready'+expected;
  },prefix,{timeout:4000});
  for(let i=0;i<keys.length;i++){
    const {px,py}=await page.evaluate(i=>{
      const center=id=>{
        const el=document.querySelector('[data-socket="'+id+'"]');
        const rect=el.getBoundingClientRect();
        if(!rect.width)throw new Error('Missing socket '+id);
        return {x:rect.x+rect.width/2,y:rect.y+rect.height/2};
      };
      const left=center('SCL'),right=center('D0');
      const scale=(right.x-left.x)/44.704;
      return {px:left.x+((i%4-1.5)*14.8+29.954)*scale,
        py:left.y+((Math.floor(i/4)-1.5)*16.35-159.37)*scale};
    },i);
    await page.mouse.move(px,py);
    await page.mouse.down();
    try{
      await expectKeys(keys.slice(0,i+1));
    }finally{await page.mouse.up();}
    await wait(220);
  }
  await page.keyboard.down('a');
  try{
    await expectKeys(keys+'A');
  }finally{await page.keyboard.up('a');}
  await button('Stop simulation').click();
  console.log('PASS all 16 3D membrane keys and keyboard input with simulated Uno');
});

// Optional. Compiles a library sketch and verifies the timed single-wire response in AVR.
if(only==='dht11'){
  const {emptyBench,snapMount,parseBench}=await import('../src/circuit/bench.ts');
  const {blankProject}=await import('../src/app/session.ts');
  const project=blankProject();
  project.name='QA DHT11';
  const layout=emptyBench();
  layout.parts.uno={x:-100,z:0};
  layout.parts.breadboard={x:0,z:0};
  const mounted=snapMount(layout,'dhtBlue',{x:0,z:10.16});
  mounted.parts.dhtBlue.sense=[27,64];
  mounted.wires=mounted.parts.dhtBlue.holes.map((id,i)=>({
    a:['D2','GND 1','5V'][i], b:id.replace(' H',' F'), color:'#ff6600',
  }));
  project.circuit=parseBench(mounted);
  project.code=`#include <DHT.h>
DHT sensor(2,DHT11);
void setup(){
  Serial.begin(9600);
  sensor.begin();
}
void loop(){
  delay(2100);
  Serial.print("TEMP=");
  Serial.print(sensor.readTemperature(),0);
  Serial.print(" HUM=");
  Serial.println(sensor.readHumidity(),0);
}`;
  await session(async(page,button)=>{
    await page.locator('input[type=file][accept*=".json"]').first().setInputFiles({
      name:'DHT.pinflow.json', mimeType:'application/json', buffer:Buffer.from(JSON.stringify(project)),
    });
    await page.locator('.file-name').filter({hasText:project.name}).waitFor();
    await page.locator('.bench-view canvas').first().waitFor();
    await page.locator('.bench-status').first().waitFor({state:'hidden'});
    await button('Serial monitor').click();
    await button('Run simulation').click();
    await page.waitForFunction(()=>document.body.innerText.includes('TEMP=27 HUM=64'),undefined,{timeout:65000});
    console.log('PASS DHT.h TEMP=27 HUM=64 on simulated Uno D2 and breadboard');
    await button('Stop simulation').click();
  });
}
// Optional ESP32 toolchain + QEMU check in the isolated desktop profile.
if(only==='router')await session(async(page,button)=>{
  await button('Project menu').click();
  await button('Examples').hover();
  await button('Communication').hover();
  await button('ESP32 · Wi-Fi router').click();
  await page.locator('.file-name').filter({hasText:'ESP32 Wi-Fi router'}).waitFor();
  await page.locator('.bench-view canvas').first().waitFor();
  await page.locator('.bench-status').first().waitFor({state:'hidden'});
  await wait(1200);
  await page.screenshot({path:profile+'/router.png'});
  await button('Wi-Fi networks').click();
  await page.locator('.wifi-network').filter({hasText:'PinFlow Lab'}).getByRole('button',{name:'Connect',exact:true}).click();
  await page.getByLabel('Wi-Fi password',{exact:true}).fill('wrongpass');
  await button('Join').click();
  await page.getByText('Incorrect password. Try again.').waitFor();
  await page.getByLabel('Wi-Fi password',{exact:true}).fill('pinflow123');
  await button('Join').click();
  await page.getByText('Connected · 192.168.20.2').waitFor();
  console.log('PASS sample, password rejection and Web Preview join');
  await button('Run simulation').click();

  const url=button('Open http://192.168.20.10/');
  await url.waitFor({timeout:155000});
  console.log('PASS ESP32 station + WebServer');
  await button('Send').click();
  const view=page.locator('.radio-page');
  await view.getByText('GPIO 2 is off').waitFor();
  await view.getByText('Turn on').click();
  await view.getByText('GPIO 2 is on').waitFor();
  await view.getByText('Turn off').click();
  await view.getByText('GPIO 2 is off').waitFor();
  console.log('PASS LED off -> on -> off');
  await url.click();
  let website;
  for(let n=0;n<60&&!website;n++){
    website=page.context().browser().contexts().flatMap(c=>c.pages()).find(p=>p.url().startsWith('http://pfwifi.localhost'));
    if(!website)await wait(250);
  }
  assert.ok(website,'No virtual browser page');
  await website.getByText('GPIO 2 is off').waitFor({timeout:14000});
  await website.getByText('Turn on').click();
  await website.getByText('GPIO 2 is on').waitFor({timeout:14000});
  await website.getByText('Turn off').click();
  await website.getByText('GPIO 2 is off').waitFor({timeout:14000});
  console.log('PASS WebView LED commands');
  await page.bringToFront();
  await button('Stop simulation').click();
  await button('Wi-Fi networks').click();
  await page.locator('.wifi-network').getByRole('button',{name:'Disconnect',exact:true}).click();
  await button('Minimize Web Preview').click();
  // Top view makes the router case a stable target regardless of orbit.
  const canvas=page.locator('.bench-view canvas').first();
  const inspector=page.locator('.router-options');
  await showViewControls(page);
  await button('Orbit').click();
  await button('Top').click();
  await wait(650);
  await canvas.click();
  await inspector.waitFor({timeout:8000});
  await button('Power on').click();
  await button('Power off').click();
  await inspector.getByLabel('Network name (SSID)').fill('Class Lab');
  await button('Apply network settings').click();
  await button('Start WPS').click();
  await button('Pairing…').waitFor();
  await button('Web Preview').click();
  await page.locator('.wifi-network').getByText('Class Lab').waitFor();
  await button('Join via WPS').click();
  await page.getByText('Connected · 192.168.20.2').waitFor();
  console.log('PASS Inspector, WPS, power switch, custom SSID');
});
if(only==='project-flow'){
  const original='void setup(){Serial.begin(9600);}\nvoid loop(){Serial.println(21345);}';
  const other='void setup(){}\nvoid loop(){delay(22);}';
  const read=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('pinflow.session.1')));
  await session(async(page,button,open)=>{
    await open('trimmer-led');
    await button('Code').click();
    const code=page.getByLabel('Arduino sketch',{exact:true});
    await code.waitFor();
    assert.equal(await page.locator('.sketch-tabs').count(),0);
    assert.equal(await page.locator('.source-bar button:visible').count(),3);
    await button('Show output').click();
    await page.getByRole('tab',{name:'Upload logs'}).click();
    await page.locator('#panel-upload').waitFor();
    await button('Hide output').click();
    await button('Code tools').press('ArrowDown');
    await button('Open code folder').waitFor();
    await page.keyboard.press('Escape');
    assert.ok(await button('Code tools').evaluate(el=>el===document.activeElement));
    const board=page.getByLabel('Board',{exact:true});
    await code.fill(original);
    await board.selectOption('nano');
    await page.locator('.sketch-switch[title="Arduino Nano"]').waitFor({state:'attached'});
    assert.notEqual(await code.inputValue(),original);
    await code.fill(other);
    await button('Circuit').click();
    await page.locator('canvas[aria-label="3D circuit"]').waitFor();
    const run=button('Run simulation');
    assert.ok(await run.isDisabled());
    assert.match(await run.getAttribute('title'),/Place Arduino Nano/);
    await button('Code').click();
    await selectCodeBoard(page,'uno','Arduino Uno R3');
    assert.equal(await code.inputValue(),original);
    await page.waitForFunction(expected=>{
      const saved=JSON.parse(localStorage.getItem('pinflow.session.1'));
      return saved?.code===expected.original&&saved.sketches?.nano?.code===expected.other;
    },{original,other},{timeout:10000});
    console.log('PASS independent Uno and Nano sketches, missing-board guard');
  });
  await session(async(page,button)=>{
    await page.getByLabel('Arduino sketch',{exact:true}).waitFor();
    const restored=await read(page);
    assert.equal(restored.code,original);
    assert.equal(restored.sketches.nano.code,other);
    await button('Project menu').click();
    await button('New project').click();
    if(restored.dirty)await button('Discard changes').click();
    const view=page.locator('canvas[aria-label="3D circuit"]');
    await view.waitFor();
    for(const [name,id] of [['Mini','breadboard'],['DHT11','dhtBlue']]){
      await page.keyboard.press('Control+k');
      await page.getByLabel('Search components').fill(name);
      await page.locator('.part-pick').filter({hasText:name}).first().click();
      await view.click();
      await page.waitForFunction(key=>{
        const part=JSON.parse(localStorage.getItem('pinflow.session.1')).circuit.parts[key];
        return part&&!part.hidden;
      },id,{timeout:10000});
    }
    const holes=(await read(page)).circuit.parts.dhtBlue.holes;
    assert.equal(holes?.length,3);
    await page.screenshot({path:profile+'/dht11.png'});
    const tools=async()=>{
      if(!await button('Undo').isVisible())await button('Show circuit tools').click();
    };
    await button('Code').click();
    await button('Circuit').click();
    await tools();
    await button('Undo').click();
    await page.waitForFunction(()=>!JSON.parse(localStorage.getItem('pinflow.session.1')).circuit.parts.dhtBlue?.holes,null,{timeout:10000});
    await button('Blocks').click();
    await button('Circuit').click();
    await tools();
    await button('Redo').click();
    await page.waitForFunction(()=>!!JSON.parse(localStorage.getItem('pinflow.session.1')).circuit.parts.dhtBlue?.holes,null,{timeout:10000});
    assert.deepEqual((await read(page)).circuit.parts.dhtBlue.holes,holes);
    console.log('PASS EXE restart, DHT11 mounted, cross-workspace undo and redo',holes);
  });
}
if(only==='breadboards'){
  await session(async(page,button)=>{
    const view=page.locator('canvas[aria-label="3D circuit"]');
    await view.waitFor();
    const parts=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('pinflow.session.1')).circuit.parts);
    async function until(check){
      for(let n=0;n<50;n++){
        await wait(150);
        const state=await parts();
        if(check(state))return state;
      }
      throw Error('Breadboard state did not settle');
    }
    await page.locator('.bench-status').first().waitFor({state:'hidden'});
    await page.getByRole('button',{name:/Breadboards & wires/}).click();
    await page.locator('.part-pick').filter({hasText:'Half'}).first().click({timeout:6500});
    await view.click();
    await until(p=>p.halfboard&&!p.halfboard.hidden);
    const context=async x=>{
      const box=await view.boundingBox();
      await view.click({button:'right',position:{x:box.width*x,y:box.height/2}});
      await page.getByRole('group',{name:'Component actions'}).waitFor({timeout:5000});
    };
    await context(.5);
    await button('Extend breadboard').click();
    const initial=await until(p=>p.halfboard2?.clips?.includes('halfboard'));
    assert.ok(Math.abs(initial.halfboard2.x-initial.halfboard.x-83.1)<.001);
    await page.keyboard.press('ArrowRight');
    const moved=await until(p=>p.halfboard.x!==initial.halfboard.x||p.halfboard.z!==initial.halfboard.z);
    for(const axis of ['x','z'])assert.ok(Math.abs(moved.halfboard[axis]-initial.halfboard[axis]-
      (moved.halfboard2[axis]-initial.halfboard2[axis]))<.001);
    await page.keyboard.press('Control+z');
    await until(p=>p.halfboard.x===initial.halfboard.x&&p.halfboard.z===initial.halfboard.z);
    await context(.36);
    await button('Detach breadboard').click();
    await until(p=>p.halfboard2&&!p.halfboard.clips&&!p.halfboard2.clips);
    await page.keyboard.press('Control+z');
    await until(p=>p.halfboard2?.clips?.includes('halfboard'));
    await page.keyboard.press('Control+y');
    await until(p=>p.halfboard2&&!p.halfboard.clips&&!p.halfboard2.clips);
    console.log('PASS EXE breadboard extension, rigid motion, detach, undo and redo');
  });
}
if(only==='oled'){
  // Requires the unmodified Adafruit SSD1306 library and its GFX/BusIO dependencies.
  await session(async(page,button)=>{
    const view=page.locator('canvas[aria-label="3D circuit"]');
    await view.waitFor();
    for(const protocol of ['I²C','SPI']){
      await button('Project menu').click();
      await button('Examples').hover();
      await button('LCD displays').hover();
      const name='Uno OLED · '+protocol;
      await button(name).click();
      const discard=button('Discard changes');
      if(await discard.isVisible())await discard.click();
      await page.locator('.file-name').filter({hasText:name}).waitFor();
      await view.waitFor();
      const inspect=button('Toggle inspector');
      if(await inspect.getAttribute('aria-pressed')!=='true')await inspect.click();
      const display=page.locator('.lcd-monitor').filter({hasText:'SSD1306'});
      await display.waitFor();
      await button('Run simulation').click();
      await display.getByText('Display on',{exact:true}).waitFor({timeout:95000});
      await wait(600);
      const before=await view.screenshot();
      let changed=false;
      for(let i=0;i<7&&!changed;i++){
        await wait(350+i*45);
        const after=await view.screenshot({path:profile+'/oled-'+protocol+'.png'});
        changed=!after.equals(before);
      }
      assert.ok(changed,'No movement in '+protocol+' view');
      await button('Stop simulation').click();
      await display.getByText('Power off',{exact:true}).waitFor();
      console.log('PASS EXE',name,'running, animating, power off');
    }
  });
}
if(only==='workspace'){
  await session(async(page,button)=>{
    const board=page.getByLabel('Board',{exact:true});
    const view=page.locator('canvas[aria-label="3D circuit"]');
    await view.waitFor();
    const place=async (name,id)=>{
      await page.keyboard.press('Control+k');
      const search=page.getByLabel('Search components');
      await search.fill(name);
      await page.locator('.part-pick').filter({hasText:name}).first().click();
      await view.click();
      await page.waitForFunction(key=>{
        const state=JSON.parse(localStorage.getItem('pinflow.session.1')||'{}');
        const part=state.circuit?.parts[key];
        return state.activePart===key&&!!part&&!part.hidden;
      },id,{timeout:12000});
      assert.equal(await board.inputValue(),id);
    };
    await place('Arduino Nano','nano');
    await button('Project menu').click();
    await button('New project').click();
    const discard=page.getByRole('dialog',{name:'Discard unsaved changes?'});
    await discard.waitFor();
    assert.equal(await page.evaluate(()=>document.activeElement?.textContent),'Cancel');
    await page.keyboard.press('Escape');
    await discard.waitFor({state:'hidden'});
    assert.equal(await board.inputValue(),'nano');
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('pinflow.session.1')).circuit.parts.nano.hidden===true),false);
    const before=await page.evaluate(()=>JSON.parse(localStorage.getItem('pinflow.session.1')).circuit);
    await button('Project menu').click();
    await button('Examples').hover();
    await button('Basics').hover();
    await button('Blink example').click();
    await discard.getByRole('button',{name:'Cancel'}).click();
    await discard.waitFor({state:'hidden'});
    assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('pinflow.session.1')).circuit),before);
    await button('Project menu').click();
    await button('New project').click();
    await discard.getByRole('button',{name:'Discard changes'}).click();
    await discard.waitFor({state:'hidden'});
    await place('Arduino Uno','uno');
    await button('Blocks').click();
    await page.keyboard.press('Control+k');
    await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Search blocks');
    await button('Code').click();
    await page.getByLabel('Arduino sketch',{exact:true}).fill('void setup(){pinMode(LED_BUILTIN,OUTPUT);}\nvoid loop(){digitalWrite(LED_BUILTIN,HIGH);delay(100);digitalWrite(LED_BUILTIN,LOW);delay(100);}');
    await button('Circuit').click();
    await view.waitFor();
    const run=button('Run simulation');
    assert.equal(await run.getAttribute('title'),'Run AVR firmware');
    await run.click();
    await page.waitForFunction(()=>document.querySelector('footer .status code')?.textContent.match(/[1-9]/));
    await button('Stop simulation').click();
    await button('Web Preview').click();
    await page.getByRole('region',{name:'Web Preview'}).waitFor();
    await button('Project menu').click();
    await button('Software updates…').click();
    const dialog=page.getByRole('dialog',{name:'Software updates'});
    await dialog.waitFor();
    const version=JSON.parse(readFileSync('package.json')).version;
    await dialog.getByText('Installed · v'+version,{exact:true}).waitFor();
    assert.ok(await dialog.getByRole('checkbox').isChecked());
    assert.equal(await dialog.getByRole('combobox').inputValue(),'stable');
    assert.equal(await page.locator('.web-pane').isVisible(),false);
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});
    await page.getByRole('region',{name:'Web Preview'}).waitFor();
    console.log('PASS Nano selection, Escape, Cancel, Discard, Uno onboard LED firmware, block search, preview and update dialog');
  });
}
if(only==='startup'){
  const name='trimmer-led';
  const sample=JSON.parse(readFileSync('examples/'+name+'.pinflow.json'));
  await session(async(page,button,open)=>{
    await page.locator('#root:not([inert]) .identity strong').waitFor({state:'attached'});
    // Hold the workspace lock before React mounts. This also works when
    // WebView2 serves bundled assets from its cache without a network request.
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.addInitScript(()=>{
      const locks=navigator.locks;
      if(!locks)return;
      const request=locks.request.bind(locks);
      const gate=new Promise(resolve=>{window.__releaseStartupTest=resolve});
      const timeout=window.setTimeout.bind(window);
      // The gated lock is a test fixture, so keep the real lock-conflict
      // warning from dismissing the intro while the test inspects it.
      window.setTimeout=(fn,ms,...args)=>timeout(fn,
        ms===400 && String(fn).includes('PinFlow is already open')?60000:ms,...args);
      Object.defineProperty(locks,'request',{value:(name,...args)=>
        name==='pinflow.session.1'?gate.then(()=>request(name,...args)):request(name,...args)});
    });
    try{
      await page.reload({waitUntil:'domcontentloaded'});
      await page.waitForFunction(()=>typeof window.__releaseStartupTest==='function');
      await page.locator('#launch .launch-mark').waitFor();
      await page.waitForFunction(()=>document.querySelectorAll('#launch img').length===2 &&
        Array.from(document.querySelectorAll('#launch img')).every(img=>img.naturalWidth>0));
      assert.equal(await page.locator('.identity').count(),0);
      await page.keyboard.press('Escape');
      await page.locator('#launch').waitFor({state:'detached'});
      assert.equal(await page.locator('#root').getAttribute('inert'),null);
    }finally{
      await page.evaluate(()=>window.__releaseStartupTest?.()).catch(()=>{});
    }
    await page.locator('.identity strong').waitFor({state:'attached'});
    console.log('PASS startup before editor load and immediate skip');
    await open(name);
    await page.waitForFunction(title=>JSON.parse(localStorage.getItem('pinflow.session.1')||'{}').name===title,sample.name);
    await page.waitForTimeout(1500);
  });
  await session(async page=>{
    await page.locator('#root:not([inert]) .identity strong').waitFor({state:'attached'});
    await page.locator('.file-name').filter({hasText:sample.name}).waitFor();
    await page.locator('.bench-view canvas').first().waitFor();
    const restored=await page.evaluate(()=>JSON.parse(localStorage.getItem('pinflow.session.1')));
    assert.equal(restored.circuit.wires.length,sample.circuit.wires.length);
    assert.ok(restored.workspace?.blocks?.blocks?.length);
    assert.equal(restored.code.trim(),sample.code.trim());
    console.log('PASS first launch and recovery after process restart');
  });
}
if(!only||only==='instruments')await session(checkInstruments);
if(!only||only==='boards')await session(checkBoards);
if(!only||only==='sd'){
  await session(checkSD);
  await session(async(page,button,open)=>{
    await open('SDLog');
    assert.match(await readLog(page),/Start\r?\nSample/);
    console.log('SD contents survived Windows app restart');
  });
}
if(!only||only==='scene')await session(checkScene);
if(!only||only==='upgrade')await session(checkArmUpgrade);
console.log('PASS',profile);
