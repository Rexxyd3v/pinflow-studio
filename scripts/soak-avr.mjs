// node scripts/soak-avr.mjs Blink.ino.hex [seconds] [board count]
import {Worker} from 'node:worker_threads';
import {readFileSync} from 'node:fs';
import {setTimeout as wait} from 'node:timers/promises';
import {build} from 'esbuild';
import assert from 'node:assert/strict';

const hex=readFileSync(process.argv[2],'utf8');
const seconds=Number(process.argv[3]??180),count=Number(process.argv[4]??4);
assert(seconds>=5&&Number.isInteger(count)&&count>0);
const bundle=await build({entryPoints:['src/boards/avr/uno.worker.ts'],bundle:true,write:false});
const source=`
const {parentPort}=require('node:worker_threads');
global.self={postMessage:data=>parentPort.postMessage(data)};
${bundle.outputFiles[0].text}
parentPort.on('message',data=>self.onmessage({data}));
`;
const workers=[];
const states=Array.from({length:count},()=>({ms:0,edges:0,led:false,frames:0}));
try{
  for(const s of states){
    const worker=new Worker(source,{eval:true});
    workers.push(worker);
    worker.on('message',data=>{
      if(data.error)throw Error(data.error);
      if(data.outputs===undefined)return;
      assert(data.ms>=s.ms,'Unexpected board reset');
      const led=!!(data.outputs&8192);
      if(led!==s.led)s.edges++;
      Object.assign(s,{led,ms:data.ms,frames:s.frames+1});
    });
    worker.postMessage({hex});
  }
  for(let elapsed=0;elapsed<seconds;elapsed+=5){
    const prev=states.map(s=>s.ms);
    await wait(Math.min(5,seconds-elapsed)*1000);
    states.forEach((s,i)=>assert(s.ms>prev[i],'Board '+i+' stopped'));
  }
  console.table(states);
  for(const s of states)assert(s.edges>1&&Math.abs(s.edges-s.ms/500)<4,'Missed D13 transitions');
}finally{await Promise.all(workers.map(w=>w.terminate()));}
