// node scripts/benchmark-esp-boot.ts <native binary> <merged.bin> <PICSimLab>
import {spawn} from 'node:child_process';
import {resolve} from 'node:path';
import {createInterface} from 'node:readline';
import {mkdtempSync,rmSync,copyFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {once} from 'node:events';
import assert from 'node:assert/strict';
const [runner,image,runtime]=process.argv.slice(2).map(value=>resolve(value));
const python=process.env.PINFLOW_PYTHON??process.env.LOCALAPPDATA+'/Programs/Python/Python311/python.exe';
async function boot(native:boolean,standby:boolean){
  const begin=performance.now();
  const dir=mkdtempSync(resolve(tmpdir(),'pinflow-bench-'));
  const flash=resolve(dir,'Simulation.ino.merged.bin');
  copyFileSync(image,flash);
  copyFileSync(image.replace(/\.merged\.bin$/,'.map'),flash.replace(/\.merged\.bin$/,'.map'));
  const args=native?['--pinflow-qemu']:['-I','-u','scripts/picsimlab-esp32.py'];
  const child=spawn(native?runner:python,[...args,runtime,flash,'--private-flash',...standby?['--standby']:[]],
    {stdio:['pipe','pipe','inherit'],env:{...process.env,TEMP:dir,TMP:dir}});
  const timeout=setTimeout(()=>child.kill(),45000);
  let resumed=0,ready=false,serial='';
  try{
    for await(const line of createInterface({input:child.stdout})){
      if(line==='standby'){
        await new Promise(done=>setTimeout(done,200));
        resumed=performance.now();
        child.stdin.write('start\n');
      }
      if(line==='ready'){
        assert.equal(Boolean(resumed),standby);
        console.log(native?'Rust':'Python',standby?'resume':'cold',Math.round(performance.now()-(resumed||begin)),'ms');
        ready=true;
        if(process.env.PINFLOW_READY_TEXT)continue;
        break;
      }
      if(ready && line.startsWith('serial ') && process.env.PINFLOW_READY_TEXT){
        serial=(serial+String.fromCharCode(parseInt(line.slice(7),16))).slice(-256);
        if(!serial.includes(process.env.PINFLOW_READY_TEXT))continue;
        console.log('Sketch serial',Math.round(performance.now()-(resumed||begin)),'ms');
        break;
      }
    }
    assert.ok(ready,'No firmware readiness signal');
    if(process.env.PINFLOW_READY_TEXT)assert.ok(serial.includes(process.env.PINFLOW_READY_TEXT),'No sketch output');
  }finally{
    clearTimeout(timeout);
    if(child.exitCode===null&&child.signalCode===null){
      const closed=once(child,'exit');
      child.kill();
      await closed;
    }
    rmSync(dir,{recursive:true,force:true,maxRetries:3});
  }
}
if(!process.env.PINFLOW_NATIVE_ONLY)await boot(false,false);
await boot(true,false);
await boot(true,true);
