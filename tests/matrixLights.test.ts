import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import {matrixLights} from '../src/circuit/scene/matrixLights.ts';

test('UNO R4 matrix lights follow all 96 bits with one shared bloom pass per board',()=>{
  const geometry=new T.BufferGeometry();
  const centres=Array.from({length:96},(_,i)=>[34.4622+i%12*2.1,.814,-26.5305+Math.floor(i/12)*2.1]);
  geometry.setAttribute('position',new T.Float32BufferAttribute(centres.flat(),3));
  const lens=new T.Mesh(geometry,new T.MeshStandardMaterial());
  const paint=matrixLights(lens);
  const spill=lens.children[0] as T.Mesh;
  assert.equal(spill.visible,false);
  assert.equal(spill.material.depthWrite,false);
  for(let bit=0;bit<96;bit++){
    const frame=(1n<<BigInt(95-bit)).toString(16).padStart(24,'0');
    assert.ok(paint(frame));
    assert.equal(paint(frame),false);
    assert.equal(geometry.getAttribute('lit').getX(bit),1);
    assert.equal(spill.geometry.drawRange.count,6);
    assert.ok(Math.abs(spill.geometry.getAttribute('position').getX(0)-centres[bit][0])<.001);
    assert.ok(Math.abs(spill.geometry.getAttribute('position').getZ(0)-centres[bit][2])<.001);
  }
  const other=lens.clone();
  other.geometry=geometry.clone();
  const paintOther=matrixLights(other);
  paintOther('f'.repeat(24));
  assert.equal(other.children.length,1);
  assert.equal((other.children[0] as T.Mesh).geometry.drawRange.count,96*6);
  paint('');
  assert.equal(spill.visible,false);
  assert.equal(spill.geometry.drawRange.count,0);
  assert.ok(other.children[0].visible);
  assert.equal(other.geometry.getAttribute('lit').getX(95),1);
});
