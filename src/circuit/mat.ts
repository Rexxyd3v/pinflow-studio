// All world coordinates are in mm. Fixed mats are centered on the origin.
export const matSizes={
  full:null,
  '60x40':{width:600,depth:400},
  '90x60':{width:900,depth:600},
  '120x80':{width:1200,depth:800},
  '180x120':{width:1800,depth:1200}
} as const;
export type MatSize=keyof typeof matSizes;
export const matOptions=Object.keys(matSizes) as MatSize[];

export function matLabel(size:MatSize){
  const mat=matSizes[size];
  return mat ? mat.width/10+' × '+mat.depth/10+' cm' : 'Full';
}
type XY={x:number;z:number};

export function insideMat(size:MatSize='full',p:XY,w=0,d=0){
  const mat=matSizes[size];
  return Number.isFinite(p.x)&&Number.isFinite(p.z)&&(!mat||
    (Math.abs(p.x)+w<=mat.width/2+1e-7 && Math.abs(p.z)+d<=mat.depth/2+1e-7));
}

export function matPoint(size:MatSize='full',p:XY,w=0,d=0){
  const mat=matSizes[size];
  return mat ? {
    x:Math.max(w-mat.width/2,Math.min(mat.width/2-w,p.x)),
    z:Math.max(d-mat.depth/2,Math.min(mat.depth/2-d,p.z))
  } : {x:p.x,z:p.z};
}
