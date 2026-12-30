import {test} from 'node:test';
import assert from 'node:assert/strict';
import {carExample} from '../src/robotics/car.ts';
import {emptyBench,fitsMat,parseBench} from '../src/circuit/bench.ts';
import {matOptions} from '../src/circuit/mat.ts';
import {lineTrack,surfaceReflection,templateTrack,trackFeedback} from '../src/robotics/lineTrack.ts';
import {maxTrackPoints,simplifyStroke,validTrack,type TrackDesign} from '../src/robotics/trackDesign.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {initialPose} from '../src/robotics/robotMotion.ts';
import {categoryOf,matches} from '../src/circuit/componentCatalog.ts';

const route:TrackDesign={closed:false,width:16.6,points:[{x:-320,z:80},{x:320,z:80},{x:320,z:-260}]};

test('Track prop is searchable, saves with the project and respects smaller mats',()=>{
  assert.equal(categoryOf('lineTrack').name,'Props');
  assert.ok(matches('lineTrack','line follower'));
  for(const size of matOptions){
    const template=templateTrack(size);
    assert.ok(validTrack(template,size),size);
    assert.equal(lineTrack(size,{...template,width:20}).path,lineTrack(size).path);
  }
  const layout=emptyBench();
  layout.physics={lineTrack:true,trackDesign:route};
  const loaded=parseBench(JSON.parse(JSON.stringify(layout)));
  assert.deepEqual(loaded.physics,layout.physics);
  assert.ok(fitsMat(loaded,'120x80'));
  assert.ok(!fitsMat(loaded,'60x40'));
  assert.throws(()=>parseBench({...layout,matSize:'60x40'}));
  for(const patch of [{points:[]},{width:NaN},{width:0},{closed:'yes'},{points:[null,null]},
    {points:[...route.points,route.points[0]],closed:true},{points:[{x:1e10,z:2},route.points[1]]},
    {points:Array.from({length:maxTrackPoints+1},(_,i)=>({x:i*10,z:20}))}]){
    assert.throws(()=>parseBench({...layout,physics:{trackDesign:{...route,...patch}}}));
  }
});

test('Open track ends, custom widths, closing seam, and all bends match the optical model',()=>{
  const read=(x:number,z:number,d=route)=>surfaceReflection({x,z},'full',d);
  assert.equal(read(0,80),9);
  assert.equal(read(0,92),91);
  assert.equal(read(0,92,{...route,width:32}),9);
  assert.equal(read(-322,80),9);
  assert.equal(read(-500,80),39);
  assert.equal(read(0,-90),39);
  assert.equal(read(0,-90,{...route,closed:true}),9);
  for(const closed of [false,true]){
    const d={...route,closed};
    const course=lineTrack('full',d);
    assert.equal(course,lineTrack('full',d));
    assert.ok(course.path.length>15);
    for(const p of course.path)assert.equal(read(p.x,p.z,d),9);
  }
});

test('Custom route drives the two TCRT5000 ADC channels with the moving car',()=>{
  const l=carExample('lineCar','void setup() {} void loop() {}').circuit;
  const design={...route,points:[{x:550,z:42},{x:-550,z:42}]};
  l.physics={lineTrack:true,trackDesign:design};
  const pose=initialPose(l,'chassisTwo');
  const sample=(z:number)=>{
    const charge:Record<string,number>={};
    trackFeedback(l,'chassisTwo',{...pose,z},charge);
    return solveDC(l,0,0,undefined,undefined,undefined,{},charge).digital.analog!;
  };
  const a=sample(37),b=sample(47);
  assert.ok(a[0]>4&&a[1]<1);
  assert.ok(b[1]>4&&b[0]<1);
  l.physics.lineTrack=false;
  const stopped={};
  trackFeedback(l,'chassisTwo',pose,stopped);
  assert.deepEqual(stopped,{});
});

test('Freehand simplification keeps endpoints and turns without saving every pointer move',()=>{
  const stroke=Array.from({length:151},(_,i)=>({x:i*5,z:Math.abs(i-75)*2}));
  assert.deepEqual(simplifyStroke(stroke,8),[stroke[0],stroke[75],stroke[150]]);
});
