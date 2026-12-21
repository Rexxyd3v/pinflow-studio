// node scripts/soak-esp.ts runner runtime EspEchoQA.merged.bin EspBlinkQA.merged.bin [seconds]
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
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
  const proc=spawn(resolve(runner),['--pinflow-qemu',resolve(runtime),resolve(file)],{stdio:['pipe','pipe','inherit']});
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
}finally{for(const p of boards)p.kill()}
