import {resolve} from 'node:path';
// node scripts/test-radio-sockets.ts <merged.bin> <PICSimLab folder>
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {setTimeout as sleep} from 'node:timers/promises';
import {RadioNetwork} from '../src/preview/radio/radio.ts';
const [, ,image,runtime]=process.argv;
assert.ok(image&&runtime,'Pass the NetworkSockets test firmware and PICSimLab runtime');
const air=new RadioNetwork(),children:ReturnType<typeof spawn>[]=[],text=new Map<string,string>();
let failed='';
try{
  for(const key of ['server','client']){
    air.add(key,key);text.set(key,'');
    const runner=process.env.PINFLOW_QEMU_TEST;
    const child=spawn(runner??(process.env.PINFLOW_PYTHON??process.env.LOCALAPPDATA+'/Programs/Python/Python311/python.exe'),
      runner?['--pinflow-qemu',resolve(runtime),resolve(image)]:['-I','-u','scripts/picsimlab-esp32.py',runtime,image],{stdio:['pipe','pipe','pipe']});
    children.push(child);
    child.on('error',e=>failed=e.message);
    let diagnostics='';
    child.stderr!.on('data',data=>{diagnostics+=String(data);});
    child.on('exit',code=>{if(code)failed=diagnostics||'QEMU exited with code '+code;});
    let selected=false;
    createInterface({input:child.stdout!}).on('line',line=>{
      if(line.startsWith('radio '))air.receive(key,line.slice(6).trim());
      if(line.startsWith('serial ')){
        const s=text.get(key)!+String.fromCharCode(parseInt(line.slice(7),16));text.set(key,s);
        if(!selected&&s.includes('ROLE?')&&(key==='server'||text.get('server')!.includes('SERVER READY'))){
          selected=true;child.stdin!.write(Buffer.from(key==='server'?'s':'c').toString('hex')+'\n');
        }
      }
    });
  }
  // The client may print ROLE? before the server is ready; send its role once
  // after association is possible. A duplicate role byte is harmless afterwards.
  let clientStarted=false,phase=0;
  const start=Date.now();
  while(Date.now()-start<90000){
    if(text.get('server')!.includes('SERVER READY')&&!clientStarted){
      clientStarted=true;children[1].stdin!.write('63\n');
    }
    for(const [i,key] of ['server','client'].entries()){
      let message;while((message=air.take(key)))children[i].stdin!.write(message);
      children[i].stdin!.write('bus 5398 0\n');
    }
    if(failed)throw new Error(failed);
    const server=text.get('server')!,client=text.get('client')!;
    assert.doesNotMatch(server+client,/FAIL|panic|Guru Meditation/);
    if(!phase&&[server,client].every(s=>s.includes('TCP PASS')&&s.includes('UDP PASS'))){
      assert.doesNotMatch(client,/LED PASS/);
      children[0].stdin!.write('sensor 18 0 1 0\n');
      phase=1;
    }else if(phase===1&&client.includes('LED PASS')&&server.includes('HTTP SENT')){
      children[0].stdin!.write('sensor 18 3300 2 0\n');
      children[1].stdin!.write('72\n');
      phase=2;
    }else if(phase===2&&client.includes('REJOINED')){
      children[0].stdin!.write('sensor 18 0 1 0\n');
      phase=3;
    }else if(phase===3&&/REJOINED[\s\S]*LED PASS/.test(client)){
      assert.match(client,/DNS=1/);assert.match(client,/SCAN=[1-9]/);
      console.log('PASS: two real QEMU firmware instances exchange binary UDP and TCP using virtual DNS/Wi-Fi.');
      console.log(server.trim());console.log(client.trim());
      break;
    }
    await sleep(20);
  }
  assert.match(text.get('client')!,/LED PASS[\s\S]*REJOINED[\s\S]*LED PASS/);
  assert.ok([...text.values()].every(s=>s.includes('TCP PASS')&&s.includes('UDP PASS')),JSON.stringify([...text]));
}finally{for(const child of children)child.kill();}
