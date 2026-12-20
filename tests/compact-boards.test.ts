import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {emptyBench,byId,getSockets,available,snapMount,rotatePart,nudgePart,removePart,parseBench,lcdExample,jumperSeat,colors} from '../src/circuit/bench.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {headerPins} from '../src/boards/esp/espPins.ts';
import {espSketch,withDrive} from '../src/boards/esp/espSketch.ts';
import {boards,pinError} from '../src/boards/boards.ts';
import {parseProject,serializeProject} from '../src/app/projects.ts';

const pos={x:0,z:0};
const wire=(a:string,b:string)=>({a,b,color:colors.Red});
for(const kind of ['nano','nodeWifi'] as const) {
  const nano=kind==='nano';
  test(kind+' header pitch, duplicate identity, mounted rotation, nudge and removal',()=>{
    const l=emptyBench();
    l.parts.halfboard=pos;
    l.parts[kind+'2']={x:80,z:0,usb:false};
    const m=snapMount(l,kind,pos)!;
    const pins=headerPins(kind);
    assert.equal(pins.length,30);
    assert.ok(Math.abs(pins[15].x-pins[0].x-(nano?15.24:22.86))<.001);
    assert.equal(m.parts[kind].holes?.length,30);
    const ids=getSockets(m).map(s=>s.id);
    assert.equal(ids.length,new Set(ids).size);
    assert.ok(solveDC(m).esp.find(r=>r.key===kind)?.power);
    assert.equal(solveDC(m).esp.find(r=>r.key===kind+'2')?.power,false);
    if(nano) {
      const s=byId.get('NANO ICSP MISO')!;
      assert.equal(s.x,2.54);
      assert.ok(available(m,s));
      assert.equal(jumperSeat(m.parts.nano,s).direction.y,1);
      m.wires.push(wire('NANO ICSP MISO','BBH A2'));
    }
    const updated=parseBench(nudgePart(rotatePart(m,kind)!,kind,'ArrowRight')!);
    assert.equal(updated.wires.length,nano?1:0);
    assert.ok(removePart(updated,kind).parts[kind+'2']);
  });
  test(kind+' Blink circuit round trips, responds to drive and loses power on USB disconnect',()=>{
    const file=nano?'arduino-nano':'nodemcu-esp8266-v2';
    const project=parseProject(readFileSync('examples/'+file+'-blink.pinflow.json','utf8'));
    const l=parseProject(serializeProject(project)).circuit!;
    assert.equal(project.board,nano?'nano':'esp8266');
    if(!nano) l.parts.nodeWifi.gpio={5:'high'};
    const check=()=>solveDC(l,1<<13).readings[0];
    assert.equal(check().state,'On');
    assert.ok(check().ma>(nano?11:5) && check().ma<(nano?14:7));
    l.parts[kind].usb=false;
    assert.equal(check().state,'Off');
  });
  test(kind+' LCD address lines and ground are required',()=>{
    const l=lcdExample(kind);
    assert.equal(solveDC(l).bus.lcd,'ready');
    if(!nano) {
      const code='LiquidCrystal_I2C lcd(0x27,16,2);void setup(){ Wire.begin(D2,D1); lcd.init();lcd.print("ok"); }void loop(){}';
      assert.equal(espSketch(code,kind).tick(0,l,new Set()).lcd.lcd.rows[0].trim(),'ok');
    }
    [l.wires[2].a,l.wires[3].a]=[l.wires[3].a,l.wires[2].a];
    assert.match(solveDC(l).displays[0].issue,/swapped/);
    l.wires.shift();
    assert.equal(solveDC(l).displays[0].power,false);
  });
}
test('Nano A6/A7 are ADC only, RESET releases D13 and ICSP follows the corresponding net',()=>{
  const l=emptyBench();l.parts.nano=pos;
  l.wires=[wire('NANO A6','NANO 3V3'),wire('NANO A7','NANO ICSP 5V'),wire('NANO ICSP SCK','NANO A0')];
  for(const id of ['A6','A7']) {
    assert.equal(pinError(boards.nano,id,'analog'),undefined);
    assert.match(pinError(boards.nano,id,'output')!,/analog input only/);
  }
  const result=solveDC(l,8192);
  assert.deepEqual(result.digital.analog?.slice(6),[3.3,5]);
  assert.ok(result.digital.analog![0]>4.8);
  assert.ok(result.esp[0].aux);
  l.wires.push(wire('NANO RST2','NANO GND1'));
  assert.ok(solveDC(l,8192).digital.reset);
  assert.equal(solveDC(l,8192).esp[0].aux,false);
});
test('ESP8266 active-low LED, A0 scaling, manual boot and pin aliases',()=>{
  const l=emptyBench();l.parts.nodeWifi=pos;
  l.wires=[wire('WIFI A0','WIFI 3V3C')];
  const p=espSketch('#define LED D4\nvoid setup(){Serial.begin(9600);pinMode(LED,OUTPUT);digitalWrite(LED,LOW);Serial.println(analogRead(A0));analogWrite(D5,128);}void loop(){}','nodeWifi');
  const start=p.tick(0,l,new Set());
  assert.equal(start.text,'1023\n');
  assert.equal(start.pwm[14],128/255);
  assert.ok(solveDC(withDrive(l,start.esp)).esp[0].io2);
  assert.deepEqual(p.tick(20,l,new Set(['nodeWifi:Reset'])).esp.gpio,{});
  assert.ok(p.tick(40,l,new Set(['nodeWifi:Boot'])).loader);
  assert.ok(p.tick(60,l,new Set()).loader);
  assert.ok(pinError(boards.esp8266,'D0','pullup'));
  assert.ok(pinError(boards.esp8266,'9','output'));
  l.wires.push(wire('WIFI D8','WIFI 3V3'));
  assert.ok(solveDC(l).esp[0].strapFault);
});
test('ESP8266 limits and external supply require a common return',()=>{
  const l=emptyBench();l.parts.nodeWifi={...pos,usb:false};l.parts.nano={x:50,z:0};
  l.wires=[wire('NANO 5V','WIFI VIN')];
  assert.equal(solveDC(l).esp[0].power,false);
  l.wires.push(wire('NANO GND1','WIFI GND1'),wire('NANO ICSP 5V','WIFI D1'));
  assert.ok(solveDC(l).esp[0].power);
  assert.match(solveDC(l).esp[0].issue,/outside GPIO/);
  l.wires.pop();
  l.parts.nodeWifi.gpio={5:'high'};
  l.wires.push(wire('WIFI D1','WIFI GND2'));
  assert.match(solveDC(l).esp[0].issue,/overload/);
});
