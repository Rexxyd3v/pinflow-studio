import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {transistorTypes,type TransistorKind} from '../../electronics/transistors.ts';

const pi=Math.PI;
const finish=(color:number,metalness=0,roughness=.55)=>new T.MeshStandardMaterial({color,metalness,roughness});

// All coordinates in mm. Bake static details together so a row of switches
// doesn't cost one draw call per pin, ring, shoulder and bevel.
export function assembly(){
  const batch=new Map<T.Material,T.BufferGeometry[]>();
  function add(g:T.BufferGeometry,mat:T.Material,x=0,y=0,z=0){
    const surface=g.index?g.toNonIndexed():g;
    if(g!==surface)g.dispose();
    surface.translate(x,y,z);
    if(!batch.has(mat))batch.set(mat,[]);
    batch.get(mat)!.push(surface);
  }
  function box(mat:T.Material,x:number,y:number,z:number,w:number,h:number,d:number,r=.03){
    add(new RoundedBoxGeometry(w,h,d,2,r),mat,x,y,z);
  }
  function disk(mat:T.Material,x:number,y:number,z:number,r:number,h:number){
    add(new T.CylinderGeometry(r,r,h,56),mat,x,y,z);
  }
  function tube(mat:T.Material,r:number,points:number[][]){
    const curve=new T.CatmullRomCurve3(points.map(([x,y,z])=>new T.Vector3(x,y,z)));
    add(new T.TubeGeometry(curve,points.length*6,r,12,false),mat);
  }
  function finishModel(name:string){
    const group=new T.Group();
    group.name=name;
    for(const [mat,pieces] of batch){
      const mesh=new T.Mesh(mergeGeometries(pieces),mat);
      for(const p of pieces)p.dispose();
      mesh.castShadow=!mat.transparent;
      mesh.receiveShadow=true;
      group.add(mesh);
    }
    return group;
  }
  return {add,box,disk,tube,finishModel};
}

export function molding(){
  const epoxy=finish(0x252529,.045,.63);
  const pixels=new Uint8Array(128*128);
  let seed=37;
  for(let i=0;i<pixels.length;i++){
    seed=Math.imul(1664525,seed)+1013904223|0;
    pixels[i]=seed>>>24;
  }
  const grain=new T.DataTexture(pixels,128,128,T.RedFormat);
  grain.wrapS=grain.wrapT=T.RepeatWrapping;
  grain.minFilter=T.LinearMipMapLinearFilter;grain.magFilter=T.LinearFilter;
  grain.generateMipmaps=true;grain.needsUpdate=true;
  epoxy.bumpMap=grain;epoxy.bumpScale=.022;
  return epoxy;
}

export function ink(lines:string[],color:string){
  const canvas=document.createElement('canvas');
  canvas.width=512;canvas.height=384;
  const ctx=canvas.getContext('2d')!;
  ctx.fillStyle=color;ctx.textAlign='center';ctx.textBaseline='middle';
  lines.forEach((s,i)=>{
    const size=lines.length===1?155:i===lines.length-1?78:141;
    ctx.font='bold '+size+'px "Consolas",monospace';
    ctx.fillText(s,256,(i+.5)*384/lines.length,491);
  });
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=8;
  return new T.MeshStandardMaterial({map,transparent:true,depthWrite:false,roughness:.74,polygonOffset:true,polygonOffsetFactor:-1});
}

export function transistorModel(kind:TransistorKind|'dallas'){
  const s=kind==='dallas'?{name:'DS18B20',type:'Dallas',package:'TO-92'}:transistorTypes[kind],{add,box,disk,tube,finishModel}=assembly();
  const tin=finish(0xc8cacd,.58,.29),nickel=finish(0x989b9e,.51,.36),dark=finish(0x14151a,.08,.57);
  if(s.package==='TO-92'){
    // A flat marked face on a round mould, including its parting line.
    const shape=new T.Shape();
    shape.moveTo(-1.82,-1.48);
    shape.lineTo(1.82,-1.48);
    shape.quadraticCurveTo(2.36,-.94,2.36,-.23);
    shape.absarc(0,-.23,2.36,0,pi,false);
    shape.quadraticCurveTo(-2.36,-.94,-1.82,-1.48);
    shape.closePath();
    const epoxy=molding();
    const shell=new T.ExtrudeGeometry(shape,{depth:4.74,bevelThickness:.1,bevelSize:.095,bevelSegments:4,curveSegments:26});
    add(shell.rotateX(-pi/2),epoxy,0,4.15,0);
    disk(dark,.08,8.995,-.56,.46,.016);
    disk(epoxy,.08,9.007,-.56,.39,.017);
    box(dark,0,4.29,1.579,3.62,.045,.012,.005);
    const marks=kind==='dallas'?['DALLAS','18B20','+']:s.name==='2N7000'?['2N','7000','N-CH']:['BC',s.name.slice(2),s.type];
    add(new T.PlaneGeometry(3.16,3.58),ink(marks,'#deddd4'),0,6.54,1.584);
    for(const i of [-1,0,1]){
      const start=1.27*i,x=i*2.54;
      box(tin,start,3.67,0,.57,1.04,.41);
      const leg=new T.Shape();
      for(const side of [-1,1]){
        const offset=.206*side;
        if(side<0)leg.moveTo(start+offset,3.31);
        else leg.lineTo(x+offset,-4.4);
        if(side<0){
          leg.lineTo(start+offset,2.78);
          leg.bezierCurveTo(start+offset,2.29,x+offset,1.84,x+offset,1.28);
          leg.lineTo(x+offset,-4.4);
        }else{
          leg.lineTo(x+offset,1.28);
          leg.bezierCurveTo(x+offset,1.84,start+offset,2.29,start+offset,2.78);
          leg.lineTo(start+offset,3.31);
        }
      }
      add(new T.ExtrudeGeometry(leg,{depth:.34,bevelThickness:.034,bevelSize:.034,bevelSegments:2}),tin,0,0,-.17);
    }
  }else if(s.package==='TO-18'){
    // Profile of the welded metal cap and rolled flange. The tab identifies E.
    const profile=[[0,4.08],[2.76,4.08],[2.85,4.14],[2.85,4.4],[2.8,4.46],
      [2.45,4.46],[2.37,4.57],[2.35,8.61],[2.31,8.76],[2.18,8.88],[2,8.94],[0,8.94]];
    add(new T.LatheGeometry(profile.map(([x,y])=>new T.Vector2(x,y)),72),tin);
    box(tin,-2.56,4.27,.55,.81,.37,1.14,.065);
    for(const [r,y] of [[2.81,4.25],[2.39,4.55],[2.34,8.59],[1.98,8.94]])
      add(new T.TorusGeometry(r,.03,8,64).rotateX(-pi/2),nickel,0,y,0);
    disk(nickel,0,4.06,0,2.41,.12);
    for(const i of [-1,0,1]){
      const x=i*1.27,z=i?0:1.27;
      disk(dark,x,3.98,z,.49,.11);
      tube(tin,.225,[[x,4,z],[x,3.1,z],[x*2,1.35,0],[x*2,.82,0],[x*2,-4.4,0]]);
    }
    add(new T.CylinderGeometry(2.363,2.363,1.8,48,1,true,-1.2,2.4),ink(['2N2222'],'#202124'),0,6.94,0);
    add(new T.PlaneGeometry(3.44,1.84).rotateX(-pi/2),ink(['2N2222'],'#414246'),0,8.96,0);
  }else{
    const epoxy=molding();
    const tab=new T.Shape();
    tab.moveTo(-4.98,10);tab.lineTo(4.98,10);
    tab.lineTo(4.98,19.13);tab.lineTo(4.5,19.61);
    tab.lineTo(-4.5,19.61);tab.lineTo(-4.98,19.13);tab.closePath();
    const screw=new T.Path();
    screw.absarc(0,16.83,1.91,0,2*pi,true);
    tab.holes.push(screw);
    add(new T.ExtrudeGeometry(tab,{depth:1.13,bevelThickness:.085,bevelSize:.085,bevelSegments:3,curveSegments:36}),nickel,0,0,-2.17);
    box(epoxy,0,8.67,.14,10.21,9.35,4.24,.22);
    box(epoxy,0,13.35,.21,9.86,.47,3.65,.14);
    box(dark,0,4.23,.1,9.93,.37,4.34,.08);
    for(const i of [-1,1]){
      add(new T.CylinderGeometry(.52,.52,.035,32).rotateX(pi/2),dark,i*3.95,5.34,2.26);
      add(new T.CylinderGeometry(.4,.4,.036,32).rotateX(pi/2),epoxy,i*3.95,5.34,2.27);
      box(nickel,i*4.82,10.36,-2.1,.53,2.36,.3,.08);
    }
    add(new T.PlaneGeometry(8.53,5.72),ink([s.name,kind==='irfz44n'?'N-CH':'NPN'],'#d2d0c6'),0,9.24,2.277);
    for(const i of [-1,0,1]){
      const x=i*2.54;
      box(tin,x,3.08,0,1.32,2.3,.55,.056);
      box(tin,x,1.99,0,1.06,.5,.55,.06);
      box(tin,x,-1.26,0,.76,6.28,.51,.045);
    }
  }
  return finishModel(s.name);
}

// DO-35 glass package. The band is at the positive-X end, terminal K.
export function signalDiodeModel(){
  const {add,tube,finishModel}=assembly();
  const tin=finish(0xc8cbcc,.57,.27),seal=finish(0x963610,.22,.29),copper=finish(0xe17237,.33,.31);
  const glass=finish(0xf86b24,0,.14);
  glass.transparent=true;glass.opacity=.39;glass.depthWrite=false;
  const axis=1.56;
  function sleeve(x:number,r:number,w:number,mat:T.Material){
    add(new T.CylinderGeometry(r,r,w,44).rotateZ(-pi/2),mat,x,axis,0);
  }
  for(const sign of [-1,1]){
    const x=(v:number)=>v*sign;
    tube(tin,.25,[[x(1.41),axis,0],[x(6.2),axis,0],[x(7),1.44,0],[x(7.5),.96,0],
      [x(7.62),.27,0],[x(7.62),-4.3,0]]);
    sleeve(x(1.76),.54,.31,seal);
    sleeve(x(1.35),.66,.67,copper);
    sleeve(x(.66),.58,.73,seal);
    sleeve(x(.21),.62,.23,tin);
  }
  sleeve(0,.48,.26,finish(0x41231c));
  const shape=[[.25,-1.98],[.58,-1.91],[.8,-1.74],[.885,-1.49],[.885,1.49],[.8,1.74],[.58,1.91],[.25,1.98]];
  add(new T.LatheGeometry(shape.map(([x,y])=>new T.Vector2(x,y)),52).rotateZ(-pi/2),glass,0,axis,0);
  sleeve(1.13,.90,.53,finish(0x19161a,.05,.28));
  const legend=ink(['4148'],'#281611');
  add(new T.CylinderGeometry(.902,.902,1.93,36,1,true,-1.82,2.08).rotateZ(-pi/2),legend,-.34,axis,0);
  return finishModel('DO35');
}
