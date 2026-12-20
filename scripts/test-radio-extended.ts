import {resolve} from 'node:path';
// node scripts/test-radio-extended.ts <merged.bin> <PICSimLab folder> <native bridge exe>
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {setTimeout as sleep} from 'node:timers/promises';
import {RadioNetwork} from '../src/preview/radio/radio.ts';
const [, ,image,runtime,executable]=process.argv;
assert.ok(image&&runtime&&executable);
const helper=spawn(executable,[],{stdio:['pipe','pipe','inherit']});
const jobs:{resolve:(value:any)=>void;reject:(error:Error)=>void}[]=[];
createInterface({input:helper.stdout}).on('line',line=>{
  const job=jobs.shift();if(!job)return;
  try{const reply=JSON.parse(line);if(reply.error)job.reject(new Error(reply.error));else job.resolve(reply.ok);}catch(e){job.reject(e as Error);}
});
const call=(kind:string,input:unknown)=>new Promise<any>((resolve,reject)=>{jobs.push({resolve,reject});helper.stdin.write(JSON.stringify({kind,input})+'\n');});
const air=new RadioNetwork((url,method,body,headers,tls)=>call('http',{url,method,body,headers,...tls}),input=>call('socket',input));
const children:ReturnType<typeof spawn>[]=[],text=new Map<string,string>();
let failure='';
try{
  for(const key of ['server','client']){
    air.add(key,key);text.set(key,'');
    const runner=process.env.PINFLOW_QEMU_TEST;
    const child=spawn(runner??(process.env.PINFLOW_PYTHON??process.env.LOCALAPPDATA+'/Programs/Python/Python311/python.exe'),
      runner?['--pinflow-qemu',resolve(runtime),resolve(image)]:['-I','-u','scripts/picsimlab-esp32.py',runtime,image],{stdio:['pipe','pipe','pipe']});children.push(child);
    child.on('error',e=>failure=e.message);let diagnostics='';
    child.stderr!.on('data',d=>diagnostics+=String(d));child.on('exit',code=>{if(code)failure=diagnostics;});
    let role=false;
    createInterface({input:child.stdout!}).on('line',line=>{
      if(line.startsWith('radio '))air.receive(key,line.slice(6).trim());
      if(line.startsWith('serial ')){
        const value=text.get(key)!+String.fromCharCode(parseInt(line.slice(7),16));text.set(key,value);
        if(value.endsWith('\n')){const last=value.trimEnd().split('\n').at(-1);if(last&&/PASS|FAIL|READY|mount/.test(last))console.log(key+' '+last.trim());}
        if(key==='server'&&!role&&value.includes('ROLE?')){role=true;child.stdin!.write('73\n');}
      }
    });
  }
  let startClient=false;
  const start=Date.now();
  while(Date.now()-start<150000){
    if(failure)throw new Error(failure);
    if(!startClient&&text.get('server')!.includes('SERVER READY')){startClient=true;children[1].stdin!.write('63\n');}
    for(const [index,key] of ['server','client'].entries()){
      let message;while((message=air.take(key)))children[index].stdin!.write(message);
      children[index].stdin!.write('bus 5398 0\n');
    }
    const combined=[...text.values()].join('\n');
    assert.doesNotMatch(combined,/FAIL|Guru Meditation|panic/);
    if(text.get('client')!.includes('CLIENT DONE'))break;
    await sleep(20);
  }
  const server=text.get('server')!,client=text.get('client')!;
  console.log(server);console.log(client);
  for(const marker of ['WIFI EVENT PASS','NOW SERVER PASS','BLE WRITE PASS'])assert.ok(server.includes(marker),marker);
  for(const marker of ['NVS PASS','LIBRARY STATE PASS','WIFI EVENT PASS','STATIC IP PASS','NOW CLIENT PASS','BLE READ PASS','BLE NOTIFY PASS','BLE CLIENT WRITE PASS','HTTPS PASS','TLS SOCKET PASS','CLIENT DONE'])assert.ok(client.includes(marker),marker);
  console.log('PASS: compiled QEMU firmware, native verified HTTPS/TLS, Wi-Fi events/static IP, ESP-NOW and BLE central read/write/notify.');
}finally{
  for(const key of [...air.devices.keys()])air.remove(key);
  await sleep(100);
  for(const child of children)child.kill();helper.kill();
}
