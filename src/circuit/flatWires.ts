import {isStrip} from './pinStrip.ts';
import {isBareSensor,isSensor,isProbeKit,sensors} from '../electronics/sensors.ts';
import {placedBounds,topOf,contactBoxes,dhtMount} from './bench.ts';
import {isTransistor} from '../electronics/transistors.ts';
import {isLogic} from '../electronics/logicIC.ts';
import {resistorPackage} from '../electronics/componentValues.ts';
import {hasLeads,leadShape,leadTypes} from './freeLeads.ts';
import {routeSearch} from './routeSearch.ts';
import {isCarrier} from '../boards/esp/espPins.ts';
import { Vector3,CatmullRomCurve3 } from 'three';
import { chassisSpec,isChassis,lift,deckTop,pirLift,isHolder,boundsOf,byId,isBuzzer,isBoard,isOled,kindOf,jumperSeat,rgbWireGuide,socketPoint,worldPoint,type Layout,type Point,type Wire } from './bench.ts';

type Surface={x:number;z:number;w:number;d:number;top:number;cost:number};
type XY=Pick<Point,'x'|'z'>;
const distance=(a:XY,b:XY)=>Math.hypot(b.x-a.x,b.z-a.z);
const cell=(x:number,z:number)=>Math.round(x)+','+Math.round(z);

// Height and routing cost are independent. A breadboard supports a jumper,
// whereas a lens, screen or actuator should be avoided even if it can be crossed.
function terrain(layout:Layout) {
  const surfaces:Surface[]=[];
  for(const [key,p] of Object.entries(layout.parts)) {
    if(p.hidden) continue;
    const kind=kindOf(key);
    const [w,d]=boundsOf(key,p.turn);
    const add=(w:number,d:number,top:number,cost:number)=>surfaces.push({x:p.x,z:p.z,w,d,top:top+(p.deck||p.rise?lift(key,p):0),cost});
    if(kind==='lBridge'||kind==='tbBridge'||kind==='pcaPwm'||kind==='tft'||kind==='boost'){
      const center=kind==='tft'&&p.holes?worldPoint(p,{x:0,z:26}):p;
      surfaces.push({x:center.x,z:center.z,w,d,top:topOf(key,p),cost:18});
    }
    else if(isStrip(kind)){
      const [width,depth]=placedBounds(key,p);
      add(width,depth,topOf(key,p)-lift(key,p),14);
    }
    else if(kind==='router'){
      add(w,d,39,60);
      const back=worldPoint(p,{x:0,z:-60});
      surfaces.push({...back,w:(p.turn??0)%2?9:w,d:(p.turn??0)%2?d:9,top:194+lift(key,p),cost:90});
    }
    else if(kind==='waterTank')add(w,d,56,60);
    else if(kind==='waterHose'){
      if(!p.pumpId&&!p.outletId)add(w,d,8.2,10);
    }
    else if(kind==='waterPump'){
      contactBoxes(key,p).forEach((box,i)=>surfaces.push({...box,top:i?4:lift(key,p)+48,cost:20}));
    }
    else if(kind==='irRemote')add(w,d,7.5,50);
    else if(kind==='keypad')contactBoxes(key,p).forEach((box,i)=>
      surfaces.push({...box,top:(i?3.3:1.4)+lift(key,p),cost:i?8:50}));
    else if(kind==='scalePan'||kind==='scaleBase')add(w,d,topOf(key,p)-lift(key,p),30);
    else if(kind==='conveyor')contactBoxes(key,p).forEach((box,i)=>
      surfaces.push({...box,top:i?60:65,cost:50}));
    else if(kind==='parcel')add(w,d,54,45);
    else if(isChassis(key))add(w,d,deckTop,0);
    // The axle sits under the deck, but the tread sweeps above it.
    // Reserve the full rotating envelope, including the jumper insulation.
    else if(kind==='wheel')add(w+.65,d+.65,66,55);
    else if(p.deck&&lift(key,p)<deckTop)continue;
    else if(isBoard(key)) add(w,d,8.15,0);
    else if(kind==='dhtBlue'&&p.holes){
      const [box]=contactBoxes(key,p);
      surfaces.push({...box,top:dhtMount.top+lift(key,p),cost:30});
    }
    else if(kind==='sdModule'&&p.holes){
      const center=worldPoint(p,{x:0,z:-.84});
      const side=(p.turn??0)%2;
      surfaces.push({...center,w:side?2.1:12,d:side?12:2.1,top:53+lift(key,p),cost:30});
    }
    else if(kind==='sdModule') add(w,d,4.2,10);
    else if(isProbeKit(kind))contactBoxes(key,p).forEach((box,i)=>
      surfaces.push({...box,top:lift(key,p)+(i===0?8:i===2?2.6:5.1),cost:14}));
    else if(isSensor(kind)&&!isBareSensor(kind))add(w,d,sensors[kind].height+(kind==='pir'?pirLift(layout.wires.some(wire=>byId.get(wire.a)?.part===key||byId.get(wire.b)?.part===key)):0),14);
    else if((isTransistor(kind)||isBareSensor(kind))&&p.holes){
      const {halfWidth:x,halfDepth:z}=leadShape(kind,p),s=leadTypes[kind],turned=(p.turn??0)%2;
      add(turned?z:x,turned?x:z,s.seated+s.top,15);
    }
    else if(isLogic(kind)) add(w,d,p.holes?11.8:20.8,10);
    else if(kind==='stepStick'||kind==='dfPlayer') add(w,d,p.holes?14.2:23.2,16);
    else if(kind==='nano') add(w,d,p.holes?21:p.flipped?24:31,16);
    else if(isCarrier(kind)) add(w,d,p.holes||p.flipped?16:26,16);
    else if(kind==='uno'||kind==='unoWifi'||kind==='mega') {
      add(w,d,12.5,2.5);
      add(w-4,d-6,16,5);
    } else if(kind==='servo') {
      const boxes=contactBoxes(key,p),body=boxes[0],plug=boxes.at(-1)!;
      if(p.armJoint===undefined&&(!layout.arm||layout.parts.armBase||!/^servo[234]?$/.test(key)))surfaces.push({...body,top:38+lift(key,p),cost:15});
      surfaces.push({...plug,top:3.3+lift(key,p),cost:10});
    }
    else if(isHolder(kind)) add(w,d,20.5,16);
    else if(kind==='driver')add(w,d,12,16);
    else if(kind==='ttMotor')add(w,d,(p.wheel||p.rearWheel)?45:24,28);
    else if(kind==='buck'||kind==='relay') add(w,d,kind==='buck'?13:18,16);
    else if(!p.holes&&hasLeads(kind)){
      const shape=leadShape(kind,p,true);
      const cross=(p.turn??0)%2;
      const {halfWidth:half,halfDepth:depth}=shape;
      add(cross?depth:half,cross?half:depth,shape.top,14);
    }
    else if(kind==='diode'){
      const s=leadShape('diode',p),d=s.halfDepth,cross=(p.turn??0)%2;
      add(cross?d:8,cross?8:d,leadTypes.diode.seated+s.top-s.height,12);
    }
    else if(kind==='capacitor') add(3.3,3.3,20,16);
    else if(kind==='ldr') {
      // GL5528 head sits 14 mm above the mount and is 1.77 mm thick.
      add(2.56,2.56,(p.holes?8.12:7.1)+15.77,16);
    }
    else if(kind==='trimmer') {
      add(5,5,19,16);
    }
    else if(isBuzzer(key)) {
      add(6.1,6.1,18,16);
    }
    else if(kind==='oled'||kind==='oledSpi'){
      const center=worldPoint(p,{x:0,z:p.holes?11.45:0});
      surfaces.push({...center,w:13.5,d:13.5,top:(p.holes?14.4:23.4)+lift(key,p),cost:20});
    }
    else if(kind==='lcd') add(w,d,17,18);
    else if(kind==='sonar') {
      const centre=worldPoint(p,{x:0,z:6});
      surfaces.push({...centre,w:(p.turn??0)%2?8:23,d:(p.turn??0)%2?23:8,top:32+lift(key,p),cost:16});
    }
    else {
      if(kind==='resistor'){
        const body=resistorPackage(p.resistorWatts),cross=(p.turn??0)%2;
        const half=body.length/2+.2,radius=body.diameter/2+.1;
        add(cross?radius:half,cross?half:radius,(p.holes?11:10)+radius,5);
      }
      else if(kind==='button') add(3.2,3.2,p.holes?15:9,12);
      else add(3,3,21,15);
    }
  }
  return surfaces;
}

// Rounded rectangular routes, with a short diagonal fan-out for parallel pins.
function candidates(a:XY,b:XY) {
  const paths:XY[][]=[[a,b]];
  const dx=Math.abs(b.x-a.x),dz=Math.abs(b.z-a.z);
  if(dx>2 && dz>2) paths.push([a,{x:a.x,z:b.z},b],[a,{x:b.x,z:a.z},b]);
  for(const axis of ['x','z'] as const) {
    const other=axis==='x'?'z':'x';
    if(Math.abs(a[other]-b[other])<2) continue;
    const lo=Math.min(a[axis],b[axis]),hi=Math.max(a[axis],b[axis]);
    const lanes=[lo-5,hi+5,lo-10,hi+10,lo-17,hi+17];
    if(hi-lo>6) lanes.push((hi+lo)/2,lo+3,hi-3);
    for(const lane of lanes) paths.push([a,{x:a.x,z:a.z,[axis]:lane},{x:b.x,z:b.z,[axis]:lane},b]);
  }
  return paths;
}

// The side-facing plug and the bend after it must fit *before* the PCB
// edge. Checking the middle of the cable alone misses the entire elbow.
export function wireEnd(layout:Layout,wire:Wire,id:string){
  const socket=byId.get(id);
  const base=socket&&layout.parts[socket.part];
  if(!socket||!base)return;
  const seat=jumperSeat(base,socket);
  const dir=seat.direction;
  // A shared screw cage takes stripped ends instead of overlapping plug
  // housings. Pack the conductors in the local plane of the terminal mouth.
  let shared=false;
  if(socket.entry==='clamp'){
    let count=0,slot=0;
    for(const other of layout.wires)if(other.a===id||other.b===id){
      if(other===wire||other.a===wire.a&&other.b===wire.b)slot=count;
      count++;
    }
    if(count>1){
      shared=true;
      const cols=Math.ceil(Math.sqrt(count)),rows=Math.ceil(count/cols);
      const pitch=Math.min(1.76,2.1/(cols-1));
      const width=Math.min(cols,count-Math.floor(slot/cols)*cols);
      const side=(slot%cols-(width-1)/2)*pitch;
      seat.x+=dir.z*side;seat.z-=dir.x*side;
      seat.y+=((rows-1)/2-Math.floor(slot/cols))*pitch;
    }
  }
  // A bare conductor can enter a socket, drilled pad or screw terminal.
  // Exposed male headers still need a female adapter.
  const bare=shared||socket.leg!==undefined||kindOf(socket.part)==='loadCell'||!!wire.solid&&!seat.female;
  let space=Infinity;
  // A single row of downward headers exits towards the short PCB edge.
  // Splitting the row laterally puts the middle wire inside its neighbours.
  const singleRow=kindOf(socket.part)==='tft'||isOled(kindOf(socket.part))||kindOf(socket.part)==='pir';
  const outward=dir.y<0?worldPoint({...base,x:0,z:0},singleRow?{x:0,z:-1}:isLogic(kindOf(socket.part))?{x:0,z:Math.sign(socket.z)}:{x:Math.sign(socket.x),z:0}):dir;
  const exitY=dir.y<0?lift(socket.part,base)+1.35:seat.y;
  if(dir.y<=0)for(const [key,p] of Object.entries(layout.parts)){
    if(p.hidden||!isBoard(key)||key===socket.part)continue;
    const bottom=lift(key,p);
    if(exitY>bottom+9.5||exitY+6<bottom)continue;
    const [w,d]=boundsOf(key,p.turn);
    const x=p.x-seat.x,z=p.z-seat.z;
    if(Math.abs(x*outward.z-z*outward.x)>(outward.x?d:w)+1.5)continue;
    const near=x*outward.x+z*outward.z-(outward.x?w:d);
    if(near>=0)space=Math.min(space,near);
  }
  const compact=kindOf(socket.part)==='hxAmp'&&base.support&&kindOf(base.support)==='scaleBase';
  const length=bare?(dir.y ? .58 : 1.35):compact?8.6:13.4;
  // The shell is rigid. Only the bend radius can change near a PCB.
  const missing=dir.y===0?Math.max(0,length+1.55-space):0;
  const underReach=Math.min(singleRow?6.6:4.4,Math.max(.5,space-1.5));
  const elbow=Math.min(bare?2:4.8,Math.max(.1,space-length-1.45));
  const tip=new Vector3(seat.x+dir.x*length,seat.y+dir.y*length,seat.z+dir.z*length);
  return {seat,tip,length,elbow,bare,underReach,outward,missing,compact,extension:Math.max(0,space-length-elbow-1.45)};
}

// Keep older designs editable. A constrained end can be moved away from an
// obstacle, but a new connection must fit the full shell and wire radius.
export function plugConflict(layout:Layout,previous?:Layout){
  for(const wire of layout.wires)for(const id of [wire.a,wire.b]){
    const end=wireEnd(layout,wire,id);
    if(!end||end.missing<.001)continue;
    const old=previous?.wires.find(w=>w.a===id||w.b===id);
    if(previous&&old&&(wireEnd(previous,old,id)?.missing??0)>=end.missing-.001)continue;
    return id+' · Move the board '+(Math.ceil(end.missing*10)/10)+' mm farther from the plug';
  }
}

// Bucket padded footprints once per routing pass. A cable sample only
// checks nearby objects. Preserve insertion order and exact clearance tests.
function nearby<T extends XY>(items:T[],pad:number,size?:(item:T)=>[number,number]){
  if(items.length<12)return (_x:number,_z:number)=>items;
  const cells=new Map<number,Map<number,T[]>>(),empty:T[]=[];
  const index=(v:number)=>Math.floor(v/16);
  for(const item of items){
    const [w,d]=size?size(item):[0,0];
    for(let i=index(item.x-w-pad);i<=index(item.x+w+pad);i++){
      let column=cells.get(i);
      if(!column)cells.set(i,column=new Map());
      for(let j=index(item.z-d-pad);j<=index(item.z+d+pad);j++){
        let bucket=column.get(j);
        if(!bucket)column.set(j,bucket=[]);
        bucket.push(item);
      }
    }
  }
  return (x:number,z:number)=>cells.get(index(x))?.get(index(z))??empty;
}

// Sample only nearby cable spans. At a crossing, displace a short section
// along the common normal instead of pushing each vertex to a different
// side of the obstacle. Preserve both connector tips and user bends.
function cableLanes(){
  type Sample={p:Vector3;axis:Vector3};
  const cells=new Map<number,Sample[]>();
  const cellId=(x:number,z:number)=>Math.floor(x/4)*1048576+Math.floor(z/4);
  const sample=(points:Vector3[])=>{
    const curve=jumperCurve(points);
    return curve.getSpacedPoints(Math.min(8192,Math.max(8,Math.ceil(curve.getLength()/.75))));
  };
  function reserve(points:Vector3[]){
    const path=sample(points);
    path.forEach((p,i)=>{
      const axis=new Vector3().subVectors(path[Math.min(i+1,path.length-1)],path[Math.max(0,i-1)]).normalize();
      const key=cellId(p.x,p.z);
      let bucket=cells.get(key);
      if(!bucket)cells.set(key,bucket=[]);
      bucket.push({p,axis});
    });
  }
  function separate(points:Vector3[],floor?:(p:Vector3)=>number,knots?:number[]){
    if(!cells.size)return;
    const path=sample(points);
    // Map bend handles by distance along the route, even on self-crossing runs.
    const mapped:number[]=[];
    if(knots?.length){
      let length=0;
      for(let i=1;i<points.length;i++){
        length+=points[i].distanceTo(points[i-1]);
        if(i===knots[mapped.length])mapped.push(length);
      }
      if(!length||mapped.length!==knots.length)return;
      for(let i=0;i<mapped.length;i++)mapped[i]=Math.round(mapped[i]/length*(path.length-1));
    }
    let changed=false;
    const delta=new Vector3(),normal=new Vector3();
    for(let pass=0;pass<10;pass++){
      let clear=true;
      for(let i=1;i<path.length-1;i++){
        const p=path[i];
        let hit:Sample|undefined,best=1.82**2;
        for(let x=-4;x<=4;x+=4)for(let z=-4;z<=4;z+=4){
          const bucket=cells.get(cellId(p.x+x,p.z+z));
          if(bucket)for(const s of bucket){
            const d=s.p.distanceToSquared(p);
            if(d<best){best=d;hit=s;}
          }
        }
        if(!hit)continue;
        clear=false;
        changed=true;
        delta.subVectors(p,hit.p);
        normal.subVectors(path[i+1],path[i-1]).normalize().cross(hit.axis);
        if(normal.lengthSq()<.04)normal.copy(delta).addScaledVector(hit.axis,-delta.dot(hit.axis));
        if(normal.lengthSq()<1e-8){
          // Coincident parallel runs need an offset normal to the cable.
          normal.set(0,1,0);
          if(Math.abs(hit.axis.y)>.9)normal.set(1,0,0);
          normal.addScaledVector(hit.axis,-normal.dot(hit.axis));
        }
        normal.normalize();
        if(normal.dot(delta)<0)normal.negate();
        const push=1.94-normal.dot(delta);
        for(let j=Math.max(1,i-7);j<=Math.min(path.length-2,i+7);j++){
          const weight=(1+Math.cos((j-i)*Math.PI/8))*.5;
          path[j].addScaledVector(normal,weight*push);
          if(floor)path[j].y=Math.max(path[j].y,floor(path[j]));
        }
      }
      if(clear)break;
    }
    if(changed){
      points.splice(0,points.length,...path);
      if(knots)knots.splice(0,knots.length,...mapped);
    }
  }
  return {reserve,separate};
}

export function flatRouter(layout:Layout) {
  const lanes=cableLanes();
  const blocks=terrain(layout);
  const columns=new Map<string,{id:string;y:number;limit:number}[]>();
  const pins=layout.wires.flatMap(w=>[w.a,w.b].flatMap(id=>{
    const s=byId.get(id);
    if(!s) return [];
    const base=layout.parts[s.part];
    if(!base)return [];
    const {seat,length:reach,elbow,extension}=wireEnd(layout,w,id)!;
    const d=seat.direction;
    if(!d.y&&s.entry!=='clamp'){
      const column=s.part+' '+cell(seat.x,seat.z);
      const row=columns.get(column)??[];
      row.push({id,y:seat.y,limit:extension});
      columns.set(column,row);
    }
    // The full plug housing occupies a segment, not a point at the socket.
    const length=d.y===0?Math.ceil(reach+elbow):0;
    return Array.from({length:length+1},(_,n)=>({id,x:seat.x+d.x*n,z:seat.z+d.z*n,
      y:seat.y+Math.max(0,d.y)*reach+(n>reach?elbow:0)}));
  }));
  // On vertical headers, lower sockets need longer exits so their
  // elbows rise behind, rather than through, the next socket's cable.
  const reachByPin=new Map<string,number>();
  for(const row of columns.values())if(row.length>1){
    row.sort((a,b)=>b.y-a.y);
    row.forEach(({id,limit},i)=>reachByPin.set(id,Math.min(limit,i*2.65)));
  }
  const surfaces=nearby(blocks,2,s=>[s.w,s.d]);
  const contacts=nearby(pins,3.5);
  const occupied=new Map<string,number>();
  function route(wire:Wire,tipA:Vector3,tipB:Vector3,raised=false) {
    // Begin the path beyond the strain relief, so a wire going back over
    // the plug can roll up and around instead of reversing inside the cap.
    function exit(id:string,tip:Vector3){
      const socket=byId.get(id);
      if(!socket)return {anchor:tip,lead:[] as Vector3[]};
      const {seat,elbow}=wireEnd(layout,wire,id)!;
      const dir=seat.direction;
      if(dir.y)return {anchor:tip,lead:[] as Vector3[]};
      const scale=elbow/4.8;
      const ext=reachByPin.get(id)??0;
      const at=(r:number,y:number)=>new Vector3(tip.x+dir.x*(r*scale+ext),tip.y+y*scale,tip.z+dir.z*(r*scale+ext));
      const lead=[tip.clone(),at(2,0),at(3.1,.22),at(4,.88),at(4.6,1.85),at(4.8,3)];
      return {lead,anchor:at(4.8,4.2)};
    }
    const head=exit(wire.a,tipA),tail=exit(wire.b,tipB);
    const start=head.anchor,end=tail.anchor;

    const manual=wire.bends?.length;
    let path:XY[]=[start,...wire.bends??[],end];
    let best=Infinity;
    const score=(trial:XY[])=>{

      let cost=(trial.length-2)*4;
      for(let i=1;i<trial.length;i++) {
        const a=trial[i-1],b=trial[i];
        const length=distance(a,b),steps=Math.min(2048,Math.ceil(length/2));
        cost+=length;
        if(cost>=best)return cost;
        for(let j=1;j<steps;j++) {
          const x=a.x+(b.x-a.x)*j/steps,z=a.z+(b.z-a.z)*j/steps;
          if(cost>=best)return cost;
          for(const s of surfaces(x,z)) if(s.cost && Math.abs(x-s.x)<s.w+1.4 && Math.abs(z-s.z)<s.d+1.4) cost+=s.cost;
          for(const p of contacts(x,z)) if(p.id!==wire.a&&p.id!==wire.b){
            const gap=(p.x-x)**2+(p.z-z)**2;
            // A neighbour's wire must leave its housing before it can bend.
            if(gap<5)cost+=gap<3.6?160:12;
          }
          if(occupied.has(cell(x,z))) cost+=8;
        }
      }
      return cost;
    }
    if(!manual&&!raised){
      for(const trial of candidates(start,end)){
        const cost=score(trial);if(cost<best){best=cost;path=trial;}
      }
      if(best>distance(start,end)*1.35+18){
        const found=routeSearch(start,end,p=>{
          let cost=occupied.has(cell(p.x,p.z))?12:0;
          for(const b of surfaces(p.x,p.z))if(Math.abs(p.x-b.x)<b.w+2&&Math.abs(p.z-b.z)<b.d+2)cost+=b.cost*2;
          for(const plug of contacts(p.x,p.z))if(plug.id!==wire.a&&plug.id!==wire.b&&(plug.x-p.x)**2+(plug.z-p.z)**2<12)cost+=30;
          return cost;
        });
        if(found&&score(found)<best)path=found;
      }
    }
    const points:Vector3[]=[start.clone()];
    const knots:number[]=[];
    const append=(x:number,z:number)=>{
      const near=Math.min(distance({x,z},start),distance({x,z},end));
      const peak=Math.max(32,start.y+6,end.y+6);
      const span=distance(start,end);
      const low=start.y+(end.y-start.y)*distance(start,{x,z})/Math.max(.001,distance(start,{x,z})+distance(end,{x,z}));
      let y=raised?Math.min(peak,low+2+near*Math.max(1.6,2*(peak-low)/Math.max(span,8))):.85;
      for(const s of surfaces(x,z)) if(Math.abs(x-s.x)<s.w+1.3 && Math.abs(z-s.z)<s.d+1.3)
        y=Math.max(y,s.top+.95);
      for(const p of contacts(x,z)) if(p.id!==wire.a&&p.id!==wire.b&&(p.x-x)**2+(p.z-z)**2<5) y=Math.max(y,p.y+4.2);
      y=Math.max(y,(occupied.get(cell(x,z))??-2)+1.8);
      points.push(new Vector3(x,y,z));
    };
    const lineTo=(to:XY)=>{
      const a=points.at(-1)!;
      const steps=Math.min(4096,Math.ceil(distance(a,to)/1.1));
      for(let j=1;j<=steps;j++) append(a.x+(to.x-a.x)*j/steps,a.z+(to.z-a.z)*j/steps);
    };
    for(let i=1;i<path.length-1;i++) {
      const p=path[i],a=path[i-1],b=path[i+1];
      const radius=Math.min(wire.solid?1.25:manual?1.7:4,distance(a,p)*.35,distance(b,p)*.35);
      const inset=(q:XY)=>{const t=radius/(distance(q,p)||1);return {x:p.x+(q.x-p.x)*t,z:p.z+(q.z-p.z)*t};};
      const left=inset(a),right=inset(b);
      lineTo(left);
      for(let j=1;j<=6;j++) {
        const t=j/6,u=1-t;
        append(u*u*left.x+2*t*u*p.x+t*t*right.x,u*u*left.z+2*t*u*p.z+t*t*right.z);
        if(j===3 && manual) knots.push(points.length-1);
      }
    }
    lineTo(end);
    if(points.length===1) points.push(end.clone());
    points[points.length-1]=end.clone();
    // Leave the full-size housings vertically, then roll over each shoulder.
    // Side-facing headers already extend horizontally beyond their modules.
    for(const [id,tip] of [[wire.a,start],[wire.b,end]] as const) {
      const socket=byId.get(id);
      if(!socket) continue;
      const {seat:{direction},bare}=wireEnd(layout,wire,id)!;
      if(direction.y<0) continue; // ESP underside elbow is supplied by the scene.
      // The side-facing elbow now exits upwards too.
      const first=tip===start;
      const neck=tip.clone();
      neck.y+=bare ? .32 : 1.55;
      if(first) {
        points.splice(1,0,neck);
        knots.forEach((k,i)=>knots[i]=k+1);
      } else points.splice(points.length-1,0,neck);
      for(let i=1;i<points.length-1;i++) {
        const p=points[i],d=distance(p,tip);
        if(bare)continue;
        if(d>0 && d<5) p.y=Math.max(p.y,tip.y+1.55+Math.sqrt(d*(5-d)));
      }
    }
    // Ramp up before an edge and back down to the surface after a crossing.
    for(const step of [1,-1]) {
      for(let i=step===1?1:points.length-2;i>0 && i<points.length-1;i+=step) {
        const p=points[i],prev=points[i-step];
        if(distance(p,prev)>0)p.y=Math.max(p.y,prev.y-1.45*distance(p,prev));
      }
    }
    // Soften the shoulders of the ramps without dipping into a board or wire.
    // Preserve the short straight tail leading out of the housing.
    const minimum=points.map(p=>p.y);
    for(let pass=0;pass<10;pass++) {
      const previous=points.map(p=>p.y);
      for(let i=1;i<points.length-1;i++)
        if(distance(points[i],start)>.01&&distance(points[i],end)>.01)points[i].y=Math.max(minimum[i],(previous[i-1]+2*previous[i]+previous[i+1])/4);
    }
    points.unshift(...head.lead);
    points.push(...tail.lead.reverse());
    for(let i=0;i<knots.length;i++)knots[i]+=head.lead.length;
    lanes.separate(points,p=>{
      if(distance(p,start)<3||distance(p,end)<3)return p.y;
      let min=.85;
      for(const s of surfaces(p.x,p.z))
        if(Math.abs(p.x-s.x)<s.w+.85&&Math.abs(p.z-s.z)<s.d+.85)min=Math.max(min,s.top+.9);
      return min;
    },knots);
    reserve(points);
    return {points,knots};
  }
  // A floating jumper is always last. Its moving tail should never claim
  // lanes on the next pointer event.
  let transient=false;
  function reserve(points:readonly Vector3[]) {
    if(transient)return;
    if(points.length>=2)lanes.reserve(points.slice());
    const mark=(px:number,py:number,pz:number)=>{
      for(let x=-1;x<=1;x++) for(let z=-1;z<=1;z++) {
        const key=cell(px+x,pz+z);
        occupied.set(key,Math.max(occupied.get(key)??0,py));
      }
    };
    // Motor leads and connector elbows can have sparse control points.
    // Reserve the span as well, including the height where two wires cross.
    for(let i=0;i<points.length;i++){
      const a=points[i],b=points[i+1];
      mark(a.x,a.y,a.z);
      if(!b)break;
      const count=Math.min(4096,Math.ceil(Math.max(Math.abs(a.x-b.x),Math.abs(a.z-b.z))/1.1));
      for(let j=1;j<count;j++){
        const t=j/count;
        mark(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t,a.z+(b.z-a.z)*t);
      }
    }
  }
  return Object.assign(route,{reserve,separate:lanes.separate,preview(){transient=true;}});
}

// Both the renderer and the loss model follow the same 3D centreline,
// including the underside bends and the special chassis motor harness.
export function jumperPath(next:Layout,wire:Wire,route:ReturnType<typeof flatRouter>,preview?:Vector3){
  function exit(id:string){
    const socket=byId.get(id);
    const profile=wireEnd(next,wire,id);
    const d=profile?.seat.direction;
    const dir=d?new Vector3(d.x,d.y,d.z):new Vector3(0,1,0);
    const point=preview??new Vector3();
    const tip=profile?.tip??point.clone();
    if(socket&&profile?.compact){
      const amp=next.parts[socket.part];
      const side=worldPoint({...amp,x:0,z:0},{x:Math.sign(socket.x),z:0});
      const at=(r:number,h:number)=>new Vector3(tip.x+side.x*r,tip.y+h,tip.z+side.z*r);
      // Low-profile sockets and a right-angle turn under the clear pan.
      const elbow=[tip,at(.25,1.4),at(1.35,2.63),at(3.2,3.1)];
      if(socket.x>0)elbow.push(at(15,3),at(26,2.5));
      return {tip:at(socket.x>0?32:5,2.47),dir:new Vector3(side.x,0,side.z),elbow};
    }
    if(socket && dir.y<0) {
      // Bend the flexible tail under the board, then route outside the row.
      const p=next.parts[socket.part];
      const lateral=profile!.outward;
      const side=new Vector3(lateral.x,0,lateral.z);
      const h=lift(socket.part,p);
      const reach=profile!.underReach;
      const elbow=[tip,tip.clone().setY(h+2.6),tip.clone().addScaledVector(side,Math.min(1.3,reach*.5)).setY(h+1.35)];
      return {tip:tip.clone().addScaledVector(side,reach).setY(h+1.35),dir:side,elbow};
    }
    return {tip,dir,elbow:[]};
  }
  const left=exit(wire.a),right=exit(wire.b);
  const start=left.tip,finish=right.tip;
  const flat=wire.flat??next.flat??wire.solid;
  // Soldered TT leads pass through the long bumper slot to the
  // underside. Keep loose motors and manually bent jumpers editable.
  const source=byId.get(wire.a),dest=byId.get(wire.b);
  const mountedAmp=[source,dest].find(s=>s&&kindOf(s.part)==='hxAmp'&&
    kindOf(next.parts[s.part].support??'')==='scaleBase');
  if(mountedAmp&&source&&dest&&!wire.bends?.length&&
    kindOf((mountedAmp===source?dest:source).part)!=='loadCell'){
    const root=next.parts[next.parts[mountedAmp.part].support!];
    const amp=mountedAmp===source?left:right,other=mountedAmp===source?right:left;
    const local=(x:number,y:number,z:number)=>{
      const p=worldPoint(root,{x,z});
      return new Vector3(p.x,lift(next.parts[mountedAmp.part].support!,root)+y,p.z);
    };
    const index=mountedAmp.id.split(' ').at(-1)??'';
    const lane=['VCC','GND','DT','SCK'].indexOf(index);
    const x=-27+Math.max(0,lane)*2;
    const edge=local(x,15.4,65);
    const points=[amp.tip,...amp.elbow.slice(1),local(x,15.4,43),local(x,15.4,56),edge,
      other.tip,...other.elbow.slice().reverse()];
    if(mountedAmp!==source)points.reverse();
    const lanes=jumperCurve(points).getSpacedPoints(100);
    route.reserve(lanes);
    return {points,lanes,knots:[] as number[],motorLead:false};
  }
  if(source&&dest&&!wire.bends?.length){
    const reverse=kindOf(source.part)==='hxAmp';
    const [cell,amp]=reverse?[dest,source]:[source,dest];
    const beam=next.parts[cell.part],module=next.parts[amp.part];
    if(kindOf(cell.part)==='loadCell'&&kindOf(amp.part)==='hxAmp'&&amp.x<0&&beam.support&&
      beam.support===module.support&&kindOf(beam.support)==='scaleBase'){
      const root=next.parts[beam.support];
      const at=(x:number,y:number,z:number)=>{
        const p=worldPoint(root,{x,z});
        return new Vector3(p.x,lift(cell.part,beam)+y,p.z);
      };
      const lead=reverse?finish:start,plug=reverse?left:right;
      const lane=cell.x/3.81;
      const points=[lead,at(cell.x,2.25,44),at(cell.x-1,3.7,46+lane),
        at(-6+lane*2.55,7.1,45+lane),at(-8+lane*1.65,10.7,39+lane),
        at(-7+lane*1.35,13.1,30-amp.z),
        plug.tip,...plug.elbow.slice().reverse()];
      if(reverse)points.reverse();
      const lanes=jumperCurve(points).getSpacedPoints(70);
      route.reserve(lanes);
      return {points,lanes,knots:[] as number[],motorLead:false};
    }
  }
  const motor=dest&&next.parts[dest.part],driver=source&&next.parts[source.part];
  if(source&&dest&&kindOf(source.part)==='driver'&&source.entry==='clamp'&&kindOf(dest.part)==='ttMotor'
    &&motor?.deck&&driver?.deck===motor.deck&&!wire.bends?.length){
    const frame=next.parts[motor.deck];
    const sign=(driver.turn??0)===(frame.turn??0)?-1:1;
    const side=source.z;
    const local=(x:number,y:number,z:number)=>{
      const p=worldPoint(frame,{x,z});
      return new Vector3(p.x,y,p.z);
    };
    const spec=chassisSpec(kindOf(motor.deck));
    const slot=sign*spec.slot;
    const lane=sign<0?24+side:21-side;
    const dir=right.dir;
    const contact=socketPoint(next.parts[dest.part],dest,true);
    const anchor=new Vector3(contact.x,contact.y,contact.z);
    const row=side<0?-1:1;
    const offset=dest.id.endsWith('+')?1.2:-1.2;
    const low=29+offset+(sign>0?row*2.8:0);
    // Run inside the encoder discs until the wires turn out to the motor cans.
    const channel=(spec.motorZ-22)*row+offset;
    const points=[start,start.clone().addScaledVector(left.dir,4),local(slot*.98,53,lane),
      local(slot,48,lane),local(slot,43,lane),local(slot*.94,low,lane),
      local(slot*.75,low,channel),local(slot*.3,low,channel),
      anchor.clone().addScaledVector(dir,5).setY(29+offset*2.25),anchor.clone().addScaledVector(dir,2.5),anchor];
    route.separate(points);
    const samples=jumperCurve(points).getSpacedPoints(120);
    route.reserve(samples);
    return {points,lanes:samples,knots:[] as number[],motorLead:true};
  }
  let bends=wire.bends;
  if(!flat&&!bends?.length){
    const from=rgbWireGuide(next,wire.a,finish);
    const to=rgbWireGuide(next,wire.b,start);
    if(from||to)bends=[...(from?[from]:[]),...(to&&source?.part!==dest?.part?[to]:[])];
  }
  const {points,knots}=route({...wire,bends},start,finish,!flat);
  points.unshift(...left.elbow);
  points.push(...right.elbow.reverse());
  return {points,lanes:points,knots:wire.bends?.length?knots.map(n=>n+left.elbow.length):[],motorLead:false};
}

export function jumperCurve(points:Vector3[]){
  const path=new CatmullRomCurve3(points);
  path.arcLengthDivisions=Math.min(8192,Math.max(200,points.length*4));
  return path;
}
