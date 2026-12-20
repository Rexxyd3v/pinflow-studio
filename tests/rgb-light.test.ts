import assert from 'node:assert/strict';
import test from 'node:test';
import { ledProfiles } from '../src/electronics/componentValues.ts';
import { solveDC } from '../src/electronics/dc.ts';
import { rgbLight } from '../src/circuit/scene/rgbLight.ts';

// Use a real solution for three 220 ohm branches to include the differences
// between red, green and blue forward voltages.
const branch=(pin:string,index:number)=>[
  {a:'5V',b:'R'+index+' A',color:'red'},
  {a:'R'+index+' B',b:'RGB '+pin,color:'red'},
];
const supply=solveDC({
  parts:{uno:{x:0,z:0},rgb:{x:90,z:0},resistor:{x:50,z:0},resistor2:{x:50,z:20},resistor3:{x:50,z:40}},
  wires:[{a:'GND',b:'RGB GND',color:'black'},...branch('R',1),...branch('G',2),...branch('B',3)],
}).readings.map(reading=>reading.ma);
const mix=(r:number,g:number,b:number)=>rgbLight(supply.map((ma,i)=>ma*[r,g,b][i]));

test('RGB primaries match single LED finishes and disconnected LEDs go dark',()=>{
  assert.equal(rgbLight([]).power,0);
  assert.equal(mix(0,0,0).light.getHex(),0);
  for(const [index,name] of (['red','green','blue'] as const).entries()) {
    const glow=rgbLight(supply.map((ma,i)=>i===index?ma:0));
    for(const key of ['light','core','tint'] as const) {
      assert.equal(glow[key].getHex(),ledProfiles[name][key]);
    }
  }
});

test('RGB channel pairs mix into distinct hues and equal drive balances white',()=>{
  assert.equal(mix(1,1,0).light.getHex(),ledProfiles.yellow.light);
  assert.equal(mix(0,1,1).light.getHex(),0x00eaff);
  assert.equal(mix(1,0,1).light.getHex(),0xff12c9);
  assert.equal(mix(1,1,1).light.getHex(),ledProfiles.white.light);
});

test('proportional PWM dimming preserves hue, and a crossfade has no jumps',()=>{
  const full=mix(1,.24,.75),dim=mix(.25,.06,.1875);
  assert.equal(full.light.getHex(),dim.light.getHex());
  assert.ok(Math.abs(dim.power-full.power*.5)<1e-6);
  let previous=mix(1,0,0);
  for(let i=1;i<=255;i++) {
    const next=mix(1-i/255,0,i/255);
    for(const channel of ['r','g','b'] as const)
      assert.ok(Math.abs(next.light[channel]-previous.light[channel])<.02);
    previous=next;
  }
});
