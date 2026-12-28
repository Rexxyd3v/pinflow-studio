import {Line3,Ray,Vector3} from 'three';

type Tube={points:Vector3[];radius:number};

// Use the rendered centreline segments in millimetres. Only index the
// selected wire, so a large circuit doesn't require an all-pairs pass.
export function wireClearance(selected:Tube,others:Iterable<Tube>){
  const grid=new Map<string,Line3[]>();
  const cell=(n:number)=>Math.floor(n/4);
  function visit({start:a,end:b}:Line3,pad:number,fn:(key:string)=>boolean){
    // Long diagonal leads must not fill every cell in a rectangular mat.
    // Slice along world X, then bound the exact portion inside each column.
    const dx=b.x-a.x,dz=b.z-a.z;
    for(let x=cell(Math.min(a.x,b.x)-pad);x<=cell(Math.max(a.x,b.x)+pad);x++){
      const zAt=(p:number)=>a.z+dz*Math.max(0,Math.min(1,(p-a.x)/dx));
      const first=dx?zAt(x*4-pad):a.z,last=dx?zAt(x*4+4+pad):b.z;
      for(let z=cell(Math.min(first,last)-pad);z<=cell(Math.max(first,last)+pad);z++)
        if(fn(x+','+z))return true;
    }
    return false;
  }
  for(let i=1;i<selected.points.length;i++){
    const s=new Line3(selected.points[i-1],selected.points[i]);
    if(!s.distanceSq())continue;
    visit(s,selected.radius,key=>{
      if(!grid.has(key))grid.set(key,[]);
      grid.get(key)!.push(s);
      return false;
    });
  }
  const ray=new Ray(),hit=new Vector3();
  let crossings=0,overlaps=0;
  for(const {points,radius} of others){
    let cross=false,overlap=false;
    const limit=(selected.radius+radius)**2;
    for(let i=1;i<points.length&&!overlap;i++){
      const a=points[i-1],b=points[i],segment=new Line3(a,b);
      const length=segment.distanceSq();
      if(!length)continue;
      ray.origin.copy(a);
      segment.delta(ray.direction).normalize();
      overlap=visit(segment,radius,key=>{
        for(const s of grid.get(key)??[]){
          const c=s.start,d=s.end;
          let dist=ray.distanceSqToSegment(c,d,hit);
          if(hit.distanceToSquared(a)>length)dist=s.closestPointToPoint(b,true,hit).distanceToSquared(b);
          if(dist<limit-1e-6)return true;
          // A plan-view crossing may have ample vertical clearance.
          const det=(b.x-a.x)*(d.z-c.z)-(b.z-a.z)*(d.x-c.x);
          if(!cross&&Math.abs(det)>1e-9){
            const t=((c.x-a.x)*(d.z-c.z)-(c.z-a.z)*(d.x-c.x))/det;
            const u=((c.x-a.x)*(b.z-a.z)-(c.z-a.z)*(b.x-a.x))/det;
            cross=t>=0&&t<=1&&u>=0&&u<=1;
          }
        }
        return false;
      });
    }
    if(overlap)overlaps++;
    else if(cross)crossings++;
  }
  return {crossings,overlaps};
}
