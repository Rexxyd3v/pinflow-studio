import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {kindOf,lift,localPoint,tankFloor,type Layout,type Point} from '../bench.ts';
import {hoseEndpoints,pumpOutlet} from '../irrigation.ts';
import {waterLine} from '../water.ts';
import {preparePump,pumpLoop} from './deviceCable.ts';
import {satinFinish} from './waterBottle.ts';

const V=T.Vector3;
function mesh<G extends T.BufferGeometry,M extends T.Material>(parent:T.Object3D,g:G,m:M,x=0,y=0,z=0){
  const o=new T.Mesh(g,m);o.position.set(x,y,z);
  o.castShadow=!m.transparent;o.receiveShadow=true;
  parent.add(o);return o;
}

// Approximate the light scattered by the motor through a thin nylon skin.
// The lobes depend on the viewing angle and on incident room illumination.
function nylonSkin(m:T.MeshPhysicalMaterial){
  m.onBeforeCompile=s=>{
    s.vertexShader='varying vec3 mould;\n'+s.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nmould=position;');
    s.fragmentShader='varying vec3 mould;\n'+s.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 refl=reflect(-geometryViewDir,normal);
      float f=clamp(dot(geometryViewDir,normal),0.,1.);
      float edge=pow(1.-f,2.);
      float body=smoothstep(9.,13.,mould.y)*(1.-smoothstep(38.,43.,mould.y));
      float grain=fract(sin(dot(floor(mould*7.),vec3(13.17,11.29,18.13)))*867.9)-.5;
      float fine=1.-smoothstep(.13,.46,length(fwidth(mould)));
      float strip=1.-smoothstep(.02,.27,abs(refl.x+.76));
      float ring=1.-smoothstep(.04,.42,abs(mould.y-10.22));
      float sheen=.4*strip*smoothstep(-.36,.42,refl.z)+edge*.34;
      float ao=(1.-.19*ring)*(1.-.21*(1.-smoothstep(1.2,3.4,length(mould.xz))));
      outgoingLight*=mix(vec3(1.0,.98,.91),vec3(.84,.88,.91),body);
      outgoingLight*=ao*(.93+sheen+grain*.07*fine);
      #include <opaque_fragment>`);
  };
}

// A thin transparent wall has much stronger reflection at grazing angles.
// Keep the pump and hose lumen readable without a second refraction pass.
function clearWall(m:T.MeshPhysicalMaterial,tubing=false){
  m.customProgramCacheKey=()=>tubing?'silicone-tube':'tank-wall';
  m.onBeforeCompile=s=>{
    s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 refl=reflect(-geometryViewDir,normal);
      float f=clamp(dot(geometryViewDir,normal),0.,1.);
      float edge=pow(1.-f,1.65);
      float strip=1.-smoothstep(.025,.195,abs(refl.y-.43));
      float soft=1.-smoothstep(.0,.33,abs(refl.x+.85));
      float gain=clamp(dot(outgoingLight,vec3(.24,.53,.23)),.0,1.);
      ${tubing?`
        outgoingLight*=.65+.42*f;
        outgoingLight+=gain*(.87*edge+strip*1.7+soft*.48);
        diffuseColor.a=.27+edge*.62+strip*.29+soft*.075;
      `:`
        outgoingLight+=gain*(.95*edge+strip*.85);
        diffuseColor.a=.105+edge*.46+strip*.09;
      `}
      #include <opaque_fragment>`);
  };
}

// Mini DC pump, dimensions in mm. The same lathe profiles form the outside
// of the outlet and its return wall down the bore, visible from overhead.
export function pumpModel(){
  const group=new T.Group();
  const grain=satinFinish();
  grain.repeat.set(2,2);
  const resin=new T.MeshPhysicalMaterial({color:0xfff6de,roughness:.39,clearcoat:.15,
    clearcoatRoughness:.35,map:grain,bumpMap:grain,bumpScale:.052,vertexColors:true});
  nylonSkin(resin);
  const foot=new T.MeshPhysicalMaterial({color:0xf1e4c7,roughness:.36,map:grain,bumpMap:grain,bumpScale:.05,clearcoat:.18});
  const seam=new T.MeshStandardMaterial({color:0xb69e76,roughness:.6});
  const rubber=new T.MeshStandardMaterial({color:0x1e1c23,roughness:.52,map:grain,bumpMap:grain,bumpScale:.034});
  const spin=(x:number,profile:number[][],material:T.Material=resin)=>{
    const g=new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),56);
    const colors=[],uv=g.getAttribute('uv');
    for(let i=0;i<uv.count;i++){
      const [,y,b=1]=profile[i%profile.length];
      colors.push(b,b,b);uv.setY(i,y/34);
    }
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    return mesh(group,g,material,x);
  };
  const x=6,n=pumpOutlet.x;
  spin(x,[[0,.4],[10,.4],[11.3,.65],[12,1.4],[12.1,3],[12.1,7.8],[12.45,8.2],
    [12.45,9],[12,9.35],[10,9.35],[0,9.35]],foot);
  spin(x,[[11.85,9.3],[12.1,9.38],[12.1,9.55],[11.9,9.65]],seam);
  spin(x,[[11,9.42,.65],[12.15,9.6,.8],[12.45,9.98,.9],[12.45,12,.97],
    [12.32,15,.98],[12.24,19,.72],[12.16,32,.65],[12.12,36,.8],
    [12.09,41,.99],[12.04,44],[11.9,44.95],[11.46,45.65],[10.93,46],
    [10.4,46.1],[10.28,46.1,.7],[10.08,45.97,.72],[9.85,46.4,.94],
    [9.45,46.76],[8.95,46.92],[2.4,46.96],[1.72,46.67,.78],[1.4,46.14,.48],[0,46,.32]]);
  spin(x,[[9.99,46.08],[10.08,46.17],[10.19,46.08]],seam);
  spin(x,[[1.5,46.69],[1.98,46.78],[2.12,46.84],[2.19,46.9]],seam);
  spin(x,[[1.1,46.1],[1.64,46.5],[1.48,47.25],[1.13,47.5]],rubber);
  // Recessed intake vents around the volute and molded web under the barb.
  for(let i=0;i<20;i++){
    const a=i*Math.PI/10;
    const vent=mesh(group,new RoundedBoxGeometry(1.28,2.25,.55,1,.25),seam,
      x+11.88*Math.sin(a),2.38,11.88*Math.cos(a));
    vent.rotation.y=a;
  }
  mesh(group,new RoundedBoxGeometry(15,8.85,12.4,3,1.4),foot,-7.1,4.88);
  spin(n,[[0,.45],[5.3,.45],[6.12,.83],[6.45,1.46],[6.45,8.18],[6.1,8.95],[5.57,9.3],[0,9.3]],foot);
  spin(n,[[5.12,9.24,.76],[4.55,9.6,.91],[4.24,10],[4.17,13.38],[4,13.74],[3.72,13.8],
    [3.43,14,.93],[3.35,17.52],[3.57,17.65],[3.56,17.95],[3.13,18.86],
    [3.12,21.62],[2.91,21.95],[2.2,22],[1.94,21.84,.82],[1.92,20.65,.56],
    [1.92,16.4,.28],[1.92,11,.1],[0,11,.1]]);
  spin(n,[[1.93,13],[1.92,12.95],[0,12.95]],rubber);
  spin(n,[[3.38,14],[3.44,14.14],[3.38,14.3]],foot);
  spin(x,[[11.98,7.48],[12.25,7.55],[12.18,7.7]],foot);
  // Overmoulded cable arches above the tank rim. The metal ends and the
  // two electrical sockets share the same positions, even after rotation.
  const split=new T.Group();
  split.position.set(12,2.3,65);
  const tube=(points:number[][],r:number,mat:T.Material,segments=32)=>{
    const curve=new T.CatmullRomCurve3(points.map(v=>new V(...v)));
    return mesh(split,new T.TubeGeometry(curve,segments,r,12,false),mat,-12,-2.3,-65);
  };
  const loop=new T.CatmullRomCurve3(pumpLoop().map(v=>new V(...v)));
  preparePump(group,split,mesh(group,new T.TubeGeometry(loop,144,1.12,12),rubber));
  const metal=new T.MeshStandardMaterial({color:0xd9dad6,roughness:.3,metalness:.8});
  for(const sign of [-1,1]){
    const jacket=sign<0?new T.MeshStandardMaterial({color:0xd12c21,roughness:.46}):rubber;
    const end=12+5*sign;
    tube([[12+.39*sign,2.35,54.9],[12+2.5*sign,2.4,57.6],[end,2.3,60.5],[end,2.3,62.3]],.56,jacket,14);
    tube([[end,2.3,62.2],[end,2.3,65]],.31,metal,2);
    for(let i=0;i<3;i++)tube([[end,2.3,64.6],[end+.23*(i-1),2.36,65.3]],.105,metal,2);
  }
  return group;
}

// Rounded rectangular cross section shared by the reservoir, water and lip.
function outline(w:number,d:number,r:number){
  const shape=new T.Shape(),x=w/2,z=d/2;
  shape.moveTo(-x+r,-z);
  shape.lineTo(x-r,-z);shape.absarc(x-r,-z+r,r,-Math.PI/2,0,false);
  shape.lineTo(x,z-r);shape.absarc(x-r,z-r,r,0,Math.PI/2,false);
  shape.lineTo(-x+r,z);shape.absarc(-x+r,z-r,r,Math.PI/2,Math.PI,false);
  shape.lineTo(-x,-z+r);shape.absarc(-x+r,-z+r,r,Math.PI,Math.PI*1.5,false);
  return shape;
}

function tankScale(){
  const c=document.createElement('canvas');
  c.width=512;c.height=512;
  const ctx=c.getContext('2d')!;
  ctx.fillStyle='#ebfdff';
  ctx.shadowColor='#063048';ctx.shadowBlur=4;
  ctx.font='bold 30px Arial';
  ctx.textAlign='right';
  for(let i=1;i<=16;i++){
    const y=512-512*(tankFloor+47*i/16)/56;
    ctx.fillRect(420,y,i%4===0?68:33,i%4===0?5:3);
    if(i%4===0)ctx.fillText(String(i*25)+(i===16?' mL':''),402,y+12);
  }
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  return new T.MeshBasicMaterial({name:'Reservoir scale',map,transparent:true,alphaTest:.04,depthWrite:false});
}

function poolSurface(){
  const m=new T.MeshPhysicalMaterial({name:'Reservoir surface',color:0x37b3ce,transparent:true,opacity:.38,
    depthWrite:false,roughness:.13,clearcoat:.68,clearcoatRoughness:.085});
  const time={value:0},inlet={value:new T.Vector2()},active={value:0};
  m.onBeforeCompile=s=>{
    Object.assign(s.uniforms,{time,inlet,disturbance:active});
    s.vertexShader='varying vec2 pool;\n'+s.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\npool=position.xz;');
    s.fragmentShader='varying vec2 pool;uniform float time,disturbance;uniform vec2 inlet;\n'+s.fragmentShader
      .replace('#include <opaque_fragment>',`
        float wave=sin(pool.y*.42+sin(pool.x*.22)+time)*.45+cos(pool.x*.24+pool.y*.33-time)*.35;
        float r=length(pool-inlet);
        float ripple=disturbance*cos(r*.86-time*3.)*exp(-r*.046);
        vec2 d=abs(pool)-vec2(52.,34.);
        float side=length(max(d,0.))+min(max(d.x,d.y),0.);
        float lip=smoothstep(3.4,5.5,side);
        vec3 beam=vec3(.0);
        #if NUM_DIR_LIGHTS > 0
          beam=directionalLights[0].color;
        #endif
        float streak=abs(pool.x*.033-pool.y*.021+wave*.11+ripple*.2+.79);
        float gleam=(1.-smoothstep(.02,.29,streak))*.22+lip*.28+max(.0,ripple)*.14;
        vec2 cells=pool*.24+vec2(wave*.56,ripple*.49);
        float ridges=abs(sin(cells.x+sin(cells.y*.72+time*.35))+
          cos(cells.y+.6*sin(cells.x-time*.35))*.82);
        float caustic=1.-smoothstep(.0,.22,ridges);
        gleam+=caustic*.055+pow(1.-smoothstep(.0,.22,abs(streak-.4)),3.)*.066;
        outgoingLight*=.84+.095*wave+.16*ripple;
        outgoingLight+=beam*gleam;
        diffuseColor.a=.24+gleam*.64+.18*lip;
        #include <opaque_fragment>`);
  };
  return {m,time,inlet,active};
}

export function tankModel(){
  const group=new T.Group();
  const shell=new T.MeshPhysicalMaterial({color:0xbdedfa,transparent:true,opacity:.17,depthWrite:false,
    roughness:.13,clearcoat:1,clearcoatRoughness:.085,name:'Reservoir glass'});
  const edge=shell.clone();edge.opacity=.49;
  clearWall(shell);
  const liquid=new T.MeshPhysicalMaterial({name:'Reservoir water',color:0x0579a4,transparent:true,opacity:.34,
    depthWrite:false,roughness:.16,clearcoat:.45});
  liquid.onBeforeCompile=s=>{
    s.vertexShader='varying float waterY;\n'+s.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nwaterY=position.y;');
    s.fragmentShader='varying float waterY;\n'+s.fragmentShader.replace('#include <opaque_fragment>',`
      float depth=1.-clamp(waterY,0.,1.);
      outgoingLight*=mix(vec3(.88,1.28,1.2),vec3(.28,.46,.66),depth);
      diffuseColor.a=.18+.28*depth+.17*smoothstep(.92,1.,waterY);
      #include <opaque_fragment>`);
  };
  const extrude=(shape:T.Shape,h:number,bevel:number)=>new T.ExtrudeGeometry(shape,
    {depth:h,curveSegments:6,bevelEnabled:bevel>0,bevelSize:bevel,bevelThickness:bevel,bevelSegments:3}).rotateX(-Math.PI/2);
  const ring=(w:number,d:number,r:number,t:number)=>{
    const shape=outline(w,d,r);shape.holes.push(outline(w-2*t,d-2*t,r-t));return shape;
  };
  const floor=mesh(group,extrude(outline(118,82,7),2,.42),edge,0,.56);
  floor.renderOrder=1;
  const wall=mesh(group,extrude(ring(119,83,7.5,1.5),51,.32),shell,0,3.1);
  wall.renderOrder=4;
  const rim=mesh(group,extrude(ring(119,83,7.5,2.38),1.32,.45),edge,0,54.17);
  rim.renderOrder=6;rim.castShadow=true;
  const bulk=mesh(group,extrude(outline(115,79,5.5),1,0),liquid,0,tankFloor);
  bulk.renderOrder=2;
  const optical=poolSurface();
  const surface=mesh(group,new T.ShapeGeometry(outline(115.2,79.2,5.6),10).rotateX(-Math.PI/2),optical.m);
  surface.renderOrder=3;
  const lip=mesh(group,extrude(ring(115.1,79.1,5.55,.52),.45,.08),edge);
  lip.renderOrder=5;
  const ink=tankScale();
  for(const sign of [-1,1]){
    const ruler=mesh(group,new T.PlaneGeometry(56,56),ink,23*sign,28,41.91*sign);
    ruler.rotation.y=sign<0?Math.PI:0;ruler.renderOrder=7;
  }
  // The open tank transmits light. Only its thick rim and feet cast opaque
  // shadows. A soft contact patch grounds the transparent base on the mat.
  const contact=new T.ShaderMaterial({transparent:true,depthWrite:false,
    vertexShader:`varying vec2 p;void main(){
      p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
    fragmentShader:`varying vec2 p;void main(){
      vec2 q=abs(p)-vec2(51.,33.);
      float d=length(max(q,0.))+min(max(q.x,q.y),0.);
      float a=(1.-smoothstep(5.,9.,d))*(.32+.29*smoothstep(0.,6.,d));
      gl_FragColor=vec4(.0,.035,.065,a);
    }`
  });
  const shadow=mesh(group,new T.PlaneGeometry(120,84),contact,0,.01);
  shadow.rotation.x=-Math.PI/2;shadow.raycast=()=>{};
  const foot=new T.MeshStandardMaterial({color:0x324859,roughness:.66});
  for(const x of [-51,51])for(const z of [-33,33])
    mesh(group,new T.CylinderGeometry(3.6,3.4,.75,20),foot,x,.375,z);
  return {group,level(p:Point){
    const y=waterLine(p);
    bulk.visible=surface.visible=lip.visible=y>tankFloor;
    bulk.scale.y=Math.max(.001,y-tankFloor);
    surface.position.y=y+.025;lip.position.y=y;
  },animate(time:number,flowing:boolean){
    optical.time.value=time*2.1;
    optical.active.value=Number(flowing);
  }};
}

function hosePath(l:Layout,p:Point){
  const {start,end}=hoseEndpoints(l,p);
  if(!start&&!end){
    const points=[];
    for(let i=0;i<=24;i++){
      const a=.43+i*(Math.PI*2-.86)/24;
      points.push(new V(37*Math.sin(a),4.15,27*Math.cos(a)));
    }
    return {curve:new T.CatmullRomCurve3(points),gap:0};
  }
  const local=(q:{x:number;z:number;y:number})=>{
    const a=localPoint(p,q);
    return new V(a.x,q.y,a.z);
  };
  const a=start?local(start):new V(0,4,0);
  const b=end?local(end):new V(0,0,0);
  const vertical=new V(0,1,0);
  const dir=new V(b.x-a.x,0,b.z-a.z);
  const length=dir.length();
  if(length<.01)dir.set(1,0,0);else dir.normalize();
  const kit=p.outletId&&kindOf(p.outletId);
  const soil=kit==='basil';
  const gap=soil?9:kit==='waterTank'?60-b.y:end?14:18;
  const rise=Math.max(start?78:30,b.y+gap+32);
  const last=b.clone().addScaledVector(vertical,gap);
  const middle=a.clone().lerp(b,.5);
  middle.y=rise+Math.min(length*.07,18);
  // Keep the vertical run straight over the barb until it clears the rim.
  const reach=Math.min(23,length*.26);
  const path=new T.CurvePath<T.Vector3>();
  const left=a.clone().addScaledVector(vertical,start?Math.max(9,rise-29-a.y):0);
  if(start)path.add(new T.LineCurve3(a,left));
  const c1=start?left.clone().addScaledVector(vertical,33):left.clone().addScaledVector(dir,reach);
  const c2=middle.clone().addScaledVector(dir,-reach);
  path.add(new T.CubicBezierCurve3(left,c1,c2,middle));
  const c3=middle.clone().addScaledVector(dir,reach);
  const c4=last.clone().addScaledVector(vertical,36);
  path.add(new T.CubicBezierCurve3(middle,c3,c4,last));
  return {curve:path,gap};
}

export function hoseModel(){
  const group=new T.Group();
  const hose=new T.MeshPhysicalMaterial({color:0x80c3d0,transparent:true,opacity:.46,depthWrite:false,
    roughness:.23,clearcoat:.87,clearcoatRoughness:.12});
  clearWall(hose,true);
  const lining=new T.MeshPhysicalMaterial({color:0x256779,transparent:true,opacity:.41,
    depthWrite:false,side:T.BackSide,roughness:.28});
  const blue=new T.MeshPhysicalMaterial({color:0x08a9ce,transparent:true,opacity:.85,roughness:.17,depthWrite:false});
  const outside=mesh(group,new T.BufferGeometry(),hose);
  const inside=mesh(group,new T.BufferGeometry(),lining);
  const water=mesh(group,new T.BufferGeometry(),blue);
  outside.renderOrder=10;outside.castShadow=true;
  inside.renderOrder=8;water.renderOrder=9;
  const sleeves=[0,1].map(()=>{
    const sleeve=mesh(group,new T.CylinderGeometry(2.98,2.98,4.8,28,1,true),
      new T.MeshStandardMaterial({color:0x174e58,roughness:.45,side:T.BackSide}));
    return sleeve;
  });
  const ends=[0,1].map(()=>mesh(group,new T.RingGeometry(2.96,4.04,32),
    new T.MeshStandardMaterial({color:0xc6e9ed,roughness:.27,side:T.DoubleSide})));
  // A removable spring clip supports the outlet above the dirt. The two
  // fingers straddle the basil pot's 45.5–50.5 mm ceramic lip.
  const clip=new T.Group();group.add(clip);
  const acetal=new T.MeshPhysicalMaterial({color:0x21404a,roughness:.35,clearcoat:.25});
  mesh(clip,new T.TorusGeometry(4.56,.86,9,40).rotateX(Math.PI/2),acetal);
  mesh(clip,new RoundedBoxGeometry(14,2.1,5,2,.8),acetal,11,0,0);
  for(const x of [10.1,17.8])
    mesh(clip,new RoundedBoxGeometry(1.8,9,5,2,.75),acetal,x,-4.4,0);
  const jet=mesh(group,new T.CylinderGeometry(1.12,.78,1,12),
    new T.MeshPhysicalMaterial({color:0x9abac1,roughness:.13,transparent:true,opacity:.56,
      depthWrite:false,clearcoat:.65}));
  jet.renderOrder=11;
  const sparkle=new T.MeshBasicMaterial({color:0xd1f4f6,transparent:true,opacity:.56,depthWrite:false});
  const beads=new T.InstancedMesh(new T.SphereGeometry(1,10,6),sparkle,12);
  beads.renderOrder=11;beads.frustumCulled=false;beads.raycast=()=>{};group.add(beads);
  let geometryKey='',path:T.Curve<T.Vector3>,gap=0;
  const temp=new T.Object3D(),axis=new V(0,0,1);
  const tip=new V();
  function shape(l:Layout,p:Point){
    const {start,end}=hoseEndpoints(l,p);
    const key=JSON.stringify([start,end,p.x,p.z,p.turn,p.outletId]);
    if(geometryKey===key)return;
    geometryKey=key;
    const data=hosePath(l,p);
    path=data.curve;gap=data.gap;
    const replace=(obj:T.Mesh,r:number)=>{
      obj.geometry.dispose();
      obj.geometry=new T.TubeGeometry(path,72,r,16,false);
    };
    replace(outside,4);replace(inside,3);replace(water,2.94);
    ends.forEach((e,i)=>{
      e.position.copy(path.getPointAt(i));
      const tangent=path.getTangentAt(i);
      e.quaternion.setFromUnitVectors(axis,tangent);
      sleeves[i].position.copy(e.position).addScaledVector(tangent,i?-2.4:2.4);
      sleeves[i].quaternion.setFromUnitVectors(new V(0,1,0),tangent);
      sleeves[i].visible=i===1||!start;
    });
    tip.copy(ends[1].position);
    clip.visible=!!end&&!!p.outletId&&kindOf(p.outletId)==='basil';
    if(clip.visible){
      const pot=localPoint(p,l.parts[p.outletId!]);
      clip.position.copy(tip);clip.position.y-=2.25;
      clip.rotation.y=-Math.atan2(tip.z-pot.z,tip.x-pot.x);
    }
    jet.scale.y=Math.max(.001,gap);jet.position.copy(tip);jet.position.y-=gap/2;
  }
  function animate(t:number,on:boolean){
    water.visible=beads.visible=jet.visible=!!gap&&on;
    if(!beads.visible)return;
    for(let i=0;i<beads.count;i++){
      const u=(i*.139+t*.74)%1;
      if(i<8){
        path.getPointAt(u,temp.position);
        temp.scale.setScalar(.72+i%3*.21);
      }else{
        temp.position.copy(tip);
        temp.position.x+=Math.sin(i*5)*u*4;
        temp.position.z+=Math.cos(i*5)*u*4;
        temp.position.y+=-gap+u*(1-u)*10;
        temp.scale.setScalar(.7-u*.32);
      }
      temp.updateMatrix();beads.setMatrixAt(i,temp.matrix);
    }
    beads.instanceMatrix.needsUpdate=true;
  }
  animate(0,false);
  return {group,shape,animate};
}
