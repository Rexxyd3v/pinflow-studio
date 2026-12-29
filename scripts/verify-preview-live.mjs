// Headless integration test. Only the native IPC and the peer board are simulated.
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright-core');
const browser=await chromium.launch({executablePath:process.env.PINFLOW_CHROMIUM});
try{
  const page=await browser.newPage();
  page.setDefaultTimeout(7500);
  page.on('pageerror',e=>console.error(e.message));
  await page.route('http://localhost/**',route=>route.fulfill({contentType:'text/html',body:'<main></main>'}));
  await page.goto('http://localhost/');
  await page.addScriptTag({path:'src-tauri/src/web-serial.js'});
  await page.evaluate(()=>{
    window.isTauri=true;
    const listeners=new Map();
    window.dispatchNative=(event,payload)=>listeners.get(event)?.({payload});
    window.stats={opens:0,claims:0,replies:[],closes:0};
    window.__TAURI_INTERNALS__={
      transformCallback:fn=>fn,
      async invoke(cmd,data){
        if(cmd==='plugin:event|listen')listeners.set(data.event,data.handler);
        if(cmd==='usb_exchange'){
          const r=window.__pinflowUsb(data.packet);
          if(window.lag&&r.ports.some(p=>p.bytes.length)){
            window.lag=false;
            await new Promise(resolve=>setTimeout(resolve,1900));
          }
          window.dispatchNative('usb-result',[location.origin,JSON.stringify(r)]);
        }
        if(cmd==='wifi_view'&&data.action==='open'){stats.opens++;window.label=data.label}
        if(cmd==='wifi_reply')stats.replies.push(data);
      }
    };
  });
  const js=await build({stdin:{loader:'tsx',resolveDir:process.cwd(),contents:`
    import {createRoot} from 'react-dom/client';
    import {useState} from 'react';
    import {WebPreview} from './src/preview/WebPreview';
    import {RadioNetwork,packet} from './src/preview/radio/radio';
    const air=new RadioNetwork(),key='espDev';
    air.add(key,'DevKit');
    const device=air.devices.get(key);
    const emit=s=>air.receive(key,packet(s));
    for(const s of ['ap|Lab|12345678','listen|80','ble|Sensor','char|0|ffe0|ffe1|5|start','advertise'])emit(s);
    if(!air.connectWifi('Lab','12345678'))throw Error('AP not connected');
    let owned=false;
    const sim={air,keys:[key],portFor:()=>({owned,id:1,baud:115200,mounted:true,queued:0}),
      claim:(key,id,cb)=>{
        stats.claims++;owned=true;
        return {active:()=>owned,send:bytes=>cb(bytes),close:()=>{stats.closes++;owned=false}};
      }};
    function App(){
      const [hidden,hide]=useState(false);
      window.hidePreview=hide;
      return <WebPreview board="esp32" layout={{parts:{}}} sim={sim} hidden={hidden} minimize={()=>hide(true)} close={()=>{}}/>;
    }
    createRoot(document.querySelector('main')).render(<App/>);
    window.exercise=async i=>{
      await writer.write(Uint8Array.of(i));
      const r=await reader.read();
      if(r.done||r.value[0]!==i)throw Error('USB byte mismatch');
      emit('notify|0|sample-'+i+'!');
      if(!device.notifications.includes('sample-'+i+'!'))throw Error('Lost BLE subscription');
      window.dispatchNative('wifi-request',[window.label,i,'GET','/read?i='+i,'']);
      for(let j=0;j<15;j++){
        const msg=air.take(key);
        if(!msg)break;
        const s=msg.slice(6).trim().match(/../g).map(x=>String.fromCharCode(parseInt(x,16))).join('');
        if(s.startsWith('http|80|')&&s.includes('/read?i='+i+'|')){
          emit('reply|'+s.split('|')[2]+'|200|text/plain|value-'+i);
          return;
        }
      }
      throw Error('Lost HTTP request');
    };
  `},define:{'process.env.NODE_ENV':'"production"'},jsx:'automatic',bundle:true,write:false,loader:{'.css':'empty','.html':'text'}});
  await page.addScriptTag({content:js.outputFiles[0].text});
  await page.addStyleTag({content:'.wifi-live>div{width:360px;height:220px}'});
  const click=selector=>page.locator(selector).first().evaluate(el=>el.click());
  await click('.desk-shortcuts button[title="BLE Terminal"]');
  await click('.radio-view:not([hidden]) button:text-is("Connect")');
  await click('.radio-view:not([hidden]) button:text-is("Subscribe")');
  await page.locator('button:text-is("Unsubscribe")').waitFor({state:'attached'});
  await click('.desk-shortcuts button[title^="Chrome"]');
  const go=async url=>{
    const address=page.getByLabel('Web address');await address.fill(url);await address.press('Enter');
  };
  await go('http://localhost/');
  await page.evaluate(()=>{
    navigator.serial.requestPort().then(async p=>{
      await p.open({baudRate:115200});
      window.writer=p.writable.getWriter();window.reader=p.readable.getReader();
    });
  });
  await click('.usb-bar button:text-matches("Connect .*Virtual USB")');
  await page.waitForFunction(()=>window.reader);
  await go('http://192.168.4.1/');
  await page.waitForFunction(()=>window.label);
  for(let i=0;i<24;i++){
    if(i%4===0)await click('.preview-switch button:text-is("Phone")');
    if(i%4===1)await click('[title="Minimize Web Preview"]');
    if(i%4===2)await page.evaluate(()=>window.hidePreview(false));
    if(i%4===3)await click('.preview-switch button:text-is("Desktop")');
    await page.waitForFunction(hidden=>document.querySelector('.web-pane').hidden===hidden,i%4===1);
    if(i===1)await page.evaluate(()=>{window.lag=true});
    await page.evaluate(n=>Promise.race([
      window.exercise(n),
      new Promise((_,reject)=>setTimeout(()=>reject(Error('USB echo timeout')),7000))
    ]),i);
    await page.waitForFunction(n=>stats.replies.some(r=>r.id===n&&r.status===200&&r.body==='value-'+n),i);
  }
  const {claims,opens,closes,replies}=await page.evaluate(()=>stats);
  assert.deepEqual([claims,opens,closes,replies.length],[1,1,0,24]);
  assert.equal(await page.evaluate(()=>window.lag),false);
  console.log('PASS: 24 USB echoes, Wi-Fi responses and BLE notifications across six visibility/device cycles');
}finally{await browser.close()}
