import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {oledPins} from '../bench.ts';
import type {LcdFrame} from '../../electronics/lcd.ts';

const corners=[[-11.45,-11.45],[11.45,-11.45],[-11.45,11.45],[11.45,11.45]];
const material=(color:number,metalness=0,roughness=.55)=>new T.MeshStandardMaterial({color,metalness,roughness});
function plane(group:T.Group,name:string,w:number,h:number,y:number,z:number,map:T.Texture){
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=8;
  const mesh=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map,toneMapped:false,transparent:true}));
  mesh.name=name;mesh.rotation.x=-Math.PI/2;mesh.position.set(0,y,z);
  group.add(mesh);
  return mesh;
}

// The PCB origin is centred in X/Z. Y=0 is the header's seating face.
export function oledModule(kind:keyof typeof oledPins){
  const group=new T.Group(),pins=oledPins[kind];
  const silver=material(0xd9dce1,.62,.27),tin=material(0xb8bec9,.56,.35);
  const mask=material(0x074889,.13,.36),edge=material(0x203962,.2);
  const trace=material(0x07386d,.19,.44);
  const black=material(0x16171c),ceramic=material(0xa58766),copper=material(0xe78223,.32);
  const glass=new T.MeshPhysicalMaterial({color:0x0b0d16,roughness:.46,specularIntensity:.12,envMapIntensity:.16});
  const bond=material(0xd6b67f,.38);
  const batches=new Map<T.Material,T.BufferGeometry[]>();
  function add(mat:T.Material,g:T.BufferGeometry){
    if(!batches.has(mat))batches.set(mat,[]);
    batches.get(mat)!.push(g.index?g.toNonIndexed():g);
  }
  function box(m:T.Material,x:number,y:number,z:number,w:number,h:number,d:number,r=0){
    add(m,(r?new RoundedBoxGeometry(w,h,d,1,r):new T.BoxGeometry(w,h,d)).translate(x,y,z));
  }
  const pcb=new T.Shape();
  pcb.moveTo(-13,-13.5);pcb.lineTo(13,-13.5);pcb.quadraticCurveTo(13.5,-13.5,13.5,-13);
  pcb.lineTo(13.5,13);pcb.quadraticCurveTo(13.5,13.5,13,13.5);
  pcb.lineTo(-13,13.5);pcb.quadraticCurveTo(-13.5,13.5,-13.5,13);
  pcb.lineTo(-13.5,-13);pcb.quadraticCurveTo(-13.5,-13.5,-13,-13.5);
  for(const [x,z] of corners){
    const hole=new T.Path();hole.absarc(x,-z,1.27,0,2*Math.PI,false);pcb.holes.push(hole);
    for(const y of [2.48,3.76]){
      add(silver,new T.RingGeometry(1.26,1.84,44).rotateX(y>3?-Math.PI/2:Math.PI/2).translate(x,y,z));
      add(tin,new T.TorusGeometry(1.316,.059,8,40).rotateX(Math.PI/2).translate(x,y,z));
    }
    const liner=new T.CylinderGeometry(1.26,1.26,1.28,40,1,true).scale(1,-1,1).translate(x,3.12,z);
    add(tin,liner);
  }
  add(mask,new T.ExtrudeGeometry(pcb,{depth:1.2,bevelEnabled:true,bevelSize:.035,bevelThickness:.035,bevelSegments:2,curveSegments:18}).rotateX(-Math.PI/2).translate(0,2.52,0));
  const label=document.createElement('canvas');label.width=1440;label.height=192;
  const ctx=label.getContext('2d')!;
  ctx.translate(720,0);
  ctx.fillStyle='#f6f8fa';ctx.font='bold 68px Arial';ctx.textAlign='center';
  pins.forEach((name,i)=>{
    const x=(i-(pins.length-1)/2)*2.54;
    box(black,x,1.26,-11.45,2.52,2.52,2.48,.24);
    box(silver,x,-.85,-11.45,.63,10.79,.63,.05);
    add(tin,new T.CylinderGeometry(.89,.89,.075,24).translate(x,3.797,-11.45));
    const profile=[[.86,0],[.69,.08],[.49,.28],[.39,.54],[.30,.64]].map(([r,h])=>new T.Vector2(r,h));
    add(silver,new T.LatheGeometry(profile,20).translate(x,3.83,-11.45));
    box(trace,x,3.76,-12.76,.24,.008,.88);
    box(trace,x,2.48,-8.35,.21,.01,4.23);
    ctx.fillText(name,x*72,157,168);
  });
  plane(group,'Header legend',20,2.6667,3.79,-10.76,new T.CanvasTexture(label));
  for(const sign of [-1,1]){
    for(let i=0;i<3;i++){
      const x=sign*(7.04+i*.38);
      box(trace,x,3.76,11.21,.18,.009,4.26);
      add(tin,new T.RingGeometry(.113,.222,12).rotateX(-Math.PI/2).translate(x,3.78,10.1+i*.51));
    }
    box(edge,sign*13.33,3.76,0,.12,.012,19.9);
  }
  // Laminated polarizer, masked driver ledge, exposed flex and gold bonds.
  box(edge,0,4,-.22,26.55,.42,17.55,.08);
  box(black,0,4.34,-.22,26.56,.45,17.55,.07);
  box(glass,0,4.78,-1.65,26.45,.53,14.55,.12);
  // Thin, recessed border around the active area of the polarizer.
  for(const sign of [-1,1]){
    box(black,0,5.047,-1.65+sign*5.46,21.86,.006,.055);
    box(black,sign*10.9,5.047,-1.65,.055,.006,10.87);
  }
  box(black,0,4.69,7,26.45,.28,2.88,.08);
  for(const sign of [-1,1]){
    box(bond,sign*10,4.85,5.97,6.13,.04,.18);
    box(bond,sign*8.3,4.85,6.82,1.49,.04,1.7);
    box(bond,sign*7.25,4.85,7.67,1.37,.04,.34);
    box(tin,sign*13.16,5.05,-1.66,.045,.02,14.28);
  }
  box(copper,0,4.09,10.72,12.1,.15,5.48);
  box(black,0,4.88,7.46,14.7,.09,2.98);
  box(black,0,4.21,11.04,11.5,.11,4.96);
  for(let i=0;i<32;i++){
    const x=(i-15.5)*.35;
    box(edge,x,4.27,11.25,.048,.013,4.36);
    box(edge,x,4.94,7.48,.052,.018,2.9);
  }
  add(copper,new T.CylinderGeometry(.77,.77,12.1,24,1,true,0,Math.PI).rotateZ(Math.PI/2).translate(0,3.32,13.42));
  add(black,new T.CylinderGeometry(.89,.89,11.5,24,1,true,0,Math.PI).rotateZ(Math.PI/2).translate(0,3.32,13.42));
  box(copper,0,2.53,11.51,12.1,.15,3.97);
  box(black,0,2.3,9.6,12.65,.52,1.36,.08);
  for(let i=0;i<30;i++)box(tin,(i-14.5)*.39,2.32,8.64,.2,.26,.7);
  // Backside SMD charge-pump capacitors, pull-ups, address link and regulator.
  for(let i=0;i<12;i++){
    const x=(i%6-2.5)*3.27,z=i<6?-5.8:4.5;
    box(i<7?ceramic:black,x,2.13,z,1.76,.69,.91,.06);
    for(const sign of [-1,1])box(tin,x+sign*.83,2.11,z,.39,.72,.96,.04);
    box(edge,x,2.46,z+1.96,.16,.04,2.91);
  }
  box(black,0,1.94,-.48,3.13,1.05,1.68,.12);
  for(const x of [-1,0,1])box(tin,x,2.23,-1.64,.44,.42,1);
  box(tin,0,2.23,.71,.44,.42,1);
  for(const [mat,geometries] of batches){
    const mesh=new T.Mesh(mergeGeometries(geometries),mat);
    mesh.castShadow=true;group.add(mesh);
    geometries.forEach(g=>g.dispose());
  }
  return group;
}

export function oledSurface(group:T.Group){
  group.getObjectByName('OLED pixels')?.removeFromParent();
  const canvas=document.createElement('canvas');
  canvas.width=512;canvas.height=256;
  const ctx=canvas.getContext('2d')!;
  const clearPanel=()=>{
    ctx.fillStyle='#070910';
    ctx.fillRect(0,0,canvas.width,canvas.height);
  };
  clearPanel();
  const map=new T.CanvasTexture(canvas);
  const screen=plane(group,'OLED pixels',21.744,10.864,5.058,-1.65,map);
  screen.material.transparent=false;
  let previous:Uint8Array|undefined,brightness=0;
  return (power:boolean,frame?:LcdFrame)=>{
    const image=power?frame?.oled:undefined;
    const pixels=image?.pixels,level=image?.contrast??0;
    if(level===brightness&&(!previous&&!pixels||previous&&pixels&&previous.every((v,i)=>v===pixels[i])))return false;
    brightness=level;
    clearPanel();
    if(pixels){
      previous??=new Uint8Array(pixels.length);
      previous.set(pixels);
      const intensity=.14+.86*Math.sqrt((level+1)/256);
      for(let page=0;page<8;page++){
        ctx.fillStyle=page<2?'#ffdf48':'#51e6ff';
        for(let x=0;x<128;x++){
          const bits=pixels[page*128+x];
          for(let bit=0;bit<8;bit++)if(bits&(1<<bit)){
            const y=page*32+bit*4;
            ctx.globalAlpha=intensity*.16;ctx.fillRect(x*4-1,y-1,6,6);
            ctx.globalAlpha=intensity;ctx.fillRect(x*4,y,3.6,3.6);
          }
        }
      }
      ctx.globalAlpha=1;
    }else previous=undefined;
    map.needsUpdate=true;
    return true;
  };
}
