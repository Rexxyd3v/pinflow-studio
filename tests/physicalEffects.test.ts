import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseBench} from '../src/circuit/bench.ts';
import {advanceVehicle,vehicleMass} from '../src/robotics/robotMotion.ts';
import {armCargo,pickups} from '../src/robotics/armCargo.ts';
import {armPose} from '../src/robotics/robotArm.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {boardProtection,pwmRipple,wireTemperature,routedOhms} from '../src/electronics/physicalEffects.ts';
import {powerExample} from '../src/circuit/bench.ts';

test('wire heat follows the endpoints, cools at idle and changes only conductor resistance',()=>{
  const layout=powerExample(),wire=layout.wires[0];
  const hot={},cool={};
  const cold=routedOhms(layout);
  const temp=wireTemperature(wire,1000,{},hot,15);
  const solid=wireTemperature({...wire,solid:true},1000,{}, {},15);
  assert.ok(temp>solid&&solid>25);
  assert.ok(routedOhms(layout,hot)[0]>cold[0]);
  assert.equal(routedOhms(layout,hot)[1],cold[1]);
  const t=wireTemperature({...wire,a:wire.b,b:wire.a},0,hot,cool,5);
  assert.ok(t<temp&&t>25);
  assert.equal(routedOhms(layout),cold);
});

test('DFPlayer BUSY follows playback even when the audio sample is silent',()=>{
  const file=new URL('../examples/DFPlayer-Mini.pinflow.json',import.meta.url);
  const layout=parseBench(JSON.parse(readFileSync(file,'utf8')).circuit);
  assert.ok(layout.wires.some(w=>w.a==='D4' && w.b==='DF BUSY'));
  for(const playing of [false,true,false,true,false]){
    const drive={key:'uno',driven:1<<11,outputs:1<<11,pullups:1<<4,audioLoad:{dfPlayer:{rms:0,amps:0,watts:0,playing}}};
    const result=solveDC(layout,0,0,undefined,{},undefined,{},{},.02,undefined,undefined,[drive]);
    assert.equal(result.digital.nets.find(n=>n.pins.includes(4))?.level,!playing);
    assert.equal(result.players[0].busyPins[0]?.level,!playing);
    layout.wires=layout.wires.filter(w=>w.b!=='DF BUSY');
    const unplugged=solveDC(layout,0,0,undefined,{},undefined,{},{},.02,undefined,undefined,[drive]);
    assert.equal(unplugged.players[0].busyPins.length,0);
    assert.equal(unplugged.digital.nets.find(n=>n.pins.includes(4))?.level,true);
    layout.wires.push({a:'D4',b:'DF BUSY',color:'#8553c6'});
  }
});

test('USB fuse and regulator recover after cooling while GPIO damage persists',()=>{
  const hot={};
  const overload=boardProtection('uno','uno',true,1500,2,[100],{},hot,30);
  assert.equal(overload.tripped,1);
  assert.equal(overload.shutdown,1);
  const cooled=boardProtection('uno','uno',true,0,0,[0],hot,{},120);
  assert.equal(cooled.tripped,0);
  assert.equal(cooled.shutdown,0);
  assert.deepEqual(cooled.damaged,[0]);
});

test('RC ripple falls with PWM frequency and vanishes at full duty',()=>{
  const ripple=(hz:number,duty=.5)=>pwmRipple(5,duty,hz,.001,.01).pp;
  assert.ok(ripple(490)>ripple(4900));
  assert.equal(ripple(490,1),0);
});

for(const key of ['chassisTwo','chassisFour']){
  test(key+' traction, load transfer, braking and reversal',()=>{
    const chassis={x:0,z:0};
    const light=vehicleMass({parts:{[key]:chassis},wires:[]},key);
    const heavy=vehicleMass({parts:{[key]:chassis,batteryQuad:{x:30,z:40,deck:key}},wires:[]},key);
    assert.ok(heavy.mass>light.mass&&heavy.z>0);
    const rest={linear:0,yaw:0},goal={linear:300,yaw:1};
    const move=(body:typeof light,grip:number)=>advanceVehicle(rest,goal,body,grip,.01);
    assert.ok(move(light,.1).linear<move(light,1).linear);
    assert.ok(move(heavy,.1).yaw<move(light,.1).yaw);
    const reverse=advanceVehicle(goal,{linear:-300,yaw:-1},heavy,.25,.01);
    assert.ok(reverse.linear>0&&reverse.linear<goal.linear);
    assert.ok(advanceVehicle(rest,{linear:-300,yaw:0},heavy,.25,.01).linear<0);
  });
}

test('low grip releases a heavy carton while normal grip holds a light one',()=>{
  for(const [grams,grip,expected] of [[300,.01,-1],[25,.65,0]]){
    const cargo=armCargo();
    const move=(angle:number)=>cargo.step(armPose([pickups[0],90,0,angle]),16,grams,grip);
    move(0);
    for(let i=0;i<30;i++)move(90);
    assert.equal(move(90).held,expected);
  }
});
