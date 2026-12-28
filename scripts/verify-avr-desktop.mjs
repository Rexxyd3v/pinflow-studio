// Windows smoke test. Requires Playwright Core, the Arduino AVR core and SD library.
// Use a separate WebView2 profile so recovery and virtual files stay isolated.
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {readFileSync,mkdtempSync,mkdirSync} from 'node:fs';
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
  const tabs=page.locator('.sketch-tabs [role=tab]');
  const lit=page.locator('.sketch-tabs .lit');
  await tabs.nth(2).waitFor();
  assert.equal(await lit.count(),3);
  for(const name of ['Arduino Uno R3','Arduino Uno R3 #2','Arduino Nano']){
    const tab=page.locator('.sketch-tabs [title="'+name+'"]');
    await tab.click();
    await page.locator('.sketch-tabs [aria-selected=true][title="'+name+'"]').waitFor();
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
  const upgrade=button('Add servo supply');
  await upgrade.waitFor();
  await page.locator('.bench-status').first().waitFor({state:'hidden'});
  await upgrade.click();
  const powerWire=button('Remove BUCK OUT+ to BBH T+25');
  await powerWire.waitFor();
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
  const sustained=await page.evaluate(async()=>{
    const frame=()=>new Promise(requestAnimationFrame);
    const begin=await frame();
    let now=begin,frames=0;
    while(now-begin<5000){now=await frame();frames++;}
    return (1000*frames/(now-begin)).toFixed(1);
  });
  console.log('4WD display callbacks per second, 5 s',sustained);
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
      await wait(510);
      const after=await view.screenshot({path:profile+'/oled-'+protocol+'.png'});
      assert.ok(!after.equals(before),'No movement in '+protocol+' view');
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
    await open(name);
    await page.waitForFunction(title=>JSON.parse(localStorage.getItem('pinflow.session.1')||'{}').name===title,sample.name);
    await page.waitForTimeout(1500);
  });
  await session(async page=>{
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
