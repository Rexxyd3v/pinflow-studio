import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {RadioNetwork} from '../src/preview/radio/radio.ts';
import {wifiPage} from '../src/preview/radio/wifiPage.ts';

const [runner,runtime,image]=process.argv.slice(2);
const child=spawn(resolve(runner),['--pinflow-qemu',resolve(runtime),resolve(image)],{stdio:['pipe','pipe','inherit']});
const air=new RadioNetwork();
air.add('cam','StreamQA');
const timer=setInterval(()=>{
  const frame=air.take('cam');
  if(frame&&child.stdin.writable)child.stdin.write(frame);
},8);
createInterface({input:child.stdout}).on('line',line=>{
  if(line.startsWith('radio '))air.receive('cam',line.slice(6).trim());
});
try{
  const deadline=Date.now()+45000;
  while(!air.devices.get('cam')?.ports.has(80)&&Date.now()<deadline&&child.exitCode===null)await delay(25);
  assert.ok(air.connectWifi('StreamQA','12345678'));
  const page=wifiPage(air,air.urls()[0].url);
  for(let pass=0;pass<2;pass++){
    let previous:number|undefined;
    for(let frame=1;frame<=12;frame++){
      const response=await page.request('GET','/live','',previous);
      assert.equal(response.status,200,response.body.slice(0,80));
      assert.ok(response.continuation);
      previous=response.continuation;
      assert.equal(response.body,'data:image/jpeg;base64,'+Buffer.from([255,216,0,frame,255,217]).toString('base64'));
      if(frame===1)assert.equal(response.headers?.['x-sequence'],'start');
    }
    const status=await page.request('GET','/status','');
    assert.equal(status.body,'ok');
    assert.equal(status.headers?.etag,'test');
  }
  console.log('PASS two 12-frame handlers, local counter, interrupt, reconnect, headers');
}finally{clearInterval(timer);child.kill();}
