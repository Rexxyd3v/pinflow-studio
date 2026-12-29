import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {emptyBench,byId,getSockets,available,snapMount,rotatePart,nudgePart,removePart,parseBench,lcdExample,jumperSeat,colors} from '../src/circuit/bench.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {headerPins} from '../src/boards/esp/espPins.ts';
import {boards,pinError} from '../src/boards/boards.ts';
import {parseProject,serializeProject} from '../src/app/projects.ts';

const pos={x:0,z:0};
const wire=(a:string,b:string)=>({a,b,color:colors.Red});
{
  const kind='nano';
  test(kind+' header pitch, duplicate identity, mounted rotation, nudge and removal',()=>{
    const l=emptyBench();
    l.parts.halfboard=pos;
    l.parts[kind+'2']={x:80,z:0,usb:false};
    const m=snapMount(l,kind,pos)!;
    const pins=headerPins(kind);
    assert.equal(pins.length,30);
    assert.ok(Math.abs(pins[15].x-pins[0].x-15.24)<.001);
    assert.equal(m.parts[kind].holes?.length,30);
    const ids=getSockets(m).map(s=>s.id);
    assert.equal(ids.length,new Set(ids).size);
    assert.ok(solveDC(m).esp.find(r=>r.key===kind)?.power);
    assert.equal(solveDC(m).esp.find(r=>r.key===kind+'2')?.power,false);
    {
      const s=byId.get('NANO ICSP MISO')!;
      assert.equal(s.x,2.54);
      assert.ok(available(m,s));
      assert.equal(jumperSeat(m.parts.nano,s).direction.y,1);
      m.wires.push(wire('NANO ICSP MISO','BBH A2'));
    }
    const updated=parseBench(nudgePart(rotatePart(m,kind)!,kind,'ArrowRight')!);
    assert.equal(updated.wires.length,1);
    assert.ok(removePart(updated,kind).parts[kind+'2']);
  });
  test(kind+' Blink circuit round trips, responds to drive and loses power on USB disconnect',()=>{
    const file='arduino-nano';
    const project=parseProject(readFileSync('examples/'+file+'-blink.pinflow.json','utf8'));
    const l=parseProject(serializeProject(project)).circuit!;
    assert.equal(project.board,'nano');
    const check=()=>solveDC(l,1<<13).readings[0];
    assert.equal(check().state,'On');
    assert.ok(check().ma>11 && check().ma<14);
    l.parts[kind].usb=false;
    assert.equal(check().state,'Off');
  });
  test(kind+' LCD address lines and ground are required',()=>{
    const l=lcdExample(kind);
    assert.equal(solveDC(l).bus.lcd,'ready');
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
