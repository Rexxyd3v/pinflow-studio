import {routeSearch} from './routeSearch.ts';
import {isCarrier} from '../boards/esp/espPins.ts';
import { Vector3 } from 'three';
import { isChassis,lift,deckTop,isHolder,boundsOf,byId,isBuzzer,isBoard,kindOf,jumperSeat,socketPoint,worldPoint,type Layout,type Point,type Wire } from './bench.ts';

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
    const add=(w:number,d:number,top:number,cost:number)=>surfaces.push({x:p.x,z:p.z,w,d,top:top+(p.deck?lift(key,p):0),cost});
    if(isChassis(key))add(w,d,deckTop,0);
    else if(p.deck&&lift(key,p)<deckTop)continue;
    else if(isBoard(key)) add(w,d,8.15,0);
    else if(kind==='sdModule'&&p.holes){
      const center=worldPoint(p,{x:0,z:-.84});
      const side=(p.turn??0)%2;
      surfaces.push({...center,w:side?2.1:12,d:side?12:2.1,top:53+lift(key,p),cost:30});
    }
    else if(kind==='sdModule') add(w,d,4.2,10);
    else if(kind==='dfPlayer') add(w,d,p.holes?14.2:23.2,16);
    else if(kind==='nano') add(w,d,p.holes?21:p.flipped?24:31,16);
    else if(isCarrier(kind)) add(w,d,p.holes||p.flipped?16:26,16);
    else if(kind==='uno') {
      add(w,d,12.5,2.5);
      add(w-4,d-6,16,5);
    } else if(kind==='servo') {
      const centre=worldPoint(p,{x:0,z:-3});
      surfaces.push({...centre,w:(p.turn??0)%2?11:18,d:(p.turn??0)%2?18:11,top:38,cost:15});
    }
    else if(isHolder(kind)) add(w,d,20.5,16);
    else if(kind==='driver')add(w,d,12,16);
    else if(kind==='ttMotor')add(w,d,(p.wheel||p.rearWheel)?45:24,28);
    else if(kind==='wheel')add(w,d,66,55);
    else if(kind==='buck'||kind==='relay') add(w,d,kind==='buck'?13:18,16);
    else if(kind==='diode') add(p.turn&&p.turn%2?2.6:8,p.turn&&p.turn%2?8:2.6,14,12);
    else if(kind==='capacitor') add(3.3,3.3,20,16);
    else if(kind==='ldr') {
      if(!p.holes) add(w,d,7,.6);
      // GL5528 head sits 14 mm above the mount and is 1.77 mm thick.
      add(2.56,2.56,(p.holes?8.12:7.1)+15.77,16);
    }
    else if(kind==='trimmer') {
      if(!p.holes) add(w,d,7,.6);
      add(5,5,19,16);
    }
    else if(isBuzzer(key)) {
      if(!p.holes) add(w,d,7,.6);
      add(6.1,6.1,18,16);
    }
    else if(kind==='lcd') add(w,d,17,18);
    else if(kind==='sonar') {
      const centre=worldPoint(p,{x:0,z:6});
      surfaces.push({...centre,w:(p.turn??0)%2?8:23,d:(p.turn??0)%2?23:8,top:32,cost:16});
    }
    else {
      if(!p.holes) add(w,d,kind==='button'?2.6:7,.6);
      if(kind==='resistor') add((p.turn??0)%2?1.3:4,(p.turn??0)%2?4:1.3,13,5);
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

export function flatRouter(layout:Layout) {
  const blocks=terrain(layout);
  const pins=layout.wires.flatMap(w=>[w.a,w.b]).flatMap(id=>{
    const s=byId.get(id);
    if(!s) return [];
    return [{id,...socketPoint(layout.parts[s.part],s)}];
  });
  const occupied=new Map<string,number>();
  function route(wire:Wire,start:Vector3,end:Vector3) {
    const plugs=pins.filter(p=>p.id!==wire.a && p.id!==wire.b);
    const manual=wire.bends?.length;
    let path:XY[]=[start,...wire.bends??[],end];
    let best=Infinity;
    const score=(trial:XY[])=>{

      let cost=(trial.length-2)*4;
      for(let i=1;i<trial.length;i++) {
        const a=trial[i-1],b=trial[i];
        const length=distance(a,b),steps=Math.min(2048,Math.ceil(length/2));
        cost+=length;
        for(let j=1;j<steps;j++) {
          const x=a.x+(b.x-a.x)*j/steps,z=a.z+(b.z-a.z)*j/steps;
          for(const s of blocks) if(s.cost && Math.abs(x-s.x)<s.w+1.4 && Math.abs(z-s.z)<s.d+1.4) cost+=s.cost;
          for(const p of plugs) if((p.x-x)**2+(p.z-z)**2<5) cost+=12;
          if(occupied.has(cell(x,z))) cost+=8;
        }
      }
      return cost;
    }
    if(!manual){
      for(const trial of candidates(start,end)){
        const cost=score(trial);if(cost<best){best=cost;path=trial;}
      }
      if(best>distance(start,end)*1.35+18){
        const found=routeSearch(start,end,p=>{
          let cost=occupied.has(cell(p.x,p.z))?12:0;
          for(const b of blocks)if(Math.abs(p.x-b.x)<b.w+2&&Math.abs(p.z-b.z)<b.d+2)cost+=b.cost*2;
          for(const plug of plugs)if((plug.x-p.x)**2+(plug.z-p.z)**2<12)cost+=30;
          return cost;
        });
        if(found&&score(found)<best)path=found;
      }
    }
    const points:Vector3[]=[start.clone()];
    const knots:number[]=[];
    const append=(x:number,z:number)=>{
      let y=.85;
      for(const s of blocks) if(Math.abs(x-s.x)<s.w+1.3 && Math.abs(z-s.z)<s.d+1.3)
        y=Math.max(y,s.top+.95);
      for(const p of plugs) if((p.x-x)**2+(p.z-z)**2<5) y=Math.max(y,p.y+14.6);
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
      const radius=Math.min(manual?1.7:4,distance(a,p)*.35,distance(b,p)*.35);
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
      const {direction}=jumperSeat(layout.parts[socket.part],socket);
      if(direction.y<0) continue; // ESP underside elbow is supplied by the scene.
      if(!direction.y) {
        const dir=new Vector3(direction.x,0,direction.z);
        const neck=tip.clone().addScaledVector(dir,2.6);
        if(tip===start) {
          points.splice(1,0,neck);
          knots.forEach((k,i)=>knots[i]=k+1);
        } else points.splice(points.length-1,0,neck);
        continue;
      }
      const first=tip===start;
      const neck=tip.clone();
      neck.y+=1.55;
      if(first) {
        points.splice(1,0,neck);
        knots.forEach((k,i)=>knots[i]=k+1);
      } else points.splice(points.length-1,0,neck);
      for(let i=1;i<points.length-1;i++) {
        const p=points[i],d=distance(p,tip);
        if(d>0 && d<5) p.y=Math.max(p.y,tip.y+1.55+Math.sqrt(d*(5-d)));
      }
    }
    // Ramp up before an edge and back down to the surface after a crossing.
    for(const step of [1,-1]) {
      for(let i=step===1?1:points.length-2;i>0 && i<points.length-1;i+=step) {
        const p=points[i],prev=points[i-step];
        p.y=Math.max(p.y,prev.y-1.45*distance(p,prev));
      }
    }
    // Soften the shoulders of the ramps without dipping into a board or wire.
    const minimum=points.map(p=>p.y);
    for(let pass=0;pass<6;pass++) {
      const previous=points.map(p=>p.y);
      for(let i=1;i<points.length-1;i++)
        points[i].y=Math.max(minimum[i],(previous[i-1]+2*previous[i]+previous[i+1])/4);
    }
    reserve(points);
    return {points,knots};
  }
  function reserve(points:readonly Vector3[]) {
    for(const p of points) {
      for(let x=-1;x<=1;x++) for(let z=-1;z<=1;z++) {
        const key=cell(p.x+x,p.z+z);
        occupied.set(key,Math.max(occupied.get(key)??0,p.y));
      }
    }
  }
  return Object.assign(route,{reserve});
}
