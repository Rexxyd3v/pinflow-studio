// Compile tests/fixtures/TimerQA for both boards into .verification/TimerQA-{uno,nano}.
import assert from 'node:assert/strict';
import {createUno} from '../src/boards/avr/uno.ts';
import {readFileSync} from 'node:fs';
for(const board of ['uno','nano']){
 const pins={},serial={incoming:[],outgoing:[],listening:false};
 const run=createUno(readFileSync('.verification/TimerQA-'+board+'/TimerQA.ino.hex','utf8'),pins,undefined,{serial,wiring:{nets:[{pins:[2,5]}],sonar:[]}});
 run(85);for(const p of [3,5,6,9,10,11])assert.ok(Math.abs(pins.pwm[p]-.5)<.01);
 run(125);
 // Servo owns Timer1 and tone takes Timer2. Timer0 must still run.
 for(const p of [9,10,3,11])assert.equal(pins.pwm[p],undefined);
 for(const p of [5,6])assert.ok(Math.abs(pins.pwm[p]-.5)<.01);
 assert.ok(Math.abs(pins.tones[4].hz-1000)<3);
 assert.ok(Math.abs(pins.servoPulseUs[8]-1500)<5);
 run(120);assert.equal(pins.tones[4],undefined);
 const [edges,width,ms,us]=Buffer.from(serial.outgoing).toString().trim().split(/\s+/).map(Number);
 assert.ok(edges>=95&&edges<=100&&Math.abs(width-500)<15&&ms>=249&&ms<260&&us>=250000&&us<260000);
 const link={wiring:{nets:[],sonar:[],encoders:[{key:'encoderDisc',pin:2,hz:200}]},
    serial:{incoming:[],outgoing:[],listening:false}};
 const wheel=createUno(readFileSync('.verification/TimerQA-'+board+'/TimerQA.ino.hex','utf8'),{},undefined,link);
 for(let i=0;i<65;i++){
   link.wiring=structuredClone(link.wiring);wheel(5);
 }
 const [slots,high]=Buffer.from(link.serial.outgoing).toString().trim().split(/\s+/).map(Number);
 assert.ok(slots===20&&Math.abs(high-2200)<25,JSON.stringify({slots,high}));
 console.log(board,'PASS', {edges,width,ms,us,slots,high});
}