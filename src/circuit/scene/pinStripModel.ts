import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {stripX,type StripKind} from '../pinStrip.ts';

// Chamfered square sections, swept up the outer walls and back down into
// the contact well. Keep each facet flat, including the lead-in bevels.
type Section=[y:number,half:number,cut:number];
function shell(...sections:Section[]){
  const points:number[]=[];
  const rings=sections.map(([y,w,c])=>{
    const a=w-c;
    return [[w,y,a],[a,y,w],[-a,y,w],[-w,y,a],[-w,y,-a],[-a,y,-w],[a,y,-w],[w,y,-a]];
  });
  for(let n=1;n<rings.length;n++){
    const a=rings[n-1],b=rings[n];
    for(let i=0;i<8;i++){
      const j=(i+1)%8;
      if(sections[n-1][1])points.push(...a[i],...b[i],...a[j]);
      if(sections[n][1])points.push(...a[j],...b[i],...b[j]);
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(points,3));
  geometry.computeVertexNormals();
  return geometry;
}

export function stripModel(kind:StripKind){
  const male=kind==='maleHeader';
  const group=new T.Group();
  const resin=new T.MeshStandardMaterial({color:0x202127,roughness:.55});
  const metal=new T.MeshStandardMaterial({color:0xe1e3e5,metalness:.73,roughness:.26});
  const spring=new T.MeshStandardMaterial({color:0xc79e56,metalness:.69,roughness:.35});
  function row(name:string,material:T.Material,...shapes:T.BufferGeometry[]){
    const mesh=new T.InstancedMesh(mergeGeometries(shapes),material,40);
    mesh.name=name;
    group.add(mesh);
  }
  const tail:Section[]=[[-3,0,0],[-3,.18,.025],[-2.64,.32,.025],[.25,.32,.025]];
  if(male){
    row('Breakaway collar',resin,shell([0,.31,.02],[0,1.18,.38],[.09,1.27,.39],
      [2.45,1.27,.39],[2.54,1.18,.38],[2.54,.4,.04],[2.47,.31,.02]));
    row('Tinned square post',metal,shell(...tail,[8.12,.32,.025],[8.54,.17,.025],[8.54,0,0]));
  }else{
    row('Socket housing',resin,shell([0,.31,.02],[0,1.21,.06],[.06,1.27,.08],
      [8.42,1.27,.08],[8.5,1.19,.07],[8.5,.92,.05],[8.14,.57,.04],[1,.57,.04],[1,0,0]));
    row('Solder tail',metal,shell(...tail,[.25,0,0]));
    const clips=[-1,1].flatMap(side=>[
      new T.BoxGeometry(.095,4.7,.78).translate(.37*side,4.65,0),
      new T.BoxGeometry(.095,.6,.78).rotateZ(-side*.31).translate(.46*side,7.26,0)
    ].map(g=>{const shape=g.toNonIndexed();shape.deleteAttribute('uv');return shape;}));
    row('Recessed spring contacts',spring,...clips);
  }
  sizeStrip(group,40);
  return group;
}

export function sizeStrip(group:T.Group,count:number){
  if(group.userData.pins===count)return;
  group.userData.pins=count;
  const matrix=new T.Matrix4();
  for(const mesh of group.children){
    if(!(mesh instanceof T.InstancedMesh))continue;
    mesh.count=count;
    for(let i=0;i<count;i++)mesh.setMatrixAt(i,matrix.makeTranslation(stripX(i,count),0,0));
    mesh.instanceMatrix.needsUpdate=true;
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
  }
}
