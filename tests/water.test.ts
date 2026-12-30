import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {getSockets,insertProbe,parseBench,place,rainExample} from '../src/circuit/bench.ts';
import {categoryOf,matches} from '../src/circuit/componentCatalog.ts';
import {waterLeft,waterTargets,waterSpot,pourWater,wetness,wipePlates} from '../src/circuit/water.ts';
import {spillLayer} from '../src/circuit/scene/spills.ts';
import {bottleShadow,waterStream} from '../src/circuit/scene/waterBottle.ts';
import {solveDC} from '../src/electronics/dc.ts';

test('Bottle is a refillable, unwired prop. Empty state survives a move and project round trip',()=>{
  const l=rainExample();
  assert.equal(categoryOf('waterBottle').name,'Props');
  assert.ok(matches('waterBottle','water'));
  assert.equal(getSockets(l).some(s=>s.part==='waterBottle'),false);
  assert.equal(waterLeft(l.parts.waterBottle),200);
  l.parts.waterBottle.waterMl=2;
  const r=pourWater(l,'waterBottle','basil',50)!;
  assert.equal(r.ml,2);
  assert.equal(r.level,37);
  assert.equal(l.parts.basil.soilMoisture,undefined);
  assert.equal(l.parts.waterBottle.waterMl,2);
  const moved=place(r.next,'waterBottle',{x:-220,z:67},2)!;
  const saved=parseBench(JSON.parse(JSON.stringify(moved)));
  assert.equal(waterLeft(saved.parts.waterBottle),0);
  assert.equal(pourWater(saved,'waterBottle','basil',1),undefined);
  saved.parts.waterBottle.waterMl=250;
  const overflow=pourWater(saved,'waterBottle','basil',100)!;
  assert.equal(overflow.spill,24);
  assert.equal(overflow.next.parts.basil.saucerMl,13);
});

test('Saucer retains drainage after save, and rejects impossible fill levels',()=>{
  const l=rainExample();
  l.parts.basil.soilMoisture=99;
  const r=pourWater(l,'waterBottle','basil',7)!;
  assert.equal(r.spill,0);
  const saved=parseBench(JSON.parse(JSON.stringify(r.next)));
  assert.equal(saved.parts.basil.saucerMl,6);
  assert.equal(pourWater(saved,'waterBottle','basil',10)?.spill,3);
  for(const n of [-1,1.5,14]){
    saved.parts.basil.saucerMl=n;
    assert.throws(()=>parseBench(saved));
  }
  l.parts.waterBottle.saucerMl=1;
  assert.throws(()=>parseBench(l));
});

test('Runoff falls from the saucer, follows rotation and leaves a fading mark when moved',()=>{
  const l=rainExample();
  const pot=l.parts.basil={x:70,z:30,turn:1,soilMoisture:100,saucerMl:13};
  const scene=new T.Scene(),water=spillLayer(scene),now=performance.now();
  water.add(l,'basil',6,700);
  const [pool,stream]=scene.children;
  water.frame(now+200,false,l);
  assert.ok(!pool.visible&&!stream.visible);
  water.frame(now+800,false,l);
  assert.ok(pool.visible&&stream.visible);
  assert.equal(pool.position.x,pot.x-50.25);
  assert.equal(pool.position.z,pot.z);
  assert.equal(stream.children[0].position.y,13);
  pot.x+=20;
  water.frame(now+900,false,l);
  assert.ok(pool.visible&&!stream.visible);
  assert.equal(pool.position.x,19.75);
  assert.equal(water.frame(now+10000,false,l),false);
  assert.ok(!pool.visible);
});

test('Poured water affects only the chosen FC-37 and wired Uno AO/DO, without changing the weather',()=>{
  const l=rainExample();
  l.parts.rainPlate2={x:-300,z:0};
  const r=pourWater(l,'waterBottle','rainPlate',5)!;
  const wet=parseBench(JSON.parse(JSON.stringify(r.next)));
  assert.equal(wet.physics?.room?.rain,0);
  assert.equal(wetness(wet,'rainPlate'),50);
  assert.equal(wetness(wet,'rainPlate2'),0);
  assert.equal(wetness(wet,'basil'),35);
  assert.equal(waterLeft(wet.parts.waterBottle),195);
  const read=(layout:typeof l)=>{
    const {digital}=solveDC(layout);
    return [digital.analog![0],digital.nets.find(n=>n.pins.includes(2))?.level];
  };
  assert.deepEqual(read(wet),[2.5,false]);
  assert.deepEqual(read(wipePlates(wet)),[5,true]);
  wet.physics!.room!.rain=85;
  assert.equal(wetness(wet,'rainPlate'),85);
  assert.equal(wetness(wet,'rainPlate2'),85);
  assert.equal(wetness(wipePlates(wet),'rainPlate'),85);
});

test('Basil feeds the inserted FC-28, keeping its calibration and separate fork moisture',()=>{
  const l=rainExample();
  delete l.parts.rainPlate;
  l.parts.soilProbe={x:-72,z:-61,sense:[10,55]};
  l.wires=l.wires.map(w=>({...w,b:w.b.replace('FC37','FC28')}));
  const loose=pourWater(l,'waterBottle','soilProbe',5)!;
  assert.deepEqual(loose.next.parts.soilProbe.sense,[35,55]);
  const soil=insertProbe(loose.next,'soilProbe','basil',{x:62,z:-42})!;
  assert.deepEqual(waterTargets(soil),['basil']);
  assert.equal(pourWater(soil,'waterBottle','soilProbe',10),undefined);
  assert.equal(solveDC(soil).sensorReadings[0].detected,false);
  const wet=pourWater(soil,'waterBottle','basil',25)!;
  const dc=solveDC(parseBench(wet.next));
  assert.deepEqual(dc.sensorReadings[0].values,[60,55]);
  assert.equal(dc.sensorReadings[0].detected,true);
  assert.ok(Math.abs(dc.digital.analog![0]-2)<.001);
  assert.equal(dc.digital.nets.find(n=>n.pins.includes(2))?.level,false);
  assert.deepEqual(wet.next.parts.soilProbe.sense,[35,55]);
});

test('Reject invalid amounts and targets. Excess water runs off even when already saturated',()=>{
  const l=rainExample();
  for(const dose of [-1,0,.5,251,NaN])assert.equal(pourWater(l,'waterBottle','basil',dose),undefined);
  for(const id of ['uno','waterBottle','notPresent'])assert.equal(pourWater(l,'waterBottle',id,5),undefined);
  for(const bad of [-1,1.5,251]){
    l.parts.waterBottle.waterMl=bad;
    assert.throws(()=>parseBench(l));
  }
  l.parts.waterBottle.waterMl=100;
  l.parts.rainPlate.waterFilm=101;
  assert.throws(()=>parseBench(l));
  l.parts.rainPlate.waterFilm=80;
  const r=pourWater(l,'waterBottle','rainPlate',25)!;
  assert.equal(r.ml,25);assert.equal(r.spill,23);assert.equal(r.level,100);
  assert.equal(waterLeft(r.next.parts.waterBottle),75);
  assert.equal(pourWater(r.next,'waterBottle','rainPlate',1)?.spill,1);
  const mat=pourWater(l,'waterBottle','mat',15)!;
  assert.equal(mat.spill,15);
  assert.equal(waterLeft(mat.next.parts.waterBottle),85);
  assert.equal(mat.next.parts.rainPlate.waterFilm,80);
  assert.equal(waterSpot('rainPlate',l.parts.rainPlate)!.x,-18);
  assert.equal(waterSpot('uno',l.parts.uno),undefined);
  l.parts.rainPlate.hidden=true;
  assert.equal(pourWater(l,'waterBottle','rainPlate',2),undefined);
});

test('Bottle shadows follow light, lift, fill and visibility without enlarging pick bounds',()=>{
  const scene=new T.Scene(),body=new T.Group(),water=new T.Mesh();
  body.position.set(40,0,15);
  body.add(water);scene.add(body);
  water.scale.y=78;
  const project=bottleShadow(scene,{body,water});
  const plane=scene.children[1] as T.Mesh<T.PlaneGeometry,T.ShaderMaterial>;
  const values=plane.material.uniforms;
  const lamp=new T.DirectionalLight(0xffffff,3);
  const sun=new T.Vector3(-100,100,0);
  project(true,sun,lamp,{width:600,depth:450});
  assert.equal(plane.parent,scene);
  assert.equal(plane.visible,true);
  assert.deepEqual(values.bounds.value.toArray(),[300,225]);
  assert.equal(values.height.value,78);
  assert.ok(plane.position.x>40);
  body.position.set(40,52,-4);
  water.visible=false;
  project(true,sun.negate().setY(100),lamp);
  assert.ok(plane.position.x<40);
  assert.deepEqual(values.anchor.value.toArray(),[40,-4]);
  assert.equal(values.lift.value,52);
  assert.equal(values.height.value,0);
  lamp.intensity=0;project(true,sun,lamp);
  assert.equal(values.power.value,0);
  project(false,sun,lamp);
  assert.equal(plane.visible,false);
});

test('Pour animation aims down at the target, restores the bottle on completion or cancellation',()=>{
  const scene=new T.Scene(),host=new T.Group(),root=new T.Group(),stream=waterStream(scene);
  scene.add(host);host.add(root);host.position.set(65,12,8);host.rotation.y=Math.PI/2;
  let remaining=0;
  const model={root,level:(ml:number)=>{remaining=ml}};
  const target=new T.Vector3(-45,2.6,-55);
  const start=performance.now();
  stream.play(host,model,target,undefined,175,25);
  stream.frame(start+740);
  const nozzle=root.localToWorld(new T.Vector3(46,89,0));
  assert.ok(Math.hypot(nozzle.x-target.x,nozzle.z-target.z)<.001);
  assert.ok(nozzle.y>target.y&&remaining>175&&remaining<200);
  stream.frame(start+2600);
  assert.equal(stream.active,false);assert.equal(remaining,175);
  assert.equal(root.position.length(),0);assert.equal(root.quaternion.w,1);
  stream.play(host,model,target,new T.Vector3(0,0,-1),150,25);
  stream.frame(performance.now()+650);
  stream.stop();assert.equal(root.position.length(),0);assert.equal(remaining,150);
});
