import test from 'node:test';
import assert from 'node:assert/strict';
import {avrPin} from '../src/boards/boardSignals.ts';
import {getSockets,jumperSeat,keypadExample,parseBench,pin,contactBoxes} from '../src/circuit/bench.ts';
import {espFirmware} from '../src/boards/esp/espFirmware.ts';
import {plugConflict} from '../src/circuit/flatWires.ts';
import {solveDC} from '../src/electronics/dc.ts';

const layout=keypadExample();
const read=(...keys:string[])=>solveDC(layout,0,0,new Set(),{},new Set(keys.map(k=>'keypad:'+k))).digital.nets;

test('4x4 membrane connects only the selected row and column, then opens',()=>{
  const rows=['123A','456B','789C','*0#D'];
  assert.deepEqual(read(),[]);
  rows.forEach((line,row)=>[...line].forEach((key,col)=>{
    assert.deepEqual(read(key),[{pins:[5-col,9-row],level:undefined}],key);
    assert.deepEqual(read(),[]);
  }));
});

for(const key of ['uno','nano','mega']){
  test(key+' live pull-ups and output snapshots never freeze a matrix scan',()=>{
    const board=keypadExample();
    board.parts.uno.hidden=true;
    board.parts[key]={x:0,z:120};
    for(const w of board.wires)w.b=avrPin(key,w.b);
    for(const driven of [0,1<<5]){
      const drive={key,driven,outputs:0,pullups:0x3c0};
      const state=solveDC(board,0,0,new Set(),{},new Set(['keypad:1']),{},{},undefined,undefined,undefined,[drive]);
      const pair=state.ports.get(key)!.digital.nets.find(n=>n.pins.includes(9));
      assert.deepEqual(pair,{pins:[5,9],level:undefined});
    }
  });
}

test('separate keys stay independent unless a shared contact creates a ghost path',()=>{
  assert.deepEqual(read('1','D').map(n=>n.pins),[[2,6],[5,9]]);
  assert.deepEqual(read('1','2','4').map(n=>n.pins),[[4,5,8,9]]);
  assert.deepEqual(read('1','4').map(n=>n.pins),[[5,8,9]]);
});

test('ribbon sockets rotate, serialize, and stay independent when copied',()=>{
  assert.equal(plugConflict(layout),undefined);
  const copy=keypadExample();
  copy.parts.keypad2={x:120,z:-30,turn:1};
  const sockets=getSockets(copy).filter(s=>s.part==='keypad2');
  assert.deepEqual(sockets.map(s=>s.id),['R1','R2','R3','R4','C1','C2','C3','C4'].map(s=>'KEYPAD2 '+s));
  const seats=sockets.map(s=>jumperSeat(copy.parts.keypad2,s));
  assert.equal(seats[0].female,false);
  assert.equal(seats[0].direction.x,-1);
  assert.ok(Math.abs(seats[7].z-seats[0].z-7*2.54)<1e-6);
  assert.equal(contactBoxes('keypad2',copy.parts.keypad2).length,2);
  copy.wires=copy.wires.map(w=>({...w,a:pin('keypad2',w.a)}));
  const saved=parseBench(JSON.parse(JSON.stringify(copy)));
  const scan=(id:string)=>solveDC(saved,0,0,new Set(),{},new Set([id])).digital.nets;
  assert.deepEqual(scan('keypad:8'),[]);
  assert.deepEqual(scan('keypad2:8'),[{pins:[4,7],level:undefined}]);
});

test('ESP32 receives peer masks for strobes faster than host polls, then drops them on release',()=>{
  const circuit=keypadExample();
  circuit.parts.uno.hidden=true;
  circuit.parts.espDev={x:0,z:113};
  const pins=[23,22,21,19,18,25,32,33];
  circuit.wires.forEach((w,i)=>w.b='ESP D'+pins[i]);
  const cpu=espFirmware('espDev');
  cpu.receive(pins.slice(0,4).map(n=>'mode '+n+' 5 0 0'));
  const poll=(key?:string)=>cpu.circuit(circuit,new Set(key?['keypad:'+key]:[])).input;
  const peers=(text:string,pin:number)=>{
    const line=text.split('\n').find(row=>row.startsWith('sensor '+pin+' '));
    assert.ok(line);
    return Number(line.split(' ')[3])>>>2;
  };
  poll();
  for(const [i,glyph] of Array.from('123A456B789C*0#D').entries()){
    const down=poll(glyph),row=pins[i>>2],col=pins[4+i%4];
    assert.equal(peers(down,row),1<<(col-6));
    assert.equal(peers(down,col),1<<(row-6));
    assert.equal(peers(poll(),row),0);
  }
});

test('a key is a passive switch even when used without a matrix scanner',()=>{
  const circuit=keypadExample();
  circuit.wires[0].b='GND 1';
  const result=solveDC(circuit,0,0,new Set(),{},new Set(['keypad:A']));
  assert.deepEqual(result.digital.nets,[{pins:[2],level:false}]);
});
