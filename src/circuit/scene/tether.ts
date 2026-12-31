import {Matrix4,Vector3,type Object3D,type TubeGeometry} from 'three';

// Cross-deck jumpers cannot be parented to a single vehicle. Keep their
// ferrules rigid and blend the motion along the free span without rebuilding
// a GPU buffer every frame. All samples start from the original rest pose.
export function jumperTether(tube:TubeGeometry,a?:Object3D,b?:Object3D){
  const {path,tubularSegments:n,radialSegments:r}=tube.parameters;
  const pos=tube.getAttribute('position');
  const rest=path.getSpacedPoints(n);
  const points=rest.map(p=>p.clone());
  const firstNormal=new Vector3().fromBufferAttribute(pos,0).sub(rest[0]).normalize();
  const ring=Array.from({length:r+1},(_,j)=>({x:Math.cos(-j*2*Math.PI/r),y:Math.sin(-j*2*Math.PI/r)}));
  const left=new Matrix4(),right=new Matrix4(),v=new Vector3(),dir=new Vector3();
  function update(){
    a?.updateWorldMatrix(true,false);
    b?.updateWorldMatrix(true,false);
    if((!a||left.equals(a.matrixWorld))&&(!b||right.equals(b.matrixWorld)))return;
    if(a)left.copy(a.matrixWorld);
    if(b)right.copy(b.matrixWorld);
    for(let i=0;i<=n;i++){
      const t=Math.max(0,Math.min(1,(i/n-.08)/.84)),u=t*t*(3-2*t);
      points[i].copy(rest[i]).applyMatrix4(left).lerp(v.copy(rest[i]).applyMatrix4(right),u);
    }
    const normal=tube.getAttribute('normal');
    const tangent=new Vector3(),axis=new Vector3(),side=new Vector3();
    for(let i=0;i<=n;i++){
      tangent.subVectors(points[Math.min(i+1,n)],points[Math.max(0,i-1)]).normalize();
      if(!i)axis.copy(firstNormal).transformDirection(left);
      side.crossVectors(tangent,axis);
      if(side.lengthSq()<1e-9)side.crossVectors(tangent,axis.set(0,Math.abs(tangent.y)<.9?1:0,Math.abs(tangent.y)<.9?0:1));
      side.normalize();
      axis.crossVectors(side,tangent).normalize();
      for(let j=0;j<=r;j++){
        const k=i*(r+1)+j;
        dir.copy(axis).multiplyScalar(ring[j].x).addScaledVector(side,ring[j].y);
        normal.setXYZ(k,dir.x,dir.y,dir.z);
        v.copy(points[i]).addScaledVector(dir,tube.parameters.radius);
        pos.setXYZ(k,v.x,v.y,v.z);
      }
    }
    pos.needsUpdate=normal.needsUpdate=true;
    tube.computeBoundingSphere();
    if(tube.boundingBox)tube.computeBoundingBox();
  }
  return {update,points};
}
