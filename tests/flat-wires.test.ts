import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { getSockets,initial,place,rotatePart,setWireHeight,type Layout } from '../src/bench.ts';
import { flatRouter } from '../src/flatWires.ts';
import { solveDC } from '../src/dc.ts';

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
