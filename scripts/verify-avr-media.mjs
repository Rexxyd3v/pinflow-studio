import {build} from 'esbuild';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright-core');
const browser=await chromium.launch({executablePath:process.env.PINFLOW_CHROMIUM,args:['--autoplay-policy=no-user-gesture-required']});
try{
const page=await browser.newPage();
await page.route('http://localhost/**',r=>r.fulfill({body:'<html></html>',contentType:'text/html'}));
page.on('console',c=>console.log(c.text()));await page.goto('http://localhost/');
const worker=await build({entryPoints:['src/boards/avr/uno.worker.ts'],bundle:true,write:false});
const js=await build({stdin:{contents:`
import {cardDirectory,readCardFile,recoverCardFile} from './src/storage/cardStorage.ts';

import {parseBench} from './src/circuit/bench.ts';
import {solveDC} from './src/electronics/dc.ts';
import {avrPin} from './src/boards/boardSignals.ts';
import {PlayerAudio} from './src/audio/dfAudio.ts';
window.check=async({src,hex,circuit})=>{
 const id=crypto.randomUUID(),url=URL.createObjectURL(new Blob([src],{type:'text/javascript'}));
 const bytes=new Uint8Array(417*350);for(let i=0;i<350;i++)bytes.set([255,251,144,0],417*i);
 await cardDirectory(id,{add:[new File([bytes],'01/001.mp3'),new File([bytes],'MP3/0001.mp3')]});
 const usb=crypto.randomUUID();
 const [file]=await cardDirectory(usb,{add:[new File([bytes],'001.mp3')]});
 const db=await new Promise(resolve=>{const req=indexedDB.open('pinflow-microsd');req.onsuccess=()=>resolve(req.result)});
 async function corrupt(){
   const tx=db.transaction('contents','readwrite');
   tx.objectStore('contents').put(new Blob([new Uint8Array(file.size)]),[usb,file.name]);
   await new Promise((ok,fail)=>{tx.oncomplete=ok;tx.onabort=fail});
 }
 await corrupt();
 const rejected=async job=>job.then(()=>false,()=>true);
 if(!await rejected(readCardFile(file)))throw Error('undetected corruption');
 await recoverCardFile(file);
 if((await readCardFile(file)).size!==bytes.length)throw Error('bad recovery');
 console.log('PASS recovered exact CRC after payload corruption');
 // Synthesized anti-phase PCM exercises both DACs even with no speaker.
 const music=crypto.randomUUID();
 const pcm=new Uint8Array(44+4*44100*3);
 const view=new DataView(pcm.buffer);
 for(const [at,s] of [[0,'RIFF'],[8,'WAVEfmt '],[36,'data']])pcm.set(new TextEncoder().encode(s),at);
 for(const [at,n] of [[4,pcm.length-8],[16,16],[24,44100],[28,176400],[40,pcm.length-44]])view.setUint32(at,n,true);
 for(const [at,n] of [[20,1],[22,2],[32,4],[34,16]])view.setUint16(at,n,true);
 for(let i=44;i<pcm.length;i+=4){
   const n=Math.round(26000*Math.sin((i-44)*Math.PI/200));
   view.setInt16(i,n,true);view.setInt16(i+2,-n,true);
 }
 await cardDirectory(music,{add:[new File([pcm],'001.wav')]});
 const probe=new PlayerAudio(()=>{},msg=>{throw Error(msg)});
 probe.check({powered:true,usbDrive:music,volts:5});
 const command=(cmd,arg)=>probe.receive({key:'dfPlayer',cmd,arg});
 await command(3,1);
 let peak=0;
 for(let i=0;i<20;i++){
   await new Promise(r=>setTimeout(r,20));
   const pair=probe.dac();
   if(pair&&Math.abs(pair.L+pair.R)<.005)peak=Math.max(peak,Math.abs(pair.L));
 }
 if(peak<.2)throw Error('stereo line output '+peak);
 await command(26,1);
 if(probe.dac()||!probe.playing)throw Error('DAC disable interrupted decoding');
 await command(26,0);
 if(!probe.dac())throw Error('DAC not restored');
 probe.check({powered:true,volts:5});
 if(probe.playing)throw Error('USB ejection failed');
 probe.stop();
 console.log('PASS stereo DAC, disable/enable, USB ejection',peak);
 for(const [i,code] of hex.entries()){
  const key=i?'nano':'uno';
  const l=parseBench(circuit);
  l.parts.microSd.cardId=id;Object.assign(l.parts.dfPlayer,{usbDrive:usb,usbInserted:true});
  if(!l.wires.some(w=>w.b==='DF BUSY'))throw Error('missing preset wire');
  if(i){
    l.parts.nano=l.parts.uno;delete l.parts.uno;
    for(const w of l.wires)if(/^(D|GND|5V)/.test(w.a))w.a=avrPin('nano',w.a.startsWith('GND')?'GND':w.a);
  }
  const drive={key,outputs:0,driven:0};
  const measure=()=>solveDC(l,0,0,undefined,{},undefined,{}, {},undefined,undefined,undefined,[drive]);
  await new Promise((resolve,reject)=>{
   const w=new Worker(url);
   const player=new PlayerAudio((key,index,cmd)=>w.postMessage({ended:{key,index,cmd}}),msg=>console.log(msg));
   const t=setTimeout(()=>reject(Error('timeout '+out)),15000);
   let out='';
   const refresh=(hex)=>{
    drive.audioLoad={dfPlayer:{...player.sample(),playing:player.playing,dacDisabled:player.dacDisabled,dac:player.dac()}};
    const r=measure();
    player.check(r.players[0]);
    w.postMessage({hex,wiring:r.ports.get(key).digital,players:r.players[0].routes});
   };
   w.onerror=e=>reject(Error(e.message));
   w.onmessage=({data})=>{
    if(data.ms)Object.assign(drive,{outputs:data.outputs,driven:data.driven,pullups:data.pullups});if(data.player)void player.receive(data.player);
    if(data.text){
     out+=data.text;
     if(out.includes("END")){
       console.log(key,JSON.stringify(out));clearTimeout(t);clearInterval(timer);w.terminate();player.stop();
       if(out.trim().split(/\\s+/).join(',')==='1,2,0,1,1,1,2,2,END')resolve();else reject(Error(out));
     }
    }
   };
   refresh(code);
   const timer=setInterval(()=>refresh(),25);
  });
 }
 await cardDirectory(usb,{remove:file.name});
 if(!await rejected(recoverCardFile(file)))throw Error('restored deleted file');
 db.close();
};`,resolveDir:process.cwd()},bundle:true,write:false});
await page.addScriptTag({content:js.outputFiles[0].text});
await page.evaluate(args=>window.check(args),{src:worker.outputFiles[0].text,circuit:JSON.parse(readFileSync('examples/DFPlayer-Mini.pinflow.json','utf8')).circuit,hex:['uno','nano'].map(b=>readFileSync('.verification/UsbPlayerQA-'+b+'/UsbPlayerQA.ino.hex','utf8'))});
}finally{await browser.close()}

