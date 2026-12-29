import * as T from 'three';
import {tcrtSpec,sideHeader,sensors} from '../../electronics/sensors.ts';
import {deckTop} from '../bench.ts';
import {assembly,molding} from './semiconductors.ts';
import {trimPot} from './sensorDetails.ts';
import {cutPlate,joint,laminate,paint,silk} from './sensorHardware.ts';

const pi=Math.PI;
const {width,pcb,reach,top,eyeZ,holeZ}=tcrtSpec;

// Separate optical and component faces. Use the trimmer's board datum (2.5 mm)
// throughout, then lift the completed assembly for the underside lens package.
export function tcrt5000Model(){
  const p=assembly(),{add,box,disk}=p;
  const header=sideHeader('tcrt')!,rowZ=header.z-reach-1.53;
  const pins=sensors.tcrt.pins.map((name,i)=>({name,x:(i-1.5)*2.54}));
  const eyes=[-2.55,2.55];
  const holes=[[0,holeZ,1.54],...pins.map(({x})=>[x,rowZ,.48]),
    ...eyes.flatMap(x=>[-1.27,1.27].map(dz=>[x,eyeZ+dz,.4]))];
  const {face,rear}=laminate(p,width,pcb,holes.map(([x,z,r])=>[x,z+reach/2,r]),0x053d77,0,2.5,-reach/2);
  const tin=paint(0xcbd0d3,.68,.28),solder=paint(0xc4c7ca,.61,.34);
  const black=molding(),edge=paint(0x374152,.19,.35),shadow=paint(0x060b14,.05,.45);
  black.color.setHex(0x151923);
  const chip=paint(0x272a32,.03,.54),ceramic=paint(0xc7ab83,.02,.5);
  const ink=silk('103','#e2e1d5');
  const route=(coords:number[][])=>face.route(coords,.23);
  for(const x of eyes){
    route([[x,eyeZ-1.27],[x*1.63,eyeZ+.4],[x*1.63,-12.2],[x*2,-11.3],[x*2,-10]]);
    route([[x,eyeZ+1.27],[x,-12.4],[x*.5,-11.1],[x*.5,-9.5]]);
    for(const dir of [-1,1]){
      const z=eyeZ+dir*1.27;
      joint(p,solder,x,2.52,z,false,.76);
      box(tin,x,2.03,z,.46,2.4,.39);
    }
  }
  // Traces on the lens side use the same through-board coordinates.
  const traces=[
    [[-3.81,rowZ],[-3.81,8.98],[-5.74,7.05],[-5.74,-6.84],[-4.67,-7.91],[0,-7.91]],
    [[-1.27,rowZ],[-1.27,8.8],[-4.4,5.67],[-4.4,-4.93]],
    [[1.27,rowZ],[1.27,8.8],[5.72,4.35],[5.72,-3.9],[.93,-8.69],[.93,-11.33]],
    [[3.81,rowZ],[3.81,8.75],[6.23,6.33],[6.23,-4.28],[1.6,-8.91],[1.6,-10.95]],
    [[-4.4,.96],[-1.37,.96]],[[3.19,-1.23],[3.19,-2.65],[.52,-5.32]]
  ];
  for(const path of traces){
    rear.route(path,.34);
    const [x,z]=path.at(-1)!;
    rear.via(x,z,.34);face.via(x,z,.3);
  }
  for(const x of [-5.45,5.45]){
    route([[x,-9.75],[x,-7.81],[x*.64,-5.88],[x*.64,.88],[x*.8,1.75],[x*.8,5]]);
  }
  rear.shade(0,eyeZ,11,6);
  // Open-backed emitter and detector wells with bevelled lips, glass domes
  // and a raised light barrier between them.
  box(black,0,-1.95,eyeZ,10.65,5.96,5.65,.38);
  box(paint(0x758799,.58,.28),0,-4.59,eyeZ,10.86,.86,5.77,.31);
  const bezel=cutPlate(10.22,5.45,eyes.map(x=>[x,0,1.94]),.58).rotateX(pi/2);
  add(bezel,black,0,-4.95,eyeZ);
  box(edge,0,-5.53,eyeZ,.36,.15,4.53,.05);
  for(const side of [-1,1])box(edge,0,-5.54,eyeZ+side*2.37,9.48,.08,.11);
  for(const x of eyes){
    const glass=new T.MeshPhysicalMaterial({color:x<0?0x0973bc:0x1c2b3e,metalness:.12,
      roughness:.21,clearcoat:1,clearcoatRoughness:.1});
    disk(shadow,x,-5.12,eyeZ,1.93,.3);
    add(new T.TorusGeometry(1.83,.095,8,48).rotateX(pi/2),edge,x,-5.47,eyeZ);
    disk(glass,x,-5.38,eyeZ,1.64,.38);
    add(new T.SphereGeometry(1,40,16,0,2*pi,0,pi/2).scale(1.63,.43,1.63).rotateX(pi),glass,x,-5.55,eyeZ);
  }
  for(const {name,x} of pins){
    face.route([[x,rowZ],[x,8.65],[x*1.95,7.15],[x*1.95,5.9]],.27);
    joint(p,solder,x,1.03,rowZ,true,.8);
    box(tin,x,1.91,rowZ,.62,3.46,.62,.04);
    box(tin,x,3.77,(rowZ+header.z)/2,.62,.62,header.z-rowZ,.04);
    box(black,x,3.77,header.z-reach-1.19,2.53,2.54,2.38,.17);
  }
  for(const {name,x} of pins){
    face.print(name,x,8.3,2.08,.8);
    rear.print(name,x,8.52,name.length===3?2.48:2,.86,-pi/2);
  }
  face.rect(0,rowZ,10.58,2.86);
  face.print('MH',5.98,10.33,2.08,.84,pi/2);

  // SOIC-8 comparator, gull-wing pins and individual solder toes.
  const cx=-3.72,cz=-3.75;
  face.shade(cx,cz,5.1,7.4);
  for(const side of [-1,1])for(let i=0;i<4;i++){
    const x=cx+(i-1.5)*1.27,z=cz+side*2.94;
    box(solder,x,2.65,z,.64,.26,1.37,.075);
    box(tin,x,2.83,z,.42,.16,.95);
    box(tin,x,3.12,z-side*.44,.42,.74,.18);
    box(tin,x,3.43,z-side*.84,.42,.17,.89);
    if(side<0)route([[x,z],[x,-8.14],[x+.46,-8.6],[x+.46,-9.6]]);
  }
  box(chip,cx,3.39,cz,4.98,1.54,3.98,.18);
  disk(edge,cx-1.88,4.16,cz+1.36,.26,.035);
  add(new T.PlaneGeometry(3.42,.8).rotateX(-pi/2),silk('LM393','#939698'),cx,4.18,cz);
  face.rect(3.07,-3.88,7.17,7.29);
  const rotor=trimPot(p,3.07,-3.88,'103');
  const smd=(x:number,z:number,label:string,vertical=false)=>{
    const a=vertical?pi/2:0;
    face.rect(x,z,vertical?1.58:3.03,vertical?3.03:1.58);
    for(const side of [-1,1]){
      const k=side*1.02;
      box(solder,x+(vertical?0:k),2.77,z+(vertical?k:0),vertical?1.07:.55,.48,vertical?.55:1.07,.09);
    }
    box(label?chip:ceramic,x,2.89,z,vertical?.99:1.65,.55,vertical?1.65:.99,.07);
    if(label)add(new T.PlaneGeometry(1.34,.63).rotateX(-pi/2).rotateY(a),
      label==='103'?ink:silk(label,'#ecebe8'),x,3.18,z);
  };
  ['151','101','103','','103'].forEach((code,i)=>smd((i-2)*2.6,-10.04,code,true));
  smd(-3.32,1.27,'201');smd(3.28,1.27,'102');
  for(const sign of [-1,1]){
    const power=sign>0,x=sign*3.89,z=5.04;
    const lens=new T.MeshPhysicalMaterial({name:power?'SensorPower':'SensorSignal',
      color:0xe4ede5,roughness:.25,clearcoat:.9,clearcoatRoughness:.18});
    face.rect(x,z,2.1,4.88);
    face.print(power?'PWR':'OUT',sign*5.82,z,4.45,1,pi/2);
    for(const dz of [-1.27,1.27])box(solder,x,2.72,z+dz,1.45,.37,1.24,.09);
    box(tin,x,2.94,z,1.24,.27,2.99,.05);
    box(lens,x,3.25,z,1.23,.58,1.74,.12);
    box(paint(0x438372),x,3.55,z-.62,1.1,.04,.16);
  }
  const group=p.finishModel('TCRT5000');
  group.add(rotor);
  group.position.y=top-2.5;
  const mount=assembly(),length=deckTop-3-top-tcrtSpec.gap;
  mount.add(new T.CylinderGeometry(2.24,2.24,length,6),tin,0,2.5+length/2,holeZ);
  mount.disk(tin,0,1.69,holeZ,1.4,2.1);
  mount.disk(solder,0,.47,holeZ,2.16,1.1);
  for(const d of [1,-1])mount.box(shadow,0,-.09,holeZ,d===1?2.5:.45,.04,d===1?.45:2.5);
  const standoff=mount.finishModel('Chassis standoff');
  standoff.visible=false;
  group.add(standoff);
  return group;
}
