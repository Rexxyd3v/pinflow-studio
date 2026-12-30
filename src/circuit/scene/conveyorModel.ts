import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {belt,beltSeats} from '../../robotics/conveyor.ts';

const {axis,radius,height}=belt;
const axleY=height-radius,loop=4*axis+2*Math.PI*radius;
function texture(w:number,h:number,paint:(c:CanvasRenderingContext2D)=>void){
  const canvas=document.createElement('canvas');
  canvas.width=w;canvas.height=h;
  paint(canvas.getContext('2d')!);
  const t=new T.CanvasTexture(canvas);
  t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;
  return t;
}

// A single continuous woven loop. U is distance along the belt, even on the drums.
function belting(){
  const fabric=texture(1024,512,c=>{
    let seed=29;
    const random=()=>(seed=seed*16807%2147483647)/2147483647;
    const image=c.createImageData(1024,512);
    for(let row=0;row<512;row++){
      const fibre=random()*7;
      for(let col=0;col<1024;col++){
        const x=col%8,z=row%6;
        const noise=(random()-.5)*17+fibre+(((col>>3)+Math.floor(row/6))%2?x*2:z*3)-11;
        image.data.set([18+noise*.62,106+noise,108+noise,255],(row*1024+col)*4);
      }
    }
    c.putImageData(image,0,0);
    for(const y of [0,506]){
      c.fillStyle='#062f37';c.fillRect(0,y,1024,6);
      c.fillStyle='#99c6b999';c.fillRect(0,y+2,1024,2);
    }
    // Heat-welded seam and two registration dashes, well clear of the load area.
    c.fillStyle='#082a3266';c.fillRect(0,0,7,512);
    c.fillStyle='#9bddce66';c.fillRect(7,0,3,512);
    c.fillStyle='#e9f8e8cf';
    for(const z of [22,477])c.fillRect(26,z,47,11);
  });
  fabric.wrapS=T.RepeatWrapping;
  const positions:number[]=[],uv:number[]=[],indices:number[]=[];
  const row=(x:number,y:number,u:number)=>{
    const i=positions.length/3;
    positions.push(x,y,-33,x,y,33);uv.push(5*u/loop,0,5*u/loop,1);
    if(i)indices.push(i-2,i-1,i,i,i-1,i+1);
  };
  row(-axis,height,0);
  for(let side=0;side<2;side++)for(let j=0;j<=36;j++){
    const a=Math.PI*(side+j/36);
    row((side?-axis:axis)+radius*Math.sin(a),axleY+radius*Math.cos(a),
      (side+1)*2*axis+a*radius);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);geometry.computeVertexNormals();
  const skin=new T.MeshStandardMaterial({map:fabric,bumpMap:fabric,bumpScale:.08,roughness:.64,side:T.DoubleSide});
  const web=new T.Mesh(geometry,skin);
  web.name='Continuous woven PVC belt';
  web.receiveShadow=web.castShadow=true;
  return {web,fabric};
}
function nameplate(){
  return texture(1024,168,c=>{
    c.fillStyle='#121f2b';c.fillRect(0,0,1024,168);
    c.fillStyle='#fbb448';c.fillRect(0,0,18,168);
    c.fillStyle='#f3f4ef';c.font='bold 92px Arial';c.fillText('PINFLOW',52,113);
    c.font='bold 49px monospace';c.fillStyle='#ffc158';c.fillText('CB–300',560,70);
    c.fillStyle='#e7e9e8';c.font='37px monospace';c.fillText('3–6 V DC',560,125);
    for(let i=0;i<3;i++){
      const x=814+i*55;c.beginPath();c.moveTo(x,38);c.lineTo(x+37,84);c.lineTo(x,130);
      c.lineWidth=14;c.strokeStyle='#fdb23f';c.stroke();
    }
  });
}

export function conveyorModel(){
  const group=new T.Group();
  const {web,fabric}=belting();group.add(web);
  const mat=(color:number,metalness:number,roughness:number)=>new T.MeshStandardMaterial({color,metalness,roughness});
  const aluminum=mat(0xa4b0ba,.66,.34),bright=mat(0xe8eef0,.78,.22),shaft=mat(0x8496a4,.74,.29);
  const frame=mat(0x344451,.51,.37),gasket=mat(0x12191e,.13,.59),slot=mat(0x101a23,.37,.46);
  const guard=mat(0xffa12b,.29,.34),ochre=mat(0xb86014,.46,.38);
  const enamel=mat(0x184558,.34,.34),terminal=mat(0x2171a3,.14,.41);
  const brush=texture(512,128,c=>{
    for(let i=0;i<128;i++){
      c.fillStyle='hsl(210,7%,'+(86+7*Math.sin(i*38)+4*Math.sin(i*7))+'%)';
      c.fillRect(0,i,512,1);
    }
  });
  aluminum.map=brush;aluminum.bumpMap=brush;aluminum.bumpScale=.012;
  // Bake fasteners and profiles into a single draw per finish.
  const frameBatches=new Map<T.Material,T.BufferGeometry[]>();
  const stops=[new T.Group(),new T.Group()];
  const batchesByGroup=new Map([[group,frameBatches]]);
  let batches=frameBatches;
  function solid(g:T.BufferGeometry,m:T.Material,x:number,y:number,z:number,rx=0,ry=0,rz=0){
    const geo=g.index?g.toNonIndexed():g;
    if(geo!==g)g.dispose();
    geo.clearGroups();
    geo.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(rx,ry,rz)));
    geo.translate(x,y,z);
    if(!batches.has(m))batches.set(m,[]);
    batches.get(m)!.push(geo);
  }
  const box=(x:number,y:number,z:number,w:number,h:number,d:number,m:T.Material,r=0,rz=0)=>
    solid(r?new RoundedBoxGeometry(w,h,d,1,r):new T.BoxGeometry(w,h,d),m,x,y,z,0,0,rz);
  const cyl=(x:number,y:number,z:number,r:number,h:number,m:T.Material,horizontal=true,n=24)=>
    solid(new T.CylinderGeometry(r,r,h,n),m,x,y,z,horizontal?Math.PI/2:0);
  function bolt(x:number,y:number,z:number,sign:number,r=1.45){
    cyl(x,y,z,r*1.28,.45,shaft);
    cyl(x,y,z+sign*.49,r,.78,bright,true,12);
    cyl(x,y,z+sign*.9,r*.57,.09,slot,true,6);
  }
  const wheels:T.Group[]=[];
  const badge=new T.MeshStandardMaterial({map:nameplate(),roughness:.39,metalness:.18});
  for(const s of [-1,1]){
    // Anodized side extrusions with recessed T slots and polished lips.
    box(0,46,38*s,269,20,8,aluminum,.75);
    box(0,46,42.02*s,266,5.4,.12,slot);
    for(const dy of [-1,1]){
      box(0,46+dy*2.6,42.16*s,266,.55,.34,bright);
      box(0,46+dy*7.45,42.08*s,266,.48,.2,shaft);
      box(0,46+dy*8.15,42.08*s,266,.51,.2,bright);
    }
    box(0,56.16,38*s,252,.38,2.8,shaft);
    box(0,45.8,42.58*s,64,11.8,1.16,frame,.43);
    solid(new T.PlaneGeometry(62,10.2),badge,0,45.8,43.22*s,0,s<0?Math.PI:0);
    // Return belt supports and adjustable rubber feet.
    for(const k of [-1,1]){
      const x=96*k,z=36*s;
      cyl(x,2.2,z,7.7,4.4,gasket,false);
      cyl(x,4.6,z,6,.75,shaft,false);
      cyl(x,8,z,2.45,7,bright,false,14);
      cyl(x,8.4,z,4.9,2.9,aluminum,false,6);
      box(x,23.5,z,14,26,11.5,aluminum,.68);
      box(x,23.5,41.83*s,3.8,25,.24,slot);
      box(x,37,42.2*s,20,19,1.6,frame,1);
      for(const o of [-5,5])bolt(x+o,42.6,43.2*s,s);
      bolt(x,31.6,43.2*s,s);
      box(x+16*k,29,z,5,20,7,shaft,.5,-k*.82);
    }
    // Replaceable end cheek plates and bearing races.
    for(const k of [-1,1]){
      const x=k*axis;
      box(k*132,46.6,s*38.4,36,23,9.3,guard,2.7);
      box(k*122,48,s*43,11,4.6,.25,ochre,.1);
      box(k*122,48,s*43.15,9,2.8,.2,slot);
      bolt(k*121,48,43.4*s,s);
      for(const y of [39.5,54])bolt(k*145,y,43.1*s,s,1.14);
      cyl(x,axleY,43.3*s,8.6,1.1,ochre);
      cyl(x,axleY,44*s,7.4,1.3,frame);
      cyl(x,axleY,44.8*s,5.5,.6,bright);
      cyl(x,axleY,45.15*s,4.4,.4,slot);
      cyl(x,axleY,45.55*s,3.5,.5,shaft);
    }
  }
  for(const s of [-1,1]){
    const x=s*axis;
    box(s*96,22,0,9,9,66,frame,.75);
    const stop=stops[s<0?0:1];
    stop.name=s<0?'Opposite end stop':'Motor end stop';
    group.add(stop);
    batches=new Map();
    batchesByGroup.set(stop,batches);
    // Low stop bar, with bonded black bump strip just above the return drum.
    box(s*134,62,0,5,4.2,77,guard,.7);
    box(s*131.25,62,0,.58,3.4,66,gasket);
    for(const k of [-1,1]){
      box(s*134,59,37*k,7,6,6,guard,.6);
      cyl(s*134,64.18,37*k,1.75,.24,bright,false);
      cyl(s*134,64.34,37*k,.86,.15,slot,false,6);
    }
    batches=frameBatches;
    const wheel=new T.Group();
    wheel.position.set(x,axleY,0);
    function rotating(g:T.BufferGeometry,m:T.Material,z:number){
      const part=new T.Mesh(g,m);
      part.position.z=z;part.rotation.x=Math.PI/2;part.castShadow=true;part.receiveShadow=true;
      wheel.add(part);return part;
    }
    rotating(new T.CylinderGeometry(12.18,12.18,67.9,48),shaft,0);
    for(const k of [-1,1]){
      rotating(new T.CylinderGeometry(11.95,11.95,1,48),bright,33.51*k);
      rotating(new T.CylinderGeometry(2.6,2.6,1.1,6),bright,46*k);
      rotating(new T.BoxGeometry(3.6,.24,.65),slot,46.58*k);
    }
    wheels.push(wheel);group.add(wheel);
  }
  // Output coupling, flanged planetary gearbox and brushed motor can.
  cyl(axis,axleY,47,9,4,frame);
  cyl(axis,axleY,49.5,11.75,2,aluminum);
  cyl(axis,axleY,55.8,11.35,11,frame);
  for(const z of [51,54.75,60.8])cyl(axis,axleY,z,11.5,.57,bright);
  for(let i=0;i<4;i++){
    const a=(.5+i)*Math.PI/2;
    bolt(axis+8.1*Math.cos(a),axleY+8.1*Math.sin(a),61.4,1,1);
  }
  cyl(axis,axleY,74.4,9.56,26,aluminum,true,40);
  cyl(axis,axleY,74,9.69,17,enamel,true,40);
  for(let i=0;i<16;i++){
    const a=i*Math.PI/8;
    box(axis+Math.cos(a)*9.75,axleY+Math.sin(a)*9.75,74,1.03,1.04,15,enamel,.29,a);
  }
  cyl(axis,axleY,85.7,9.7,1,bright);
  cyl(axis,axleY,88.6,9.24,3.5,gasket);
  cyl(axis,axleY,90.37,6.9,.5,shaft);
  cyl(axis,axleY,91.5,3.25,2.3,frame);
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4;
    box(axis+Math.cos(a)*5.47,axleY+Math.sin(a)*5.47,90.7,1.5,1,.35,slot,0,a);
  }
  // Recessed plug mouths are aligned with the two electrical clamp seats.
  box(106,30.75,50,17,2,23,frame,.8);
  box(106,35.7,58,11.5,8,9.85,terminal,.47);
  for(const [i,x] of beltSeats.entries()){
    const wire=mat(i?0x272830:0xbc3026,.08,.43);
    box(x,35,62.98,3.88,3.52,.26,slot);
    box(x,34,63.13,3.1,.57,.18,bright);
    cyl(x,39.75,58.5,2.18,.23,slot,false);
    cyl(x,39.97,58.5,1.78,.41,bright,false);
    box(x,40.2,58.5,2.95,.11,.45,slot);
    box(x,39.85,55,3.64,.36,1.18,wire);
    const points=[[x,36,54],[x,36,49],[x,30,47],[x+7,29,57],[122,29-i*3,78],[132+i*7,34,87],[132+i*7,41,88]];
    const path=new T.CatmullRomCurve3(points.map(v=>new T.Vector3(...v)));
    solid(new T.TubeGeometry(path,36,.84,9,false),wire,0,0,0);
    cyl(x,36,53,1.3,2.8,gasket);
  }
  for(const [target,list] of batchesByGroup)for(const [material,parts] of list){
    const geo=mergeGeometries(parts);
    const mesh=new T.Mesh(geo,material);
    mesh.castShadow=mesh.receiveShadow=true;target.add(mesh);
    for(const g of parts)g.dispose();
  }
  let distance=0;
  function advance(mm:number){
    distance+=mm;
    fabric.offset.x=(-5*distance/loop)%1;
    for(const wheel of wheels)wheel.rotation.z=-distance/radius;
  }
  return {group,advance,reset(){distance=0;advance(0)},
    setStops(idler=true,motor=true){stops[0].visible=idler;stops[1].visible=motor;}
  };
}
