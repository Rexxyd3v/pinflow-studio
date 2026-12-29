import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import { Vector3 } from 'three';
import { getSockets,initial,place,rotatePart,setWireHeight,kindOf,localPoint,type Layout } from '../src/circuit/bench.ts';
import { flatRouter,jumperPath,jumperCurve } from '../src/circuit/flatWires.ts';
import {wireClearance} from '../src/circuit/scene/wireClearance.ts';
import {carExample} from '../src/robotics/car.ts';
import { solveDC } from '../src/electronics/dc.ts';

test('Car leads clear rotating tyres, including flat routes alongside the Uno',()=>{
  for(const name of ['carTwo','carFour','lineCar','cameraCar'] as const){
    const layout=carExample(name,'void setup(){} void loop(){}').circuit;
    const wheels=Object.entries(layout.parts).filter(([id,p])=>!p.hidden&&kindOf(id)==='wheel');
    assert.equal(wheels.length,name==='carFour'?4:2);
    for(const flat of [true,false]){
      const l={...layout,flat},route=flatRouter(l);
      const previous:{points:Vector3[];radius:number}[]=[];
      for(const wire of l.wires){
        const {points,motorLead}=jumperPath(l,wire,route);
        const curve=jumperCurve(points);
        const tube={points:curve.getSpacedPoints(Math.max(48,Math.ceil(curve.getLength()/.58))),radius:motorLead?.78:.735};
        for(const [,wheel] of wheels)for(const p of tube.points){
          const {x,z}=localPoint(wheel,p);
          const gap=Math.max(Math.abs(z)-12.15,Math.hypot(x,p.y-32.5)-32.5);
          assert.ok(gap>tube.radius,name+' '+wire.a+' intersects tyre');
        }
        assert.equal(wireClearance(tube,previous).overlaps,0,`${name} flat=${flat} ${wire.a} → ${wire.b}`);
        previous.push(tube);
      }
    }
  }
});

test('a sparse raised lead has clearance along the span between its endpoints',()=>{
  const route=flatRouter({parts:{},wires:[]});
  route.reserve([new Vector3(-24,4,0),new Vector3(24,12,0)]);
  const {points,knots}=route({a:'',b:'',color:'blue',bends:[{x:0,z:0}]},
    new Vector3(0,2,-30),new Vector3(0,2,30));
  assert.ok(points[knots[0]].y>=9.75);
});

test('mounted GL5528 has long leads, embedded tips and clearance for a wire crossing its head',()=>{
  const bytes=readFileSync(new URL('../PinFlow-3D/ldr-gl5528.glb',import.meta.url));
  const glb=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
  const bounds=glb.meshes.map((m:{primitives:{attributes:{POSITION:number}}[]})=>
    glb.accessors[m.primitives[0].attributes.POSITION]);
  const bodyHeight=bounds.map((b:{min:number[]})=>b.min[1]).filter((y:number)=>y>0);
  assert.equal(Math.min(...bodyHeight),14);
  assert.ok(bounds.some((b:{min:number[]})=>Math.abs(b.min[1]+4.59)<.001));
  const top=8.12+Math.max(...bounds.map((b:{max:number[]})=>b.max[1]));
  const layout=place({parts:{breadboard:{x:0,z:0}},wires:[]},'ldr',{x:1.27,z:-10.16})!;
  assert.deepEqual(layout.parts.ldr.holes,['BB C9','BB C10']);
  const route=flatRouter(layout);
  const {points,knots}=route({a:'',b:'',color:'blue',bends:[{x:1.27,z:-10.16}]},
    new Vector3(-25,4,-10.16),new Vector3(25,4,-10.16));
  assert.ok(points[knots[0]].y-.735>top);
});

test('wire height changes survive moving parts and leave bends and connectivity intact',()=>{
  const before=structuredClone(initial);
  before.wires[0].bends=[{x:0,z:-30}];
  const low=setWireHeight(before,true);
  const mixed=setWireHeight(low,false,0);
  assert.equal(mixed.wires[0].flat,false);
  assert.equal(mixed.wires[1].flat??mixed.flat,true);
  assert.equal(before.flat,undefined);
  assert.deepEqual(solveDC(before,8192),solveDC(mixed,8192));
  assert.deepEqual(setWireHeight(mixed,true),low);
  const moved=place(mixed,'uno',{x:-66,z:0})!;
  assert.equal(moved.flat,true);
  assert.deepEqual(rotatePart(moved,'uno')!.wires,mixed.wires);
});

test('parallel jumpers follow the breadboard edges and rest on the work surface',()=>{
  const layout:Layout={flat:true,parts:{breadboard:{x:-49,z:0},breadboard2:{x:49,z:0}},
    wires:['A','B','C','D'].map(row=>({a:'BB '+row+'17',b:'BB2 '+row+'1',color:'red'}))};
  getSockets(layout);
  const route=flatRouter(layout);
  for(const [i,w] of layout.wires.entries()){
    const z=(i-6)*2.54;
    const a=new Vector3(-28.68,21.4,z),b=new Vector3(28.68,21.4,z);
    const {points}=route(w,a,b);
    assert.deepEqual(points[0],a);
    assert.deepEqual(points.at(-1),b);
    assert.ok(points[1].y>a.y && points.at(-2)!.y>b.y);
    assert.ok(points.every(p=>p.z===z && p.y>=.8 && p.y<=26));
    assert.ok(points.some(p=>Math.abs(p.x)<1 && p.y<1));
    assert.ok(points.filter(p=>Math.abs(p.x)>25).every(p=>p.y>8.8));
  }
});

test('flat wire detours around LEDs, honours manual waypoints and bridges crossings',()=>{
  const route=flatRouter({parts:{led:{x:0,z:0}},wires:[]});
  const wire={a:'',b:'',color:'blue'};
  const a=new Vector3(-25,4,0),b=new Vector3(25,4,0);
  const {points}=route(wire,a,b);
  assert.ok(points.every(p=>Math.hypot(p.x,p.z)>4));
  const manual=route({...wire,bends:[{x:0,z:14}]},a,b);
  assert.equal(manual.knots.length,1);
  assert.ok(manual.points[manual.knots[0]].z>13);
  const cross=flatRouter({parts:{},wires:[]});
  cross(wire,a,b);
  const bridge=cross({...wire,bends:[{x:0,z:0}]},new Vector3(0,4,-23),new Vector3(0,4,23));
  assert.ok(bridge.points[bridge.knots[0]].y>2.5);
});

test('restored flat lanes give a dragged jumper the same crossing clearance as a full reroute',()=>{
  const layout={parts:{},wires:[]};
  const route=flatRouter(layout);
  const wire={a:'',b:'',color:'blue'};
  const prefix=route(wire,new Vector3(-36,12,0),new Vector3(36,12,0));
  const a=new Vector3(0,12,-36),b=new Vector3(0,12,36);
  const expected=route(wire,a,b);
  const preview=flatRouter(layout);
  assert.notDeepEqual(flatRouter(layout)(wire,a,b),expected);
  preview.reserve(prefix.points);
  assert.deepEqual(preview(wire,a,b),expected);
});
