import * as T from 'three';
import {saucerCapacity} from '../bench.ts';

const tau=2*Math.PI;
const v=(x:number,y:number,z:number)=>new T.Vector3(x,y,z);
function randomSequence(seed:number){
  return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
}
function finish(type:'clay'|'earth'|'leaf'){
  const rand=randomSequence(634);
  const canvas=document.createElement('canvas');
  const w=canvas.width=type==='leaf'?256:512,h=canvas.height=512;
  const c=canvas.getContext('2d')!;
  const data=c.createImageData(w,h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const u=x/w,s=y/h;
    const pore=rand()**6;
    const grain=type==='earth'?185+rand()*70-133*pore:
      type==='clay'?235+rand()*18-29*pore+2*Math.sin(201*s)+2*Math.sin(704*s):
      202+rand()*23-17*pore+14*Math.sin(s*9+u*5)-23*Math.abs(u-.5)+9*Math.sin(u*18+s*4);
    const i=(y*w+x)*4;
    data.data[i]=data.data[i+1]=data.data[i+2]=grain;data.data[i+3]=255;
  }
  c.putImageData(data,0,0);
  if(type==='leaf'){
    // The midrib tapers into the tip. Secondary veins branch towards the margin.
    c.lineCap='round';
    for(const side of [-1,1])for(let j=0;j<6;j++){
      const base=h*(.92-.139*j)+(side===1?3:-3),run=100-6*j;
      for(let k=0;k<5;k++){
        c.beginPath();c.moveTo(w/2,base);
        c.bezierCurveTo(128+side*64,base-24,128+side*95,base-run*.64,128+side*124,base-run);
        c.lineWidth=[9,6,4,2.2,1][k];
        c.strokeStyle=['#273c1619','#44552219','#66773322','#f2f7adbb','#fbffcf90'][k];c.stroke();
      }
      for(let k=1;k<6;k++){
        const dx=k*18,dy=dx*run/148;
        c.beginPath();c.moveTo(128+side*dx,base-dy);
        c.quadraticCurveTo(128+side*(dx+3),base-dy-19,128+side*(dx+18),base-dy-57);
        c.strokeStyle='#efffaf60';c.lineWidth=1.24;c.stroke();
      }
    }
    c.fillStyle='#fcffb6cc';c.beginPath();c.moveTo(125,512);c.lineTo(128,0);c.lineTo(131,512);c.fill();
  }
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
  map.wrapS=map.wrapT=T.RepeatWrapping;map.anisotropy=4;
  if(type==='clay')map.repeat.set(3,1);
  return map;
}

// The leaf is a doubly curved blade, slightly puckered between veins.
// Local +X follows the stem outwards, Y is vertical and Z crosses the blade.
function blade(length:number,radius:number,seed:number){
  const pos:number[]=[],uv:number[]=[],idx:number[]=[],cols=12,rows=28;
  for(let i=0;i<=rows;i++){
    const t=i/rows,envelope=Math.sin(Math.PI*t),span=(.01+envelope**.73)*(1.18-.39*t);
    for(let j=0;j<=cols;j++){
      const a=j/cols*2-1,m=Math.abs(a),rib=Math.cos(tau*(t-.151*m)*6.6);
      const edge=1+.026*Math.sin(t*58+seed)*m**6;
      const z=span*radius*a*edge+length*.05*t*t*Math.cos(seed);
      const y=length*(.27*envelope-.07*t*t)+span*radius*(.06*a*Math.sin(seed+t*4)
        -.35*m*m+.115*Math.sin(Math.PI*m)+.03*rib*m+.042*Math.sin(22*t+seed)*m**3);
      pos.push(length*t,y,z);uv.push(j/cols,t);
      const p=i*(cols+1)+j;
      if(i<rows&&j<cols)idx.push(p,p+1,p+cols+1,p+1,p+cols+2,p+cols+1);
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();
  return g;
}

function growBasil(){
  const root=new T.Group(),rand=randomSequence(242);
  const clay=finish('clay'),soil=finish('earth'),leaf=finish('leaf');
  function mat(color:number,map:T.Texture,roughness:number,bumpScale:number){
    return new T.MeshStandardMaterial({color,map,bumpMap:map,bumpScale,roughness});
  }
  function add(parent:T.Object3D,g:T.BufferGeometry,m:T.Material){
    const mesh=new T.Mesh(g,m);mesh.castShadow=mesh.receiveShadow=true;parent.add(mesh);return mesh;
  }
  function turn(name:string,path:number[][],color:number){
    const g=new T.LatheGeometry(path.map(([x,y])=>new T.Vector2(x,y)),80);
    // Map by physical distance along the profile. Automatic lathe UVs
    // stretch the grain over the tall sides and compress it at the lip.
    const arc=[0],tints=[];
    for(let i=1;i<path.length;i++)arc.push(arc[i-1]+Math.hypot(path[i][0]-path[i-1][0],path[i][1]-path[i-1][1]));
    for(let i=0;i<g.attributes.uv.count;i++){
      const j=i%path.length,[r,y]=path[j];
      g.attributes.uv.setY(i,arc[j]/93);
      const shade=name==='Terracotta'?
        (j>14?.72:y<=9?.54:y<=15?.71:y<60?.95:y<=67?.69:1):r<41?.69:1;
      tints.push(shade,shade,shade);
    }
    g.setAttribute('color',new T.Float32BufferAttribute(tints,3));
    const m=mat(color,clay,.8,.065);m.vertexColors=true;
    add(root,g,m).name=name;
  }
  turn('Saucer',[[0,.5],[35,.5],[36,0],[40,0],[41,.5],[42,2],[47,10],[47,12],[46,13],[44,13],[43,12],[40,6],[39,5],[0,5]],0xc86c3a);
  turn('Terracotta',[[0,5],[33,5],[34,6],[35,9],[36,15],[43.9,59],[44.8,65],[45,66],[45,67],[48,67],[49,68],[50.5,84],[50.5,85.6],[50,86.5],[49,87],[46.7,87],[45.7,86.4],[45.5,85],[44.2,72],[41,64],[32,11],[0,11]],0xe57e43);
  turn('Foot shadow',[[34,5.1],[39.5,5.1],[35.6,6.7]],0x803b20);
  turn('Rim bead',[[44.2,64.8],[45.4,65.2],[45.4,66.7],[45,67]],0xb85a2a);
  const dirt=new T.CircleGeometry(44.6,84).rotateX(-Math.PI/2);
  const ground=add(root,dirt,mat(0x4c2b18,soil,.98,.38));
  ground.name='Topsoil';ground.position.y=81;
  const crumbs=new T.InstancedMesh(new T.DodecahedronGeometry(1,0),mat(0xffffff,soil,.98,.26),1140);
  const transform=new T.Object3D();
  for(let i=0;i<crumbs.count;i++){
    const r=43.45*Math.sqrt(rand()),a=tau*rand(),s=.35+1.28*rand();
    transform.position.set(r*Math.sin(a),80.99+rand()*.45,r*Math.cos(a));
    transform.scale.set(s*.95,s*.55,s*1.15);transform.rotation.set(rand(),a,rand());transform.updateMatrix();
    crumbs.setMatrixAt(i,transform.matrix);
    crumbs.setColorAt(i,new T.Color(i%37===0?0xc0976d:i%5===0?0x82502f:i%2===0?0x482b1a:0x321a0f));
  }
  crumbs.name='Soil grains';crumbs.receiveShadow=true;root.add(crumbs);
  const stem=new T.MeshStandardMaterial({color:0x769734,roughness:.68});
  const shades=[0x548926,0x74a730,0x82b531,0x689b22,0x91bc3a].map(color=>{
    const m=mat(color,leaf,.53,.085);m.side=T.DoubleSide;
    m.emissive.set(color);m.emissiveIntensity=.075;return m;
  });
  const stalk=new T.Group();stalk.name='Stem';stalk.position.y=80;root.add(stalk);
  const axis=new T.CatmullRomCurve3([v(0,0,0),v(1,20,1),v(-2,45,2),v(0,66,0),v(1,76,-2)]);
  add(stalk,new T.TubeGeometry(axis,24,1.34,10),stem);
  // Height along the stem, azimuth, blade length, half width, inclination, roll.
  const shoots=[
    [.21,1.74,23,9,-.32,.15],[.24,-1.7,29,11,-.32,-.11],
    [.42,.12,41,16,-.46,-.24],[.43,3.06,43,17,-.56,.12],
    [.53,1.79,34,13,-.28,.26],[.57,4.47,36,14,-.13,-.2],
    [.6,.81,29,11,-.26,-.27],[.64,3.59,33,13,-.13,.24],
    [.73,-.14,42,17,-.15,.21],[.76,2.94,43,15,-.06,-.18],
    [.86,1.4,27,11,-.02,.24],[.91,4.22,27,11,.48,-.21],
    [.98,2.24,19,8,.66,.29],[.99,5.98,15,6,.63,-.18]
  ];
  shoots.forEach(([fraction,azimuth,length,width,angle,roll],i)=>{
    const branch=new T.Group();stalk.add(branch);branch.position.copy(axis.getPoint(fraction));
    const reach=length*.24,up=length*.23;
    const arc=new T.QuadraticBezierCurve3(v(0,0,0),v(reach*.6,up*.92,0),v(reach,up,0));
    add(branch,new T.TubeGeometry(arc,7,.62,7),stem);
    const bladeMesh=add(branch,blade(length,width,i*3.1),shades[i<8?i%2:(i%3+2)]);
    bladeMesh.position.set(reach,up,0);
    bladeMesh.userData={angle,roll,azimuth};
    // Avoid sampling the cached shadow of a previous leaf angle.
    bladeMesh.receiveShadow=false;
  });
  // Meniscus at both contacts. The pot and clay rim mask the submerged edges.
  const water=new T.MeshPhysicalMaterial({color:0x493428,roughness:.14,ior:1.333,
    transparent:true,opacity:.59,depthWrite:false,clearcoat:.76,clearcoatRoughness:.11});
  const reservoir=new T.Mesh(new T.LatheGeometry([
    [44.3,.25],[43.9,.12],[43.45,0],[42,-.03],[36.4,-.03],[35.7,.02],[35.2,.19],[34,.23]
  ].map(([r,y])=>new T.Vector2(r,y)),96),water);
  reservoir.name='Saucer water';reservoir.visible=false;
  root.add(reservoir);
  const film=new T.Mesh(dirt,new T.MeshPhysicalMaterial({color:0x2a1a11,roughness:.28,ior:1.333,
    transparent:true,opacity:.38,depthWrite:false,clearcoat:.48,clearcoatRoughness:.25}));
  film.name='Soil film';film.visible=false;
  root.add(film);
  return root;
}

// Clones share immutable geometry, maps and finishes but have independent pivots.
export function basilModel(source?:T.Group){
  const root=source?source.clone():growBasil();
  const stalk=root.getObjectByName('Stem')!;
  const twigs=stalk.children.filter(o=>o instanceof T.Group).map(branch=>{
    const bladeMesh=branch.children[1];
    const {angle,roll,azimuth}=bladeMesh.userData;
    return {branch,bladeMesh,angle,roll,azimuth};
  });
  // Pick the soil surface underneath instead of intersecting 1,140 grains.
  root.traverse(node=>{if(node instanceof T.InstancedMesh)node.raycast=()=>{}});
  const soil=['Topsoil','Soil grains'].map(name=>{
    const mesh=root.getObjectByName(name) as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
    if(source)mesh.material=mesh.material.clone();
    return mesh.material;
  });
  const reservoir=root.getObjectByName('Saucer water')!,film=root.getObjectByName('Soil film')!;
  // Reflections break along the two curved menisci and settle after watering.
  const motion={value:0},clock={value:0};
  const tray=reservoir as T.Mesh<T.LatheGeometry,T.MeshPhysicalMaterial>;
  if(source)tray.material=tray.material.clone();
  tray.material.onBeforeCompile=s=>{
    Object.assign(s.uniforms,{motion,clock});
    s.vertexShader='varying vec2 basin;\n'+s.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nbasin=position.xz;');
    s.fragmentShader='varying vec2 basin;uniform float clock,motion;\n'+s.fragmentShader
      .replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        float r=length(basin);
        float wave=sin(basin.x*.45+clock*9.)*cos(r*1.8-clock*5.);
        float slope=motion*wave;
        normal=normalize(normal+vec3(.07*slope,.05*slope,0.));
      `).replace('#include <opaque_fragment>',`
        #if NUM_DIR_LIGHTS > 0
          float lip=abs(abs(r-39.67+slope*.18)-3.85);
          float stripe=.46*basin.x+.7*basin.y+.87*slope;
          float sky=.025+.12*pow(max(0.,1.-abs(stripe-16.)*.09),2.);
          float edge=(1.-smoothstep(.0,.52,lip))*(.09+.11*sin(basin.x*.18));
          outgoingLight+=directionalLights[0].color*vec3(.74,.88,1.)*(sky+edge);
        #endif
        #include <opaque_fragment>`);
  };
  let disturbed=-10;
  for(const surface of [reservoir,film]){
    surface.raycast=()=>{};
    surface.receiveShadow=true;
    surface.renderOrder=2;
  }
  let last=-1,previous=-1;
  return {root,moisture(percent:number,ml=0){
    if(ml!==previous){
      if(previous>=0&&ml>previous)disturbed=performance.now()/1000;
      previous=ml;
      reservoir.visible=ml>0;
      const fill=ml/saucerCapacity;
      const y=5+7.98*fill;
      const radius=y<6?y+34:y<12?37+y*.5:y+31;
      reservoir.position.y=y;
      reservoir.scale.set(radius/44,1,radius/44);
    }
    if(percent===last)return;
    film.visible=percent>87;
    film.position.y=81+.48*T.MathUtils.smoothstep(percent,87,100);
    last=percent;
    const wet=percent/100;
    soil.forEach((m,i)=>{
      m.color.set(i?0xffffff:0x4c2b18).multiplyScalar(1.25-.95*wet);
      m.roughness=1-(i?.36:.55)*wet*wet;
    });
  },move(time:number,phase:number){
    clock.value=time;
    motion.value=time?1-T.MathUtils.smoothstep(time-disturbed,0,1.45):0;
    const a=tau*time/12+phase;
    stalk.rotation.z=.014*Math.sin(a)+.005*Math.sin(3*a);
    stalk.rotation.x=.011*Math.cos(2*a+.2);
    twigs.forEach(({branch,bladeMesh,angle,roll,azimuth},i)=>{
      const wave=Math.sin(2*a+i*.97);
      // Reapply the authored yaw. A cloned quaternion can decompose into
      // an equivalent Euler triple with a half-turn on the other two axes.
      branch.rotation.set(0,-azimuth,.019*wave);
      bladeMesh.rotation.set(roll+.028*Math.sin(2*a+i*.74),0,
        angle+.026*Math.sin(3*a+i*1.3)+.009*wave,'ZXY');
    });
  }};
}
