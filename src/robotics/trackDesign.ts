import {insideMat,matSizes,type MatSize} from '../circuit/mat.ts';

export type TrackPoint={x:number;z:number};
export type TrackDesign={points:TrackPoint[];closed:boolean;width:number};
export type TrackSample=TrackPoint&{nx:number;nz:number;bend:number};
export type Course={path:TrackSample[];line:number;verge:number;start:TrackPoint;closed:boolean};
export const maxTrackPoints=128;
export const trackLimit=10000;
export const vergeWidth=(size:MatSize)=>size==='60x40'?40:size==='90x60'?62:80;
export const trackInset=(size:MatSize)=>vergeWidth(size)+2;

export function fitsTrack(design:TrackDesign,size:MatSize){
  const margin=trackInset(size);
  return design.points.every(p=>insideMat(size,p,margin,margin));
}
export function validTrack(d:TrackDesign,size:MatSize='full'){
  if(!d||typeof d.closed!=='boolean'||!Number.isFinite(d.width)||d.width<8||d.width>32||
      !Array.isArray(d.points)||d.points.length<(d.closed?3:2)||d.points.length>maxTrackPoints)return false;
  return d.points.every((p,i,points)=>{
    if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.z)||Math.max(Math.abs(p.x),Math.abs(p.z))>trackLimit)return false;
    const prev=points.at(i-1)!;
    return (!i&&!d.closed)||Math.hypot(p.x-prev.x,p.z-prev.z)>=5;
  })&&fitsTrack(d,size);
}

// Shorten the two tangents by at most half of each neighbouring segment.
// The rounded centreline stays in the edit polygon and works on open ends.
export function customCourse(size:MatSize,d:TrackDesign):Course{
  const path:TrackSample[]=[];
  function add(x:number,z:number,angle:number,bend=0){
    const last=path.at(-1);
    if(!last||Math.hypot(last.x-x,last.z-z)>.001)
      path.push({x,z,nx:-Math.sin(angle),nz:Math.cos(angle),bend});
  }
  const {points,closed}=d;
  const radius=Math.min(170,(matSizes[size]?.depth??1200)*.18);
  points.forEach(({x,z},i)=>{
    const prev=points.at(i-1)!,next=points[(i+1)%points.length];
    const a=Math.atan2(z-prev.z,x-prev.x),b=Math.atan2(next.z-z,next.x-x);
    const sweep=Math.atan2(Math.sin(b-a),Math.cos(b-a));
    if(!closed&&(i===0||i===points.length-1)){add(x,z,i?a:b);return}
    const bend=Math.sign(sweep),t=Math.tan(Math.abs(sweep)/2);
    if(t<.001||t>100){add(x,z,b);return}
    const trim=Math.min(t*radius,Math.hypot(x-prev.x,z-prev.z)*.48,Math.hypot(next.x-x,next.z-z)*.48);
    const r=trim/t;
    const cx=x-trim*Math.cos(a)-bend*r*Math.sin(a),cz=z-trim*Math.sin(a)+bend*r*Math.cos(a);
    const steps=Math.max(2,Math.ceil(Math.abs(sweep)*r/7));
    for(let j=0;j<=steps;j++){
      const angle=a+sweep*j/steps;
      add(cx+bend*r*Math.sin(angle),cz-bend*r*Math.cos(angle),angle,bend);
    }
  });
  return {path,closed,line:d.width/2,verge:vergeWidth(size),start:points[0]};
}

// Keep a freehand stroke editable without saving one vertex per pointer event.
export function simplifyStroke(points:TrackPoint[],tolerance:number){
  if(points.length<3)return points;
  const keep=new Set([0,points.length-1]);
  const stack=[[0,points.length-1]];
  while(stack.length){
    const [i,j]=stack.pop()!;
    const a=points[i],dx=points[j].x-a.x,dz=points[j].z-a.z;
    let best=tolerance*tolerance,split=-1;
    for(let k=i+1;k<j;k++){
      const x=points[k].x-a.x,z=points[k].z-a.z;
      const t=Math.max(0,Math.min(1,(x*dx+z*dz)/(dx*dx+dz*dz||1)));
      const dist=(x-t*dx)**2+(z-t*dz)**2;
      if(dist>best){split=k;best=dist}
    }
    if(split!==-1){keep.add(split);stack.push([i,split],[split,j])}
  }
  return points.filter((_,i)=>keep.has(i));
}
