import test from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {Group,Vector3} from 'three';
import {makeArm} from '../src/armRig.ts';
import {armCircuit,armKeys,armPose,armSketch} from '../src/robotArm.ts';
import {solveDC} from '../src/dc.ts';
import {parseBench,removePart} from '../src/bench.ts';
import {cppWorkspace} from '../src/cppImport.ts';
import {createProject,serializeProject,parseProject} from '../src/projects.ts';

test('the rendered wrist follows the controller through base turns and elbow sweeps',()=>{
  const template=new Group();
  const horn=new Group();
  horn.name='ServoHorn';
  template.add(horn);
  const rig=makeArm(template);
  const layout=armCircuit();
  const wrist=rig.root.getObjectByName('Wrist')!;
  const turret=rig.root.getObjectByName('Turntable')!;
  for(const angles of [[90,90,90,90],[90,90,21,90],[90,90,150,90],[164,90,150,90],[3,90,150,42],[66,90,0,0]]){
    rig.update(angles,layout,16);
    const {yaw,cx,cy}=armPose(angles);
    assert.equal(turret.rotation.y,yaw);
    assert.equal(rig.root.getObjectByName('ServoHorn')!.rotation.y,yaw);
    const position=wrist.getWorldPosition(new Vector3());
    assert.ok(position.distanceTo(new Vector3(cx*Math.cos(yaw),cy,-cx*Math.sin(yaw)))<1e-6);
  }
});

test('articulated arm persists with its four independently wired SG90 channels',()=>{
  const saved=serializeProject({...createProject('Arm','uno',cppWorkspace(armSketch)),code:armSketch,circuit:armCircuit(),view:'circuit'});
  const layout=parseProject(saved).circuit!;
  assert.equal(layout.arm,true);
  assert.equal(new Set(layout.wires.flatMap(w=>[w.a,w.b])).size,28);
  const servos=solveDC(layout).servos;
  assert.deepEqual(servos.map(s=>[s.key,s.pin,Math.round(s.volts),s.issue]),
    [3,5,6,9].map((pin,i)=>[armKeys[i],pin,5,'']));
  assert.ok(armSketch.includes('SERVO_PINS[JOINT_COUNT] = {'+servos.map(s=>s.pin).join(', ')+'}'));
  assert.match(armSketch,/FIRMWARE:ARM_CONTROL_DIRECT_V2/);
  for(const key of armKeys){
    const open={...layout,wires:layout.wires.filter(w=>!w.b.endsWith(' VCC')||!w.b.startsWith(key.toUpperCase()+' '))};
    assert.deepEqual(solveDC(open).servos.filter(s=>s.issue).map(s=>s.key),[key]);
    const loose=removePart(layout,key);
    assert.ok(!loose.arm);
    assert.throws(()=>parseBench({...loose,arm:true}));
  }
});
test('4-DOF example and its blocks use the direct serial controller without an idle sweep',()=>{
  const project=parseProject(readFileSync('examples/4dof-robot-arm.pinflow.json','utf8'));
  assert.equal(project.code,armSketch);
  assert.deepEqual(project.workspace,cppWorkspace(armSketch));
  assert.doesNotMatch(armSketch,/sweepUntilSerial|\b(?:sin|cos)\(/);
  const loop=armSketch.slice(armSketch.indexOf('void loop()'));
  assert.match(loop,/Serial\.available\(\)/);
  assert.doesNotMatch(loop,/servos\[|targets\[/);
});

test('elbow responds throughout its travel even at the lowest shoulder angle',()=>{
  for(let shoulder=0;shoulder<=180;shoulder++){
    let wrist=-Infinity;
    for(let elbow=0;elbow<=180;elbow++){
      const {cy}=armPose([90,shoulder,elbow,90]);
      assert.ok(cy> wrist && cy>=76.999);
      wrist=cy;
    }
  }
});
test('arm travel maintains link lengths, gripper clearance and joint independence',()=>{
  for(let b=0;b<=180;b+=15)for(let c=0;c<=180;c+=15){
    const {bx,by,cx,cy}=armPose([90,b,c,90]);
    assert.ok(Math.abs(Math.hypot(bx,by-66)-84)<1e-6);
    assert.ok(Math.abs(Math.hypot(cx-bx,cy-by)-104)<1e-6);
    assert.ok(cy>=76.99);
  }
  const home=armPose([90,90,90,90]);
  for(const [i,part] of (['yaw','lift','pitch','grip'] as const).entries()){
    assert.notEqual(armPose(armKeys.map((_,j)=>i===j?135:90))[part],home[part]);
  }
});
