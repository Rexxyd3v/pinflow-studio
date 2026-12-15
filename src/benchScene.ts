import {bandHex,defaultOhms,ledProfile,resistanceBands} from './componentValues.ts';
import { rgbLight } from './rgbLight.ts';
import { flatRouter } from './flatWires.ts';
import { stepServo } from './servo.ts';
import { lcdSurface } from './lcdSurface.ts';
import type { LcdFrames,LcdBus } from './lcd.ts';
import { createSelectionOutline } from './selectionOutline';
import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { isBuzzer,buzzerTypes,isBoard,boardSpecs,boardHoles,type BoardKind,net,available,byId,boundsOf,socketPoint,lcdFlipHeight,sockets,getSockets,kindOf,rgbWireGuide, type Layout, type Wire } from './bench';

const urls = [
  new URL('../PinFlow-3D/arduino-uno-r3-smd.glb',import.meta.url),
  new URL('../PinFlow-3D/led-red-5mm.glb',import.meta.url),
  new URL('../PinFlow-3D/resistor-220-ohm.glb',import.meta.url),
  new URL('../PinFlow-3D/jumper-wires.glb',import.meta.url),
  new URL('../PinFlow-3D/lcd-1602-i2c.glb',import.meta.url),
  new URL('../PinFlow-3D/servo-sg90-180.glb',import.meta.url),
  new URL('../PinFlow-3D/tactile-pushbutton.glb',import.meta.url),
  new URL('../PinFlow-3D/hc-sr04.glb',import.meta.url),
  new URL('../PinFlow-3D/rgb-led-5mm.glb',import.meta.url),
  new URL('../PinFlow-3D/buzzer-active.glb',import.meta.url),
  new URL('../PinFlow-3D/buzzer-passive.glb',import.meta.url),
  new URL('../PinFlow-3D/trimmer-103.glb',import.meta.url),
];

function release(root:T.Object3D) {
  root.traverse(obj=>{
    if (obj instanceof T.Mesh || obj instanceof T.Line) {
      obj.geometry.dispose();
      if(obj instanceof T.InstancedMesh) obj.dispose();
      if(obj.material.map instanceof T.CanvasTexture) obj.material.map.dispose();
      for (const material of [obj.material].flat()) material.dispose();
    }
  });
}

function box(group:T.Group, x:number,y:number,z:number,w:number,h:number,d:number,color:number) {
  const mesh=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshStandardMaterial({color}));
  mesh.position.set(x,y,z);
  group.add(mesh);
}

function buildRgbAdapter(group:T.Group) {
  const [w,d]=boundsOf('rgb');
  box(group,0,3,0,2*w-.5,6,2*d-1,0x303a43);
  box(group,0,6.25,0,2*w-1,.5,2*d-1.5,0x48535d);
  // The centre holes take the leads. Only the outer sockets accept jumpers.
  for(const x of [-3.81,-1.27,1.27,3.81]) box(group,x,6.51,0,1.15,.06,1.15,0x13171c);
  const trim:Record<string,number>={'RGB R':0xc84340,'RGB GND':0x25272a,'RGB G':0x218958,'RGB B':0x376fcd};
  for(const {id,x,y,z} of sockets.filter(s=>s.part==='rgb')) {
    box(group,x,y-.28,z,2.8,.5,2.8,trim[id]);
    box(group,x,y-.02,z,1.56,.08,1.56,0x101318);
  }
}

function buildBoard(bread:T.Group,kind:BoardKind) {
  const {columns,rail}=boardSpecs[kind];
  const holes=boardHoles[kind];
  const [w,h]=boundsOf(kind).map(v=>2*v-1);
  box(bread,0,3.6,0,w,7.2,h,0xd1d3d7);
  for(const sign of [-1,1]) {
    box(bread,0,7.6,sign*10.25,w,.8,16.5,0xfaf9f4);
    if(rail) box(bread,0,7.6,sign*23.2,w,.8,8.6,0xfaf9f4);
  }
  const contacts=new T.InstancedMesh(new T.BoxGeometry(1.32,.16,1.32),
    new T.MeshStandardMaterial({color:0x23272d}),holes.length);
  holes.forEach((hole,i)=>contacts.setMatrixAt(i,new T.Matrix4().makeTranslation(hole.x,8,hole.z)));
  bread.add(contacts);
  const label=document.createElement('canvas');
  label.width=w*16;
  label.height=h*16;
  const ctx=label.getContext('2d')!;
  ctx.scale(16,16);ctx.translate(w/2,h/2);
  ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.font='bold 1.25px Arial';ctx.fillStyle='#475569';
  for(let i=0;i<columns;i++) {
    for(const z of [-17.3,17.3]) ctx.fillText(String(i+1),holes[i].x,z);
  }
  for(let r=0;r<10;r++) {
    for(const x of [-w/2+1.25,w/2-1.25]) ctx.fillText('ABCDEFGHIJ'[r],x,holes[r*columns].z);
  }
  if(rail) for(const side of [-1,1]) for(const positive of [true,false]) {
    ctx.fillStyle=positive?'#e33138':'#1867cd';
    const z=side*(positive?24.8:19.15);
    ctx.fillRect(-w/2+4,z-.17,w-8,.34);
    ctx.font='bold 2.4px Arial';
    for(const x of [-w/2+1.6,w/2-1.6]) ctx.fillText(positive?'+':'−',x,side*(positive?9:8)*2.54);
  }
  const map=new T.CanvasTexture(label);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  const markings=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map,transparent:true,depthWrite:false}));
  markings.rotation.x=-Math.PI/2;
  markings.position.y=8.02;
  bread.add(markings);
}

// Sample the same axial profile as the GLB enamel body so the bands hug its surface.
const axialProfile=[[0,1.02],[1.35,1.02],[1.55,1.045],[1.78,1.12],[1.99,1.15],
  [2.43,1.15],[2.55,1.14],[2.72,1.095],[2.88,1.01],[2.995,.88],[3.1,.68]];

function bandRadius(x:number) {
  x=Math.abs(x);
  for(let i=1;i<axialProfile.length;i++) {
    const [left,r0]=axialProfile[i-1], [right,r1]=axialProfile[i];
    if(x<=right) return T.MathUtils.lerp(r0,r1,(x-left)/(right-left))+.012;
  }
  return .69;
}

function resistorStripes(model:T.Object3D) {
  model.getObjectByName('Resistor color bands')?.removeFromParent();
  model.traverse(node=>{
    if(node instanceof T.Mesh && /^(?:Band 1|Multiplier|Tolerance)/.test(node.material.name)) node.visible=false;
  });
  const stripes=new T.Group();
  stripes.name='Resistor color bands';
  stripes.scale.setScalar(.001);
  model.add(stripes);
  const standard=[-2.17,-1.02,.12,2.2];
  const precision=[-2.17,-1.28,-.39,.5,2.2];
  const bands=[standard,precision].map(centers=>centers.map(center=>{
    const profile=Array.from({length:13},(_,i)=>{
      const x=center+.43*(i/12-.5);
      return new T.Vector2(bandRadius(x),x);
    });
    const band=new T.Mesh(new T.LatheGeometry(profile,48),new T.MeshStandardMaterial({roughness:.34}));
    band.rotateZ(-Math.PI/2);
    band.castShadow=true;
    stripes.add(band);
    return band;
  }));
  let previous=-1;
  return (ohms:number)=>{
    if(ohms===previous) return;
    previous=ohms;
    const colors=resistanceBands(ohms)??resistanceBands(defaultOhms)!;
    bands.forEach(list=>list.forEach((band,i)=>{
      band.visible=list.length===colors.length;
      if(!band.visible) return;
      const color=colors[i];
      band.material.color.set(bandHex[color]);
      band.material.metalness=color==='Gold'||color==='Silver'?.6:0;
    }));
  };
}

// Vertical strain relief at each plug, with separate routing heights for crossing wires.
function cable(a:T.Vector3,b:T.Vector3,index:number,bends:Wire['bends']=[]) {
  const start=a.clone(), end=b.clone();
  const span=start.distanceTo(end);
  const height=Math.max(32+index*2.5,start.y+5,end.y+5);
  if(bends.length) {
    const points=[start,start.clone().setY(height-2),
      ...bends.map(p=>new T.Vector3(p.x,height,p.z)),
      end.clone().setY(height-2),end];
    const curve=new T.CatmullRomCurve3(points);
    return new T.TubeGeometry(curve,Math.max(80,points.length*16),.735,10,false);
  }
  const bend=Math.min(.32,9/Math.max(span,1));
  const left=start.clone().lerp(end,bend).setY(height);
  const right=end.clone().lerp(start,bend).setY(height);
  const path=new T.CurvePath<T.Vector3>();
  path.add(new T.QuadraticBezierCurve3(start,start.clone().setY(height),left));
  path.add(new T.LineCurve3(left,right));
  path.add(new T.QuadraticBezierCurve3(right,end.clone().setY(height),end));
  return new T.TubeGeometry(path,64,.735,10,false);
}

// The lens mesh is in millimetres. Project the die and the light focused
// by the dome separately so the two highlights line up in the top view.
function shadeLedLens(material:T.MeshStandardMaterial,core:T.Color,rgb=false) {
  material.customProgramCacheKey=()=>rgb?'rgb-lens':'single-lens';
  material.onBeforeCompile=shader=>{
    shader.uniforms.coreTint={value:core};
    const varying='varying vec2 vDie, vDome; varying float vHeight;\n'+(rgb?'varying vec2 vDieOffset;\n':'');
    shader.vertexShader=varying+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vDie=(mat3(modelViewMatrix)*(position-vec3(${rgb?'-0.09,4.5':'0.33,4.1'},0.))).xy;
      vDome=(mat3(modelViewMatrix)*(position-vec3(0.,${rgb?'6.65':'6.25'},0.))).xy;
      vHeight=position.y;
      ${rgb?'vDieOffset=modelViewMatrix[0].xy*.89;':''}
    `);
    // Tone-map the resin and reflections first to keep the emitted hue
    // saturated. Current controls both the bright core and the diffuse light.
    shader.fragmentShader='uniform vec3 coreTint;\n'+varying+shader.fragmentShader
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance=vec3(0.);')
      .replace('#include <tonemapping_fragment>',`
        #include <tonemapping_fragment>
        float dome=dot(vDome,vDome);
        float die=dot(vDie,vDie*vec2(1.,3.6));
        float facing=max(0.,normal.z);
        float body=smoothstep(0.9,5.5,vHeight);
        float scatter=(0.12+0.57*body)*facing*facing;
        float intensity=max3(emissive);
        float rim=exp(-32.*(facing-0.32)*(facing-0.32));
        float flange=exp(-24.*(vHeight-0.42)*(vHeight-0.42));
        float light=scatter+0.41*rim+1.35*flange+2.45*exp(-dome*.34)+1.6*exp(-die*.65);
        float focus=exp(-dome*.71);
        float chip=exp(-die*1.55);
        ${rgb?`
        // Keep the dome blended. At the lead frame, resolve the three
        // dies in their physical positions under the clear lens.
        vec2 redDie=vDie+vDieOffset, blueDie=vDie-vDieOffset;
        vec3 distances=vec3(dot(redDie,redDie),dot(vDie,vDie),dot(blueDie,blueDie));
        vec3 dies=emissive*exp(-distances*3.75);
        float shine=0.055*focus+0.32*chip*chip+coreTint.b*focus*focus*1.18;
        float diffuse=0.035*facing;
        `:`
        float shine=0.04*focus+0.54*chip*chip+coreTint.b*focus*2.75;
        float diffuse=coreTint.b*(0.12+0.58*coreTint.r)*facing;
        `}
        vec3 glow=emissive*light+intensity*(shine+coreTint*(1.3*focus+3.3*chip+.48*flange+diffuse));
        ${rgb?'glow+=dies*2.1+vec3(max3(dies)*0.42);':''}
        gl_FragColor.rgb+=(1.-gl_FragColor.rgb)*(1.-exp(-glow));
      `);
  };
}

// Soft light on the surrounding air and the surface below the LED. Keep
// these planes outside the pickable geometry and selection silhouette.
function ledFalloff() {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=128;
  const ctx=canvas.getContext('2d')!;
  const fade=ctx.createRadialGradient(64,64,0,64,64,64);
  for(const [r,a] of [[0,1],[.3,.68],[.5,.32],[.7,.1],[1,0]]) {
    fade.addColorStop(r,'rgba(255,255,255,'+a+')');
  }
  ctx.fillStyle=fade;
  ctx.fillRect(0,0,128,128);
  return new T.CanvasTexture(canvas);
}

function ledGlow(scene:T.Scene,map:T.CanvasTexture) {
  const plane=(size:number)=>new T.Mesh(new T.PlaneGeometry(size,size),
    new T.MeshBasicMaterial({map,transparent:true,opacity:0,toneMapped:false,depthWrite:false}));
  const halo=plane(14),spill=plane(18);
  spill.rotation.x=-Math.PI/2;
  scene.add(halo,spill);
  return {halo,spill,core:new T.Color()};
}

export function createBench(canvas:HTMLCanvasElement,layout:Layout,ready:()=>void,fail:()=>void) {
  const scene=new T.Scene();
  const camera=new T.OrthographicCamera(-1,1,1,-1,.1,1500);
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true});
  const outline=createSelectionOutline(renderer);
  let selection:string|number=-1;
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=.85;
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  const controls=new OrbitControls(camera,canvas);
  controls.minPolarAngle=.001;
  controls.maxPolarAngle=Math.PI*.39;
  controls.screenSpacePanning=false;
  controls.zoomToCursor=true;
  const light=new T.DirectionalLight(0xfff9ee,2);
  light.position.set(-70,180,60);
  light.castShadow=true;
  light.shadow.mapSize.set(2048,2048);
  Object.assign(light.shadow.camera,{left:-290,right:290,top:240,bottom:-240,near:1,far:420});
  light.shadow.normalBias=.09;
  light.shadow.bias=-.00015;
  scene.add(light,new T.HemisphereLight(0xffffff,0xb5bcc7,1.1));
  const room=new RoomEnvironment();
  const generator=new T.PMREMGenerator(renderer);
  const environment=generator.fromScene(room,.04);
  scene.environment=environment.texture;
  scene.environmentIntensity=.46;
  generator.dispose();
  room.dispose();
  const floor=new T.Mesh(new T.PlaneGeometry(600,600),new T.ShadowMaterial({opacity:.18}));
  floor.rotation.x=-Math.PI/2;
  floor.receiveShadow=true;
  const grid=new T.GridHelper(600,120,0x919da9,0x919da9);
  grid.material.transparent=true;
  grid.material.opacity=.14;
  scene.add(floor,grid);
  const groups:Record<string,T.Group>={trimmer:new T.Group(),activeBuzzer:new T.Group(),passiveBuzzer:new T.Group(),button:new T.Group(),sonar:new T.Group(),rgb:new T.Group(),servo:new T.Group(),lcd:new T.Group(),halfboard:new T.Group(),fullboard:new T.Group(),breadboard:new T.Group(),uno:new T.Group(),led:new T.Group(),resistor:new T.Group()};
  const servos=new Map<string,{horn:T.Object3D;angle:number;target:number}>();
  let lastMotion=0;
  const surfaces=new Map<string,ReturnType<typeof lcdSurface>>();
  const buttonCaps=new Map<string,T.Object3D[]>();
  const rgbMaterials=new Map<string,T.MeshPhysicalMaterial>();
  const resistorPaint=new Map<string,ReturnType<typeof resistorStripes>>();
  const falloff=ledFalloff();
  const glows=new Map<string,ReturnType<typeof ledGlow>>();
  const lamps:{key:string;material:T.MeshStandardMaterial;board:boolean;power:number}[]=[];
  const plug=new T.Group();
  const connectors:T.Group[]=[];
  const lines:T.Mesh<T.TubeGeometry,T.MeshStandardMaterial>[]=[];
  const abort=new AbortController();
  let disposed=false, queued=0, loaded=false;
  let current=layout;
  let activeSockets=getSockets(layout);
  function position(id:string) {
    const s=byId.get(id)!;
    const p=current.parts[s.part];
    const {x,y,z}=socketPoint(p,s);
    return new T.Vector3(x,y,z);
  }
  function screen(p:T.Vector3) {
    const v=p.clone().project(camera);
    return new T.Vector2((v.x+1)*canvas.clientWidth/2,(1-v.y)*canvas.clientHeight/2);
  }
  function draw() {
    if (disposed || queued) return;
    queued=requestAnimationFrame(now=>{
      queued=0;
      const ms=Math.min(50,Math.max(0,now-lastMotion));
      lastMotion=now;
      for(const [key,motor] of servos) {
        if(!groups[key].visible || motor.angle===motor.target) continue;
        motor.angle=stepServo(motor.angle,motor.target,ms);
        motor.horn.rotation.y=T.MathUtils.degToRad(90-motor.angle);
        if(motor.angle!==motor.target) draw();
      }
      camera.updateMatrixWorld();
      const pitch=2.54*camera.zoom;
      for (const label of Array.from(canvas.parentElement!.querySelectorAll<HTMLElement>('[data-socket]'))) {
        const id=label.dataset.socket!;
        const point=screen(position(id));
        label.style.transform='translate('+point.x+'px,'+point.y+'px) translate(-50%,-50%)';
        label.style.width=Math.max(5,Math.min(13,pitch*.75))+'px';
      }
      for(const flash of Array.from(canvas.parentElement!.querySelectorAll<HTMLElement>('[data-burst]'))) {
        const p=current.parts[flash.dataset.burst!];
        if(!p) continue;
        const position=screen(new T.Vector3(p.x,p.holes?18:17,p.z));
        flash.style.left=position.x+'px';flash.style.top=position.y+'px';
      }
      for(const [key,{halo,spill}] of glows) {
        const group=groups[key];
        halo.visible=spill.visible=group.visible && halo.material.opacity>0;
        if(!halo.visible) continue;
        halo.position.copy(group.position).y=group.children[0].position.y+5.7;
        halo.quaternion.copy(camera.quaternion);
        spill.position.copy(group.position).y=current.parts[key].holes?8.04:6.52;
      }
      renderer.render(scene,camera);
      if(typeof selection==='string') {
        const target=groups[selection];
        if(target?.visible) outline.draw(scene,camera,[target]);
      } else if(lines[selection]) {
        outline.draw(scene,camera,[lines[selection],connectors[2*selection],connectors[2*selection+1]]);
      }
    });
  }
  function fit(top=false) {
    const bounds=new T.Box3();
    const highest=current.wires.reduce((h,w,i)=>(w.flat??current.flat)?h:Math.max(h,35+i*2.5),32);
    for(const [id,p] of Object.entries(current.parts)) {
      if(p.hidden || (p.holes && kindOf(id)!=='sonar')) continue;
      const [w,d]=boundsOf(id,p.turn);
      bounds.expandByPoint(new T.Vector3(p.x-w,0,p.z-d));
      bounds.expandByPoint(new T.Vector3(p.x+w,highest,p.z+d));
    }
    current.wires.forEach((wire,i)=>{
      for(const p of wire.bends??[]) bounds.expandByPoint(new T.Vector3(p.x,(wire.flat??current.flat)?12:32+i*2.5,p.z));
    });
    if(bounds.isEmpty()) bounds.setFromCenterAndSize(new T.Vector3(),new T.Vector3(128,30,78));
    bounds.getCenter(controls.target);
    const upright=Object.keys(current.parts).some(key=>kindOf(key)==='sonar' && !current.parts[key].hidden);
    camera.position.copy(controls.target).add(top?new T.Vector3(0,400,.5):
      upright?new T.Vector3(-105,186,340):new T.Vector3(-75,330,193));
    controls.update();
    camera.updateMatrixWorld();
    const size=bounds.applyMatrix4(camera.matrixWorldInverse).getSize(new T.Vector3());
    camera.zoom=Math.min(canvas.clientWidth/(size.x+12),canvas.clientHeight/(size.y+12));
    controls.minZoom=camera.zoom*.45;
    controls.maxZoom=Math.max(32,camera.zoom*4);
    camera.updateProjectionMatrix();
    controls.update();
    draw();
  }
  let lastSize=0;
  function resize() {
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w,h,false);
    Object.assign(camera,{left:-w/2,right:w/2,top:h/2,bottom:-h/2});
    // Keep the user's orbit, pan and relative magnification when the terminal opens.
    const size=Math.min(w,h);
    if(!lastSize) fit();
    else {
      const ratio=size/lastSize;
      camera.zoom*=ratio;
      controls.minZoom*=ratio;
      controls.maxZoom*=ratio;
      camera.updateProjectionMatrix();
      draw();
    }
    lastSize=size;
  }
  const observer=new ResizeObserver(resize);
  observer.observe(canvas);
  controls.addEventListener('change',()=>{
    const center=controls.target;
    const bounded=new T.Vector3(
      T.MathUtils.clamp(center.x,-240,240),
      T.MathUtils.clamp(center.y,0,60),
      T.MathUtils.clamp(center.z,-165,165),
    );
    camera.position.add(bounded.clone().sub(center));
    center.copy(bounded);
    draw();
  });
  resize();

  function turnDial(key:string,percent:number) {
    groups[key]?.children[0]?.traverse(node=>{
      if(node.name.startsWith('Rotor')) node.rotation.y=(50-percent)*2.8*Math.PI/180;
    });
  }

  function update(next:Layout,preview?:{wire:Wire;point:T.Vector3}) {
    if(current.parts!==next.parts) activeSockets=getSockets(next);
    current=next;
    if (!loaded) return;
    for(const group of Object.values(groups)) group.visible=false;
    for(const [key,p] of Object.entries(next.parts)) {
      const part=kindOf(key);
      if(!groups[key]) {
        groups[key]=groups[part].clone(true);
        register(key,groups[key],true);
      }
      const group=groups[key];
      if(part==='resistor') resistorPaint.get(key)?.(p.resistance??defaultOhms);
      group.visible=!p.hidden;
      const flip=part==='lcd' && p.flipped;
      group.position.set(p.x,flip?lcdFlipHeight:0,p.z);
      group.rotation.set(0,-(p.turn??0)*Math.PI/2,flip?Math.PI:0,'YXZ');
      if(part==='trimmer') turnDial(key,p.wiper??50);
      if(isBuzzer(key)||part==='trimmer') {
        group.children[0].position.y=p.holes?8.12:7.1;
        group.children.slice(1).forEach(node=>node.visible=!p.holes);
      }
      if(part==='sonar') group.children[0].position.y=p.holes?2.35:0;
      if(part==='button'||part==='rgb') {
        group.children.slice(1).forEach(node=>node.visible=!p.holes);
        group.children[0].position.y=part==='button'?(p.holes?9:2.8):(p.holes?12.3:11.3);
      }
      if(part==='led'||part==='resistor') {
        group.children.forEach((node,i)=>node.visible=i===0||!p.holes);
        group.children[0].position.y=part==='led'?(p.holes?13:12):(p.holes?11:10);
      }
    }
    const wires=preview?[...next.wires,preview.wire]:next.wires;
    while(lines.length>wires.length) {
      const line=lines.pop()!;
      scene.remove(line,connectors.pop()!,connectors.pop()!);
      release(line);
    }
    const route=wires.some(w=>w.flat??next.flat)?flatRouter(next):undefined;
    wires.forEach((wire,i)=>{
      const flat=wire.flat??next.flat;
      const a=position(wire.a);
      const b=wire.b?position(wire.b):preview!.point;
      if (!lines[i]) {
        const line=new T.Mesh(new T.TubeGeometry(),new T.MeshStandardMaterial({roughness:.36}));
        line.castShadow=true;
        lines.push(line);
        scene.add(line);
        for(let j=0;j<2;j++) {
          const end=plug.clone();
          connectors.push(end);
          scene.add(end);
        }
      }
      const exit=(end:T.Group,id:string,point:T.Vector3)=>{
        const part=byId.get(id)?.part;
        const kind=part?kindOf(part):undefined;
        const side=kind==='lcd'||kind==='sonar';
        const dir=new T.Vector3(0,1,0);
        if(side) {
          const p=next.parts[part!];
          if(kind==='sonar') dir.set(0,0,-1);
          else dir.set(p.flipped?1:-1,0,0);
          dir.applyAxisAngle(new T.Vector3(0,1,0),-(p.turn??0)*Math.PI/2);
        }
        end.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),dir);
        end.position.copy(point).addScaledVector(dir,kind==='sonar'?-1.2:side?-3.1:0);
        for(const node of end.children) node.visible=!side || !(node instanceof T.Mesh && node.material.name==='Polished tin');
        return end.position.clone().addScaledVector(dir,13.4);
      };
      const start=exit(connectors[i*2],wire.a,a);
      const finish=exit(connectors[i*2+1],wire.b,b);
      // The target reticle replaces the bulky plug until the jumper is seated.
      connectors[i*2+1].visible=!!wire.b;
      const line=lines[i];
      line.material.color.set(wire.color);
      line.geometry.dispose();
      if(flat && route) {
        const {points,knots}=route(wire,start,wire.b?finish:b);
        const path=new T.CatmullRomCurve3(points);
        line.geometry=new T.TubeGeometry(path,Math.max(24,points.length*2),.735,10,false);
        line.geometry.userData.knots=knots;
        return;
      }
      let bends=wire.bends;
      if(!bends?.length) {
        const from=rgbWireGuide(next,wire.a,finish);
        const to=rgbWireGuide(next,wire.b,start);
        if(from || to) {
          bends=from?[from]:[];
          if(to && byId.get(wire.a)?.part!==byId.get(wire.b)?.part) bends.push(to);
        }
      }
      line.geometry=cable(start,finish,i,bends);
    });
    draw();
  }

  async function load() {
    const loader=new GLTFLoader();
    const models=await Promise.all(urls.map(async url=>{
      const response=await fetch(url,{signal:abort.signal});
      if(!response.ok) throw Error('Missing part');
      const {scene:model}=await loader.parseAsync(await response.arrayBuffer(),'');
      model.scale.setScalar(1000);
      model.traverse(o=>{ if(o instanceof T.Mesh) o.castShadow=true; });
      if(disposed) release(model);
      return model;
    }));
    if(disposed) return;
    const [uno,led,resistor,jumper,lcd,servo,button,sonar,rgb,active,passive,trimmer]=models;
    const adapter=groups.trimmer;
    adapter.add(trimmer);
    // A thin breakout keeps the three leads visible when off the breadboard.
    box(adapter,0,.6,0,19.8,1.2,4,0x35414b);
    box(adapter,0,.6,5.9,4,1.2,7.9,0x35414b);
    for(const x of [-2.54,0,2.54]) box(adapter,x,1.22,x?0:-2.54,1.2,.12,1.2,0xbfa452);
    box(adapter,0,.6,-2.7,4,1.2,1.5,0x35414b);
    for(const s of sockets.filter(s=>s.part==='trimmer')) {
      box(adapter,s.x,3.9,s.z,3.35,5.4,3.35,0x23282c);
      box(adapter,s.x,6.8,s.z,3.35,.4,3.35,s.x===0?0xe6ac27:s.x<0?0x141820:0xd53131);
      box(adapter,s.x,7,s.z,1.48,.08,1.48,0x080910);
    }
    for(const kind of buzzerTypes) {
      const holder=groups[kind];
      holder.add(kind==='activeBuzzer'?active:passive);
      box(holder,0,3.2,0,21.5,6.4,12.4,0x35414b);
      box(holder,0,6.55,0,21.2,.3,12.1,0x52606b);
      for(const s of sockets.filter(s=>s.part===kind)) {
        box(holder,s.x,6.8,0,3.3,.4,3.3,s.x<0?0xcb3638:0x141820);
        box(holder,s.x,7,0,1.48,.08,1.48,0x080910);
      }
    }
    groups.button.add(button);
    groups.sonar.add(sonar);
    groups.rgb.add(rgb);
    buildRgbAdapter(groups.rgb);
    box(groups.button,0,1.05,0,9,2.1,14.6,0x39434c);
    for(const socket of sockets.filter(socket=>socket.part==='button'))
      box(groups.button,socket.x,socket.y-.18,socket.z,1.5,.28,1.5,0x101318);
    groups.servo.add(servo);
    groups.lcd.add(lcd);
    for(const kind of Object.keys(boardSpecs) as BoardKind[]) buildBoard(groups[kind],kind);
    uno.position.set(-30,3.6,26.67);
    groups.uno.add(uno);
    led.position.y=12;
    resistor.position.y=10;
    groups.led.add(led);
    groups.resistor.add(resistor);
    for(const part of ['led','resistor'] as const) {
      const body=groups[part];
      const width=part==='led'?20:27;
      box(body,0,3,0,width,6,12,0x39434c);
      box(body,0,6,0,width-.5,1,11.5,0x536270);
      for(const s of sockets.filter(s=>s.part===part)) {
        box(body,s.x,6.65,0,3.8,.7,3.8,s.id==='LED +'?0xd44945:s.id==='LED −'?0x20262e:0xc49c56);
        box(body,s.x,7,0,1.7,.1,1.7,0x101318);
      }
    }
    for(const node of [...jumper.children]) {
      if (!node.name.startsWith('Red_A')) continue;
      jumper.remove(node);
      node.scale.multiplyScalar(1000);
      node.position.set(30,0,6.8);
      if(node instanceof T.Mesh && node.material.name.includes('PVC')) node.material=new T.MeshStandardMaterial({color:0x222429});
      plug.add(node);
    }
    release(jumper);
    for (const [key,group] of Object.entries(groups)) register(key,group,false);
    loaded=true;
    update(current);
    ready();
  }

  function register(key:string,group:T.Group,copy:boolean) {
      scene.add(group);
      if(kindOf(key)==='button') {
        const caps=group.children[0].children.filter(node=>node.name.startsWith('Actuator'));
        buttonCaps.set(key,caps);
      }
      if(kindOf(key)==='servo') {
        const horn=group.getObjectByName('ServoHorn')!;
        horn.rotation.y=0;
        servos.set(key,{horn,angle:90,target:90});
      }
      if(kindOf(key)==='lcd') surfaces.set(key,lcdSurface(group));
      if(kindOf(key)==='resistor') resistorPaint.set(key,resistorStripes(group.children[0]));
      group.traverse(node=>{
        if(!(node instanceof T.Mesh)) return;
        node.castShadow=node.name!=='LCD pixels';
        if(node.material.name==='Sapphire polycarbonate') {
          node.material.side=T.FrontSide;
          node.material.transmission=.7;
          node.material.roughness=.12;
          node.material.transparent=true;
          node.material.opacity=.82;
        }
        if (/solder mask|PCB routes|Trace relief/i.test(node.material.name)) node.material.roughness=.58;
        if(node.material.name==='RGB clear epoxy') {
          if(copy) node.material=node.material.clone();
          const material=node.material as T.MeshPhysicalMaterial;
          material.transmission=.87;
          material.roughness=.075;
          material.clearcoat=.55;
          material.clearcoatRoughness=.08;
          material.side=T.FrontSide;
          const glow=ledGlow(scene,falloff);
          glows.set(key,glow);
          shadeLedLens(material,glow.core,true);
          rgbMaterials.set(key,material);
        }
        const board=node.name.startsWith('Indicator_L') && node.material.name.includes('amber');
        const lens=node.material.name.startsWith('Ruby red');
        if(!board && !lens && !(node.name.startsWith('Emitter') && node.material.name==='Crimson ABS')) return;
        if(copy) node.material=node.material.clone();
        const material=node.material as T.MeshStandardMaterial;
        if(lens) {
          const glow=ledGlow(scene,falloff);
          shadeLedLens(material,glow.core);
          glows.set(key,glow);
        }
        material.emissive.setHex(board?0xffb020:0xff1015);
        material.emissiveIntensity=0;
        lamps.push({key,material,board,power:board?3:lens?1:2.5});
      });
  }
  load().catch(()=>{if(!disposed)fail()});
  const ray=new T.Raycaster();
  function pointer(e:PointerEvent) {
    const rect=canvas.getBoundingClientRect();
    const p=new T.Vector2(e.clientX-rect.left,e.clientY-rect.top);
    ray.setFromCamera(new T.Vector2(2*p.x/rect.width-1,1-2*p.y/rect.height),camera);
    return p;
  }
  // Index board contacts once per placement update. Pointer motion visits only
  // grid cells around the ray's intersection with the top of each board.
  let indexedSockets:typeof activeSockets|undefined;
  let boardIndex=new Map<string,Map<string,typeof activeSockets[number]>>();
  function candidates(radius:number) {
    if(indexedSockets!==activeSockets) {
      indexedSockets=activeSockets;
      boardIndex=new Map();
      for(const socket of activeSockets) {
        if(!isBoard(socket.part)) continue;
        let grid=boardIndex.get(socket.part);
        if(!grid) {grid=new Map();boardIndex.set(socket.part,grid);}
        grid.set(Math.round(socket.x/1.27)+','+Math.round(socket.z/1.27),socket);
      }
    }
    const result=activeSockets.filter(s=>!isBoard(s.part));
    const hit=ray.ray.intersectPlane(new T.Plane(new T.Vector3(0,1,0),-8),new T.Vector3());
    if(!hit) return result;
    // Account for foreshortening at oblique camera angles.
    const reach=Math.min(30,radius/Math.max(.1,camera.zoom)/Math.max(.08,Math.abs(ray.ray.direction.y)));
    for(const [key,grid] of boardIndex) {
      const base=current.parts[key];
      if(!base || base.hidden) continue;
      const dx=hit.x-base.x,dz=hit.z-base.z;
      const angle=(base.turn??0)*Math.PI/2;
      const x=dx*Math.cos(angle)+dz*Math.sin(angle);
      const z=-dx*Math.sin(angle)+dz*Math.cos(angle);
      const [w,d]=boundsOf(key);
      if(Math.abs(x)>w+reach || Math.abs(z)>d+reach) continue;
      for(let ix=Math.floor((x-reach)/1.27);ix<=Math.ceil((x+reach)/1.27);ix++)
        for(let iz=Math.floor((z-reach)/1.27);iz<=Math.ceil((z+reach)/1.27);iz++) {
          const socket=grid.get(ix+','+iz);
          if(socket) result.push(socket);
        }
    }
    return result;
  }
  function nearest(e:PointerEvent) {
    const p=pointer(e);
    const onCap=[...buttonCaps].some(([key,caps])=>groups[key].visible && ray.intersectObjects(caps,false).length>0);
    canvas.style.cursor=onCap?'pointer':'';
    if(onCap) return '';
    let distance=Math.min(16,Math.max(7,camera.zoom*1.35)),id='';
    for(const socket of candidates(distance)) {
      if(!available(current,socket)) continue;
      const d=p.distanceTo(screen(position(socket.id)));
      if(d<distance){id=socket.id;distance=d}
    }
    return id;
  }
  function snapSocket(e:PointerEvent,layout:Layout,start='',index=-1) {
    const cursor=pointer(e);
    const radius=T.MathUtils.clamp(camera.zoom*1.85,14,34);
    const used=new Set<string>([start]);
    layout.wires.forEach((wire,i)=>{
      if(i!==index) {used.add(wire.a);used.add(wire.b);}
    });
    let closest='',distance=radius;
    for(const socket of candidates(radius)) {
      const part=layout.parts[socket.part];
      if(part.hidden || part.holes) continue;
      const d=cursor.distanceTo(screen(position(socket.id)));
      if(d<distance) {distance=d;closest=socket.id;}
    }
    if(!closest) return '';
    const free=(s:typeof activeSockets[number])=>!used.has(s.id) && available(layout,s);
    if(free(byId.get(closest)!)) return closest;
    // A nearby hole is interchangeable only within the same connected strip.
    if(!closest.startsWith('BB') || closest===start) return '';
    const strip=net(closest);
    let result='';
    distance=Math.max(radius,2.54*camera.zoom*2.2);
    for(const s of activeSockets) {
      if(net(s.id)!==strip || !free(s)) continue;
      const d=cursor.distanceTo(screen(position(s.id)));
      if(d<distance) {distance=d;result=s.id;}
    }
    return result;
  }
  function ground(e:PointerEvent,y=0) {
    pointer(e);
    return ray.ray.intersectPlane(new T.Plane(new T.Vector3(0,1,0),-y),new T.Vector3())!;
  }
  function pick(e:PointerEvent) {
    pointer(e);
    const body=ray.intersectObjects(Object.values(groups).filter(g=>g.visible),true)
      .find(hit=>hit.object.visible);
    const part=body && Object.keys(groups).find(key=>groups[key].getObjectById(body.object.id));
    // Prefer the plunger when a raised wire crosses it in the camera projection.
    if(part && kindOf(part)==='button' && body?.object.name.startsWith('Actuator')) return {button:part};
    const nearby=nearest(e);
    const hit=ray.intersectObjects([...connectors,...lines],true)[0];
    if(hit && lines.length===current.wires.length && (!body || hit.distance<body.distance)) {
      const endpoint=connectors.findIndex(c=>c===hit.object.parent);
      if(endpoint>=0) return endpoint%2?current.wires[endpoint>>1]?.b:current.wires[endpoint>>1]?.a;
      const index=lines.findIndex(l=>l===hit.object);
      if(index>=0) {
        const wire=current.wires[index];
        if(!wire) return;
        if(nearby===wire.a || nearby===wire.b) return nearby;
        const flatKnots:number[]|undefined=lines[index].geometry.userData.knots;
        const height=flatKnots?hit.point.y:32+index*2.5;
        const origin=ground(e,height);
        const bends=wire.bends??[];
        // Catmull-Rom knots are evenly spaced in parameter space, not arc length.
        const path=lines[index].geometry.parameters.path;
        let knot=1;
        if(path instanceof T.CatmullRomCurve3) {
          let best=Infinity;
          const count=path.points.length-1;
          const precision=flatKnots?2:16;
          for(let j=0;j<=count*precision;j++) {
            const distance=path.getPoint(j/(count*precision)).distanceToSquared(hit.point);
            if(distance<best) { best=distance; knot=j/precision; }
          }
        }
        if(flatKnots) {
          const near=flatKnots.findIndex(k=>Math.abs(k-knot)<4);
          const slot=near>=0?near:flatKnots.filter(k=>k<knot).length;
          return {index,height,slot,replace:near>=0};
        }
        const closest=Math.round(knot)-2;
        const p=bends[closest];
        const replace=!!p && Math.hypot(p.x-origin.x,p.z-origin.z)<Math.max(3,10/camera.zoom);
        const slot=replace?closest:T.MathUtils.clamp(Math.floor(knot)-1,0,bends.length);
        return {index,height,slot,replace};
      }
    }
    if(part && kindOf(part)==='trimmer' && body?.object.name.startsWith('Rotor')) return {dial:part};
    if(part && current.parts[part].holes && body!.point.y>8.5) return part;
    return nearby || part;
  }
  return {controls,fit,update,redraw:draw,nearest,snapSocket,pick,ground,position,
    adjustDial(next:Layout,key:string) {
      // A wiper change cannot alter jumper paths or socket positions.
      current=next;
      turnDial(key,next.parts[key].wiper??50);
      draw();
    },
    mark(value:number|string) {
      selection=value;
      draw();
    },
    zoom(factor:number) {
      camera.zoom=T.MathUtils.clamp(camera.zoom*factor,controls.minZoom,controls.maxZoom);
      camera.updateProjectionMatrix();
      draw();
    },
    pressButtons(pressed:ReadonlySet<string>) {
      for(const [key,caps] of buttonCaps) for(const cap of caps)
        cap.position.y=pressed.has(key)?-.00068:0;
      draw();
    },
    paintRgb(currents:ReadonlyMap<string,number[]>) {
      for(const [key,material] of rgbMaterials) {
        const {light,tint,core,power}=rgbLight(currents.get(key)??[]);
        const glow=glows.get(key)!;
        // A clear unlit package shows its lead frame. With power, light
        // scattered inside the epoxy replaces the bright background behind it.
        const scatter=1-Math.exp(-6*power);
        material.transmission=.87-.72*scatter;
        material.roughness=.075+.065*scatter;
        material.color.setHex(0xb8c4cb).lerp(tint,scatter);
        material.emissive.copy(light);
        material.emissiveIntensity=power;
        glow.core.copy(core);
        glow.halo.material.color.copy(light);
        glow.spill.material.color.copy(light);
        glow.halo.material.opacity=power*.35;
        glow.spill.material.opacity=power*.20;
      }
      draw();
    },
    servoAngle(key:string) {
      return Math.round(servos.get(key)?.angle??90);
    },
    driveServos(targets:Map<string,number>) {
      for(const [key,motor] of servos) {
        // Hold the last shaft position if power or the signal disappears.
        const target=targets.get(key)??motor.angle;
        if(target===motor.target) continue;
        motor.target=target;
        draw();
      }
    },
    display(bus:LcdBus,frames:LcdFrames,enabled:boolean) {
      for(const [key,paint] of surfaces) {
        if(paint(enabled && !!bus[key],frames[key])) draw();
      }
    },
    illuminate(board:boolean,external:Map<string,number>,failed:Set<string>) {
      for(const [key,{halo,spill,core}] of glows) {
        if(rgbMaterials.has(key)) continue;
        const power=failed.has(key)?0:external.get(key)??0;
        const profile=ledProfile(current.parts[key]?.ledColor);
        core.setHex(profile.core);
        halo.material.color.setHex(profile.light);
        spill.material.color.copy(halo.material.color);
        halo.material.opacity=.33*power;
        spill.material.opacity=.18*power;
      }
      for(const lamp of lamps) {
        if(!lamp.board) {
          const profile=ledProfile(current.parts[lamp.key]?.ledColor);
          lamp.material.color.setHex(failed.has(lamp.key)?0x251e20:profile.tint);
          lamp.material.emissive.setHex(profile.light);
        }
        const level=lamp.board?Number(board):failed.has(lamp.key)?0:external.get(lamp.key)??0;
        lamp.material.emissiveIntensity=lamp.power*level;
      }
      draw();
    },
    dispose() {
      disposed=true;
      abort.abort();
      cancelAnimationFrame(queued);
      observer.disconnect();
      controls.dispose();
      release(scene);
      release(plug);
      environment.dispose();
      light.shadow.dispose();
      outline.dispose();
      renderer.dispose();
    },
  };
}
