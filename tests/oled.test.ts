import {test} from 'node:test';
import assert from 'node:assert/strict';
import {available,byId,oledExample,parseBench,snapMount,socketPoint,worldPoint} from '../src/circuit/bench.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {LcdNetwork} from '../src/electronics/lcd.ts';
import {Ssd1306} from '../src/electronics/ssd1306.ts';
import {flatRouter,jumperCurve,jumperPath} from '../src/circuit/flatWires.ts';

const init=[0xa1,0xc8,0xaf];
test('OLED jumpers leave the row below the housing and clear the entire screen',()=>{
  for(const spi of [false,true]){
    const layout=oledExample(spi);
    const part=layout.parts[spi?'oledSpi':'oled'];
    const route=flatRouter(layout);
    for(const wire of layout.wires){
      const {points}=jumperPath(layout,wire,route);
      const elbow=points.at(-4)!;
      assert.ok(elbow.z<part.z-15&&elbow.y<3);
      for(const p of jumperCurve(points).getSpacedPoints(200)){
        if(Math.abs(p.x-part.x)<14.25&&Math.abs(p.z-part.z)<14.25)
          assert.ok(p.y<17,wire.b+' above or inside PCB');
      }
    }
  }
});

test('OLED headers line up with independent breadboard strips and remain seated after reload',()=>{
  for(const spi of [false,true]){
    const key=spi?'oledSpi':'oled';
    const layout=oledExample(spi);
    layout.parts.halfboard={x:50,z:0};
    const wires=layout.wires.splice(0);
    const mounted=snapMount(layout,key,{x:50,z:10})!;
    assert.ok(mounted);
    const part=mounted.parts[key];
    assert.equal(part.holes!.length,wires.length);
    mounted.wires=wires.map((w,i)=>{
      const socket=byId.get(part.holes![i])!;
      const lead=socketPoint(part,byId.get(w.b)!);
      const hole=worldPoint(layout.parts.halfboard,socket);
      assert.ok(Math.hypot(hole.x-lead.x,hole.z-lead.z)<.001);
      assert.ok(!available(mounted,socket));
      return {...w,b:socket.id.replace(/ [A-J]/,' F')};
    });
    assert.equal(solveDC(parseBench(mounted)).displays[0].issue,'');
  }
});

test('OLED examples survive project load, correct bus, common return, supply and wiring required',()=>{
  for(const spi of [false,true]){
    const layout=oledExample(spi);
    const name=spi?'oledSpi':'oled';
    if(!spi)layout.parts[name].lcdAddress=61;
    const restored=parseBench(JSON.parse(JSON.stringify(layout)));
    const result=solveDC(restored);
    assert.equal(result.displays[0].issue,'');
    assert.deepEqual(result.bus[name],spi?{mosi:11,sck:13,dc:9,reset:8,cs:10}:61);
    const w=layout.wires;
    if(!spi){
      [w[2].a,w[3].a]=[w[3].a,w[2].a];
      assert.match(solveDC(layout).displays[0].issue,/swapped/);
      [w[2].a,w[3].a]=[w[3].a,w[2].a];
    }
    const signal=w.pop()!;
    assert.equal(solveDC(layout).bus[name],'power');
    w.push(signal);
    [w[0].a,w[1].a]=[w[1].a,w[0].a];
    assert.equal(solveDC(layout).displays[0].power,false);
    w.shift();
    assert.equal(solveDC(layout).bus[name],undefined);
  }
});

test('I²C addresses isolate pixels, control continuation, reset on power loss',()=>{
  const bus=new LcdNetwork();
  bus.update({oled:60,oled2:61,lcd:'ready'});
  assert.equal(bus.connect(60,false),false);
  assert.equal(bus.connect(39),true);
  assert.ok(bus.connect(61));
  for(const b of [0x80,0xa1,0x80,0xc8,0x80,0xaf,0x40,0x81,1])bus.write(b);
  bus.stop();
  assert.equal(bus.frames().oled2.oled!.lit,3);
  assert.equal(bus.frames().oled.oled!.lit,0);
  bus.i2cChunk(60,true,[0,...init,0xb7,0x17,15]);
  bus.i2cChunk(60,true,[64]);
  bus.i2cChunk(60,false,[128]);
  assert.equal(bus.frames().oled.oled!.pixels[1023],128);
  bus.update({oled2:'power'});
  assert.equal(bus.frames().oled2.oled!.lit,3);
  assert.equal(bus.frames().oled,undefined);
  bus.update({oled:60});
  assert.equal(bus.frames().oled.oled!.lit,0);
});

test('SSD1306 horizontal and vertical windows, display control, contrast and RAM retention',()=>{
  const display=new Ssd1306();
  const cmd=(...bytes:number[])=>bytes.forEach(b=>display.byte(b,false));
  const pixels=()=>display.frame().oled!.pixels;
  cmd(...init,0x20,0,0x21,0,1,0x22,0,1,0x81,221);
  [1,2,4,8].forEach(b=>display.byte(b,true));
  assert.deepEqual([pixels()[0],pixels()[1],pixels()[128],pixels()[129]],[1,2,4,8]);
  cmd(0x20,1);
  [16,32,64,128].forEach(b=>display.byte(b,true));
  assert.deepEqual([pixels()[0],pixels()[1],pixels()[128],pixels()[129]],[16,64,32,128]);
  assert.equal(display.frame().oled!.contrast,221);
  cmd(0xa7);assert.equal(display.frame().oled!.lit,8188);
  cmd(0xa6,0xa5);assert.equal(display.frame().oled!.lit,8192);
  cmd(0xa4,0xae);assert.equal(display.frame().oled!.lit,0);
  cmd(0xaf);assert.equal(display.frame().oled!.lit,4);
  cmd(0xa0,0xc0);assert.equal(pixels()[1023],8);
});

test('SPI selection, reset, data/command and software clock edges',()=>{
  const bus=new LcdNetwork();
  const route={cs:10,dc:9,reset:8,mosi:11,sck:13};
  bus.update({oledSpi:route});
  const frame=()=>bus.frames().oledSpi;
  assert.equal(bus.spiByte(0xaf,[9],11,13,true),false);
  assert.equal(bus.spiByte(0xaf,[9,10],12,13,true),false);
  for(const b of init)bus.spiByte(b,[9,10],11,13,true);
  assert.ok(frame().backlight);
  const bit=(high:boolean)=>bus.edge(13,true,n=>n===11?high:n!==10);
  bit(true);bit(false);
  bus.update({oledSpi:{...route}});
  for(let i=0;i<6;i++)bit(false);
  assert.equal(frame().oled!.pixels[0],128);
  bus.edge(8,false,()=>false);
  assert.equal(frame().backlight,false);
  bus.spiChunk(0,init);
  assert.equal(frame().oled!.pixels[0],128);
  bus.spiChunk(2,[0]);
  assert.equal(frame().backlight,false);
});
