import test from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {Box3,Group,Mesh,Vector3} from 'three';
import {makeArm} from '../src/robotics/armRig.ts';
import {boxLength,boxWidth} from '../src/robotics/armCargo.ts';
import {addArmSupply,armCircuit,armKeys,armPose,armSketch,pedestal} from '../src/robotics/robotArm.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {parseBench,removePart} from '../src/circuit/bench.ts';
import {cppWorkspace} from '../src/editor/cppImport.ts';
import {createProject,serializeProject,parseProject} from '../src/app/projects.ts';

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

test('live changes to an individual carton reach the rig without resetting its lift',()=>{
  const template=new Group(),horn=new Group();
  horn.name='ServoHorn';template.add(horn);
  const rig=makeArm(template);
  const layout=armCircuit();
  const groups={parcel2:new Group()};
  const tick=(elbow:number,jaw:number,ms=16)=>rig.update([90,90,elbow,jaw],layout,ms,groups);
  tick(0,0);tick(0,90);tick(125,90);
  assert.equal(rig.grip()?.grams,25);
  const height=groups.parcel2.position.y;
  assert.ok(height>40);
  layout.parts={...layout.parts,parcel2:{...layout.parts.parcel2,massGrams:500}};
  tick(125,90,0);
  assert.equal(groups.parcel2.position.y,height);
  assert.equal(rig.grip()?.grams,500);
  for(let i=0;i<30;i++)tick(125,90);
  assert.equal(rig.grip()?.release,'overload');
  assert.equal(groups.parcel2.position.y,0);
});

test('the visible pad faces touch both sides of straight, offset and rotated cartons',()=>{
  const template=new Group(),horn=new Group();
  horn.name='ServoHorn';template.add(horn);
  const rig=makeArm(template);
  const edge=(sign:number)=>{
    // Measure actual tooth vertices, not the corners of a rotated bounding box.
    const bounds=new Box3().setFromObject(rig.root.getObjectByName('Grip insert '+sign)!,true);
    return sign<0?-bounds.max.z:bounds.min.z;
  };
  for(const sign of [-1,1]){
    const finger=new Box3().setFromObject(rig.root.getObjectByName('Grip finger '+sign)!,true);
    const insert=new Box3().setFromObject(rig.root.getObjectByName('Grip insert '+sign)!,true);
    assert.ok(insert.min.y>finger.min.y+.2 && insert.max.y<finger.max.y-.2,
      'the rubber must sit below both acrylic faces to avoid depth flicker');
  }
  for(const [turn,z] of [[0,0],[0,4],[1,0]]){
    const layout=armCircuit();
    layout.parts.parcel2.turn=turn;
    layout.parts.parcel2.z+=z;
    const half=(turn?boxLength:boxWidth)/2;
    rig.update([90,90,0,0],layout,16);
    for(const s of [-1,1])assert.ok(edge(s)>half+s*z);
    rig.update([90,90,0,90],layout,16);
    for(const s of [-1,1])assert.ok(Math.abs(edge(s)-half-s*z)<.03);
    assert.ok(rig.torque()[3]>0);
  }
  rig.dispose();
});

test('articulated arm persists with its four independently wired SG90 channels',()=>{
  const saved=serializeProject({...createProject('Arm','uno',cppWorkspace(armSketch)),code:armSketch,circuit:armCircuit(),view:'circuit'});
  const layout=parseProject(saved).circuit!;
  assert.equal(layout.arm,true);
  assert.equal(new Set(layout.wires.flatMap(w=>[w.a,w.b])).size,34);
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
  assert.deepEqual(project.circuit,armCircuit());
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

test('moving servo leads clear the fixed deck, turntable and linkage through joint sweeps',()=>{
  const template=new Group(),horn=new Group();
  horn.name='ServoHorn';
  template.add(horn);
  const rig=makeArm(template),layout=armCircuit();
  rig.root.position.set(pedestal.x,0,pedestal.z);
  const leads=rig.root.children.filter(n=>n.name.startsWith('Servo lead')) as Mesh[];
  assert.equal(leads.length,12);
  const rails=[
    ['Upper link',84,6.5,35],['Follower',84,4.5,26],['Forearm',104,5.5,17],
    ['Lower link',104,4.5,17],['Crank',30,5,-41],['Tie',84,4.5,-45]
  ] as const;
  const p=new Vector3(),local=new Vector3();
  for(const yaw of [0,45,90,135,180])for(const shoulder of [0,30,60,90,120,150,180])
  for(const elbow of [0,30,60,90,120,150,180]){
    rig.update([yaw,shoulder,elbow,90],layout,16);
    const frames=rails.map(([name,length,width,depth])=>({
      name,length,width,depth,
      inverse:rig.root.getObjectByName(name)!.matrixWorld.clone().invert().multiply(rig.root.matrixWorld)
    }));
    for(const lead of leads){
      const pos=lead.geometry.getAttribute('position');
      for(let i=0;i<pos.count;i++){
        p.fromBufferAttribute(pos,i);
        const x=Math.abs(p.x),z=Math.abs(p.z);
        if(!(p.y>0)|| (x<54 && z<47 && Math.abs(p.y-3.9)<1.6) ||
          (x<38 && z<32 && Math.abs(p.y-22)<1.5 && !(p.x>-7 && p.x<18 && z<7)) ||
          (Math.hypot(x,z)<34 && Math.abs(p.y-38)<1.7))assert.fail(lead.name+' enters the base');
        for(const r of frames){
          local.copy(p).applyMatrix4(r.inverse);
          if(Math.abs((r.depth>0?Math.abs(local.z):local.z)-r.depth)<1.5 &&
            local.x>0 && local.x<r.length && Math.abs(local.y)<r.width)
            assert.fail(lead.name+' touches '+r.name);
        }
      }
    }
  }
});

test('loaded four-joint motion trips the legacy USB feed but leaves the externally powered Uno running',()=>{
  const preset=armCircuit();
  const old=structuredClone(preset);
  delete old.parts.buck;
  delete old.parts.batteryPair;
  old.wires=old.wires.slice(0,14);
  old.wires[0]={a:'5V',b:'BBH T+1',color:old.wires[0].color};
  const upgraded=addArmSupply(old)!;
  assert.deepEqual(upgraded,preset);
  assert.equal(addArmSupply(upgraded),undefined);
  assert.equal(addArmSupply({...old,wires:old.wires.slice(0,-1)}),undefined);
  assert.equal(addArmSupply({...old,parts:{...old.parts,led:{x:119,z:113}}}),undefined);
  for(const layout of [old,upgraded]){
    let charge:Record<string,number>={};
    let tripped=false;
    for(let i=0;i<161;i++){
      armKeys.forEach((key,n)=>{
        charge[key+':signal']=charge[key+':moving']=1;
        charge[key+':supply']=5;
        charge[key+':torque']=[0,.04,.026,.062][n];
      });
      const dc=solveDC(layout,0,0,undefined,{},undefined,{},charge,.1);
      charge=dc.charges;
      if(dc.protectedBoards[0].tripped){tripped=true;break;}
      if(layout===upgraded){
        assert.ok(dc.protectedBoards[0].load<50);
        assert.ok(dc.devices.find(d=>d.key==='buck')!.ma>1000);
        assert.ok(dc.servos.every(s=>!s.issue&&Math.abs(s.volts-5)<.01));
        assert.ok(dc.uno[0].enabled&&!dc.digital.reset);
      }
    }
    assert.equal(tripped,layout===old);
  }
  const open={...preset,wires:preset.wires.filter(w=>w.a!=='GND 1')};
  assert.ok(solveDC(open).servos.every(s=>s.pin===undefined));
  const disconnected={...preset,wires:preset.wires.filter(w=>w.a!=='PAIR +')};
  assert.ok(solveDC(disconnected).servos.every(s=>s.volts<.1));
});
