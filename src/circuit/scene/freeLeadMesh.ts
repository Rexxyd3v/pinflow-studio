import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import type {Point} from '../bench.ts';
import {leadShape,leadTypes,type LeadPart} from '../freeLeads.ts';

const fitted=new WeakMap<T.Group,{key:string,mesh:T.Mesh}>();

export function fitFreeLeads(group:T.Group,kind:LeadPart,p:Point,wired:boolean){
  const model=group.children[0];
  const previous=fitted.get(group);
  // A duplicated part has its own editable geometry.
  if(!previous)group.getObjectByName('Free leads')?.removeFromParent();
  if(p.holes){
    model.position.y=leadTypes[kind].seated;
    if(previous)previous.mesh.visible=false;
    return;
  }
  const key=[p.leadBends?.join(','),p.resistorWatts,p.diode].join('/');
  if(previous?.key===key&&previous.mesh.visible&&previous.mesh.userData.wired===wired)return;
  const {height,pins,radius,shoulder,bendRadius}=leadShape(kind,p,wired);
  model.position.y=height;
  if(previous?.key===key){
    previous.mesh.visible=true;
    previous.mesh.userData.wired=wired;
    previous.mesh.position.y=height;
    return;
  }
  const pieces:T.BufferGeometry[]=[];
  for(const {x,z,depth,dx,dz,angle,tip} of pins){
    const curve=new T.CurvePath<T.Vector3>();
    const start=new T.Vector3(x,-depth+.12,z);
    let last=new T.Vector3(x,-shoulder,z);
    curve.add(new T.LineCurve3(start,last));
    for(let i=1;angle>0&&i<=10;i++){
      const a=angle*i/10,reach=bendRadius*(1-Math.cos(a));
      const next=new T.Vector3(x+dx*reach,-shoulder-bendRadius*Math.sin(a),z+dz*reach);
      curve.add(new T.LineCurve3(last,next));
      last=next;
    }
    const end=new T.Vector3(tip.x,tip.y,tip.z);
    curve.add(new T.LineCurve3(last,end));
    pieces.push(new T.TubeGeometry(curve,angle?44:2,radius,12,false));
    pieces.push(new T.CircleGeometry(radius,12)
      .applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,0,1),end.clone().sub(last).normalize()))
      .translate(end.x,end.y,end.z));
  }
  const geometry=mergeGeometries(pieces);
  for(const piece of pieces)piece.dispose();
  const mesh=previous?.mesh??new T.Mesh(geometry,new T.MeshStandardMaterial({
    color:0xc7cbd0,metalness:.62,roughness:.29
  }));
  if(previous)mesh.geometry.dispose();
  else group.add(mesh);
  mesh.name='Free leads';
  mesh.visible=true;
  mesh.castShadow=true;
  mesh.geometry=geometry;
  mesh.position.y=height;
  mesh.userData.wired=wired;
  fitted.set(group,{key,mesh});
}
