import * as T from 'three';
import {probeParts} from '../../electronics/sensors.ts';

// A local spray over the sensing comb, never over the live controller.
// Anchor in probe coordinates so the drops follow cable edits and rotations.
export function rainModel(head:T.Object3D,fork=false){
  const {x,z}=probeParts(fork?'soilProbe':'rainPlate',{});
  const root=new T.Group();
  root.position.set(x,2.6,z+(fork?35:20.5));head.add(root);
  const count=fork?28:72;
  const pools=new T.InstancedMesh(new T.SphereGeometry(1,12,8),
    new T.MeshPhysicalMaterial({color:0x71cbea,roughness:.075,metalness:.22,clearcoat:1,
      transparent:true,opacity:.75,depthWrite:false}),count);
  const positions=new Float32Array(count*6);
  const g=new T.BufferGeometry();
  const attr=new T.BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage);g.setAttribute('position',attr);
  const spray=new T.LineSegments(g,new T.LineBasicMaterial({color:0x9deaff,transparent:true,opacity:.69,depthWrite:false}));
  const drops=Array.from({length:count},(_,i)=>({
    x:fork?(i%2?7.18:-7.18)+Math.sin(i*2.4)*1.35:((i*29)%71)/71*39-19+1.18*Math.sin(27*i),z:((i*47)%73)/73*(fork?36:26)-(fork?18:13)+Math.cos(41*i),
    r:.48+(fork ? .38:1.18)*(.5+.5*Math.sin(i*2.16))**1.5,phase:i*.618034
  }));
  const token=new T.Object3D();
  drops.forEach(({x,z,r},i)=>{
    token.position.set(x,0,z);token.scale.set(r,r*.71,r*1.25);
    token.rotation.y=i*7.2;token.updateMatrix();pools.setMatrixAt(i,token.matrix);
  });
  root.add(spray,pools);
  for(const mesh of [spray,pools]){
    mesh.raycast=()=>{};mesh.frustumCulled=false;mesh.renderOrder=4;
  }
  return {root,spray,set(wet:number,raining:boolean){
    root.visible=wet>0;pools.count=Math.ceil(count*wet/100);
    spray.visible=raining;
    g.setDrawRange(0,Math.ceil(pools.count*.58)*2);
  },move(seconds:number){
    if(!spray.visible||!root.visible)return;
    for(let i=0;i<g.drawRange.count/2;i++){
      const d=drops[i],h=1-((seconds*(17+i%5)/12+d.phase)%1),y=h*52+.3;
      attr.setXYZ(i*2,d.x+.07*y,y,d.z);
      attr.setXYZ(i*2+1,d.x+.07*y+.24,y+3.4,d.z);
    }
    attr.needsUpdate=true;
  }};
}
