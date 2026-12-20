import {speakerLoad} from '../src/electronics/speaker.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {emptyBench,jumperSeat,parseBench,place,rotatePart,snapMount,sockets,worldPoint} from '../src/circuit/bench.ts';
import {solveDC} from '../src/electronics/dc.ts';

test('DFPlayer Mini has two downward rows, VCC at upper left with the slot facing forward',()=>{
  const pins=sockets.filter(s=>s.part==='dfPlayer');
  assert.equal(pins.length,16);
  for(const [i,names] of ['VCC RX TX DAC_R DAC_L SPK1 GND SPK2','BUSY USB- USB+ ADKEY2 ADKEY1 IO2 GND2 IO1'].entries()){
    names.split(' ').forEach((name,j)=>{
      const s=pins[i*8+j];
      assert.equal(s.id,'DF '+name);
      assert.equal(s.x,i?8.89:-8.89);
      assert.ok(Math.abs(s.z-(j-3.5)*2.54)<.001);
      const seat=jumperSeat({x:0,z:0},s);
      assert.ok(seat.female && seat.direction.y===-1);
    });
  }
});

test('all sixteen pins match breadboard holes and the card follows the slot on rotation and reload',()=>{
  const l=emptyBench();
  l.parts.halfboard={x:0,z:0};
  const mounted=snapMount(l,'dfPlayer',{x:0,z:0})!;
  const inserted=place(mounted,'microSd',mounted.parts.dfPlayer)!;
  const flipped=parseBench(rotatePart(inserted,'dfPlayer'));
  assert.equal(flipped.parts.microSd.cardId,inserted.parts.microSd.cardId);
  assert.equal(flipped.parts.microSd.x,-inserted.parts.microSd.x);
  for(const {parts} of [inserted,flipped]){
    assert.equal(parts.microSd.reader,'dfPlayer');
    const holes=parts.dfPlayer.holes!;
    assert.equal(new Set(holes).size,16);
    sockets.filter(s=>s.part==='dfPlayer').forEach((s,i)=>{
      const p=worldPoint(parts.dfPlayer,s);
      const h=worldPoint(parts.halfboard,sockets.find(h=>h.id===holes[i])!);
      assert.ok(Math.hypot(p.x-h.x,p.z-h.z)<.001);
    });
  }
});

test('DFPlayer example needs power, card, UART protection and a floating speaker',()=>{
  const file=readFileSync(new URL('../examples/DFPlayer-Mini.pinflow.json',import.meta.url),'utf8');
  const l=parseBench(JSON.parse(file).circuit);
  const player=(gain=0)=>solveDC(l,0,0,undefined,{},undefined,{}, {},undefined,undefined,undefined,
    [{key:'uno',outputs:0,driven:0,audioLoad:{dfPlayer:{rms:gain,amps:gain/8,watts:gain*gain/8}}}]).players[0];
  const idle=player();
  assert.equal(idle.speaker,'speaker');
  assert.equal(idle.volts,5);
  assert.deepEqual(idle.routes.map(r=>[r.board,r.rx,r.tx]),[['uno',10,11]]);
  assert.ok(player(.6).ma>idle.ma);
  l.parts.resistor.resistance=10;
  assert.equal(player().routes.length,0);
  l.parts.resistor.resistance=1000;
  l.parts.microSd.hidden=true;
  assert.equal(player().routes.length,0);
  l.parts.microSd.hidden=false;
  const spk=l.wires.find(w=>w.a==='DF SPK2')!;
  spk.b='DF GND2';
  assert.equal(player().issue,'Speaker output short');
  assert.equal(player().speaker,undefined);
  spk.b='SPK −';
  l.wires=l.wires.filter(w=>w.b!=='DF VCC');
  assert.equal(player().routes.length,0);
  assert.equal(player().issue,'Low supply');
});

test('speaker RMS and real output follow audio energy, coil temperature and frequency',()=>{
  const spectrum=new Float32Array(32);
  const signal=(bin:number,temp=25)=>{
    spectrum.fill(-Infinity);spectrum[bin]=-6;
    return speakerLoad(.35,spectrum,100,temp);
  };
  const mid=signal(10);
  assert.ok(signal(3).amps<mid.amps);
  assert.ok(signal(10,110).amps<mid.amps);
  const file=readFileSync(new URL('../examples/DFPlayer-Mini.pinflow.json',import.meta.url),'utf8');
  const l=parseBench(JSON.parse(file).circuit);
  const play=(load:typeof mid)=>solveDC(l,0,0,undefined,{},undefined,{}, {},undefined,undefined,undefined,
    [{key:'uno',outputs:0,driven:0,audioLoad:{dfPlayer:load}}]);
  const result=play(mid),b=result.buzzers[0];
  assert.ok(b.rms&&b.volts>1&&b.ma>100&&b.impedance>7);
  assert.ok(b.watts>0&&b.watts<=b.volts*b.ma/1000);
  assert.ok(result.players[0].ma*5/1000>b.watts);
  assert.equal(play(speakerLoad(0,spectrum,100)).buzzers[0].ma,0);
  l.wires=l.wires.filter(w=>w.a!=='DF SPK2');
  assert.equal(play(mid).players[0].ma,20);
});

test('a speaker left across DC overheats, disconnects, and stays open until replacement',()=>{
  const l=emptyBench();
  l.parts.uno={x:0,z:0};l.parts.speaker={x:80,z:0};
  l.wires=[{a:'5V',b:'SPK +',color:'#dc3434'},{a:'GND',b:'SPK −',color:'#28292b'}];
  const step=(state:Record<string,number>,dt:number)=>solveDC(l,0,0,undefined,{},undefined,{},state,dt);
  const cold=step({},.02);
  assert.ok(!cold.thermal[0].burned);
  const hot=step(cold.charges,10);
  assert.ok(hot.thermal[0].burned);
  assert.equal(step(hot.charges,.02).buzzers.length,0);
  assert.ok(step({},.02).buzzers[0].ma>500);
});
