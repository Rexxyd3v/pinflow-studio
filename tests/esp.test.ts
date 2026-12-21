import {parseProject,serializeProject,createProject} from '../src/app/projects.ts';
import {cppWorkspace} from '../src/editor/cppImport.ts';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyBench,parseBench,available,byId,getSockets,rotatePart,nudgePart,removePart,snapMount,worldPoint,socketPoint,jumperSeat,colors} from '../src/circuit/bench.ts';
import {espPins} from '../src/boards/esp/espPins.ts';
import {espSketch} from '../src/boards/esp/espSketch.ts';
import {solveDC} from '../src/electronics/dc.ts';

const wire=(a:string,b:string)=>({a,b,color:colors.Red});
const pos={x:0,z:0};
function bench() {
  const l=emptyBench();
  l.parts.espDev={...pos};
  l.parts.nodeMcu={x:45,z:0};
  return l;
}
test('component-side pin order, spacing, aliases and duplicated headers',()=>{
  const l=bench();l.parts.nodeMcu2={x:89,z:0,flipped:true};
  const sockets=getSockets(l);
  assert.equal(new Set(sockets.map(s=>s.id)).size,sockets.length);
  for(const [kind,count,span] of [['espDev',15,25.4],['nodeMcu',19,22.86],['wroomU',19,25.4]] as const) {
    const pins=espPins(kind);
    assert.equal(pins.length,count*2);
    assert.equal(pins[count].x-pins[0].x,span);
    assert.ok(Math.abs(pins[1].z-pins[0].z-2.54)<1e-6);
    assert.deepEqual(pins.filter(p=>p.inputOnly).map(p=>p.gpio),[36,39,34,35]);
  }
  assert.equal(espPins('nodeMcu').filter(p=>p.flash).length,6);
  assert.deepEqual(espPins('espDev').slice(15,19).map(p=>p.gpio),[23,22,1,3]);
  const pin=byId.get('MCU2 CLK')!;
  assert.equal(pin.part,'nodeMcu2');
  assert.equal(socketPoint(l.parts.nodeMcu2,pin).x,89-11.43);
  assert.equal(jumperSeat(l.parts.nodeMcu2,pin).direction.y,1);
  assert.equal(jumperSeat(l.parts.espDev,byId.get('ESP D23')!).direction.y,-1);
});
test('all pins straddle the trench in order through rotation, movement and project reload',()=>{
  for(const kind of ['espDev','nodeMcu','wroomU'] as const) {
    const l=emptyBench();
    l.parts.halfboard={...pos};
    let seated=snapMount(l,kind,pos)!;
    assert.ok(seated);
    seated.parts[kind].gpio={23:'high'};
    for(let i=0;i<4;i++) {
      const p=seated.parts[kind];
      assert.equal(p.holes!.length,espPins(kind).length);
      espPins(kind).forEach((s,j)=>{
        const a=worldPoint(p,s),hole=byId.get(p.holes![j])!;
        const b=worldPoint(seated.parts.halfboard,hole);
        assert.ok(Math.hypot(a.x-b.x,a.z-b.z)<.001);
        assert.equal(available(seated,hole),false);
      });
      seated=rotatePart(seated,'halfboard')!;
      seated=rotatePart(seated,kind)!;
      seated=parseBench(JSON.parse(JSON.stringify(seated)));
    }
    assert.deepEqual(nudgePart(seated,kind,'ArrowLeft')!.parts[kind].gpio,{23:'high'});
    assert.equal(removePart(seated,'halfboard').parts[kind],undefined);
    seated.parts[kind].holes!.reverse();
    assert.throws(()=>parseBench(seated));
  }
  const mini=emptyBench();mini.parts.breadboard=pos;
  assert.equal(snapMount(mini,'nodeMcu',pos),undefined);
  assert.ok(snapMount(mini,'espDev',pos));
});
test('DevKitC WROOM-32U routes its 38 silver headers, straps and external LED independently',()=>{
  const pins=espPins('wroomU');
  assert.deepEqual(pins.filter(p=>p.flash).map(p=>p.name),['SD2','SD3','CMD','SD1','SD0','CLK']);
  assert.deepEqual(pins.filter(p=>p.gpio!==undefined).map(p=>p.gpio),
    [36,39,34,35,32,33,25,26,27,14,12,13,23,22,1,3,21,19,18,5,17,16,4,0,2,15]);
  const l=emptyBench();
  l.parts.wroomU={...pos,gpio:{23:'high',2:'high'}};
  l.parts.wroomU2={x:-48,z:0,flipped:true};
  l.parts.resistor={x:41,z:0,resistance:220};
  l.parts.led={x:70,z:0};
  l.wires=[wire('WROOM IO23','R1 A'),wire('R1 B','LED +'),wire('LED −','WROOM GND3')];
  const restore=parseBench(JSON.parse(JSON.stringify(l)));
  const pads=getSockets(restore).filter(p=>p.part.startsWith('wroomU'));
  assert.equal(new Set(pads.map(p=>p.id)).size,76);
  assert.ok(pads.some(p=>p.id==='WROOM2 IO23'));
  const on=solveDC(restore);
  assert.equal(on.readings[0].state,'On');
  assert.equal(on.esp[0].io2,false); // DevKitC V4 has only a supply LED.
  assert.equal(on.esp[0].volts,3.3);
  assert.equal(on.esp[0].aux,true);
  restore.parts.wroomU.usb=false;
  assert.equal(solveDC(restore).readings[0].state,'Off');
  restore.wires.push(wire('WROOM2 3V3','WROOM 3V3'),wire('WROOM2 GND1','WROOM GND1'));
  const external=solveDC(restore).esp[0];
  assert.equal(external.power,true);
  assert.equal(external.aux,false);
  for(const n of [6,7,8,9,10,11,34,35,36,39]){
    restore.parts.wroomU.gpio={[n]:'high'};
    assert.throws(()=>parseBench(restore));
  }
  const bytes=readFileSync('PinFlow-3D/esp32-wroom-32u.glb');
  const asset=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
  const materials=asset.materials.map((m:{name:string})=>m.name);
  assert.ok(materials.includes('Silver plated header pins'));
  assert.ok(!materials.some((name:string)=>/gold|brass/i.test(name)));
  assert.ok(asset.textures.length>=5);
});
test('WROOM-32U physical BOOT and EN buttons select download mode on reset',()=>{
  const l=emptyBench();
  l.parts.wroomU={...pos};
  const p=espSketch('void setup(){pinMode(23,OUTPUT);digitalWrite(23,HIGH);}void loop(){delay(10);}','wroomU');
  const tick=(ms:number,...keys:string[])=>p.tick(ms,l,new Set(keys));
  assert.deepEqual(tick(0).esp.gpio,{23:'high'});
  assert.deepEqual(tick(20,'wroomU:Reset').esp.gpio,{});
  assert.equal(tick(40,'wroomU:Boot').loader,true);
  tick(80,'wroomU:Reset');
  assert.deepEqual(tick(100).esp.gpio,{23:'high'});
});
test('mounted DevKit drives an external LED through adjacent free breadboard contacts',()=>{
  const l=emptyBench();l.parts.halfboard=pos;
  const mounted=snapMount(l,'espDev',pos)!;
  mounted.parts.espDev.gpio={23:'high'};
  mounted.parts.resistor={x:60,z:0,resistance:220};
  mounted.parts.led={x:94,z:0};
  mounted.wires=[wire('BBH J22','R1 A'),wire('R1 B','LED +'),wire('LED −','BBH A9')];
  parseBench(mounted);
  const led=solveDC(mounted).readings[0];
  assert.equal(led.state,'On');
  assert.ok(led.ma>4 && led.ma<8);
  assert.equal(solveDC(mounted,0,0,undefined,{},new Set(['espDev:Reset'])).readings[0].state,'Off');
  mounted.wires.pop();
  assert.equal(solveDC(mounted).readings[0].state,'Off');
});
test('USB and external power, floating signals, electrical limits and flash restrictions',()=>{
  const l=bench();
  l.parts.espDev.usb=false;
  l.parts.espDev.gpio={2:'high'};
  const read=()=>solveDC(l).esp[0];
  assert.equal(read().power,false);
  l.wires=[wire('MCU 5V','ESP VIN')];
  assert.equal(read().power,false);
  l.wires.push(wire('MCU GND1','ESP GND2'));
  assert.equal(read().io2,true);
  assert.equal(read().contacts.find(c=>c.gpio===35)?.logic,'Floating');
  l.wires.push(wire('MCU P23','ESP D35'));
  l.parts.nodeMcu.gpio={23:'high'};
  assert.equal(read().contacts.find(c=>c.gpio===35)?.logic,'HIGH');
  l.wires=[wire('ESP 3V3','MCU 3V3'),wire('ESP GND1','MCU GND3'),wire('MCU 5V','ESP D35')];
  assert.match(read().issue,/outside GPIO/);
  l.wires=[wire('ESP D2','ESP GND1')];l.parts.espDev.usb=true;
  assert.match(read().issue,/overload/);
  l.wires=[wire('ESP GND1','ESP 3V3')];
  assert.match(solveDC(l).fault,/Short circuit/);
  for(const pin of [6,9,11,34,35,36,39]) {
    const invalid=bench();
    invalid.parts.nodeMcu.gpio={[pin]:'up'};
    assert.throws(()=>parseBench(invalid));
  }
});
test('GPIO sketch uses electrical levels, separate outputs, reset and boot mode',()=>{
  const l=bench();
  const p=espSketch('const int led=2; void setup(){pinMode(led,OUTPUT);} void loop(){digitalWrite(led,HIGH);delay(250);digitalWrite(led,LOW);delay(250);}','nodeMcu');
  const tick=(ms:number,...keys:string[])=>p.tick(ms,l,new Set(keys));
  assert.deepEqual(tick(0).esp.gpio,{2:'high'});
  assert.deepEqual(tick(250).esp.gpio,{2:'low'});
  assert.deepEqual(tick(500).esp.gpio,{2:'high'});
  assert.deepEqual(tick(600,'nodeMcu:Reset').esp.gpio,{});
  assert.equal(tick(650,'nodeMcu:Boot').loader,true);
  assert.equal(tick(700).loader,true);
  tick(800,'nodeMcu:Reset');
  assert.equal(tick(900).loader,false);
  assert.equal(l.parts.nodeMcu.gpio,undefined);
});
test('button input and ADC report real nets to the sketch, unsupported calls stop',()=>{
  const l=bench();
  l.parts.button={x:84,z:0};
  l.parts.trimmer={x:120,z:0,wiper:50};
  l.wires=[wire('ESP D18','SW A1'),wire('SW B1','ESP GND1'),wire('ESP 3V3','POT 1'),wire('POT 3','ESP GND2'),wire('POT W','ESP VP')];
  const program=espSketch('void setup(){Serial.begin(115200);pinMode(18,INPUT_PULLUP);pinMode(2,OUTPUT);} void loop(){if(!digitalRead(18)){digitalWrite(2,HIGH);}else digitalWrite(2,LOW);Serial.println(analogRead(36));}','espDev');
  const sample=program.tick(0,l,new Set());
  assert.equal(sample.esp.gpio[2],'low');
  assert.equal(Number(sample.text),Math.round(1650*4095/3300));
  assert.equal(program.tick(50,l,new Set(['button'])).esp.gpio[2],'high');
  for(const n of [6,34,39]) assert.throws(()=>espSketch('void setup(){pinMode('+n+',OUTPUT);}void loop(){}','espDev').tick(0,l,new Set()),/input only|reserved/);
  assert.throws(()=>espSketch('void setup(){WiFi.begin();}void loop(){}','espDev'),/Unsupported/);
});

test('every silver header tip in the shipped GLBs centres on its circuit contact',()=>{
  for(const [kind,name] of [['espDev','esp32-devkit-v1'],['nodeMcu','nodemcu-32s'],['nano','arduino-nano'],['nodeWifi','nodemcu-esp8266-v2']] as const) {
    const bytes=readFileSync(new URL('../PinFlow-3D/'+name+'.glb',import.meta.url));
    const end=20+bytes.readUInt32LE(12);
    const glb=JSON.parse(bytes.toString('utf8',20,end));
    const node=glb.nodes.find((n:{name:string})=>n.name.includes('Silver plated header pins'));
    const primitive=glb.meshes[node.mesh].primitives[0];
    const material=glb.materials[primitive.material];
    assert.equal(material.name,'Silver plated header pins');
    assert.ok(material.pbrMetallicRoughness.baseColorTexture);
    const pos=glb.accessors[primitive.attributes.POSITION];
    const view=glb.bufferViews[pos.bufferView];
    const pins=espPins(kind);
    const corners=pins.map(()=>new Set<string>());
    for(let i=0;i<pos.count;i++) {
      const offset=end+8+view.byteOffset+(pos.byteOffset??0)+i*(view.byteStride??12);
      if(bytes.readFloatLE(offset+4)>.001) continue;
      const x=bytes.readFloatLE(offset)*node.scale[0]*1000,z=bytes.readFloatLE(offset+8)*node.scale[2]*1000;
      const index=pins.findIndex(p=>Math.hypot(x-p.x,z-p.z)<.22);
      assert.ok(index>=0,'Unexpected post at '+x+', '+z);
      corners[index].add((x-pins[index].x).toFixed(2)+','+(z-pins[index].z).toFixed(2));
    }
    for(const tip of corners) assert.deepEqual(tip,new Set(['-0.15,-0.15','-0.15,0.15','0.15,-0.15','0.15,0.15']));
  }
});

test('NodeMCU upload target survives saving with its circuit, blocks and sketch',()=>{
  const code='void setup(){pinMode(2,OUTPUT);}void loop(){digitalWrite(2,HIGH);}';
  const layout=bench();
  const p={...createProject('NodeMCU','nodemcu',cppWorkspace(code)),circuit:layout,code,view:'circuit' as const};
  const reopened=parseProject(serializeProject(p));
  assert.equal(reopened.board,'nodemcu');
  assert.equal(reopened.boardConfiguration.fqbn,'esp32:esp32:esp32');
  assert.deepEqual(reopened.circuit,layout);
  assert.equal(reopened.code,code);
});
