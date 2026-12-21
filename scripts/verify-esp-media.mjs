// node scripts/verify-esp-media.mjs <QEMU runner> <PICSimLab folder> <espDev|nodeMcu> <merged.bin>
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';
const [runner,runtime,key,firmware]=process.argv.slice(2);
const {chromium}=createRequire(import.meta.url)('playwright-core');
const browser=await chromium.launch({executablePath:process.env.PINFLOW_CHROMIUM,args:['--autoplay-policy=no-user-gesture-required']});
let child;
try{
 const page=await browser.newPage();
 await page.route('http://localhost/**',r=>r.fulfill({body:'<html></html>',contentType:'text/html'}));
 page.on('console',c=>console.log(c.text()));
 await page.goto('http://localhost/');
 const js=await build({stdin:{resolveDir:process.cwd(),contents:`
 import {cardDirectory,readCardFile,recoverCardFile,formattedCapacity} from './src/storage/cardStorage.ts';
 import {parseBench} from './src/circuit/bench.ts';
 import {solveDC} from './src/electronics/dc.ts';
 import {signals} from './src/boards/boardSignals.ts';
 import {PlayerAudio} from './src/audio/dfAudio.ts';
 import {EspPlayer} from './src/boards/esp/espPlayer.ts';
 import {espFirmware} from './src/boards/esp/espFirmware.ts';
 import {SdBridge,radioQuery,radioReply} from './src/storage/sdBridge.ts';
 import example from './examples/DFPlayer-Mini.pinflow.json';
 window.init=async key=>{
   const cpu=espFirmware(key),drive={key,esp:cpu.receive([]).esp,outputs:0,driven:0,audioLoad:{}};
   const board=signals(drive,0),gpio=n=>board.contacts.find(c=>c.n===n).id;
   const l=parseBench(example.circuit);l.parts.uno.hidden=true;l.parts[key]={x:-100,z:0};
   const power=key==='espDev'?'ESP VIN':'MCU 5V';
   const pins={'5V':power,'GND 1':board.ground,D4:gpio(27),D10:gpio(16),D11:gpio(17)};
   l.wires=l.wires.slice(0,8).map(w=>({...w,a:pins[w.a]??w.a}));
   const card=crypto.randomUUID(),sdCard=crypto.randomUUID();
   l.parts.microSd.cardId=card;
   l.parts.sdModule={x:100,z:0};l.parts.microSd2={x:100,z:0,cardId:sdCard,reader:'sdModule'};
   for(const [pin,b] of Object.entries({VCC:power,GND:board.ground,CS:gpio(5),SCK:gpio(18),MOSI:gpio(23),MISO:gpio(19)}))
     l.wires.push({a:'SD '+pin,b,color:'#000000'});
   const bytes=new Uint8Array(417*500);for(let i=0;i<500;i++)bytes.set([255,251,144,0],417*i);
   await cardDirectory(card,{add:[new File([bytes],'0001.mp3')]});
   await cardDirectory(sdCard,{add:[new File(['pinflow'],'log.txt'),new File(['must truncate this old file'],'result.bin')]});
   let out='';
   const uart=new EspPlayer(key,s=>{out+=s});
   const player=new PlayerAudio((...args)=>uart.reply(...args),console.log);
   const sd=new SdBridge(key,true,console.log);
   window.verifyStorage=async()=>{
     const route={storageCards:new Map([[key+':5',sdCard]])};
     const test=q=>sd.request('5|'+q,route);
     const check=(pass,label)=>{if(!pass)throw Error(label)};
     const file=(await cardDirectory(sdCard)).find(f=>f.name==='result.bin');
     check(file.size===1115,'Wrong size');
     const bytes=new Uint8Array(await (await readCardFile(file)).arrayBuffer());
     check(new TextDecoder().decode(bytes.slice(0,4))==='tXst'&&bytes.slice(4).every((b,i)=>b===(i&255)),'Wrong bytes');
     const db=await new Promise(resolve=>{const r=indexedDB.open('pinflow-microsd');r.onsuccess=()=>resolve(r.result)});
     const change=fn=>new Promise((resolve,reject)=>{
       const tx=db.transaction(['contents','entries'],'readwrite');
       tx.onabort=()=>reject(tx.error);tx.oncomplete=()=>resolve();fn(tx);
     });
     try{
       const id=[sdCard,file.name];
       await change(tx=>tx.objectStore('contents').put(new Blob([new Uint8Array(file.size)]),id));
       check(await test('R|0|result.bin')===null,'Corrupt read');
       check(await test('P|0|ff|result.bin')===null,'Corrupt append');
       await recoverCardFile(file);
       check((await test('R|0|result.bin'))[1]===88,'Mirror restoration');
       await change(tx=>tx.objectStore('entries').put({...file,name:'filler',size:formattedCapacity-3*32768}));
       check(await test('C|0|large')!==null,'Create on full card');
       check(await test('W|0|01|large')===null,'Full card accepted write');
       await change(tx=>tx.objectStore('entries').delete([sdCard,'filler']));
       check(await test('P|0|zz|result.bin')===null,'Bad packet');
       const interrupted=test('P|0|ff|result.bin');
       sd.check({storageCards:new Map()});
       check(await interrupted===null,'Disconnected write');
       check(await test('R|0|result.bin')===null,'Read without remount');
       await test('B|0|');
       check((await test('R|1115|result.bin')).length===0,'Uncommitted data visible');
       return 'Integrity, recovery, capacity and interruption PASS';
     }finally{db.close()}
   };
   window.tick=async lines=>{
     drive.esp=cpu.receive(lines).esp;
     drive.audioLoad.dfPlayer={...player.sample(),playing:player.playing};
     const result=solveDC(l,0,0,undefined,{},undefined,{}, {},undefined,undefined,undefined,[drive]);
     const mod=result.players[0];player.check(mod);uart.update(mod.routes);
     if(!mod.routes.length||!result.storageCards.size)throw Error(JSON.stringify([mod,[...result.storageCards]]));
     for(const line of lines){
       const query=radioQuery(line);
       if(query!==undefined)out+=radioReply(await sd.request(query,result));
       if(line.startsWith('uart ')){
         const e=uart.receive(line,mod.routes);
         if(e)await player.receive(e);
       }
     }
     const data=out+cpu.exchange(result).input;out='';return data;
   }
 }`},bundle:true,write:false});
 await page.addScriptTag({content:js.outputFiles[0].text});
 await page.evaluate(k=>window.init(k),key);
 const start=Date.now(),lines=[];
 let text='',ports=0,firstMount=true;
 child=spawn(resolve(runner),['--pinflow-qemu',resolve(runtime),resolve(firmware)],{stdio:['pipe','pipe','inherit']});
 createInterface({input:child.stdout}).on('line',line=>{
   if(line.startsWith('serial '))text+=String.fromCharCode(parseInt(line.slice(7),16));
   if(line.startsWith('uart '))ports++;
   lines.push(line);
 });
 while(Date.now()-start<60000 && child.exitCode===null && !/STOP PASS|Guru Meditation/.test(text)){
   const data=await page.evaluate(lines=>window.tick(lines),lines.splice(0));
   if(firstMount && data.includes('radio 534421')){
     firstMount=false;
     if(process.env.PINFLOW_SLOW_MOUNT==='1')await delay(8500);
   }
   if(data)child.stdin.write(data);
   await delay(15);
 }
 console.log(key,ports,'UART bytes',text.slice(-270));
 assert.match(text,/SD PASS[\s\S]*WRITE APPEND PASS[\s\S]*PLAYER READY[\s\S]*PLAY PASS[\s\S]*PAUSE PASS[\s\S]*RESUME PASS[\s\S]*STOP PASS/);
 console.log(await page.evaluate(()=>window.verifyStorage()));
}finally{child?.kill();await browser.close()}
