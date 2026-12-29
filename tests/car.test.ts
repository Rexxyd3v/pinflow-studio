import {test} from 'node:test';
import assert from 'node:assert/strict';
import {carExample,driveSpeed,fitDrivetrain} from '../src/robotics/car.ts';
import {readFileSync} from 'node:fs';
import {boundsOf,emptyBench,place,rotatePart,removePart,parseBench,deckAt,socketPoint,byId,getSockets,kindOf} from '../src/circuit/bench.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {lineTrack,surfaceReflection,trackFeedback} from '../src/robotics/lineTrack.ts';
import {initialPose} from '../src/robotics/robotMotion.ts';

test('Line tracer follows the painted tape with two independent Uno ADC inputs',()=>{
  const project=JSON.parse(readFileSync(new URL('../examples/2wd-line-tracer.pinflow.json',import.meta.url),'utf8'));
  const sketch=readFileSync(new URL('../examples/Uno-Line-Tracer/Uno-Line-Tracer.ino',import.meta.url),'utf8');
  const builtIn=carExample('lineCar',sketch);
  assert.equal(project.code.replaceAll('\r\n','\n'),builtIn.code.replaceAll('\r\n','\n'));
  assert.deepEqual(project.circuit,builtIn.circuit);
  const layout=parseBench(project.circuit);
  const {path}=lineTrack(layout.matSize);
  assert.ok(path.some(p=>p.bend<0)&&path.some(p=>p.bend>0));
  for(const p of path){
    assert.equal(surfaceReflection(p,layout.matSize),9);
    assert.equal(surfaceReflection({x:p.x+p.nx*22,z:p.z+p.nz*22},layout.matSize),91);
  }
  const pose=initialPose(layout,'chassisTwo');
  function sample(dz:number){
    const charge:Record<string,number>={};
    trackFeedback(layout,'chassisTwo',{...pose,z:pose.z+dz},charge);
    return solveDC(layout,0,0,undefined,undefined,undefined,{},charge).digital.analog!;
  }
  const centered=sample(0),left=sample(-5),right=sample(5),off=sample(30);
  assert.ok(Math.abs(centered[0]-centered[1])<.05&&centered[0]>2);
  assert.ok(left[0]>4&&left[1]<1);
  assert.ok(right[1]>4&&right[0]<1);
  assert.ok(off[0]<1&&off[1]<1);
});

for(const name of ['carTwo','carFour'] as const){
  const four=name==='carFour';
  const deck=four?'chassisFour':'chassisTwo';
  test(name+' acrylic plate, wheel wells and turning radius match the physical kit',()=>{
    const [length,width,track]=four?[250,150,126]:[200,140,120];
    const file=readFileSync(new URL(four?'../PinFlow-3D/chassis-four.glb':'../PinFlow-3D/chassis-two.glb',import.meta.url));
    const model=JSON.parse(file.toString('utf8',20,20+file.readUInt32LE(12)));
    for(const mesh of model.meshes){
      const bounds=model.accessors[mesh.primitives[0].attributes.POSITION];
      assert.deepEqual([0,2].map(i=>bounds.max[i]-bounds.min[i]),[length,width]);
      assert.equal(bounds.max[1]-bounds.min[1],3);
    }
    assert.deepEqual(boundsOf(deck),[length/2,width/2]);
    const l=carExample(name).circuit;
    for(const [id,p] of Object.entries(l.parts)){
      if(kindOf(id)!=='wheel'||p.hidden)continue;
      assert.equal(Math.abs(p.z),track/2);
      for(const dx of [-32.5,0,32.5]){
        assert.equal(deckAt(l,{x:p.x+dx,z:Math.sign(p.z)*(track/2-12.15)}),undefined);
      }
    }
    const speed=driveSpeed(l,deck,key=>{
      const {x,z}=l.parts[key];
      return Math.sign(-x*z)*60;
    });
    assert.equal(speed.linear,0);
    assert.ok(Math.abs(speed.yaw-130*Math.PI/track)<.001);
  });
  test(name+' mounts real motors, keeps the assembly together and restores its wiring',()=>{
    const l=carExample(name).circuit;
    const saved=parseBench(JSON.parse(JSON.stringify(l)));
    const count=(part:string)=>Object.keys(l.parts).filter(key=>kindOf(key)===part).length;
    for(const part of ['ttMotor','wheel','encoderDisc'])assert.equal(count(part),four?4:2);
    assert.equal(count('motorBracket'),four?8:4);
    assert.equal(count('caster'),four?0:1);
    assert.equal(count('spacer'),four?8:0);
    const rotated=rotatePart(saved,deck)!;
    assert.ok(rotated);
    assert.equal(rotated.parts.uno.x,-saved.parts.uno.z);
    assert.equal(rotated.parts.uno.z,saved.parts.uno.x);
    const shifted=place(rotated,deck,{x:20,z:10})!;
    assert.equal(shifted.parts.wheel.x,rotated.parts.wheel.x+20);
    assert.equal(parseBench(shifted).wires.length,l.wires.length);
    assert.equal(removePart(shifted,deck).parts.uno.deck,undefined);
  });
  test(name+' follows actual supply and GPIO direction on both sides',()=>{
    const circuit=carExample(name).circuit;
    function speed(mask:number,connected=true){
      const l=connected?circuit:{...circuit,wires:circuit.wires.filter(w=>w.a!=='PAIR +')};
      let state={};
      const step=()=>solveDC(l,mask,2040,undefined,undefined,undefined,{},state,.02,undefined,{key:'uno',firmware:true});
      for(let i=0;i<45;i++)state=step().charges;
      const r=step();
      return driveSpeed(l,deck,k=>r.devices.find(d=>d.key===k)?.rpm??0);
    }
    assert.ok(speed(616).linear>300);
    assert.ok(speed(1424).linear< -300);
    assert.ok(Math.abs(speed(1224).yaw)>1);
    assert.equal(speed(616,false).linear,0);
    assert.equal(speed(0).linear,0);
  });
}
test('A clear deck supports independently placed boards, components and raised contacts',()=>{
  const l=place(emptyBench(),'chassisTwo',{x:0,z:0})!;
  assert.equal(deckAt(l,{x:-55,z:78}),undefined);
  const carrier=place(l,'breadboard',{x:10,z:0})!;
  const mounted=place(carrier,'led',{x:10,z:-10.16})!;
  assert.equal(mounted.parts.led.deck,'chassisTwo');
  assert.ok(mounted.parts.led.holes);
  getSockets(mounted);
  assert.equal(socketPoint(mounted.parts.breadboard,byId.get('BB A1')!).y,55);
  const moved=place(mounted,'breadboard',{x:175,z:0})!;
  assert.equal(moved.parts.led.deck,undefined);
  assert.equal(moved.parts.breadboard.deck,undefined);
  const loose=place(moved,'uno',{x:-20,z:10})!;
  assert.ok(loose);
  assert.equal(loose.parts.uno.deck,'chassisTwo');
  assert.equal(place(loose,'driver',{x:-20,z:10}),undefined);
  assert.equal(rotatePart(loose,'uno')!.parts.uno.deck,'chassisTwo');
  assert.equal(place(loose,'uno',{x:165,z:68})!.parts.uno.deck,undefined);
  assert.throws(()=>parseBench({...l,parts:{...l.parts,battery:{x:0,z:0,deck:'fake'}}}));
});

test('Drivetrain can be mounted after rotating a bare deck and adding electronics',()=>{
  for(const key of ['chassisTwo','chassisFour']){
    const rotated=place(emptyBench(),key,{x:8,z:4},1)!;
    const withBoard=place(rotated,'uno',{x:8,z:4})!;
    const kit=fitDrivetrain(withBoard,key);
    assert.equal(kit.motors.length,key==='chassisFour'?4:2);
    assert.equal(parseBench(kit.layout).parts.uno.deck,key);
  }
});
