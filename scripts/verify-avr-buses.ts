// Compile and run the two saved projects without flashing a physical device.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {parseProject,serializeProject} from '../src/app/projects.ts';
import {boards} from '../src/boards/boards.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {SpiHub,spiBus,type SpiPort} from '../src/simulation/spi.ts';
import {WireHub} from '../src/simulation/i2c.ts';
import type {AvrWire} from '../src/boards/avr/avrWire.ts';
import {LcdNetwork} from '../src/electronics/lcd.ts';
import {createUno,type UnoSerial} from '../src/boards/avr/uno.ts';

for(const name of ['spi-avr','i2c-avr']){
  const project=parseProject(readFileSync('examples/'+name+'.pinflow.json','utf8'));
  const reopened=parseProject(serializeProject({...project,circuit:project.circuit!,view:'circuit'}));
  assert.deepEqual(reopened.sketches,project.sketches);
  const drives=['uno','nano'].map(key=>({key,outputs:0,driven:0,address:undefined as number|undefined}));
  const measure=()=>solveDC(reopened.circuit!,0,0,undefined,{},undefined,{},{},.02,undefined,undefined,drives);
  const bus=spiBus(measure().spi);
  const pending:(()=>void)[]=[];
  const endpoints=new Map<string,{spi:SpiPort;wire:AvrWire;run:(ms:number)=>number;serial:UnoSerial}>();
  const spiHub=new SpiHub((key,msg)=>pending.push(()=>endpoints.get(key)!.spi.receive?.(msg)));
  const wireHub=new WireHub((key,msg)=>pending.push(()=>endpoints.get(key)!.wire.receive?.(msg)));
  for(const key of ['uno','nano'] as const){
    const code=key==='uno'?reopened.code:reopened.sketches!.nano.code;
    const dir='.verification/'+name+'-'+key;
    mkdirSync(dir+'/Sketch',{recursive:true});
    writeFileSync(dir+'/Sketch/Sketch.ino',code!);
    const cli=process.env.PINFLOW_ARDUINO_CLI||'arduino-cli';
    const result=spawnSync(cli,['compile','-b',boards[key].fqbn,'--output-dir',dir+'/out',dir+'/Sketch'],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr||result.error?.message);
    const hex=readFileSync(dir+'/out/Sketch.ino.hex','utf8');
    const serial:UnoSerial={incoming:[],outgoing:[],listening:false};
    const spi:SpiPort={send:event=>spiHub.receive(key,event,bus)};
    const wire:AvrWire={targets:[],send:event=>{
      if('address' in event){
        drives.find(d=>d.key===key)!.address=event.address;
        const links=measure().wireLinks;
        wireHub.update(links);
        for(const [k,e] of endpoints)e.wire.targets=links.filter(link=>link.from===k&&!link.issue).map(link=>link.address);
      }else wireHub.receive(key,event);
    }};
    const run=createUno(hex,undefined,new LcdNetwork(),{wire,spi,serial,wiring:measure().ports.get(key)!.digital});
    endpoints.set(key,{wire,spi,serial,run});
  }
  const text=(key:string)=>Buffer.from(endpoints.get(key)!.serial.outgoing).toString();
  for(let ms=0;ms<3200&&!text('uno').includes('received 42\r\n');ms+=5){
    for(const e of endpoints.values())e.run(5);
    for(const f of pending.splice(0))f();
  }
  assert.match(text('uno'),/Sent 41 received 42/);
  assert.match(text('nano'),/Target got 41/);
  console.log(name+' Uno and Nano exchange passed');
}
