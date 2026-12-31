import type {BeltDrive,DropPhysics} from './conveyor.ts';
import {armCargo,pad,type GripReading} from './armCargo.ts';
import * as T from 'three';
import {kindOf,lift as baseLift,topOf,contactBoxes,type Layout} from '../circuit/bench.ts';
import {armPose} from './robotArm.ts';
import {armOrigin,mountedServos} from './armMount.ts';

const V=T.Vector3;
const pi=Math.PI;

// Fixed topology: only stream new positions/normals as the arm moves.
function flex(g:T.BufferGeometry,points:T.Vector3[]){
  const steps=(points.length-1)*8,sides=10;
  if(!g.index){
    const indices:number[]=[];
    for(let i=0;i<steps;i++)for(let j=0;j<sides;j++){
      const a=i*sides+j,b=i*sides+(j+1)%sides;
      indices.push(a,b,a+sides,b,b+sides,a+sides);
    }
    g.setIndex(indices);
    for(const name of ['position','normal'])g.setAttribute(name,
      new T.BufferAttribute(new Float32Array((steps+1)*sides*3),3).setUsage(T.DynamicDrawUsage));
  }
  const pos=g.getAttribute('position'),nor=g.getAttribute('normal');
  const curve=new T.CatmullRomCurve3(points);
  const n=new V(),axis=new V(0,1,0),side=new V(),up=new V(),p=new V(),t=new V();
  for(let i=0;i<=steps;i++){
    curve.getPoint(i/steps,p);curve.getTangent(i/steps,t);
    if(Math.abs(axis.dot(t))>.999)axis.set(1,0,0);
    side.crossVectors(t,axis).normalize();up.crossVectors(side,t);axis.copy(up);
    for(let j=0;j<sides;j++){
      const a=j*2*pi/sides;
      n.copy(up).multiplyScalar(Math.cos(a)).addScaledVector(side,Math.sin(a));
      nor.setXYZ(i*sides+j,n.x,n.y,n.z);
      pos.setXYZ(i*sides+j,p.x+.66*n.x,p.y+.66*n.y,p.z+.66*n.z);
    }
  }
  pos.needsUpdate=nor.needsUpdate=true;g.computeBoundingSphere();
}

// Millimetres, Y up. All link origins are their bearing centres.
export function makeArm(template:T.Object3D){
  const root=new T.Group();
  root.name='4-DOF articulated arm';
  const yellow=new T.MeshStandardMaterial({color:0xffbf02,roughness:.36,metalness:.08});
  const steel=new T.MeshStandardMaterial({color:0xe3e6ef,roughness:.26,metalness:.84});
  const brass=new T.MeshStandardMaterial({color:0xdfa645,roughness:.3,metalness:.7});
  const rubber=new T.MeshStandardMaterial({color:0x20242b,roughness:.58});
  const dark=new T.MeshStandardMaterial({color:0x393c42,roughness:.36,metalness:.67});
  const one=new T.BoxGeometry();
  const rod=new T.CylinderGeometry(1,1,1,32);
  const nut=new T.CylinderGeometry(1,1,1,6);
  function mount<P extends T.Object3D>(parent:T.Object3D,obj:P,x=0,y=0,z=0){
    obj.position.set(x,y,z);parent.add(obj);return obj;
  }
  function group(parent:T.Group,x=0,y=0,z=0){return mount(parent,new T.Group(),x,y,z);}
  function mesh(p:T.Group,g:T.BufferGeometry,m:T.Material,x=0,y=0,z=0){
    const obj=mount(p,new T.Mesh(g,m),x,y,z);
    obj.castShadow=obj.receiveShadow=true;
    return obj;
  }
  function box(p:T.Group,x:number,y:number,z:number,w:number,h:number,d:number,m=yellow){
    const obj=mesh(p,one,m,x,y,z);obj.scale.set(w,h,d);return obj;
  }
  function cyl(p:T.Group,x:number,y:number,z:number,r:number,h:number,m=steel,hex=false){
    const obj=mesh(p,hex?nut:rod,m,x,y,z);obj.scale.set(r,h,r);return obj;
  }
  function bolt(p:T.Group,x:number,y:number,z:number,axis=0){
    const a=group(p,x,y,z);a.rotation.x=axis;
    cyl(a,0,.24,0,3.1,.48,steel);
    cyl(a,0,1.1,0,2.25,1.36,steel,true);
    cyl(a,0,1.8,0,1,.08,rubber,true);
  }
  // Routed acrylic sheets with actual bores, lightening slots and bevels.
  function rect(x:number,y:number,w:number,h:number,r:number){
    const s=new T.Shape();
    s.moveTo(x+r,y);s.lineTo(x+w-r,y);s.quadraticCurveTo(x+w,y,x+w,y+r);
    s.lineTo(x+w,y+h-r);s.quadraticCurveTo(x+w,y+h,x+w-r,y+h);
    s.lineTo(x+r,y+h);s.quadraticCurveTo(x,y+h,x,y+h-r);
    s.lineTo(x,y+r);s.quadraticCurveTo(x,y,x+r,y);
    return s;
  }
  function bore(s:T.Shape,x:number,y:number,r:number){
    const path=new T.Path();path.absarc(x,y,r,0,2*pi,true);s.holes.push(path);
  }
  function sheet(p:T.Group,s:T.Shape,t:number,x=0,y=0,z=0,flat=false,m=yellow){
    const geo=new T.ExtrudeGeometry(s,{depth:t-.5,bevelSegments:2,bevelThickness:.25,bevelSize:.24,curveSegments:10});
    geo.translate(0,0,-(t-.5)/2);
    const obj=mesh(p,geo,m,x,y,z);
    if(flat)obj.rotation.x=-pi/2;
    return obj;
  }
  function bar(p:T.Group,length:number,width:number,z:number,slot=false){
    const s=rect(-width/2,-width/2,length+width,width,width/2);
    for(const x of [0,length])bore(s,x,0,1.65);
    if(slot)s.holes.push(rect(10,-2.2,length-20,4.4,2.2));
    sheet(p,s,3,0,0,z);
    for(const x of [0,length])bolt(p,x,0,z+Math.sign(z)*1.5,Math.sign(z)*pi/2);
  }
  const motors:T.Group[]=[];
  const internals:T.Mesh[]=[];
  const shells:T.Mesh[]=[];
  let fullShell:T.MeshPhysicalMaterial|undefined;
  let distantShell:T.MeshStandardMaterial|undefined;
  let detailed=true;
  function detail(enabled:boolean){
    if(detailed===enabled||!fullShell||!distantShell)return false;
    detailed=enabled;
    for(const part of internals)part.visible=enabled;
    for(const shell of shells)shell.material=enabled?fullShell:distantShell;
    return true;
  }
  function servo(p:T.Group,x:number,y:number,z:number,axis:number,reverse=false){
    const frame=group(p,x,y,z);frame.rotation.x=axis;
    const seat=group(frame);if(reverse)seat.rotation.y=pi;
    const model=template.clone(true);
    for(const obj of [...model.children]){
      if(obj.name.startsWith('Female')||obj.name.includes('PVC'))model.remove(obj);
    }
    model.traverse(node=>{
      if(!(node instanceof T.Mesh))return;
      if(node.name.startsWith('Motor_and_gear_train'))internals.push(node);
      if(node.material.name!=='Sapphire polycarbonate')return;
      fullShell=node.material;
      distantShell??=new T.MeshStandardMaterial({
        color:node.material.color,roughness:.26,transparent:true,opacity:.87,side:T.FrontSide
      });
      shells.push(node);
    });
    mount(seat,model,0,-31,3);
    motors.push(seat);
    return model.getObjectByName('ServoHorn')!;
  }
  const base=rect(-55,-48,110,96,9);
  for(const x of [-45,45])for(const z of [-38,38]){
    bore(base,x,z,1.65);cyl(root,x,1.2,z,5,2.4,rubber);bolt(root,x,5.5,z);
  }
  for(const x of [-38,38])for(const z of [-27,27])bore(base,x,z,2.2);
  sheet(root,base,3.2,0,3.9,0,true);
  const stage=rect(-39,-33,78,66,7);
  stage.holes.push(rect(-7,-7,25,14,1));
  for(const x of [-31,31])for(const z of [-25,25]){
    cyl(root,x,12.9,z,1.7,15);cyl(root,x,7,z,3,3,brass,true);
    bolt(root,x,23.6,z);
  }
  sheet(root,stage,3,0,22,0,true);
  const yawHorn=servo(root,0,36.5,0,0);
  cyl(root,0,26,0,22,3,dark);
  cyl(root,0,28,0,20,1.3,steel);
  cyl(root,0,30.2,0,18,3,rubber);
  const turret=group(root);
  turret.name='Turntable';
  cyl(turret,0,38,0,34,3.4,yellow);
  const pivot=group(turret,0,66);
  const shoulderHorn=servo(pivot,0,0,32,pi/2,true);
  const elbowHorn=servo(pivot,0,0,-32,-pi/2,true);
  for(const sign of [-1,1]){
    const plate=rect(-27,-27,56,42,5);
    plate.holes.push(rect(-18.5,-7.1,25.5,14.2,1.5));
    plate.holes.push(rect(-15,-21,30,6,3));
    sheet(pivot,plate,3,0,0,sign*16);
    box(pivot,0,-25,sign*15,46,4,10);
    for(const x of [-20,9])bolt(pivot,x,0,sign*19,sign*pi/2);
    for(const x of [-17,17])bolt(pivot,x,-23,sign*13);
  }
  // Upper arm, parallel follower, and rear elbow crank.
  const upper=group(pivot),follower=group(pivot,22),coupler=group(turret);
  const fore=group(coupler),lower=group(coupler,0,-18);
  const crank=group(pivot),tie=group(pivot);
  upper.name='Upper link';follower.name='Follower';fore.name='Forearm';lower.name='Lower link';
  crank.name='Crank';tie.name='Tie';
  for(const sign of [-1,1]){
    bar(upper,84,13,sign*35,true);
    bar(follower,84,9,sign*26);
    bar(fore,104,11,sign*17);
    bar(lower,104,9,sign*17);
    const gusset=new T.Shape();
    gusset.moveTo(-6,0);gusset.quadraticCurveTo(-6,6,0,6);gusset.lineTo(22,6);
    gusset.quadraticCurveTo(33,3,24,-5);gusset.lineTo(4,-22);
    gusset.quadraticCurveTo(-6,-28,-6,-18);gusset.closePath();
    bore(gusset,6,-4,3.4);
    sheet(coupler,gusset,3,0,0,sign*22);
    if(sign<0)bar(crank,30,10,-41);
  }
  bar(tie,84,9,-45);
  const lever=group(coupler);bar(lever,30,10,-41);
  function axle(p:T.Group,x:number,y:number,length:number){
    cyl(p,x,y,0,1.65,length,steel).rotation.x=pi/2;
    cyl(p,x,y,0,2.6,Math.min(28,length-4),dark).rotation.x=pi/2;
  }
  axle(coupler,0,0,86);axle(coupler,22,0,54);axle(coupler,0,-18,48);
  axle(pivot,22,0,54);
  cyl(pivot,0,0,-37,2.3,12).rotation.x=pi/2;
  for(const part of [lever,crank])cyl(part,30,0,-43,1.7,7).rotation.x=pi/2;
  cyl(lever,0,0,-30,2,26).rotation.x=pi/2;
  // Horizontal wrist with geared opposing fingers.
  const wrist=group(turret);
  wrist.name='Wrist';
  for(const sign of [-1,1]){
    sheet(wrist,rect(-8,-25,15,32,5),3,0,0,sign*12);
    bolt(wrist,0,-21,sign*12,sign*pi/2);
  }
  axle(wrist,0,0,36);axle(wrist,0,-18,36);
  const palm=rect(-45,-20,54,40,5);
  palm.holes.push(rect(-40,3,25,14,1));
  sheet(wrist,palm,3,0,-10,0,true);
  const clawHorn=servo(wrist,-33,-23,-10,pi,true);
  for(const x of [-42,-13])bolt(wrist,x,-7.8,-10);
  for(const x of [-34,-18]){
    bolt(wrist,x,-8.4,11);cyl(wrist,x,-16,11,2.5,10,brass);
  }
  // Trace the contact corners of the 45° pads used by armCargo. One
  // continuous rubber insert per jaw keeps adjacent teeth from overlapping.
  function gripInsert(jaw:T.Group,sign:number){
    const profile=new T.Shape();
    const c=Math.cos(pad.angle),s=Math.sin(pad.angle);
    const offset=sign*(pad.length*s-pad.width*c)/2;
    const peak=pad.depth-(pad.width*s+pad.length*c)/2;
    const halfPitch=(pad.reach[1]-pad.reach[0])/2;
    const first=pad.reach[0]+offset-halfPitch,last=pad.reach.at(-1)!+offset+halfPitch;
    const back=pad.depth+1.65;
    profile.moveTo(-first,-sign*back);
    profile.lineTo(-first,-sign*(peak+halfPitch));
    for(const reach of pad.reach){
      profile.lineTo(-reach-offset,-sign*peak);
      profile.lineTo(-reach-offset-halfPitch,-sign*(peak+halfPitch));
    }
    profile.lineTo(-last,-sign*back);
    profile.closePath();
    // Recess the insert on both sides of the 4 mm acrylic. The bevel
    // stays inside the outline so the contact faces agree with the solver.
    const geometry=new T.ExtrudeGeometry(profile,{depth:3.12,bevelSegments:3,
      bevelThickness:.15,bevelSize:.12,bevelOffset:-.12});
    geometry.translate(0,0,-1.56);
    const insert=mesh(jaw,geometry,rubber,0,-3.6,0);
    insert.rotation.x=-pi/2;
    insert.name='Grip insert '+sign;
  }
  const jaws:T.Group[]=[];
  for(const sign of [-1,1]){
    const jaw=group(wrist,-33,-25,sign*10);jaws.push(jaw);
    const gear=new T.Shape();
    for(let i=0;i<16*4;i++){
      const a=(i/4+(sign>0?.5:0))*pi/8;
      const r=i%4<2?11:8.9;
      if(!i)gear.moveTo(r*Math.cos(a),r*Math.sin(a));else gear.lineTo(r*Math.cos(a),r*Math.sin(a));
    }
    gear.closePath();sheet(jaw,gear,3,0,0,0,true);
    const finger=new T.Shape();
    const outline=[[-2,3],[-19,3],[-29,7],[-47,7],[-50,8],[-48,13],[-28,15],[-18,11],[-3,10]];
    outline.forEach(([x,z],i)=>i?finger.lineTo(x,-sign*z):finger.moveTo(x,-sign*z));
    finger.closePath();bore(finger,-14,-sign*6.8,1.6);
    sheet(jaw,finger,4,0,-3.6,0,true).name='Grip finger '+sign;
    bolt(jaw,0,1.5,0);bolt(jaw,-6,1.5,sign*5);
    gripInsert(jaw,sign);
  }
  // Each flexible lead follows the mechanism to a stationary service loop.
  const jackets=[0x522914,0xe32819,0xff8a13].map(color=>new T.MeshStandardMaterial({color,roughness:.48}));
  const cables=motors.map((_,i)=>jackets.map((m,j)=>{
    const lead=mesh(root,new T.BufferGeometry(),m);
    lead.name='Servo lead '+i+' '+j;
    return lead;
  }));
  // Rear guides sit on the inner faces, clear of the outer acrylic.
  for(const x of [26,76])box(fore,x,0,-14,3,4,2.6);
  for(const x of [22,64])box(upper,x,0,-32,3,4,2.6);
  const cargo=armCargo();
  let torque:number[]=[];
  let reading:GripReading|undefined;
  let redrawLeads=false;
  let originKey='';
  let parcelIds:string[]=[];
  let placementSnapshot:(readonly [string,Layout['parts'][string]])[]=[];
  let placements:Layout['parts']|undefined;
  const last:number[]=[];
  function update(angles:number[],layout:Layout,ms:number,groups?:Record<string,T.Group>,belts?:Iterable<BeltDrive>,drops?:DropPhysics,paint=true){
    const pedestal=armOrigin(layout);
    const reroute=placements!==layout.parts;
    if(reroute){
      const armKeys=mountedServos(layout);
      placements=layout.parts;
      const visible=Object.entries(placements).filter(([,p])=>!p.hidden);
      const fixed=new Set(visible.filter(([id])=>kindOf(id)!=='parcel').map(([,p])=>p.support));
      parcelIds=visible.filter(([id,p])=>kindOf(id)==='parcel'&&!p.deck&&!fixed.has(id)).map(([id])=>id);
      const surfaces=visible.flatMap(([id,p])=>parcelIds.includes(id)||armKeys.includes(id)?[]:
        contactBoxes(id,p).map(b=>({...b,x:b.x-pedestal.x,z:b.z-pedestal.z,top:topOf(id,p)})));
      const previous=placementSnapshot;
      placementSnapshot=parcelIds.map(id=>[id,layout.parts[id]] as const);
      const origin=[pedestal.x,pedestal.z,pedestal.turn??0].join('/');
      const preserve=origin===originKey&&previous.length===parcelIds.length&&placementSnapshot.every(([id,p],i)=>{
        const [oldId,old]=previous[i];
        return oldId===id&&p.x===old.x&&p.z===old.z&&p.rise===old.rise&&p.turn===old.turn&&p.support===old.support;
      });
      cargo.configure(parcelIds.map(id=>{
        const p=layout.parts[id];
        return {x:p.x-pedestal.x,z:p.z-pedestal.z,y:baseLift(id,p),vy:0,yaw:-(p.turn??0)*pi/2,massGrams:p.massGrams};
      }),surfaces,preserve);
      originKey=origin;
      redrawLeads=true;
    }
    const pose=armPose(angles);
    const {grip,left,right,falling,loads,reading:state}=cargo.step({...pose,yaw:pose.yaw-(pedestal.turn??0)*pi/2},ms,layout.physics?.payload,(layout.physics?.grip??65)/100,belts,drops);
    torque=loads;
    reading=state;
    if(!paint)return falling;
    cargo.boxes.forEach(({x,y,z,yaw,rotation},i)=>{
      const item=groups?.[parcelIds[i]];
      if(item){
        item.position.set(x+pedestal.x,y,z+pedestal.z);
        if(rotation)item.quaternion.set(rotation.x,rotation.y,rotation.z,rotation.w);
        else item.rotation.set(0,yaw,0);
      }
    });
    jaws[0].rotation.y=-left;jaws[1].rotation.y=right;
    clawHorn.rotation.y=grip;
    if(!redrawLeads&&angles.every((n,i)=>n===last[i]))return falling;
    const moving=last.length===0||angles.slice(0,3).some((n,i)=>n!==last[i]);
    last.splice(0,4,...angles);
    const {yaw,lift,pitch,bx,by,cx,cy}=pose;
    turret.rotation.y=yawHorn.rotation.y=yaw;
    upper.rotation.z=follower.rotation.z=tie.rotation.z=lift;
    shoulderHorn.rotation.y=lift-pi/2;
    crank.rotation.z=lever.rotation.z=-pitch;elbowHorn.rotation.y=pitch;
    tie.position.set(30*Math.cos(pitch),-30*Math.sin(pitch),0);
    coupler.position.set(bx,by,0);
    fore.rotation.z=lower.rotation.z=pi-pitch;
    wrist.position.set(cx,cy,0);
    root.updateMatrixWorld(true);
    const local=(p:T.Object3D,x:number,y:number,z:number)=>root.worldToLocal(p.localToWorld(new V(x,y,z)));
    for(let i=0;i<4;i++){
      if(!redrawLeads&&(!moving||!i))continue;

      for(let j=0;j<3;j++){
        const d=(j-1)*1.45;
        const v=(x:number,y:number,z:number)=>local(turret,x,y,z);
        const points=[local(motors[i],-6.6,-27.4,d),local(motors[i],-11,-27.4,d)];
        if(i===3)points.push(v(cx-11,cy+9,d-12),v(cx+4,cy+10,d-23),
          v(cx+12,cy+6,d-23),local(fore,76,-1,d-22),local(fore,26,-1,d-22),
          v(bx-9,by+4,d-23),v(bx-9,by-3,d-30),local(upper,64,1,d-28),local(upper,22,1,d-28),
          v(-9,71,d-30),v(-28,48,d-27),v(-30,45,d+3));
        else if(i===1||i===2)points.push(v(16,62+d,i===1?6:-6),v(i===1?13:20,49+d,i===1?8:-5));
        else points.push(new V(-16,9,d),new V(-19,8,13+d));
        if(i!==0)points.push(v(i===3?-15:i===1?11:21,47+d,26),v(i===3?-17:i===1?11:21,45+d,39));
        // Keep the moving bundle above the stationary acrylic until it
        // clears the stage edge, including at either end of base travel.
        if(i!==0)points.push(new V(13-10*i+d,44,45),new V(13-10*i+d,31,43));
        points.push(new V(13-10*i+d,15,44),new V(13-10*i+d,7,54));
        const wire=cables[i][j];
        flex(wire.geometry,points);
      }
    }
    redrawLeads=false;
    return falling;
  }
  return {root,update,reset(){cargo.reset();reading=undefined;torque=[];},torque:()=>torque,grip:()=>reading,detail,

    dispose(){detail(true);distantShell?.dispose();}
  };
}
