import * as T from 'three';
import {padAt,perfSpecs,pitch,type PerfKind,type PerfSpec,type Joint} from '../perfboard.ts';

function surface(spec:PerfSpec,bottom:boolean){
  const {width:w,depth:d,columns,rows,green}=spec;
  const canvas=document.createElement('canvas');
  const scale=20;
  canvas.width=w*scale;canvas.height=d*scale;
  const ctx=canvas.getContext('2d')!;
  ctx.scale(scale,scale);ctx.translate(w/2,d/2);
  ctx.fillStyle=green?'#09734e':bottom?'#a64f17':'#c97721';
  ctx.fillRect(-w/2,-d/2,w,d);
  // Fine woven laminate beneath the screen print.
  ctx.lineWidth=.045;
  ctx.strokeStyle=green?'#ffffff0c':'#4d190018';
  ctx.beginPath();
  for(let i=-w/2;i<w/2;i+=.24){
    ctx.moveTo(i,-d/2);ctx.lineTo(i,d/2);ctx.moveTo(-w/2,i);ctx.lineTo(w/2,i);
  }
  ctx.stroke();
  ctx.fillStyle=ctx.strokeStyle=green?'#e1edbd':'#fff1cc';
  ctx.textBaseline='middle';ctx.textAlign='center';ctx.font='bold 1.18px monospace';
  const dx=columns*pitch/2,dz=rows*pitch/2;
  for(let i=0;i<columns;i++)for(const sign of [-1,1])
    ctx.fillText(String(i+1),padAt(spec,i).x,sign*(dz+.9));
  for(let i=0;i<rows;i++)for(const sign of [-1,1])
    ctx.fillText(String.fromCharCode(65+i),sign*(dx+.56),padAt(spec,i*columns).z*(bottom?-1:1));
  if(!green&&!bottom){
    ctx.lineWidth=.15;
    ctx.strokeRect(-dx,-dz,2*dx,2*dz);
    ctx.beginPath();
    for(let i=5;i<columns;i+=5){ctx.moveTo(i*pitch-dx,-dz);ctx.lineTo(i*pitch-dx,dz)}
    for(let j=5;j<rows;j+=5){ctx.moveTo(-dx,j*pitch-dz);ctx.lineTo(dx,j*pitch-dz)}
    ctx.stroke();
  }
  if(d/2-dz>3.2)ctx.fillText(w+' × '+d+' mm    •    2.54',0,d/2-.83);
  ctx.globalCompositeOperation='destination-out';
  ctx.beginPath();
  function drill(x:number,z:number,r:number){ctx.moveTo(x+r,z);ctx.arc(x,z,r,0,Math.PI*2)}
  for(let i=0;i<rows*columns;i++){const {x,z}=padAt(spec,i);drill(x,z,.5)}
  for(const a of [-1,1])for(const b of [-1,1])drill(a*(w/2-2),b*(d/2-2),1.26);
  ctx.fill();
  const tex=new T.CanvasTexture(canvas);
  tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=8;
  const face=new T.Mesh(new T.PlaneGeometry(w,d),new T.MeshStandardMaterial({map:tex,alphaTest:.42,roughness:green?.44:.65}));
  face.rotation.x=bottom?Math.PI/2:-Math.PI/2;face.position.y=bottom?6.4:8;
  face.receiveShadow=true;
  return face;
}
function batch(root:T.Group,shape:T.BufferGeometry,material:T.Material,poses:T.Matrix4[]){
  if(!poses.length){shape.dispose();return}
  const group=new T.InstancedMesh(shape,material,poses.length);
  poses.forEach((m,i)=>group.setMatrixAt(i,m));
  root.add(group);
}
function ring(profile:number[][],segments=20){
  return new T.LatheGeometry(profile.map(([r,h])=>new T.Vector2(r,h)),segments);
}
function finish(color:string,metalness=.45,roughness=.37){
  return new T.MeshStandardMaterial({color,metalness,roughness,side:T.DoubleSide});
}
export function createPerf(kind:PerfKind){
  const root=new T.Group();
  const spec=perfSpecs[kind],{width:w,depth:d,green,columns,rows}=spec;
  root.add(surface(spec,false),surface(spec,true));
  const edge=finish(green?'#416c49':'#894218',.05,.8);
  const metal=finish(green?'#e4dbc4':'#e6a26c');
  const sleeves:T.Matrix4[]=[],lands:T.Matrix4[]=[],feet:T.Matrix4[]=[],fingers:T.Matrix4[]=[];
  for(const a of [-1,1]){
    const side=new T.Mesh(new T.PlaneGeometry(w,1.6),edge);
    side.position.set(0,7.2,a*d/2);
    const end=new T.Mesh(new T.PlaneGeometry(d,1.6),edge);
    end.position.set(a*w/2,7.2,0);end.rotation.y=Math.PI/2;
    root.add(side,end);
    for(const b of [-1,1])feet.push(new T.Matrix4().makeTranslation(a*(w/2-2),0,b*(d/2-2)));
    for(let j=0;j<rows;j++){
      const z=padAt(spec,j*columns).z;
      if(Math.abs(z)>d/2-4.15)continue;
      for(const y of green?[8.035,6.365]:[6.365])fingers.push(new T.Matrix4().makeTranslation(a*(w/2-1.6),y,z));
    }
  }
  batch(root,new T.BoxGeometry(2.45,.07,1.84),metal,fingers);
  batch(root,ring([[1.24,8],[1.24,6.4],[1,6.4],[1,0],[1.8,0],[1.8,6.4],[1.24,6.4]],32),finish('#414344',.16),feet);
  for(let i=0;i<rows*columns;i++){
    const {x,z}=padAt(spec,i);
    sleeves.push(new T.Matrix4().makeTranslation(x,7.2,z));
    if(green)lands.push(new T.Matrix4().makeTranslation(x,8,z));
    lands.push(new T.Matrix4().makeRotationX(Math.PI).setPosition(x,6.4,z));
  }
  batch(root,new T.CylinderGeometry(.49,.49,1.6,16,1,true),finish(green?'#846443':'#602e17'),sleeves);
  batch(root,ring([[.485,0],[.5,.055],[.56,.08],[.94,.08],[1,.035],[1,0]],16),metal,lands);
  return root;
}

export function disposePerf(root:T.Group){
  const materials=new Set<T.MeshStandardMaterial>();
  root.traverse(obj=>{
    if(obj instanceof T.Mesh){
      obj.geometry.dispose();materials.add(obj.material);
      if(obj instanceof T.InstancedMesh)obj.dispose();
    }
  });
  materials.forEach(m=>{m.map?.dispose();m.dispose()});
}

export function syncSolder(root:T.Group,kind:PerfKind,joints:Joint[]){
  if(root.userData.joints===joints||(!joints.length&&!root.userData.joints?.length))return;
  root.userData.joints=joints;
  const old=root.getObjectByName('Solder joints');
  if(old instanceof T.Group){old.removeFromParent();disposePerf(old)}
  if(!joints.length)return;
  const group=new T.Group();group.name='Solder joints';
  const spec=perfSpecs[kind];
  group.add(solderSurface(spec,joints));
  if(spec.green){
    const tops=Array.from(new Set(joints.flat()),i=>{
      const {x,z}=padAt(spec,i);
      return new T.Matrix4().makeTranslation(x,8,z);
    });
    batch(group,ring([[0,.31],[.35,.34],[.54,.2],[.81,.06],[.82,0]],16),finish('#adb3b8',.5,.28),tops);
  }
  root.add(group);
}

// One continuous meniscus across all touching pads. Sample a height field in
// board space so that bends, T-junctions and crossing strokes fuse seamlessly.
export function solderSurface(spec:PerfSpec,joints:Joint[]){
  const n=18,step=pitch/n,half=n/2;
  const width=spec.columns*n+1,length=width*(spec.rows*n+1);
  const field=new Float32Array(length);
  const vertices=new Int32Array(length);
  const indices:number[]=[],positions:number[]=[],colors:number[]=[];
  const active=new Set(joints.flat());
  function deposit(id:number,h:number){
    if(h<=0)return;
    const prev=field[id];
    const blend=Math.max(0,.17-Math.abs(prev-h));
    field[id]=Math.max(prev,h)+(prev>0?blend*blend/.68:0);
  }
  for(const i of active){
    const center=(Math.floor(i/spec.columns)*n+half)*width+i%spec.columns*n+half;
    for(let y=-half;y<=half;y++)for(let x=-half;x<=half;x++){
      const r=Math.hypot(x,y)*step;
      const radius=.93+.04*Math.cos(i*37+x*.57+y*.41);
      if(r>=radius)continue;
      const rise=.63+.078*Math.cos(i*63);
      deposit(center+y*width+x,rise*Math.sqrt(1-(r/radius)**2)+.14*Math.exp(-r*r*6));
    }
  }
  for(const [a,b] of joints){
    if(a===b)continue;
    const horizontal=b-a===1;
    const origin=(Math.floor(a/spec.columns)*n+half)*width+a%spec.columns*n+half;
    for(let k=0;k<=n;k++){
      const sway=.055*Math.sin(k*.38+a*2);
      const radius=.675+.06*Math.sin(a+k*.34);
      for(let t=-6;t<=6;t++){
        const r=Math.abs(t*step+sway);
        if(r>=radius)continue;
        deposit(origin+(horizontal?k+t*width:k*width+t),.58*Math.sqrt(1-(r/radius)**2));
      }
    }
  }
  const corner=padAt(spec,0);
  function vertex(id:number){
    if(vertices[id])return vertices[id]-1;
    const x=(id%width-half)*step+corner.x,z=(Math.floor(id/width)-half)*step+corner.z;
    const ripple=.016*Math.sin(x*6+z*3)+.013*Math.sin(z*8-x*4);
    vertices[id]=positions.length/3+1;
    positions.push(x,field[id]?6.31-field[id]-ripple:6.41,z);
    return vertices[id]-1;
  }
  for(const i of active){
    const start=Math.floor(i/spec.columns)*n*width+(i%spec.columns)*n;
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      const j=start+y*width+x;
      if(!(field[j]||field[j+1]||field[j+width]||field[j+width+1]))continue;
      const a=vertex(j),b=vertex(j+1),c=vertex(j+width),d=vertex(j+width+1);
      indices.push(a,b,c,b,d,c);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setIndex(indices);
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.computeVertexNormals();
  // Alternating dark reflections and narrow work-light highlights on the alloy.
  const normal=geo.getAttribute('normal');
  for(let i=0;i<normal.count;i++){
    const t=normal.getX(i)*.82+normal.getZ(i)*.55;
    const light=.14+1.62*Math.exp(-108*(t-.23)**2)+.84*Math.exp(-75*(t+.48)**2)+.22*t*t;
    colors.push(light*.96,light,light*1.04);
  }
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  const metal=finish('#f7f7f7',.33,.24);
  metal.vertexColors=true;
  return new T.Mesh(geo,metal);
}
