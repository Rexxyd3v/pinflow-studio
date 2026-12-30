import {kindOf,localPoint,worldPoint,type Layout,type Point} from '../circuit/bench.ts';
import {sensorValues,tcrtSpec} from '../electronics/sensors.ts';
import type {Pose} from './robotMotion.ts';
import {customCourse,type TrackDesign,type Course,type TrackSample} from './trackDesign.ts';
import type {MatSize} from '../circuit/mat.ts';

// Tangent points of the straights are derived from the bend radii, in mm.
// Travel starts along the lower straight toward -X. Both optics and paint
// use the same sampled path, including the reverse bends.
type Corner=[x:number,z:number,radius:number];
const circuit:Corner[]=[
  [-755,462,154],[-755,154,154],[-215,154,154],[-215,-154,154],
  [-755,-154,154],[-755,-462,154],[-290,-462,186],
  [-12,-142,167],[182,-142,167],[402,-462,185],
  [755,-462,195],[755,105,156],[389,105,175],[190,462,168],
];
const compact:Corner[]=[
  [-458,248,170],[-458,-248,150],[-225,-248,164],
  [0,6,170],[222,-248,168],[458,-248,150],[458,40,155],[232,248,168]
];
function layoutCorners(size:MatSize){
  const small=size==='60x40'||size==='90x60'||size==='120x80';
  const scale=size==='60x40' ? .39 : size==='90x60' ? .68 : 1;
  const corners=small?compact:circuit;
  return {corners,scale,small};
}
export function templateTrack(size:MatSize):TrackDesign{
  const {corners,scale}=layoutCorners(size);
  return {points:corners.map(([x,z])=>({x:x*scale,z:z*scale})),closed:true,width:16.6};
}
function course(size:MatSize):Course{
  const {corners,scale,small}=layoutCorners(size);
  const path:TrackSample[]=[];
  corners.forEach(([x,z,r],i)=>{
    const [ax,az]=corners[(i+corners.length-1)%corners.length], [bx,bz]=corners[(i+1)%corners.length];
    const a=Math.atan2(z-az,x-ax),b=Math.atan2(bz-z,bx-x);
    const sweep=Math.atan2(Math.sin(b-a),Math.cos(b-a));
    const bend=Math.sign(sweep),trim=r*Math.tan(Math.abs(sweep)/2);
    const cx=x-trim*Math.cos(a)-bend*r*Math.sin(a);
    const cz=z-trim*Math.sin(a)+bend*r*Math.cos(a);
    const steps=Math.ceil(Math.abs(sweep)*r*scale/6);
    for(let j=0;j<=steps;j++){
      const angle=a+sweep*j/steps, nx=-Math.sin(angle),nz=Math.cos(angle);
      const at={x:(cx-bend*r*nx)*scale,z:(cz-bend*r*nz)*scale,nx,nz,bend};
      const last=path.at(-1);
      if(!last||Math.hypot(at.x-last.x,at.z-last.z)>.001)path.push(at);
    }
  });
  const start={x:small?0:-286,z:corners[0][1]*scale};
  return {path,start,closed:true,line:8.3,verge:Math.min(80,108*scale)};
}
const courses=new Map<MatSize,ReturnType<typeof course>>();
const variants=new WeakMap<TrackDesign,Map<MatSize,Course>>();
export function lineTrack(size:MatSize='full',design?:TrackDesign):Course{
  if(!courses.has(size))courses.set(size,course(size));
  const preset=courses.get(size)!;
  if(!design)return preset;
  let sizes=variants.get(design);
  if(!sizes){sizes=new Map();variants.set(design,sizes)}
  const cached=sizes.get(size);
  if(cached)return cached;
  // Editing just the width must preserve the precisely tuned example turns.
  const original=templateTrack(size).points;
  const matches=design.closed&&design.points.length===original.length&&
    original.every(({x,z},i)=>x===design.points[i].x&&z===design.points[i].z);
  const result=matches?{...preset,line:design.width/2}:customCourse(size,design);
  sizes.set(size,result);
  return result;
}

export function surfaceReflection(at:Pick<Point,'x'|'z'>,size?:MatSize,design?:TrackDesign){
  const {path,line,verge,closed}=lineTrack(size,design);
  let best=(verge+4)**2,prev=closed?path[path.length-1]:path[0];
  for(let i=closed?0:1;i<path.length;i++){
    const end=path[i];
    const dx=end.x-prev.x,dz=end.z-prev.z,x=at.x-prev.x,z=at.z-prev.z;
    const t=Math.max(0,Math.min(1,(x*dx+z*dz)/(dx*dx+dz*dz||1)));
    best=Math.min(best,(x-t*dx)**2+(z-t*dz)**2);
    prev=end;
  }
  const d=Math.sqrt(best);
  // Average the light across a finite spot rather than switching a point ray.
  const edge=(r:number)=>Math.min(1,Math.max(0,.5+(d-r)/6));
  return Math.round(9+82*edge(line)-52*edge(verge));
}

export function sampleTrack(layout:Layout,p:Point,pose?:Pose){
  if(p.flipped||p.support)return 0;
  const eye=worldPoint(p,{x:0,z:tcrtSpec.eyeZ});
  if(!pose||!p.deck)return surfaceReflection(eye,layout.matSize,layout.physics?.trackDesign);
  const {x,z}=localPoint(layout.parts[p.deck],eye);
  const c=Math.cos(pose.angle),s=Math.sin(pose.angle);
  return surfaceReflection({x:pose.x+c*x-s*z,z:pose.z+s*x+c*z},layout.matSize,layout.physics?.trackDesign);
}

export function trackFeedback(layout:Layout,deck:string,pose:Pose,state:Record<string,number>){
  if(!layout.physics?.lineTrack)return;
  for(const [key,p] of Object.entries(layout.parts)){
    if(!p.hidden&&p.deck===deck&&kindOf(key)==='tcrt')state[key+':reflection']=sampleTrack(layout,p,pose);
  }
}

// Both the bench and running firmware solve against the same live reading.
// Keep the saved manual reflectance intact when the course is switched off.
export function trackInputs(layout:Layout,feedback:Readonly<Record<string,number>>){
  if(!layout.physics?.lineTrack)return layout;
  const parts={...layout.parts};
  for(const [key,p] of Object.entries(parts)){
    if(p.hidden||kindOf(key)!=='tcrt')continue;
    const light=(p.deck?feedback[key+':reflection']:undefined)??sampleTrack(layout,p);
    parts[key]={...p,sense:[light,sensorValues('tcrt',p)[1]]};
  }
  return {...layout,parts};
}
