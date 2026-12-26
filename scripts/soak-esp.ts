// node scripts/soak-esp.ts runner runtime EspEchoQA.merged.bin EspBlinkQA.merged.bin [seconds]
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {execFile} from 'node:child_process';
import {resolve} from 'node:path';
import {createInterface} from 'node:readline';
import {setTimeout as delay} from 'node:timers/promises';
import {RadioNetwork} from '../src/preview/radio/radio.ts';

const [runner,runtime,bt,blink,duration='300',interval='2000']=process.argv.slice(2);
const air=new RadioNetwork(),start=Date.now();
air.add('bt','bt');
const device=air.devices.get('bt')!;
let sent=0,echoes=0,edges=0,cycles=0;
const boards=[bt,blink].map((file,i)=>{
  const proc=spawn(resolve(runner),['--pinflow-qemu',resolve(runtime),resolve(file)],{windowsHide:true,stdio:['pipe','pipe','inherit']});
  let log='',ready=false;
  createInterface({input:proc.stdout}).on('line',line=>{
    if(i===0 && line.startsWith('radio ')){
      if(process.env.PINFLOW_TRACE)console.log('RX',Buffer.from(line.slice(6),'hex').toString());
      air.receive('bt',line.slice(6));
    }
    if(i===1 && line==='gpio 2 1')edges++;
    if(line.startsWith('serial ')){
      if(i===0 && ready && line==='serial 71')echoes++;
      log=(log+String.fromCharCode(parseInt(line.slice(7),16))).slice(-256);
      if(log.endsWith(' READY')){
        assert.equal(ready,false,'Unexpected firmware reset');
        ready=true;
        console.log(log.slice(-12),Date.now()-start,'ms');
      }
    }
  });
  return proc;
});
// Collect private bytes for these two guests only. Keep startup out of the baseline.
const memory:number[]=[];
const sample=setInterval(()=>{
  if(process.platform!=='win32'||!boards.every(p=>p.pid&&p.exitCode===null))return;
  execFile('powershell.exe',['-NoProfile','-Command',
    '(Get-Process -Id '+boards.map(p=>p.pid).join(',')+' | Measure-Object PrivateMemorySize64 -Sum).Sum'],
    {windowsHide:true,timeout:10000},(error,out)=>{
      if(!error&&Number(out)>0){
        memory.push(Math.round(Number(out)/1048576));
        console.log('Guest private MiB',memory.at(-1),'host heap MiB',Math.round(process.memoryUsage().heapUsed/1048576));
      }
    });
},30000);
try{
  let next=0,previousEdges=0;
  while(Date.now()-start<Number(duration)*1000){
    for(const proc of boards)assert.equal(proc.exitCode,null);
    if(device.classic && Date.now()>next && Date.now()-start<Number(duration)*1000-1500 && echoes===sent){
      if(sent && sent%10===0 && device.peer){
        air.classicLink(device);cycles++;next=Date.now()+400;
      }else{
        if(!device.peer)air.classicLink(device);
        assert.ok(air.write(device,'q'));
        sent++;next=Date.now()+Number(interval);
        if(sent%10===0){
          assert.ok(edges>previousEdges && echoes>=sent-2,JSON.stringify({edges,echoes,sent}));
          previousEdges=edges;
        }
      }
    }else if(echoes<sent && Date.now()>next+(echoes===0?30000:10000)){
      throw Error('Bluetooth echo timed out: '+JSON.stringify({edges,echoes,sent}));
    }
    const data=air.take('bt');if(data){
      if(process.env.PINFLOW_TRACE)console.log('TX',data);
      boards[0].stdin.write(data);
    }
    await delay(25);
  }
  const bluetoothBytes=device.terminal.replaceAll('› q','').length;
  console.log({seconds:(Date.now()-start)/1000,edges,echoes,sent,cycles,bluetoothBytes});
  assert.equal(device.terminal,'› qq'.repeat(sent).slice(-8192));
  assert.ok(cycles && edges>0 && echoes===sent);
  if(memory.length>1)console.log('Guest private memory change (MiB)',memory.at(-1)!-memory[0]);
}finally{clearInterval(sample);for(const p of boards)p.kill()}
