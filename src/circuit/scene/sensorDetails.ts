import * as T from 'three';
import {assembly,molding} from './semiconductors.ts';
import {cutPlate,joint,laminate,paint,silk} from './sensorHardware.ts';
import {probeParts,type ProbeKind} from '../../electronics/sensors.ts';
import {leadPair,poseProbe,probeHead} from './probeCable.ts';

const pi=Math.PI;
type Pieces=ReturnType<typeof assembly>;

// Side ribs, moulded dial, recessed Phillips adjuster and exposed end rivet.
export function trimPot(p:Pieces,x:number,z:number,code:string){
  const {add,box,disk}=p;
  const blue=paint(0x214fa3,.05,.32),scale=paint(0x0b337a,.09,.4),slot=paint(0x262b35);
  const metal=paint(0xb4b6b2,.56,.27);
  box(blue,x,4.61,z,6.23,4.18,6.71,.14);
  for(const a of [-1,1]){
    for(let j=-2;j<=2;j++)box(blue,x+3.14*a,4.65,z+j*1.32,.45,4.11,1.02,.064);
    box(metal,x+2.54*a,2.66,z+2.54,.62,.48,1.42);
  }
  add(cutPlate(6.71,6.71,[[0,0,1.51],[2.45,2.56,.29]],1.16).rotateX(-pi/2),blue,x,6.57,z);
  disk(slot,x,6.73,z,1.505,.19);
  disk(slot,x+2.45,7.04,z+2.56,.285,.36);
  disk(metal,x+2.45,7.45,z+2.56,.184,.26);
  // Each quadrant has a separate top and two side walls down to the slot floor.
  const a=.274,r=1.42,corner=Math.sqrt(r*r-a*a);
  const section=new T.Shape();
  section.moveTo(a,a);section.lineTo(corner,a);
  section.absarc(0,0,r,Math.asin(a/r),Math.acos(a/r),false);section.closePath();
  const adjuster=assembly();
  for(let j=0;j<4;j++){
    adjuster.add(new T.ExtrudeGeometry(section,{depth:.64,bevelSize:.036,bevelThickness:.03,bevelSegments:2,curveSegments:9})
      .rotateX(-pi/2).rotateY(pi*j/2+.19),metal,0,0,0);
  }
  add(new T.RingGeometry(1.81,1.91,48,1,.1,pi*1.47).rotateX(-pi/2),scale,x,7.744,z);
  for(let i=0;i<13;i++){
    const angle=i*pi*.121+.13;
    add(new T.BoxGeometry(i%3?.137:.19,.049,i%3?.35:.64).rotateY(angle+pi/2),
      scale,x+Math.cos(angle)*2.06,7.734,z-Math.sin(angle)*2.06);
  }
  add(new T.PlaneGeometry(2.49,.91).rotateX(-pi/2).rotateY(-pi/2),silk(code,'#0c3981'),x+2.69,7.756,z+.23);
  const rotor=adjuster.finishModel('Trip adjuster');
  rotor.position.set(x,6.79,z);
  return rotor;
}

export function thumbstick(stick:Pieces){
  const cap=molding(),skirt=molding();
  cap.color.setHex(0x343539);cap.roughness=.49;cap.bumpScale=.28;
  skirt.color.setHex(0x1c1d22);skirt.roughness=.36;skirt.bumpScale=.09;
  const shell=(path:number[][],finish:T.MeshStandardMaterial)=>{
    const g=new T.LatheGeometry(path.map(([x,y])=>new T.Vector2(x,y)),80);
    const {position,uv}=g.attributes;
    // Project the domed cap in millimetres so the grain stays the same size
    // without the radial pinch at the pole of ordinary cylindrical UVs.
    for(let i=0;i<position.count;i++){
      const a=position.getX(i),b=position.getZ(i),h=position.getY(i);
      const scale=finish===cap?13:11;
      uv.setXY(i,(a+.34*h)/scale,(b+.27*h)/scale);
    }
    stick.add(g,finish);
  };
  shell([[0,2.23],[8.1,2.23],[11.64,2.36],[11.97,2.55],[12.05,2.91],[12,3.52],
    [11.72,4.55],[11.13,5.84],[10.32,7.06],[9.1,8.24],[7.85,9.08],[6.25,9.9],
    [4.45,10.46],[3.25,10.68],[2.87,11.17],[2.87,16.52],[0,16.52]],skirt);
  shell([[0,15.6],[3.1,15.6],[5.44,15.86],[7.31,16.39],[8.6,17.12],[9.21,17.88],
    [9.35,18.32],[9.29,18.81],[9.01,19.19],[8.33,19.68],[7.28,20.06],
    [5.74,20.41],[3.5,20.72],[1.5,20.9],[0,20.94]],cap);
  stick.add(new T.TorusGeometry(9.3,.092,8,80).rotateX(pi/2),skirt,0,18.21);
}

function fork(p:Pieces,x:number,z:number){
  const {add,box,disk}=p;
  const pcb=paint(0x242733,.04,.38),fr4=paint(0x909564,.03,.45),silver=paint(0xe9e5ca,.47,.3);
  add(cutPlate(21,14,[[-7.87,-4.35,1.49],[7.87,-4.35,1.49]],1.46).rotateX(-pi/2),pcb,x,1.04,z+7);
  for(const sign of [-1,1]){
    add(new T.RingGeometry(1.49,1.8,32).rotateX(-pi/2),silver,x+7.87*sign,2.52,z+2.65);
    const dx=x+sign*7.18;
    const leg=new T.Shape();
    leg.moveTo(-3.32,0);leg.lineTo(-3.32,-39.8);leg.lineTo(-1.3,-46.73);
    leg.lineTo(0,-50);leg.lineTo(1.3,-46.73);leg.lineTo(3.32,-39.8);
    leg.lineTo(3.32,0);leg.closePath();
    add(new T.ExtrudeGeometry(leg,{depth:1.46,bevelEnabled:false}).rotateX(-pi/2),fr4,dx,1.04,z+14);
    for(const y of [1.016,2.53]){
      box(silver,dx,y,z+34.35,1.49,.052,44.75,.025);
      for(let j=0;j<7;j++){
        const dz=z+15.62+6.29*j;
        box(silver,dx,y,dz,4.85,.057,1.42,.025);
        for(const a of [-1,1]){
          disk(silver,dx+a*2.15,y,dz,.78,.062);
          disk(pcb,dx+a*2.15,y,dz,.35,.079);
        }
      }
      for(let j=0;j<3;j++)disk(pcb,dx,y,z+55.21+j*1.17,.28,.078);
    }
  }
  add(new T.PlaneGeometry(11.63,1.86).rotateX(-pi/2),silk('FC-28'),x,2.53,z+7.03);
  add(new T.PlaneGeometry(12,1.56).rotateX(-pi/2),silk('SOIL SENSOR'),x,2.53,z+10.31);
}

function rain(p:Pieces,x:number,z:number){
  const holes=[[-24,-17,1.39],[24,-17,1.39],[-24,17,1.39],[24,17,1.39]];
  const plate=laminate(p,54,40,holes,0x171a22,x,2.5,z+20);
  const tin=paint(0xf2edd7,.48,.29);
  for(const [u,v] of holes)p.add(new T.RingGeometry(1.38,2.28,32).rotateX(-pi/2),tin,x+u,2.54,z+20+v);
  for(const sign of [-1,1]){
    p.add(new T.BoxGeometry(1.09,.069,31.43),tin,x+sign*22.5,2.56,z+20.8);
    plate.face.line([[x+sign*22.5,z+5.4],[x+sign*20.17,z+3.07],[x+sign*1.27,z+3.07]],.75,'#e2dac6');
    plate.rear.route([[x+sign*1.27,z+1.8],[x+sign*19.96,z+1.8],[x+sign*22,z+4.05]],.54);
  }
  // Interleaved combs stop short of the opposite bus.
  for(let i=0;i<24;i++){
    p.add(new T.BoxGeometry(43.26,.069,.91),tin,x+(i%2?1:-1),2.56,z+5.68+1.316*i);
  }
  plate.face.print('FC-37',x+11,z+1.45,7.23,1.14);
  plate.rear.print('FC-37',x,z+20,14,3.25);
}

// Each plug is a separate female housing with a spring contact and strain relief.
export function probeKit(kind:ProbeKind){
  const head=assembly(),controller=assembly();
  const plastic=molding(),metal=paint(0xbcbfc4,.57,.27),grip=paint(0x101319);
  const {x,z,bx,bz}=probeParts(kind,{});
  if(kind==='soilProbe')fork(head,x,z);else rain(head,x,z);
  const plug=(p:Pieces,x:number,z:number)=>{
    const {box}=p;
    box(plastic,x,3.79,z+.96,2.51,2.53,2.65,.15);
    box(metal,x,2.12,z+1.9,.64,3.41,.61);
    joint(p,metal,x,1.026,z+1.9,true);
    box(metal,x,3.79,z-.49,.61,.62,1.84);
    box(grip,x,3.79,z-6.49,2.48,2.46,11.5,.11);
    box(plastic,x,3.79,z-2.99,2.49,2.51,4.44,.084);
    box(metal,x,5.045,z-4.91,.9,.035,1.43);
    box(grip,x,5.077,z-5.14,.58,.04,.63);
    for(let i=0;i<3;i++)box(plastic,x,5.016,z-9.23-i*.85,1.69,.04,.21);
  };
  const kit=new T.Group(),pair=new T.Group();
  pair.name=leadPair;
  for(const sign of [-1,1]){
    plug(head,x+sign*1.27,z);plug(controller,bx-sign*1.27,bz);
    const mesh=new T.Mesh(new T.BufferGeometry(),paint(sign<0?0xe73d18:0xffc424,.02,.29));
    mesh.castShadow=mesh.receiveShadow=true;
    pair.add(mesh);
  }
  kit.add(head.finishModel(probeHead),controller.finishModel('Comparator plugs'),pair);
  poseProbe(kit,kind,{});
  return kit;
}
