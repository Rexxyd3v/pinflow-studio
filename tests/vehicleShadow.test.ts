import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DirectionalLight,Vector3} from 'three';
import {onlyVehicle,syncShadow} from '../src/circuit/scene/vehicleShadow.ts';
import {carExample} from '../src/robotics/car.ts';

for(const name of ['carTwo','carFour','cameraCar'] as const){
  test(name+' shadow stays under the moving chassis between depth passes',()=>{
    const layout=carExample(name,'void setup(){} void loop(){}').circuit;
    const deck=name==='carFour'?'chassisFour':'chassisTwo';
    assert.ok(onlyVehicle(layout,deck));
    const light=new DirectionalLight();
    const camera=light.shadow.camera;
    Object.assign(camera,{left:-290,right:290,top:240,bottom:-240,near:1,far:420});
    camera.updateProjectionMatrix();
    const view={x:0,z:0};
    let pose={x:7,z:9,angle:.4};
    const projected=()=>new Vector3(pose.x+32,0,pose.z-60).applyMatrix4(light.shadow.matrix);
    assert.ok(syncShadow(light,view,undefined,pose,true));
    const start=projected();
    for(const distance of [-3,-15,-48,-113,0,15,69]){
      const last=pose;
      pose={...last,x:last.x+distance,z:last.z+distance/2};
      assert.equal(syncShadow(light,view,last,pose,true),false);
      assert.ok(projected().distanceTo(start)<1e-10);
    }
    assert.ok(syncShadow(light,view,pose,{...pose,angle:.5},true));
  });
}

test('moving near a fixed object refreshes the map without dragging the object shadow',()=>{
  const layout=carExample('carTwo').circuit;
  layout.parts.parcel={x:-220,z:0};
  assert.equal(onlyVehicle(layout,'chassisTwo'),false);
  const light=new DirectionalLight(),prev={x:0,z:0,angle:0};
  const next={...prev,x:-10};
  assert.ok(syncShadow(light,next,prev,next,false));
  assert.equal(light.target.position.x,0);
  assert.equal(syncShadow(light,next,next,next,false),false);
  assert.ok(syncShadow(light,{x:70,z:0},next,next,false));
  assert.equal(light.target.position.x,70);
});
