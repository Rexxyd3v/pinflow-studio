import * as T from 'three';
import {bottleCapacity} from '../bench.ts';

const bodyX=-17, nozzle=new T.Vector3(46,89,0), floor=4, fillHeight=99;

// A fine, repeatable satin finish. Mipmaps filter the grain away at bench scale.
export function satinFinish(){
  const n=128,bytes=new Uint8Array(n*n*4);
  let seed=435;
  for(let i=0;i<bytes.length;i+=4){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    bytes[i]=bytes[i+1]=bytes[i+2]=227+(seed>>>27)*.9;
    bytes[i+3]=255;
  }
  const map=new T.DataTexture(bytes,n,n);
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.repeat.set(4,2);map.generateMipmaps=true;
  map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;
  map.needsUpdate=true;
  return map;
}

// Thin wall reflection and optical depth, evaluated before tone mapping.
// The studio strips follow the reflected view and fade with scene lighting.
function bottleFinish(mat:T.MeshPhysicalMaterial,water=false){
  mat.customProgramCacheKey=()=>water?'water-depth':'satin-wall';
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='varying float localY;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nlocalY = position.y;');
    shader.fragmentShader='varying float localY;\n'+shader.fragmentShader.replace(
      '#include <opaque_fragment>',`
        float facing = clamp(dot(normal,geometryViewDir),0.,1.);
        float rim = pow(1.0-facing,2.4);
        vec3 reflected = reflect(-geometryViewDir,normal);
        float energy = min(1.2,dot(outgoingLight,vec3(.25,.65,.1)));
        ${water?`
          float path = smoothstep(.0,.74,facing);
          float depth = (1.0-localY)*path;
          float bottom = 1.0-smoothstep(.0,.085,localY);
          float top = smoothstep(.96,1.,localY);
          outgoingLight *= mix(vec3(.94,1.32,1.08),vec3(.32,.54,.76),depth);
          outgoingLight *= 1.0-.45*bottom-.38*top;
          outgoingLight += energy*vec3(.35,1.2,1.25)*(rim+.42*smoothstep(.34,.9,abs(reflected.x)));
          diffuseColor.a = .48+.22*path+.09*depth+.12*bottom;
        `:`
          float wide = 1.0-smoothstep(.038,.28,abs(reflected.x+.83));
          float thin = 1.0-smoothstep(.015,.085,abs(reflected.x-.91));
          float strip = (wide*.72+thin*.87)*smoothstep(-.25,.2,reflected.z);
          float heel = 1.0-smoothstep(2.0,11.0,localY);
          outgoingLight *= 1.0-.36*heel;
          outgoingLight += energy*(1.9*strip+rim*.8);
          diffuseColor.a = clamp(.12+.58*rim+strip*.34+.14*heel,.1,.83);
        `}
        #include <opaque_fragment>`);
  };
}

// The water surface catches the key light across the curved meniscus.
// Use a world-space direction so rotating the bottle doesn't turn the light.
function waterSurface(){
  const material=new T.MeshPhysicalMaterial({color:0x21a7bf,roughness:.08,clearcoat:.85,
    transparent:true,depthWrite:false,opacity:.88});
  material.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 disc;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\ndisc = (mat3(modelMatrix)*position).xz / 28.3;');
    shader.fragmentShader='varying vec2 disc;\n'+shader.fragmentShader.replace(
      '#include <opaque_fragment>',`
        #if NUM_DIR_LIGHTS > 0
          vec2 key = inverseTransformDirection(directionalLights[0].direction,viewMatrix).xz;
          float across = dot(disc,key);
          float r = length(disc);
          float reflection = 1.-smoothstep(.02,.21,abs(across-.29+r*r*.13));
          float glint = 1.-smoothstep(.005,.04,abs(across-.14+r*r*.13));
          float edge = smoothstep(.77,.985,r);
          vec3 beam = directionalLights[0].color;
          outgoingLight *= .75+across*.55-edge*.22;
          outgoingLight += beam*(reflection*.075+glint*.06+edge*.16);
        #endif
        #include <opaque_fragment>`);
  };
  return material;
}

function printScale(){
  const canvas=document.createElement('canvas');
  canvas.width=512;canvas.height=1024;
  const c=canvas.getContext('2d')!;
  c.scale(2,2);
  c.fillStyle='#08335b';
  c.font='bold 23px Arial';
  c.fillText('H₂O',32,61);
  c.font='bold 13px Arial';
  c.fillText('250 mL',32,79);
  c.fillRect(32,90,51,2);
  for(let i=1;i<=25;i++){
    const y=(106-floor-i*fillHeight/25)*512/104-1;
    const major=i%5===0;
    c.fillRect(major?126:148,y,major?48:26,major?3:1.6);
    if(major){
      c.font='bold 19px Arial';
      c.fillText(String(i*10),181,y+8);
    }
  }
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  return new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,alphaTest:.025});
}

// Graduated LDPE wash bottle. The two shells are drawn around the liquid
// without a framebuffer transmission pass or a second scene render.
export function waterBottle(){
  const root=new T.Group(),body=new T.Group();
  body.position.x=bodyX;root.add(body);
  const spin=(name:string,profile:number[][],mat:T.Material,order=0)=>{
    const mesh=new T.Mesh(new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),64),mat);
    mesh.name=name;mesh.renderOrder=order;body.add(mesh);return mesh;
  };
  const grain=satinFinish();
  const clear=new T.MeshPhysicalMaterial({color:0xb9e0ec,roughness:.26,clearcoat:.68,
    map:grain,bumpMap:grain,bumpScale:.065,
    clearcoatRoughness:.22,transparent:true,opacity:.2,depthWrite:false});
  const moulded=new T.MeshPhysicalMaterial({color:0xd4eef5,roughness:.15,clearcoat:.78,transparent:true,opacity:.43,depthWrite:false});
  const seal=new T.MeshStandardMaterial({color:0x025553,roughness:.43});
  const teal=new T.MeshPhysicalMaterial({color:0x008576,roughness:.42,clearcoat:.12,map:grain,bumpMap:grain,bumpScale:.09});
  const tube=new T.MeshStandardMaterial({color:0xd0e5e3,roughness:.26,map:grain,bumpMap:grain,bumpScale:.04});
  const shell=spin('Frosted bottle',[[0,1.7],[23,1.7],[25,0],[27,0],[29,1],[30,3],[30,5],[30,98],[30,101],
    [29.8,103],[29,105],[27.5,106.8],[25,108.3],[21,109.3],[15.8,110.8],[14,112.3],
    [13.2,114],[13.2,120],[12,120]],clear,4);
  const uv=shell.geometry.getAttribute('uv'),pos=shell.geometry.getAttribute('position');
  for(let i=0;i<uv.count;i++)uv.setY(i,pos.getY(i)/120);
  const back=clear.clone();back.side=T.BackSide;back.opacity=.25;
  bottleFinish(clear);
  const rear=new T.Mesh(shell.geometry,back);rear.renderOrder=1;body.add(rear);
  spin('Base lip',[[24,1.6],[25,.15],[27,.15],[29.3,1.25],[30.2,3.5],[30.1,5],[29.9,5.3]],moulded,5);
  spin('Shoulder bead',[[29.97,99.7],[30.17,100],[30.17,100.65],[29.97,101]],moulded,5);
  spin('Neck ring',[[13,113],[14.8,113.5],[15,114.5],[14.8,115.3],[13,115.5]],moulded,5);
  spin('Gasket',[[13,115.7],[15.1,116.2],[15.1,118],[13,118.3]],seal);
  spin('Screw cap',[[0,117.2],[14.8,117.2],[15.5,118],[15.5,130],[14.9,131.2],[13.8,131.6],
    [5,131.6],[4.4,132.1],[4.4,135],[3.7,135.6],[0,135.6]],teal);
  const ribs=new T.InstancedMesh(new T.CylinderGeometry(.44,.44,11.5,6),teal,60);
  for(let i=0;i<60;i++){
    const a=i*Math.PI/30;
    ribs.setMatrixAt(i,new T.Matrix4().makeTranslation(15.47*Math.sin(a),124.2,15.47*Math.cos(a)));
  }
  body.add(ribs);
  spin('Tamper band',[[14.9,115.9],[15.6,116.25],[15.6,117.05],[14.9,117.22]],teal);
  spin('Cap seal',[[3.9,131.7],[5.35,131.7],[5.35,132.45],[4.2,132.7]],seal);
  spin('Cap crown',[[12.6,131.6],[12.92,131.85],[13.25,131.6]],teal);
  const ink=printScale();
  const label=new T.CylinderGeometry(30.18,30.18,104,48,1,true,-.91,1.82);
  for(const angle of [0,Math.PI]){
    const face=new T.Mesh(label,ink);face.renderOrder=6;face.position.y=54;
    face.rotation.y=angle;body.add(face);
  }
  const pipe=(path:T.Curve<T.Vector3>,radius:number,m:T.Material)=>{
    const mesh=new T.Mesh(new T.TubeGeometry(path,42,radius,12,false),m);body.add(mesh);return mesh;
  };
  pipe(new T.CatmullRomCurve3([new T.Vector3(0,117,0),new T.Vector3(0,70,0),
    new T.Vector3(-3,30,0),new T.Vector3(-12,6,0)]),2.05,
    new T.MeshStandardMaterial({color:0xafe2e3,transparent:true,opacity:.62,depthWrite:false})).renderOrder=1;
  const spout=new T.CurvePath<T.Vector3>();
  spout.add(new T.CubicBezierCurve3(new T.Vector3(0,134,0),new T.Vector3(0,154,0),
    new T.Vector3(9,154,0),new T.Vector3(36,144,0)));
  spout.add(new T.CubicBezierCurve3(new T.Vector3(36,144,0),new T.Vector3(61,134.7,0),
    new T.Vector3(63,130,0),new T.Vector3(63,105,0)));
  pipe(spout,2.48,tube);
  spin('Nozzle',[[.75,89],[1.45,89],[2.7,101],[3.15,101.4],[3.15,106],[2.65,107],[0,107]],teal).position.x=nozzle.x-bodyX;
  const mouth=new T.Mesh(new T.CircleGeometry(.77,16),seal);
  mouth.rotation.x=Math.PI/2;mouth.position.set(nozzle.x-bodyX,89,0);body.add(mouth);
  const liquid=new T.MeshPhysicalMaterial({color:0x0099c6,roughness:.1,clearcoat:.75,
    transparent:true,depthWrite:false});
  bottleFinish(liquid,true);
  const water=spin('Water',[[0,0],[27,0],[28,.008],[28.3,.02],[28.3,1]],liquid,2);
  const surface=spin('Meniscus',[[28.37,1.2],[28.22,.68],[27.98,.27],[27.45,.07],[26,0],[0,0]],
    waterSurface(),3);
  const edge=new T.Mesh(new T.TorusGeometry(28.22,.32,8,80),moulded);
  edge.rotation.x=Math.PI/2;edge.position.y=.79;edge.renderOrder=4;surface.add(edge);
  const bubbles=new T.InstancedMesh(new T.SphereGeometry(1,10,6),moulded,19);
  for(let i=0;i<bubbles.count;i++){
    const angle=i*2.4+Math.sin(i)*.05,radius=27.7-(i%4)*.38;
    const r=.27+.42*Math.pow(Math.cos(i*4.63),4);
    bubbles.setMatrixAt(i,new T.Matrix4().makeScale(r,r*.82,r)
      .setPosition(radius*Math.sin(angle),.13,radius*Math.cos(angle)));
  }
  bubbles.renderOrder=4;surface.add(bubbles);
  water.position.y=floor;
  function level(ml:number){
    const h=fillHeight*T.MathUtils.clamp(ml/bottleCapacity,0,1);
    water.visible=surface.visible=h>0;
    water.scale.y=Math.max(.001,h);surface.position.y=floor+h;
  }
  level(200);
  return {root,level,body,water};
}

// The normal shadow map handles the solid cap and nozzle. Project the
// translucent wall and water onto the mat separately so they transmit light.
// Kept outside the model so the projection never expands its picking bounds.
export function bottleShadow(scene:T.Scene,bottle:Pick<ReturnType<typeof waterBottle>,'body'|'water'>){
  const uniforms={
    anchor:{value:new T.Vector2()},sun:{value:new T.Vector2()},
    bounds:{value:new T.Vector2()},height:{value:0},lift:{value:0},
    power:{value:0},tint:{value:new T.Color()}
  };
  const material=new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,
    vertexShader:`
      varying vec2 ground;
      void main(){
        vec4 world=modelMatrix*vec4(position,1.);
        ground=world.xz;
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader:`
      varying vec2 ground;
      uniform vec2 anchor,sun,bounds;
      uniform float height,lift,power;
      uniform vec3 tint;
      float shade(vec2 p,float h,float radius){
        vec2 run=sun*h;
        float k=clamp(dot(p,run)/max(dot(run,run),.001),0.,1.);
        float blur=2.+.045*(lift+h*k);
        return 1.-smoothstep(radius-blur,radius+blur,length(p-run*k));
      }
      void main(){
        if(any(greaterThan(abs(ground),bounds)))discard;
        vec2 rel=ground-anchor;
        float contact=(1.-smoothstep(24.,37.,length(rel)))*.58*exp(-.16*lift);
        vec2 p=rel-sun*lift;
        float fill=smoothstep(0.,22.,height);
        float body=shade(p,105.,29.);
        float water=fill*shade(p,height,27.);
        float alpha=power*(body*.17+water*.19);
        // A soft crescent of refracted skylight at the far edge of the water.
        vec2 d=p-sun*height*.74;
        float arc=length(d)-20.;
        float light=exp(-.038*arc*arc)
          *smoothstep(-6.,18.,dot(d,normalize(sun)))*fill*power*exp(-lift*.024);
        vec3 col=mix(vec3(.002,.014,.019),vec3(.26,.9,.93)*tint,light);
        gl_FragColor=vec4(col,max(contact,alpha));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const plane=new T.Mesh(new T.PlaneGeometry(1,1),material);
  plane.rotation.x=-Math.PI/2;
  plane.visible=false;plane.raycast=()=>{};
  scene.add(plane);
  const center=new T.Vector3();
  return (visible:boolean,offset:T.Vector3,
    key:T.DirectionalLight,mat?:{width:number;depth:number}|null)=>{
    plane.visible=visible;
    if(!visible)return;
    bottle.body.getWorldPosition(center);
    const lift=Math.max(0,center.y);
    const dir=uniforms.sun.value.set(-offset.x/offset.y,-offset.z/offset.y);
    uniforms.anchor.value.set(center.x,center.z);
    uniforms.bounds.value.set(mat?mat.width/2:1e7,mat?mat.depth/2:1e7);
    uniforms.power.value=Math.min(1,key.intensity*.32)*Math.exp(-lift*.003);
    uniforms.tint.value.copy(key.color).multiplyScalar(Math.min(1,key.intensity*.21));
    uniforms.lift.value=lift;
    uniforms.height.value=bottle.water.visible?bottle.water.scale.y:0;
    plane.position.set(center.x+dir.x*(lift+53),.001,center.z+dir.y*(lift+53));
    const width=86+.1*lift;
    plane.scale.set(width+105*Math.abs(dir.x),width+105*Math.abs(dir.y),1);
  };
}

// A short squeeze, with the nozzle pointing down. The model returns to its
// anchor, leaving its footprint and every electrical connection unchanged.
export function waterStream(scene:T.Scene){
  const spray=new T.Group();
  const liquid=new T.MeshPhysicalMaterial({color:0x9abac1,roughness:.13,clearcoat:.65,transparent:true,opacity:.54,depthWrite:false});
  const jet=new T.Mesh(new T.CylinderGeometry(.96,1.22,1,10),liquid);
  const drops=new T.InstancedMesh(new T.SphereGeometry(1,8,6),liquid,14);
  drops.frustumCulled=false;
  spray.add(jet,drops);spray.visible=false;scene.add(spray);
  spray.children.forEach(m=>{m.renderOrder=7;m.raycast=()=>{}});
  const grain=new T.Object3D();
  let flight:ReturnType<typeof start>|undefined;
  function start(host:T.Group,bottle:Pick<ReturnType<typeof waterBottle>,'root'|'level'>,end:T.Vector3,plantView:T.Vector3|undefined,
    left:number,ml:number){
    const origin=host.getWorldPosition(new T.Vector3());
    const dir=end.clone().sub(origin);dir.y=0;
    if(dir.lengthSq()<1)dir.x=1;
    dir.normalize();
    if(plantView){
      // Approach from a front corner of the rim, keeping the stream visible
      // and the bottle outside the pot even when it started behind the plant.
      plantView.y=0;
      if(plantView.lengthSq()>.0001){
        plantView.normalize();
        const side=plantView.z*dir.x-plantView.x*dir.z<0?-1:1;
        dir.copy(plantView).applyAxisAngle(new T.Vector3(0,1,0),side*.94);
      }
      end.addScaledVector(dir,-35);
    }
    const aim=end.clone().addScaledVector(dir,-nozzle.x);
    aim.y=Math.max(15,end.y+48-nozzle.y);
    const yaw=Math.atan2(-dir.z,dir.x);
    const q=host.getWorldQuaternion(new T.Quaternion()).invert().multiply(
      new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),yaw));
    return {host,bottle,end,aim:host.worldToLocal(aim.clone()),q,left,ml,
      height:aim.y+nozzle.y-end.y,start:performance.now()};
  }
  function stop(){
    if(!flight)return;
    const {bottle,left}=flight;
    bottle.root.position.set(0,0,0);bottle.root.quaternion.identity();
    bottle.level(left);spray.visible=false;flight=undefined;
  }
  const ease=T.MathUtils.smoothstep;
  return {
    stop,
    play(...args:Parameters<typeof start>){stop();flight=start(...args)},
    get active(){return !!flight},
    frame(now:number){
      if(!flight)return;
      const {start,host,bottle,end,aim,q,height,ml,left}=flight;
      const t=Math.max(0,now-start);
      const duration=660+Math.min(ml,50)*7;
      if(!host.visible||t>=duration+970){stop();return}
      const f=ease(t,0,430)-ease(t,duration+540,duration+970);
      bottle.root.position.copy(aim).multiplyScalar(f);
      bottle.root.position.y+=Math.sin(f*Math.PI)*65;
      bottle.root.quaternion.identity().slerp(q,f);
      const u=(t-430)/duration;
      bottle.level(left+ml*(1-ease(u,0,1)));
      spray.visible=u>0&&u<1.08;
      if(!spray.visible)return;
      spray.position.copy(end);
      const length=height*(ease(u,0,.14)-ease(u,.96,1.08));
      jet.scale.y=Math.max(.01,length);jet.position.y=u<.5?height-length*.5:length*.5;
      drops.visible=u>.12;
      for(let i=0;i<drops.count;i++){
        const k=(u*3.3+i*.618)%1,r=(4+i%7)*k;
        grain.position.set(r*Math.cos(i*2.4),4*k*(1-k)*(4+i%5),r*Math.sin(i*2.4));
        grain.scale.setScalar(.76-.46*k);grain.updateMatrix();drops.setMatrixAt(i,grain.matrix);
      }
      drops.instanceMatrix.needsUpdate=true;
    }
  };
}
