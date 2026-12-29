import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyBench,parseBench,byId,snapMount,getSockets,socketPoint} from '../src/circuit/bench.ts';
import {espFirmware} from '../src/boards/esp/espFirmware.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {LcdNetwork} from '../src/electronics/lcd.ts';

function fixture(kind:string,wires:string[][]){
  const l=emptyBench();
  l.parts.uno={x:-100,z:0};
  l.parts[kind]={x:0,z:0};
  l.wires=wires.map(([a,b])=>({a,b,color:'#1a3133'}));
  return l;
}

for(const [kind,count] of [['tbBridge',16],['tft',8]] as const){
  test(kind+' pin centres match breadboard holes after save and reopen',()=>{
    const l=emptyBench();
    l.parts.fullboard={x:0,z:0};l.parts[kind]={x:0,z:70};
    const placed=snapMount(l,kind,{x:0,z:kind==='tft'?10:0})!;
    assert.ok(placed);
    const restored=parseBench(JSON.parse(JSON.stringify(placed)));
    const pins=getSockets(restored).filter(s=>s.part===kind),p=restored.parts[kind];
    assert.equal(p.holes?.length,count); assert.equal(pins.length,count);
    for(const [i,s] of pins.entries()){
      const a=socketPoint(p,s),b=byId.get(p.holes![i])!;
      assert.ok(Math.hypot(a.x-b.x,a.z-b.z)<.001,s.id);
    }
  });
}

test('TFT follows SPI commands, RGB565 window, reset and separate backlight',()=>{
  const l=fixture('tft',[['5V','TFT VCC'],['GND 1','TFT GND'],['3V3','TFT BL'],
    ['D11','TFT SDA'],['D13','TFT SCK'],['D10','TFT CS'],['D9','TFT DC'],['D8','TFT RES']]);
  const r=solveDC(parseBench(l));
  assert.deepEqual(r.bus.tft,{mosi:11,sck:13,cs:10,dc:9,reset:8});
  const display=r.displays[0];
  assert.ok('light' in display&&display.light);
  const bus=new LcdNetwork();bus.update(r.bus);
  const send=(b:number,data=false)=>bus.spiByte(b,data?[10]:[10,9],11,13,true);
  assert.equal(bus.spiByte(41,[9],11,13,true),false);
  send(17);send(41);send(42);
  for(const b of [0,4,0,5])send(b,true);
  send(43);for(const b of [0,3,0,3])send(b,true);
  send(44);for(const b of [248,0,7,224])send(b,true);
  assert.deepEqual(Array.from(bus.frames().tft.tft!.pixels.slice(388,390)),[0xf800,0x07e0]);
  bus.edge(8,false,()=>false);assert.equal(bus.frames().tft.tft,undefined);
  l.wires.splice(2,1);
  const dark=solveDC(l).displays[0];assert.ok('light' in dark&&!dark.light);
});

test('ESP32 firmware routes PCA9685 address, split writes and ST7735 SPI together',()=>{
  const l=fixture('pcaPwm',[['ESP 3V3','PCA VCC'],['ESP GND1','PCA GND'],['ESP D21','PCA SDA'],['ESP D22','PCA SCL'],
    ['ESP VIN','TFT VCC'],['ESP GND2','TFT GND'],['ESP D23','TFT SDA'],['ESP D18','TFT SCK'],
    ['ESP D26','TFT CS'],['ESP D25','TFT DC'],['ESP D27','TFT RES'],['PCA R-VCC','TFT BL']]);
  l.parts.uno.hidden=true;
  l.parts.espDev={x:-80,z:0};l.parts.tft={x:98,z:0};
  l.parts.pcaPwm.lcdAddress=65;
  const cpu=espFirmware('espDev');
  cpu.receive(['bus 21 22']);
  const state=cpu.circuit(parseBench(l),new Set());
  assert.match(state.input,/bus 5398 1040 \d+/);
  const {lcd}=cpu.receive(['lcd 0030 321','lcd fe79 321','lcd 0020 321','lcd 0600 321','lcd 003301 65',
    'lcd 11292c 512','lcd 001f 513']);
  assert.equal(lcd.tft.tft?.pixels[0],31);
  assert.ok(Math.abs(lcd.pcaPwm.pca!.widths[0]-1498)<1);
});

test('PCA9685 I²C register readback, servo power, OE and 50 Hz duty',()=>{
  const l=fixture('pcaPwm',[['3V3','PCA VCC'],['GND 1','PCA GND'],['A4','PCA SDA'],['A5','PCA SCL'],
    ['5V','PCA EXT+'],['SERVO SIG','PCA PWM0'],['SERVO VCC','PCA V+0'],['SERVO GND','PCA GND0'],['D6','PCA OE']]);
  l.parts.servo={x:86,z:0};
  const bus=new LcdNetwork();bus.update(solveDC(parseBench(l)).bus);
  assert.equal(bus.connect(65),false);
  function write(...bytes:number[]){
    assert.ok(bus.connect(64));for(const b of bytes)bus.write(b);bus.stop();
  }
  write(0,0x30);write(254,121);write(0,0x20);write(6,0,0,51,1);
  write(254);bus.connect(64,false);assert.equal(bus.read(),121);bus.stop();
  const frames=bus.frames(),servo=(output:number)=>solveDC(l,output,64,undefined,frames).servos[0];
  assert.ok(Math.abs(servo(0).pulse!-1498)<1,JSON.stringify(servo(0)));
  assert.equal(servo(64).pulse,undefined);
  l.wires.splice(4,1);assert.equal(servo(0).pulse,undefined);
  write(250,0,16,0,0);
  assert.ok(bus.frames().pcaPwm.pca!.widths.every(v=>v===frames.pcaPwm.pca!.period));
});

for(const kind of ['lBridge','tbBridge'])test(kind+' runs a TT motor in both directions and disables output',()=>{
  const tb=kind==='tbBridge';
  const l=fixture(kind,tb?[
    ['PAIR +','TB VM'],['PAIR −','TB GND2'],['GND 1','TB GND'],['5V','TB VCC'],['D4','TB STBY'],
    ['D5','TB PWMA'],['D6','TB AIN1'],['D7','TB AIN2'],['TB AO1','TT +'],['TB AO2','TT −']
  ]:[
    ['PAIR +','L298N VS'],['PAIR −','L298N GND'],['D5','L298N ENA'],['D6','L298N IN1'],['D7','L298N IN2'],
    ['L298N OUT1','TT +'],['L298N OUT2','TT −'],['GND 1','BB A2']
  ]);
  if(!tb){
    l.parts.lBridge.enableA=false;
    l.parts.breadboard={x:0,z:75};
    l.wires[1].b='BB B2';l.wires.push({a:'BB D2',b:'L298N GND',color:'#232323'});
  }
  l.parts.ttMotor={x:80,z:0};l.parts.batteryPair={x:0,z:-90};
  const layout=parseBench(l);
  function drive(mask:number,pwm?:Record<number,number>){
    const r=solveDC(layout,mask,0xf0,undefined,{},undefined,{},undefined,.02,undefined,undefined,undefined,pwm);
    assert.equal(r.fault,'');
    return r.devices.find(d=>d.kind==='ttMotor')!.volts;
  }
  assert.ok(drive(0x70)>4,String(drive(0x70)));
  assert.ok(drive(0xb0)<-4);
  assert.ok(Math.abs(drive(tb?0x60:0x50))<.01);
  assert.ok(Math.abs(drive(0x70,{5:.5})/drive(0x70)-.5)<.1);
});
