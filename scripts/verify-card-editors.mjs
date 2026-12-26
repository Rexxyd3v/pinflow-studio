// Isolated IndexedDB and headless Edge. Requires Playwright Core.
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright-core');
import {build} from 'esbuild';
const contents=`
import React from 'react';
import {createRoot} from 'react-dom/client';
import {CardFiles} from './src/storage/CardFiles.tsx';
import * as storage from './src/storage/cardStorage.ts';
import {SdBridge} from './src/storage/sdBridge.ts';
window.sd=storage;
window.bridge=new SdBridge('esp',true,console.error);
const root=createRoot(document.querySelector('#root'));
const layout={parts:{microSd:{cardId:'test'}}};
window.openMode=mode=>root.render(React.createElement(CardFiles,{layout,mode,key:mode}));
openMode('Files')
`;
const result=await build({stdin:{contents,resolveDir:process.cwd()},bundle:true,write:false,outdir:'.verification/test',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'}});
const js=result.outputFiles.find(f=>f.path.endsWith('.js')).text;
const browser=await chromium.launch({channel:'msedge',headless:true});
try{
const p=await browser.newPage();
p.setDefaultTimeout(15000);
const errors=[];
p.on('pageerror',e=>{errors.push(e.message);console.log(e.message)});
await p.route('http://localhost/**',r=>r.fulfill({contentType:'text/html',body:'<style>'+result.outputFiles.find(f=>f.path.endsWith('.css')).text+'</style><div id="root" style="display:flex;height:460px;width:480px" class="web-pane"></div>'}));
await p.addInitScript({content:'document.addEventListener("DOMContentLoaded",()=>{'+js+'\n});'});
await p.goto('http://localhost/');
const click=t=>p.getByRole('button',{name:t,exact:true}).click();
const field=t=>p.getByLabel(t,{exact:true});
const title=t=>p.getByTitle(t,{exact:true}).click();
const apply=async name=>{await field('Name or destination').fill(name);await click('Apply')};
const poll=(fn,arg)=>p.waitForFunction(fn,arg,{timeout:6000});
await title('New folder');await apply('logs');await title('logs');
await click('New note');await apply('serial');
await field('Notepad').fill('PWM 112');
await p.getByText('Saved',{exact:true}).waitFor();
await click('Files');
await title('Actions for logs/serial.txt');await click('Copy');await apply('backup/serial.txt');
await title('Up one folder');await title('Actions for backup');await click('Rename');await apply('copies');
await title('copies');await title('copies/serial.txt');
assert.equal(await field('Notepad').inputValue(),'PWM 112');
await field('Notepad').fill('recover me');
await poll(async()=>{
  const f=(await sd.cardDirectory('test')).find(f=>f.name==='copies/serial.txt');
  return (await sd.cardDraft(f))?.blob.size===10;
});
await p.reload();
await p.evaluate(async()=>{
 const name='copies/serial.txt';
 for(const op of [{remove:name},{transfer:{from:'copies',to:'renamed',copy:false}},
      {transfer:{from:name,to:'copies/new.txt',copy:false}}]){
   try{await sd.cardDirectory('test',op);throw Error('Unexpected change with an unsaved draft');}
   catch(e){if(!e.message.includes('Unsaved draft'))throw e;}
 }
});
console.log('PASS blocked deletion, rename and folder move of recovered drafts');
await title('copies');await title('copies/serial.txt');await click('Restore');await poll(()=>document.querySelector('textarea')?.value==='recover me');
assert.equal(await field('Notepad').inputValue(),'recover me');
await p.getByText('Saved',{exact:true}).waitFor();
await field('Notepad').fill('unsaved private draft');
await p.evaluate(async()=>{const f=(await sd.cardDirectory('test')).find(f=>f.name==='copies/serial.txt');await sd.persistCard({...f,previous:f.modified,modified:f.modified+1,blob:new Blob(['from board'])})});
await p.getByText('Save copy',{exact:true}).waitFor();await click('Discard');
await poll(()=>document.querySelector('textarea')?.value==='from board');
console.log('PASS folder, copy, rename, autosave, draft recovery and concurrent board edit');
await p.evaluate(()=>openMode('Sheets'));
await click('New sheet');await apply('temp');
await field('A1').fill('23');await field('A2').fill('27');await field('B1').fill('=AVERAGE(A1:A2)');await field('B1').blur();
assert.equal(await field('B1').inputValue(),'25');
await p.getByText('Saved',{exact:true}).waitFor();
await click('Chart');await click('Live');
await p.evaluate(async()=>{
 const c={storageCards:new Map([['esp:5','test']])};
 for(const q of ['5|B|0','5|A|0|temp.csv','5|P|0|0d0a3432|temp.csv'])if(!await bridge.request(q,c))throw Error(q);
});
await p.getByText(/Latest 42/).waitFor();
await p.evaluate(async()=>{
 const c={storageCards:new Map([['esp:5','test']])};
 for(const bytes of ['0d0a3433','0d0a3434'])if(!await bridge.request('5|P|0|'+bytes+'|temp.csv',c))throw Error('append');
});
await p.getByText(/Latest 44/).waitFor();
console.log('PASS formula and chart updated from SdBridge append');
await p.evaluate(async()=>{
  await sd.cardDirectory('test',{add:[new File(['1,"bad'],'bad.csv'),new File(['x'.repeat(2100000)],'large.txt'),
  new File(['a'.repeat(12100000)+',123'],'large.csv')]});openMode('Files')
});
await title('bad.csv');await p.getByText(/Unclosed quoted/).waitFor();
await p.evaluate(async()=>{const f=(await sd.cardDirectory('test')).find(f=>f.name==='bad.csv');await sd.persistCard({...f,previous:f.modified,modified:f.modified+1,blob:new Blob(['123,456'])})});
await field('B1').waitFor();assert.equal(await field('B1').inputValue(),'456');
await click('Files');await title('large.txt');assert.equal(await field('Notepad').evaluate(n=>n.value.length),2100000);
await click('Files');await title('large.csv');assert.equal(await field('B1').inputValue(),'123');
console.log('PASS malformed CSV recovery, large CSV and text');
await p.evaluate(async()=>{
  const wav=new Uint8Array(80044),v=new DataView(wav.buffer);
  const put=(i,s)=>wav.set(new TextEncoder().encode(s),i);
  put(0,'RIFF');v.setUint32(4,wav.length-8,true);put(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);
  v.setUint32(24,8000,true);v.setUint32(28,8000,true);v.setUint16(32,1,true);v.setUint16(34,8,true);put(36,'data');v.setUint32(40,80000,true);wav.fill(128,44);
  await sd.cardDirectory('test',{add:[new File([wav],'silence.wav')]});
});
await click('Files');await title('silence.wav');await p.locator('audio').evaluate(async a=>{a.muted=true;await a.play();window.link=a.src;});
await p.evaluate(async()=>sd.cardDirectory('test',{add:[new File(['other'],'more.csv')]}));
await p.waitForTimeout(750);
assert.ok(await p.locator('audio').evaluate(a=>a.src===window.link&&a.currentTime>.35&&!a.paused));
assert.deepEqual(errors,[]);
console.log('PASS uninterrupted audio');
}finally{await browser.close();}



