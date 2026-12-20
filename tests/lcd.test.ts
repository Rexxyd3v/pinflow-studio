import test from 'node:test';
import assert from 'node:assert/strict';
import {lcdExample,rotatePart,socketPoint,byId} from '../src/circuit/bench.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {Lcd1602,LcdNetwork} from '../src/electronics/lcd.ts';

test('LCD needs supply and a correctly wired Uno I2C bus',()=>{
  const l=lcdExample();
  const good=solveDC(l);
  assert.equal(good.bus.lcd,'ready');
  assert.equal(good.displays[0].volts,5);
  assert.equal(good.displays[0].ma,20);
  l.wires[2].a='SDA';l.wires[3].a='SCL';
  assert.equal(solveDC(l).bus.lcd,'ready');
  l.wires[2].a='SCL';l.wires[3].a='SDA';
  assert.match(solveDC(l).displays[0].issue,/swapped/);
  assert.equal(solveDC(l).bus.lcd,'power');
  l.wires[1].a='3V3';
  assert.equal(solveDC(l).bus.lcd,undefined);
  l.wires[0].a='5V';l.wires[1].a='GND';
  assert.match(solveDC(l).displays[0].issue,/Reversed/);
  l.wires.shift();
  assert.equal(solveDC(l).bus.lcd,undefined);
});
test('flip and rotate keep the rear header attached',()=>{
  const l=lcdExample();
  const pin=byId.get('LCD GND')!;
  const a=socketPoint(l.parts.lcd,pin);
  l.parts.lcd.flipped=true;
  const b=socketPoint(l.parts.lcd,pin);
  assert.equal(b.x-a.x,90);
  assert.ok(b.y>a.y);
  const moved=rotatePart(l,'lcd')!;
  assert.equal(moved.parts.lcd.flipped,true);
  assert.equal(solveDC(moved).bus.lcd,'ready');
});
test('PCF8574 handshake, LCD DDRAM, light, clear and power loss',()=>{
  const bus=new LcdNetwork();
  bus.update({lcd:'ready'});
  assert.equal(bus.connect(0x26),false);
  assert.equal(bus.connect(0x27),true);
  function pulse(v:number) {bus.write(v|4);bus.write(v);}
  function send(v:number,rs=0) {pulse((v&240)|8|rs);pulse(((v&15)<<4)|8|rs);}
  pulse(0x38);pulse(0x38);pulse(0x38);pulse(0x28);
  send(12);send(0xc0);send(65,1);
  assert.equal(bus.frames().lcd.rows[1].trim(),'A');
  bus.write(0);
  assert.equal(bus.frames().lcd.backlight,false);
  send(1);assert.equal(bus.frames().lcd.rows[1].trim(),'');
  bus.update({lcd:'power'});assert.equal(bus.connect(0x27),false);
  bus.update({});assert.deepEqual(bus.frames(),{});
});

test('LCD keeps CGRAM custom glyphs through clear and uses DDRAM for cursor addresses',()=>{
  const lcd=new Lcd1602();
  function pulse(value:number) {
    lcd.write(value|4);
    lcd.write(value);
  }
  function send(value:number,rs=0) {
    pulse((value&240)|8|rs);
    pulse(((value&15)<<4)|8|rs);
  }

  for(const value of [0x38,0x38,0x38,0x28]) pulse(value);
  send(0x0c);
  send(0x06);
  send(0x40);
  for(let row=0;row<8;row++) send(0xfe,1);
  // clearDisplay must clear DDRAM and reselect it, while retaining CGRAM.
  send(0x01);
  send(0x80);
  send(66,1);
  send(0xc0);
  send(0,1);
  send(8,1);
  const frame=lcd.frame();
  assert.deepEqual(frame.glyphs[0],Array(8).fill(0x1e));
  assert.equal(frame.rows[0],'B               ');
  assert.equal(frame.rows[1].charCodeAt(0),0);
  assert.equal(frame.rows[1].charCodeAt(1),8);
  send(0x47);
  send(0x03,1);
  assert.equal(lcd.frame().glyphs[0][7],3);
  assert.equal(lcd.frame().rows[1],frame.rows[1]);
  assert.equal(frame.glyphs[0][7],0x1e);
});
