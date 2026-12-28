import * as T from 'three';
import type {Point} from '../bench';
import {diodeProfiles} from '../../electronics/componentValues';

// Text is printed on a curved surface just above the moulding. The same
// geometry works with long and short values, including on rotated parts.
function sleeve(radius:number,length:number,center:number,span:number) {
  return new T.CylinderGeometry(radius,radius,length,56,1,true,center-span/2,span);
}

function decal(parent:T.Object3D,geometry:T.BufferGeometry,w:number,h:number) {
  const canvas=document.createElement('canvas');
  canvas.width=w;
  canvas.height=h;
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  const material=new T.MeshStandardMaterial({map,transparent:true,roughness:.61,depthWrite:false});
  const mesh=new T.Mesh(geometry,material);
  mesh.name='Live print';
  mesh.scale.setScalar(.001);
  parent.add(mesh);
  const ctx=canvas.getContext('2d')!;
  ctx.fillStyle='#efeee8';
  ctx.textBaseline='middle';
  ctx.textAlign='center';
  return {mesh,ctx,map};
}

export function applyPrint(model:T.Object3D,part:'capacitor'|'diode'|'relay') {
  const isCap=part==='capacitor';
  const isRelay=part==='relay';
  const base=model.children.filter(o=>o.name!=='Live print');
  for(const child of [...model.children]) if(child.name==='Live print') child.removeFromParent();
  if(isRelay) {
    const {mesh,ctx}=decal(model,new T.PlaneGeometry(18.4,14.6),736,584);
    mesh.rotation.x=-Math.PI/2;
    mesh.position.set(-.00402,.01743,0);
    ctx.font='bold 66px Georgia';
    ctx.fillText('HONG WEI',368,81);
    ctx.font='bold 45px Arial';
    ctx.fillText('10A 250VAC      10A 30VDC',368,294,710);
    ctx.fillText('10A 125VAC      10A 28VDC',368,368,710);
    ctx.font='bold 72px Arial';
    ctx.fillText('JQC3F-12VDC-C',368,474,710);
    return (p:Point)=>{
      mesh.visible=p.coil===12;
      for(const node of base) if(node.name.startsWith('Mark')) node.visible=!mesh.visible;
    };
  }
  const surface=isCap?sleeve(3.238,8.7,0,Math.PI*2):sleeve(2.6,7.3,-1.24,Math.PI*2);
  const {mesh,ctx,map}=decal(model,surface,1024,480);
  mesh.position.y=isCap ? .00664 : .00278;
  if(!isCap) {
    mesh.rotation.z=-Math.PI/2;
    mesh.position.x=-.0007;
  }
  let last='';
  return (p:Point)=>{
    const text=isCap?(p.uf??1)+'µF '+(p.rating??160)+'V':p.diode??'1N5822';
    if(last===text) return;
    last=text;
    const signal=!isCap&&text==='1N4148';
    mesh.visible=!signal;
    const small=!isCap && diodeProfiles[p.diode??'1N5822'].amps===1;
    for(const node of base) {
      if(node.name.startsWith('Value')) node.visible=false;
      else if(!isCap) node.visible=signal?node.name==='DO35':node.name!=='DO35'&&node.name.startsWith('DO41')===small;
    }
    if(!isCap) {
      mesh.position.set(small?-.00038:-.0007,small ? .00162 : .00278,0);
      mesh.scale.set(small ? .00054 : .001,small ? .00055 : .001,small ? .00054 : .001);
    }
    ctx.clearRect(0,0,1024,480);
    for(const x of [0,512,1024]) {
      ctx.save();
      ctx.translate(x,240);
      ctx.rotate(-Math.PI/2);
      ctx.fillStyle='#c0bfc5';
      ctx.font='bold 76px Arial';
      ctx.fillText(text,0,0,451);
      ctx.fillStyle='#9a99a3';
      ctx.font='bold 38px Arial';
      ctx.fillText(isCap?'105°C':(small?'1 A':'3 A'),0,81);
      ctx.restore();
    }
    map.needsUpdate=true;
  };
}
