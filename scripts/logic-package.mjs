// Rebuild via node scripts/render-logic.mjs. All dimensions in mm before export.
import * as T from 'three';
import {mergeGeometries,mergeVertices,toCreasedNormals} from 'three/addons/utils/BufferGeometryUtils.js';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';

function grain(){
  const c=document.createElement('canvas');
  c.width=c.height=128;
  const ctx=c.getContext('2d'),data=ctx.createImageData(128,128);
  let seed=84262;
  for(let i=0;i<data.data.length;i+=4){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const value=35+(seed>>>24)*.065+(seed%227===0?26:0);
    data.data.set([value,value+1,value+4,255],i);
  }
  ctx.putImageData(data,0,0);
  const t=new T.CanvasTexture(c);
  t.colorSpace=T.SRGBColorSpace;
  t.wrapS=t.wrapT=T.RepeatWrapping;
  return t;
}
function shell(low,high,notched){
  const path=new T.Shape(),w=9.53,d=3.05;
  path.moveTo(-w,-d);
  path.lineTo(w,-d);path.lineTo(w,d);path.lineTo(-w,d);
  if(notched){
    path.lineTo(-w,1.17);
    path.lineTo(-8.82,1.17);
    path.absarc(-8.82,0,1.17,Math.PI/2,-Math.PI/2,true);
    path.lineTo(-w,-1.17);
    const pit=new T.Path();
    pit.absarc(7.68,0,.88,0,Math.PI*2,true);
    path.holes.push(pit);
  }
  path.closePath();
  const b=.12;
  const geo=new T.ExtrudeGeometry(path,{depth:high-low-2*b,bevelEnabled:true,
    bevelSize:b,bevelThickness:b,bevelSegments:4,curveSegments:18}).rotateX(-Math.PI/2).translate(0,low+b,0);
  const {position:p,uv}=geo.attributes;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    // Two opposing draft angles meet along the parting line.
    const taper=Math.abs(y-1.94)/1.71;
    p.setXYZ(i,x*(1-.023*taper),y,z*(1-.069*taper));
    uv.setXY(i,(x+y*.6)/3.8,(z+y*.8)/3.8);
  }
  const result=mergeVertices(toCreasedNormals(geo,Math.PI/5));
  // Keep the flat face flat even across long triangles beside the mould marks.
  const {position,normal}=result.attributes;
  for(let i=0;i<position.count;i++){
    if(Math.abs(position.getY(i)-high)<.001)normal.setXYZ(i,0,1,0);
    if(Math.abs(position.getY(i)-low)<.001)normal.setXYZ(i,0,-1,0);
  }
  return result;
}

function leadFrame(count){
  // Stamped strip, curved shoulder, tapered toe and sheared tip.
  const section=[[2.91,1.925,.65],[3.43,1.925,.65]];
  for(let j=1;j<=9;j++){
    const a=j*Math.PI/18;
    section.push([3.43+.38*Math.sin(a),1.545+.38*Math.cos(a),.65]);
  }
  section.push([3.81,.36,.65],[3.81,.21,.62],[3.81,.11,.3],[3.81,.04,.235],[3.81,-3.11,.235],[3.81,-3.3,.16]);
  const verts=[],idx=[];
  section.forEach(([z,y,w],i)=>{
    const a=Math.max(0,Math.min(9,i-1))*Math.PI/18;
    const j=i*4;
    for(const [x,h] of [[-w,.125],[w,.125],[w,-.125],[-w,-.125]]){
      verts.push(x,y+h*Math.cos(a),z+h*Math.sin(a));
    }
    if(i)for(let k=0;k<4;k++){
      const l=(k+1)%4;
      idx.push(j-4+k,j+k,j+l,j-4+k,j+l,j-4+l);
    }
  });
  const end=verts.length/3-4;
  idx.push(0,1,2,0,2,3,end,end+2,end+1,end,end+3,end+2);
  const strip=new T.BufferGeometry();
  strip.setAttribute('position',new T.Float32BufferAttribute(verts,3));
  strip.setIndex(idx);
  const single=mergeVertices(toCreasedNormals(strip,Math.PI/5));
  const array=[];
  const endPin=(count/2-1)/2;
  for(let i=-endPin;i<=endPin;i++)for(const side of [0,Math.PI]){
    array.push(single.clone().rotateY(side).translate(i*2.54,0,0));
  }
  const geo=mergeGeometries(array);
  const p=geo.attributes.position;
  const formed=p.clone();
  for(let i=0;i<p.count;i++){
    const spread=Math.max(0,Math.min(1,(1.925-p.getY(i))/1.565));
    formed.setZ(i,p.getZ(i)+Math.sign(p.getZ(i))*1.27*spread);
  }
  formed.name='Breadboard';
  geo.morphAttributes.position=[formed];
  const wide=geo.clone();
  wide.setAttribute('position',formed);
  wide.computeVertexNormals();
  geo.morphAttributes.normal=[wide.attributes.normal];
  return geo;
}

export async function exportPackage(count){
  const model=new T.Group();
  model.name='PDIP'+count;
  const plastic=new T.MeshStandardMaterial({map:grain(),roughness:.61,metalness:.1});
  plastic.name='Moulded epoxy';
  const body=new T.Mesh(mergeGeometries([shell(.45,1.936,false),shell(1.924,3.65,true)]),plastic);
  body.name='EpoxyCase';
  const tin=new T.MeshStandardMaterial({color:0xf1f1f1,metalness:.72,roughness:.21});
  tin.name='Matte tin';
  const legs=new T.Mesh(leadFrame(count),tin);
  legs.name='TinLeads';
  const dark=new T.MeshStandardMaterial({color:0x141416,roughness:.87});
  dark.name='Recesses';
  const inset=new T.Mesh(mergeGeometries([
    new T.BoxGeometry(19.13,.10,6.2).translate(0,1.94,0),
    new T.CylinderGeometry(1,1,.88,44).translate(7.60,2.4,0),
    new T.CylinderGeometry(1.16,1.16,1.19,22,1,false,0,Math.PI).translate(-8.71,2.52,0),
    new T.BoxGeometry(.785,1.19,2.31).translate(-9.1,2.52,0),
  ]),dark);
  inset.name='IndexAndMouldMark';
  model.add(body,inset,legs);
  model.scale.setScalar(.001);
  return new GLTFExporter().parseAsync(model,{binary:true});
}
