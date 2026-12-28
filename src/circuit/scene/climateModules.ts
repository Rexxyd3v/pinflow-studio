import * as T from 'three';
import {assembly,molding} from './semiconductors.ts';
import {grille,joint,laminate,paint,silk} from './sensorHardware.ts';

const pi=Math.PI;
export function dhtModule(){
  const p=assembly(),{add,box}=p;
  const tin=paint(0xc6c9c9,.52,.28),dark=molding(),cream=paint(0xe8e4ce);
  const {face,rear}=laminate(p,30,18.5,[[12.35,-6.55,1.28],[12.35,6.55,1.28]],0x003e61,-3.35,3.05,0);
  face.shade(-7.56,0,20.32,16.25);
  const blue=paint(0x1a9fc7,.015,.36),seam=paint(0x195169),substrate=paint(0x123c52);
  // The DHT11 element lies flat, with four leads folded onto the carrier.
  const cx=-7.56;
  box(seam,cx,3.37,0,16.49,.61,13,.22);
  box(blue,cx,3.97,0,16.5,.65,13.02,.24);
  box(substrate,cx,4.34,0,15.73,.14,12.41);
  for(let i=0;i<7;i++){
    box(i===2?substrate:seam,cx-6.85+i*2.2,4.53,0,.51,.28,10.9);
  }
  box(dark,cx-2.3,4.83,-.44,3.66,.76,5.04,.14);
  box(seam,cx+5.2,4.91,0,1.91,1.1,10.72,.12);
  for(const a of [-1,1])box(tin,cx+5.36,5.53,a*5.05,1.12,.15,.4);
  for(const a of [-1,1]){
    box(blue,cx,5.86,6.2*a,16.52,3.88,.61,.19);
    for(const dx of [-2.27,.27,5.35])box(seam,cx+dx,6.65,6.51*a,1.21,.96,.04);
    box(blue,cx+7.98*a,5.85,0,.57,3.87,12.59,.17);
  }
  const holes:number[][]=[];
  for(const [i,x] of [-7.35,-4.81,-2.27,.27,2.81,5.35].entries()){
    for(const z of [-2.54,0,2.54])holes.push([x,z,1.23,1.23]);
    if([2,3,5].includes(i))for(const a of [-1,1])holes.push([x,5.02*a,1.23,1.63]);
  }
  add(grille(16.41,12.93,holes,1.04).rotateX(-pi/2),blue,cx,7.52,0);
  for(let i=0;i<4;i++){
    const z=(i-1.5)*2.54;
    box(tin,.97,5.05,z,1.85,.33,.56);
    box(tin,1.66,3.19,z,.45,3.91,.49);
    joint(p,tin,1.66,3.065,z);joint(p,tin,1.66,1.58,z,true);
  }
  rear.route([[1.66,-1.27],[2.93,-2.54],[9.13,-2.54]]);
  rear.route([[1.66,3.81],[4.4,3.81],[5.67,2.54],[9.13,2.54]],.44);
  rear.route([[1.66,-3.81],[3.68,-3.81],[4.56,-4.69],[6.2,-4.69],[7.5,-3.39],[7.5,-.95],[8.45,0],[9.13,0]],.39);
  rear.print('DHT11',-9,0,8.1,1.63);
  for(const [i,label] of ['DOUT','GND','VCC'].entries()){
    const z=(i-1)*2.54;
    face.print(label,7.17-label.length*.443,z,label.length*.88,1.04);
    box(dark,10.37,4.36,z,2.59,2.53,2.51,.17);
    box(tin,13.68,4.36,z,9.34,.61,.61,.055);
    box(tin,8.96,2.82,z,.62,3.61,.62,.065);
    joint(p,tin,8.96,3.07,z);joint(p,tin,8.96,1.58,z,true);
    rear.print(label,12.5-6,z,label.length*.71,.79);
  }
  face.rect(9.5,0,3.95,7.93);
  const led=paint(0xd9dfd3,.08,.24);led.name='SensorPower';
  for(const x of [-10.19,-5.83]){
    face.rect(x,-7.8,3.81,1.8);
    box(tin,x,3.29,-7.8,3.15,.45,1.32,.055);
    box(x<-8?dark:led,x,3.51,-7.8,1.92,.67,1.16,.08);
  }
  add(new T.PlaneGeometry(1.45,.89).rotateX(-pi/2),silk('202'),-10.19,3.859,-7.8);
  box(paint(0x90a980),-5.87,3.864,-7.8,.67,.04,.71);
  face.print('PWR',-2.14,-7.8,3.13,1.04);
  face.print('DHT11 Temperature-Humidity Sensor',-5.26,7.76,24.67,1.05);
  face.route([[-4.5,-7.8],[-4.13,-7.8],[-3.35,-7.02],[.6,-7.02],[1.66,-5.96],[1.66,-3.81]]);
  face.route([[-8.91,-7.8],[-7.23,-7.8]]);
  for(const [x,z] of [[-13.9,-7.74],[.54,-7.4],[4.32,5.83],[7.51,4.8]]){
    face.via(x,z);rear.via(x,z);
  }
  return p.finishModel('DHT11');
}

// Spherical Voronoi cells for the PIR lens. Clip in each lenslet's tangent
// plane so adjacent facets share edges even when the ring counts differ.
function fresnel(radius:number){
  const seeds:T.Vector3[]=[],pos:number[]=[],normal:number[]=[],uv:number[]=[];
  for(const [tilt,n,offset] of [[0,1,0],[.45,7,0],[.91,12,.26],[1.365,16,0]]){
    for(let i=0;i<n;i++){
      const a=2*pi*i/n+offset;
      seeds.push(new T.Vector3(Math.sin(a)*Math.sin(tilt),Math.cos(tilt),Math.cos(a)*Math.sin(tilt)));
    }
  }
  for(const center of seeds){
    const u=new T.Vector3(0,0,1).cross(center).normalize(),v=center.clone().cross(u);
    let poly=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>center.clone().addScaledVector(u,a).addScaledVector(v,b));
    const planes=seeds.filter(s=>s!==center&&s.dot(center)>.42).map(s=>center.clone().sub(s));
    planes.push(new T.Vector3(0,1,0));
    for(const plane of planes){
      const clipped:T.Vector3[]=[];
      for(let i=0;i<poly.length;i++){
        const a=poly[i],b=poly[(i+1)%poly.length],da=a.dot(plane),db=b.dot(plane);
        if(da>=0)clipped.push(a);
        if((da<0)!==(db<0))clipped.push(a.clone().lerp(b,da/(da-db)));
      }
      poly=clipped;
    }
    poly.forEach(a=>a.normalize());
    const vertex=(dir:T.Vector3,edge=false)=>{
      const n=dir.clone().lerp(center,edge?.15:.78).normalize();
      pos.push(...dir.clone().multiplyScalar(radius-(edge?.056:0)).toArray());
      normal.push(...n.toArray());uv.push(.5+dir.x*.5,.5+dir.z*.5);
    };
    for(let i=0;i<poly.length;i++){
      const a=poly[i],b=poly[(i+1)%poly.length];
      for(let j=0;j<5;j++){
        const l=a.clone().lerp(b,j/5).normalize(),r=a.clone().lerp(b,(j+1)/5).normalize();
        const il=l.clone().lerp(center,.049).normalize(),ir=r.clone().lerp(center,.049).normalize();
        vertex(center);vertex(il);vertex(ir);
        vertex(il);vertex(l,true);vertex(r,true);
        vertex(il);vertex(r,true);vertex(ir);
      }
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('normal',new T.Float32BufferAttribute(normal,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  return g;
}

export function pirModule(){
  const p=assembly(),{add,box,disk}=p;
  const tin=paint(0xc5c6c4,.54,.27),ink=molding(),jet=paint(0x111319,.065,.38);
  const {face,rear}=laminate(p,32,24,[[-14,0,1.22],[14,0,1.22]],0x13794c,0,12.65,0);
  face.shade(0,0,29.93,27.86);
  face.rect(0,0,31.47,23.47);rear.rect(0,0,31.47,23.47);
  const milk=paint(0xcdd6d4,.02,.32),porcelain=paint(0xe3e1d4),butter=paint(0xf5ad11,.03,.34);
  const lens=new T.MeshPhysicalMaterial({color:0xbbc8c5,roughness:.37,clearcoat:.24,clearcoatRoughness:.26});
  box(milk,0,13.24,1.24,23.67,1.14,20.79,.52);
  box(milk,0,14.36,1.23,23.09,1.52,20.56,.6);
  disk(milk,0,15.12,1,10.75,.67);
  add(fresnel(10.74),lens,0,15.36,1);
  for(const sign of [-1,1]){
    for(const z of [-10,-7.46,7.46,10]){
      joint(p,tin,14*sign,12.67,z);
      box(tin,14*sign,13.13,z,.49,1.21,.48);
    }
    for(const z of [-5,-3.4,3.4,5])face.via(13*sign,z);
    face.route([[14*sign,-7.46],[12.43*sign,-5.89],[12.43*sign,5.89],[14*sign,7.46]]);
    face.route([[14*sign,-10],[15.23*sign,-8.77],[15.23*sign,-2.79],[14.51*sign,-2.07]]);
  }
  // Radial electrolytics and the sensitivity/time controls are on the copper side.
  const stripe=paint(0x888783),slot=paint(0x98500b),ceramic=paint(0xb5946b);
  for(const [x,z] of [[-13,8.35],[7.65,8.35],[-12.94,-8.23],[12.75,-8.23]]){
    disk(jet,x,6.1,z,2.27,9.39);
    disk(ink,x,10.82,z,2.09,.65);
    disk(tin,x,1.41,z,2.02,.15);
    for(const a of [0,1])box(ink,x,1.313,z,a?.09:2.7,.045,a?2.7:.09);
    add(new T.CylinderGeometry(2.28,2.28,8.8,16,1,true,1.27,.54),stripe,x,6.11,z);
    for(const [i,label] of ['10µF','16V'].entries())
      add(new T.CylinderGeometry(2.3,2.3,1.31,24,1,true,-1.04,2.07),silk(label,'#bdb8a9'),x,6.86-i*1.73,z);
  }
  for(const [i,x] of [-6.72,.72].entries()){
    box(tin,x,7.67,9.35,6.59,6.74,4.29,.24);
    box(porcelain,x,7.62,9.79,6.18,6.27,3.76,.44);
    add(new T.CylinderGeometry(2.81,2.81,1.73,48).rotateX(pi/2),butter,x,7.64,12.41);
    box(slot,x,7.64,13.284,3.61,.68,.04);
    box(slot,x,7.64,13.284,.72,2.47,.041);
    add(new T.PlaneGeometry(2.19,1.1),silk(i?'105':'103','#653513'),x,6.02,13.296);
    for(const dx of [-2.5,0,2.5]){
      box(tin,x+dx,10.77,dx?7:5.6,.5,1.27,1.85);
      joint(p,tin,x+dx,11.17,dx?7:5.6,true,.67);
    }
    rear.print(i?'TIME':'SENS',x,3.53,4.47,.86);
  }
  for(const [i,label] of ['VCC','OUT','GND'].entries()){
    const x=(i-1)*2.54;
    box(ink,x,9.94,-10.7,2.52,2.5,2.52,.15);
    box(tin,x,7.46,-10.7,.61,11.93,.61);
    joint(p,tin,x,12.68,-10.7);
    face.print(['+','S','−'][i],x,-11.68,.76,.44);
    rear.print(label,x,-7.83,2.15,.65);
    box(ink,13.71,9.94,7.51+x,2.52,2.5,2.52,.16);
    box(tin,13.71,5.65,7.51+x,.61,6.7,.61);
  }
  box(jet,13.71,5.31,8.78,2.75,6.67,5.03,.14);
  for(const x of [-1,1])for(const z of [7.51,10.05])box(ink,13.71+x*.94,5.13,z,.99,6.37,1.81,.18);
  rear.print('H',11.43,4.79,.83,.93);rear.print('L',11.43,9.84,.8,.93);
  box(ink,0,10.08,-2.61,9.94,1.96,4,.2);
  add(new T.PlaneGeometry(6.6,1.64).rotateX(pi/2),silk('BISS0001','#aaa89f'),0,9.08,-2.61);
  for(const sign of [-1,1]){
    for(let j=0;j<8;j++){
      const x=(j-3.5)*1.27,z=-2.61+sign*2.56;
      box(tin,x,10.96,z,.42,.29,1.4);
      box(tin,x,10.51,z-sign*.51,.42,1.01,.24);
      rear.route([[x,z],[x,z+sign*1.11],[x*1.47,z+sign*2.28]]);
    }
    for(let j=0;j<6;j++){
      const z=-5.98+1.67*j,x=sign*(j%2?9.93:8.03);
      rear.rect(x,z,3,.59+1);
      box(tin,x,10.94,z,2.5,.46,1.18);
      box(j%2?ceramic:ink,x,10.73,z,1.58,.9,1.13);
      rear.route([[x,z],[x-sign*1.22,z],[sign*5.72,z+1.07]]);
      rear.via(sign*5.72,z+1.07);
    }
  }
  rear.print('HC-SR501',-7.95,-9.96,5.26,1.01);
  return p.finishModel('PIR');
}
