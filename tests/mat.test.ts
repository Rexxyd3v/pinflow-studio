import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyBench,place,parseBench,rotatePart,nudgePart,boundsOf,fitsMat} from '../src/circuit/bench.ts';
import {matOptions,matSizes,matPoint,insideMat} from '../src/circuit/mat.ts';
import {dragDelta,transformSelection} from '../src/circuit/selection.ts';
import {carExample} from '../src/robotics/car.ts';
import {initialPose,moveRobot} from '../src/robotics/robotMotion.ts';

test('Old projects and Full have no placement boundary, invalid sizes are rejected',()=>{
  const l=place(emptyBench(),'uno',{x:900,z:-700})!;
  assert.equal(parseBench(l).matSize,undefined);
  assert.ok(fitsMat(l,'full'));
  assert.equal(fitsMat(l,'120x80'),false);
  assert.throws(()=>parseBench({...l,matSize:'bad'}));
  assert.equal(parseBench({...l,matSize:'full'}).matSize,'full');
});

for(const size of matOptions){
  const mat=matSizes[size];
  if(!mat)continue;
  test(size+' allows all corners, constrains the footprint and persists',()=>{
    const layout={...emptyBench(),matSize:size};
    for(const x of [-1,1])for(const z of [-1,1]){
      const corner=matPoint(size,{x:x*1000,z:z*1000},41,28);
      assert.equal(corner.x,x*(mat.width/2-41));
      assert.equal(corner.z,z*(mat.depth/2-28));
      const placed=place(layout,'uno',corner)!;
      assert.equal(parseBench(JSON.parse(JSON.stringify(placed))).matSize,size);
      assert.ok(fitsMat(placed,size));
      assert.equal(rotatePart(placed,'uno'),undefined);
      assert.equal(nudgePart(placed,'uno',x>0?'ArrowRight':'ArrowLeft'),undefined);
      assert.equal(place(layout,'uno',{...corner,x:corner.x+x}),undefined);
    }
    const l=place(place(layout,'uno',{x:-80,z:0})!,'breadboard',{x:60,z:0})!;
    const ids=['uno','breadboard'];
    const delta=dragDelta(l,ids,3000,-3000);
    const moved=transformSelection(l,ids,delta.dx,delta.dz)!;
    assert.equal(moved.parts.breadboard.x-moved.parts.uno.x,140);
    assert.ok(fitsMat(moved,size));
    assert.equal(transformSelection(moved,ids,1,0),undefined);
    assert.equal(fitsMat({...moved,wires:[{a:'A',b:'B',color:'#123456',bends:[{x:910,z:0}]}]},size),false);
  });
  test(size+' keeps both cars within the printed edge and allows reversing',()=>{
    for(const car of ['carTwo','carFour'] as const){
      const l=carExample(car).circuit;
      l.matSize=size;
      const deck=car==='carTwo'?'chassisTwo':'chassisFour';
      const [w,d]=boundsOf(deck);
      for(const angle of [0,Math.PI/2,Math.PI/4]){
        const start={...initialPose(l,deck),angle};
        const m=moveRobot(l,deck,start,500,0,3);
        assert.ok(m.collision&&m.edge);
        const c=Math.cos(angle),s=Math.sin(angle);
        assert.ok(insideMat(size,m.pose,w*c+d*s,d*c+w*s));
        assert.ok(Math.abs(m.pose.x)+w*c+d*s>mat.width/2-2||Math.abs(m.pose.z)+d*c+w*s>mat.depth/2-2);
        assert.equal(moveRobot(l,deck,m.pose,-100,0,.1).collision,false);
      }
    }
  });
}
