// Interactive opt-in check. Only aggregate predictions go to the console.
import {createRequire} from 'node:module';
import {readdirSync} from 'node:fs';
import {resolve} from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright-core');
const worker=readdirSync('dist/assets').find(n=>/^gestures\.worker-.*\.js$/.test(n));
if(!worker)throw Error('Build the frontend first.');
const allowed=new Set([worker,...readdirSync('dist/assets').filter(n=>n.startsWith('vision_wasm_'))]);
const browser=await chromium.launch({channel:'chrome',headless:false,args:['--window-size=850,740']});
try{
  const page=await browser.newPage({viewport:null});
  await page.route('**/*',async route=>{
    const {origin,pathname}=new URL(route.request().url());
    if(origin!=='http://localhost:45890')return route.abort();
    if(pathname==='/')return route.fulfill({contentType:'text/html',body:html()});
    if(pathname==='/gestures/gesture_recognizer.task'||pathname.startsWith('/assets/')&&allowed.has(pathname.slice(8)))
      return route.fulfill({path:resolve('dist'+pathname),contentType:pathname.endsWith('.wasm')?'application/wasm':pathname.endsWith('.js')?'text/javascript':'application/octet-stream'});
    return route.abort();
  });
  await page.goto('http://localhost:45890/');
  await page.bringToFront();
  await page.evaluate(src=>{
    const el=id=>document.getElementById(id);
    let worker,stream,active=false;
    const video=el('camera');
    const ctx=el('crop').getContext('2d');
    const tests=[['Open_Palm','✋ Open palm'],['Closed_Fist','✊ Closed fist'],['Thumb_Up','👍 Thumbs up'],['Victory','✌️ Peace sign'],['Pointing_Up','☝️ Index finger up'],['Thumb_Down','👎 Thumbs down'],['ILoveYou','🤟 I love you'],['None','Put your hand down']];
    function stop(reason){
      active=false;
      stream?.getTracks().forEach(t=>t.stop());
      video.srcObject=null;
      worker?.terminate();
      ctx.clearRect(0,0,320,240);
      el('end').hidden=true;
      el('guide').textContent=reason;
      el('start').hidden=false;
    }
    el('end').onclick=()=>stop('Stopped');
    window.addEventListener('pagehide',()=>stop('Closed'));
    el('start').onclick=async()=>{
      if(active)return;
      active=true;
      el('start').hidden=true;el('end').hidden=false;
      el('guide').textContent='Allow the webcam to start';
      const results=[];
      let phase=0,t=0,counts={},last='',streak=0,stable='Unknown';
      const next=()=>{
        el('guide').textContent=tests[phase][1];t=performance.now();counts={};last='';streak=0;stable='Unknown';
        el('detected').textContent='Get ready';
      };
      const loop=async()=>{
        if(!active)return;
        try{
          const w=video.videoWidth,h=video.videoHeight,scale=Math.max(320/w,240/h);
          ctx.drawImage(video,(320-w*scale)/2,(240-h*scale)/2,w*scale,h*scale);
          const bitmap=await createImageBitmap(ctx.canvas);
          if(active)worker.postMessage(bitmap,[bitmap]);else bitmap.close();
        }catch(e){stop(e.message);}
      };
      try{
        stream=await navigator.mediaDevices.getUserMedia({audio:false,video:true});
        if(!active){stop('Stopped');return;}
        video.srcObject=stream;await video.play();
        el('guide').textContent='Loading the local model…';
        worker=new Worker(src);
        worker.onerror=e=>stop(e.message);
        worker.onmessage=({data})=>{
          if(!active)return;
          if(data.error)return stop(data.error);
          if(data.ready){next();loop();return;}
          const elapsed=performance.now()-t;
          streak=data.name===last?streak+1:1;last=data.name;
          if(streak>=3)stable=data.name;
          el('detected').textContent=(phase+1)+' / '+tests.length+'    ·    '+Math.max(0,Math.ceil((5100-elapsed)/1000))+'s    ·    '+stable;
          if(elapsed>=2100)counts[stable]=(counts[stable]||0)+1;
          if(elapsed>=5100){
            const best=Object.keys(counts).sort((a,b)=>counts[b]-counts[a])[0];
            results.push({target:tests[phase][0],best,counts});
            if(++phase===tests.length){
              const hits=results.filter(x=>x.best===x.target).length;
              stop('Complete · '+hits+' / '+results.length+' matched');
              el('detected').textContent='Webcam off';el('start').hidden=true;
              window.results=results;return;
            }
            next();
          }
          setTimeout(loop,90);
        };
      }catch(e){stop(e.message);}
    };
  },'/assets/'+worker);
  await page.waitForFunction(()=>window.results,null,{timeout:540000});
  console.log(JSON.stringify(await page.evaluate(()=>window.results)));
  await page.waitForTimeout(3500);
}finally{await browser.close();}

function html(){return `<!doctype html><meta charset="utf-8"><title>PinFlow · Local gesture test</title>
<style>body{font:16px system-ui;color:#e9f2ed;background:#141b1a;text-align:center;margin:16px}canvas{max-height:48vh;width:min(500px,90vw);object-fit:contain;background:#0c1010;border-radius:9px;transform:scaleX(-1)}button{background:#60deb4;color:#071812;padding:10px 18px;border:0;border-radius:6px;font:inherit;font-weight:600}p{color:#b1c8bf;margin:10px}h1{margin:14px}#detected{white-space:pre}</style>
<strong>PinFlow Studio &nbsp; / &nbsp; Local webcam test</strong>
<h1 id="guide">Hold each gesture for five seconds</h1>
<video hidden id="camera" muted playsinline></video><canvas id="crop" width="320" height="240"></canvas>
<p id="detected">Keep one hand fully inside the frame.</p>
<button id="start">Start webcam test</button> <button id="end" hidden>Stop camera</button>
<p>Local processing only. No photos or video saved.</p>`;}
