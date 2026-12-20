import { cameraPreview } from './cameraPreview';
import {casterStep,advanceVehicle,vehicleMass,initialPose,moveRobot,type Pose} from '../../robotics/robotMotion.ts';
import {isCarrier} from '../../boards/esp/espPins.ts';
import {driveSpeed} from '../../robotics/car.ts';
import {carParts,lift,isChassis,deckTop,espHeight,dfHeight,worldPoint,isIcsp} from '../bench.ts';
import type {EspReading} from '../../boards/esp/espCircuit.ts';
import {bandHex,defaultOhms,ledProfile,resistanceBands} from '../../electronics/componentValues.ts';
import { rgbLight } from './rgbLight.ts';
import { flatRouter } from '../flatWires.ts';
import {sweepArm,type Obstacle} from '../../robotics/armCollision.ts';
import {makeArm} from '../../robotics/armRig.ts';
import {armKeys,pedestal} from '../../robotics/robotArm.ts';
import { stepServo } from '../../electronics/servo.ts';
import { lcdSurface } from './lcdSurface.ts';
import type { LcdFrames,LcdBus } from '../../electronics/lcd.ts';
import { createSelectionOutline } from './selectionOutline';
import * as T from 'three';
import {cuttingMat} from './cuttingMat.ts';
import {sdMount,placedBounds} from '../bench.ts';
import {matSizes} from '../mat.ts';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {applyPrint} from './partMarkings';
import type {PowerReading} from '../../electronics/powerParts';
import { isHolder,installedCells,twoLeadParts,isBuzzer,buzzerTypes,isBoard,boardSpecs,boardHoles,type BoardKind,net,available,byId,boundsOf,jumperSeat,socketPoint,lcdFlipHeight,sockets,getSockets,kindOf,rgbWireGuide, type Layout, type Wire } from '../bench';

const urls = [
  new URL('../../../PinFlow-3D/arduino-uno-r3-dip.glb',import.meta.url),
  new URL('../../../PinFlow-3D/led-red-5mm.glb',import.meta.url),
  new URL('../../../PinFlow-3D/resistor-220-ohm.glb',import.meta.url),
  new URL('../../../PinFlow-3D/jumper-wires.glb',import.meta.url),
  new URL('../../../PinFlow-3D/lcd-1602-i2c.glb',import.meta.url),
  new URL('../../../PinFlow-3D/servo-sg90-180.glb',import.meta.url),
  new URL('../../../PinFlow-3D/tactile-pushbutton.glb',import.meta.url),
  new URL('../../../PinFlow-3D/hc-sr04.glb',import.meta.url),
  new URL('../../../PinFlow-3D/rgb-led-5mm.glb',import.meta.url),
  new URL('../../../PinFlow-3D/buzzer-active.glb',import.meta.url),
  new URL('../../../PinFlow-3D/buzzer-passive.glb',import.meta.url),
  new URL('../../../PinFlow-3D/trimmer-103.glb',import.meta.url),
  new URL('../../../PinFlow-3D/diode-do41.glb',import.meta.url),
  new URL('../../../PinFlow-3D/capacitor-1uf.glb',import.meta.url),
  new URL('../../../PinFlow-3D/diode-1n5822.glb',import.meta.url),
  new URL('../../../PinFlow-3D/ldr-gl5528.glb',import.meta.url),
  new URL('../../../PinFlow-3D/holder-1s.glb',import.meta.url),
  new URL('../../../PinFlow-3D/holder-2s.glb',import.meta.url),
  new URL('../../../PinFlow-3D/holder-3s.glb',import.meta.url),
  new URL('../../../PinFlow-3D/holder-4s.glb',import.meta.url),
  new URL('../../../PinFlow-3D/buck-lm2596.glb',import.meta.url),
  new URL('../../../PinFlow-3D/relay-srd.glb',import.meta.url),
  new URL('../../../PinFlow-3D/esp32-devkit-v1.glb',import.meta.url),
  new URL('../../../PinFlow-3D/nodemcu-32s.glb',import.meta.url),
  new URL('../../../PinFlow-3D/arduino-nano.glb',import.meta.url),
  new URL('../../../PinFlow-3D/tt-motor.glb',import.meta.url),
  new URL('../../../PinFlow-3D/tt-wheel.glb',import.meta.url),
  new URL('../../../PinFlow-3D/l9110s.glb',import.meta.url),
  new URL('../../../PinFlow-3D/chassis-two.glb',import.meta.url),
  new URL('../../../PinFlow-3D/chassis-four.glb',import.meta.url),
  new URL('../../../PinFlow-3D/swivel-caster.glb',import.meta.url),
  new URL('../../../PinFlow-3D/encoder-disc.glb',import.meta.url),
  new URL('../../../PinFlow-3D/tt-bracket.glb',import.meta.url),
  new URL('../../../PinFlow-3D/brass-spacer.glb',import.meta.url),
  new URL('../../../PinFlow-3D/dfplayer-mini.glb',import.meta.url),
  new URL('../../../PinFlow-3D/mini-speaker.glb',import.meta.url),
  new URL('../../../PinFlow-3D/microsd-spi.glb',import.meta.url),
  new URL('../../../PinFlow-3D/piflow-microsd.glb',import.meta.url),

];

function onMeterButton(group:T.Group,point:T.Vector3) {
  const p=group.worldToLocal(point.clone());
  return p.y>6 && Math.hypot(p.x+19.83,p.z+12.8)<2.2;
}

// Match the casing, bar positions and decimal points in scripts/power_parts.py.
function showMeter(group:T.Group,value?:number) {
  let panel=group.getObjectByName('Voltmeter') as T.Mesh<T.PlaneGeometry,T.MeshBasicMaterial>|undefined;
  if(!panel) {
    if(value===undefined) return;
    const canvas=document.createElement('canvas');
    canvas.width=1016;
    canvas.height=480;
    const map=new T.CanvasTexture(canvas);
    map.colorSpace=T.SRGBColorSpace;
    map.anisotropy=4;
    panel=new T.Mesh(new T.PlaneGeometry(25.4,11.96),new T.MeshBasicMaterial({map,toneMapped:false}));
    panel.name='Voltmeter';
    panel.rotation.x=-Math.PI/2;
    panel.position.set(0,10.24,-9.46);
    group.add(panel);
  }
  panel.visible=value!==undefined;
  if(value===undefined) return;
  const text=value.toFixed(value<9.995?2:1);
  if(panel.userData.voltage===text) return;
  panel.userData.voltage=text;
  const texture=panel.material.map!;
  const ctx=(texture.image as HTMLCanvasElement).getContext('2d')!;
  ctx.setTransform(1,0,0,1,0,0);
  const glass=ctx.createLinearGradient(0,0,70,480);
  glass.addColorStop(0,'#291c20');
  glass.addColorStop(.48,'#170f13');
  glass.addColorStop(1,'#10090d');
  ctx.fillStyle=glass;
  ctx.fillRect(0,0,1016,480);
  // Draw at 40 pixels/mm. One path per state keeps neighbouring segments
  // equally bright and makes the decimal point share the same diffusion.
  const lit=new Path2D(),dim=new Path2D();
  const masks=[63,6,91,79,102,109,125,7,127,111];
  const bars=[[0,-170],[96,-85],[96,85],[0,170],[-96,85],[-96,-85],[0,0]];
  [...text.replace('.','')].forEach((digit,i)=>{
    const centre=188+i*320;
    for(const [j,[x,y]] of bars.entries()) {
      const vertical=x!==0;
      const r=vertical?80:91;
      const bar=new Path2D();
      bar.moveTo(-r,0);
      bar.lineTo(15-r,-16);bar.lineTo(r-15,-16);bar.lineTo(r,0);
      bar.lineTo(r-15,16);bar.lineTo(15-r,16);bar.closePath();
      const path=masks[Number(digit)] & (1<<j)?lit:dim;
      path.addPath(bar,new DOMMatrix().translate(centre+x,240+y).rotate(vertical?90:0));
    }
    const dot=i+1===text.indexOf('.')?lit:dim;
    dot.moveTo(centre+165,409);
    dot.arc(centre+147,409,18,0,Math.PI*2);
  });
  ctx.fillStyle='#573c40';
  ctx.fill(dim);
  ctx.save();
  ctx.globalCompositeOperation='lighter';
  ctx.fillStyle='#eb0601';
  ctx.shadowColor='#ec0404';
  for(const radius of [85,48,24,12]) {
    ctx.shadowBlur=radius;
    ctx.fill(lit);
  }
  ctx.shadowBlur=0;
  ctx.globalCompositeOperation='source-over';
  ctx.fillStyle='#fff9de';
  ctx.filter='blur(3px)';
  ctx.fill(lit);
  ctx.restore();
  texture.needsUpdate=true;
}

function release(root:T.Object3D) {
  root.traverse(obj=>{
    if (obj instanceof T.Mesh || obj instanceof T.Line) {
      obj.geometry.dispose();
      if(obj instanceof T.InstancedMesh) obj.dispose();
      if(obj.material.map) obj.material.map.dispose();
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
function cable(a:T.Vector3,b:T.Vector3,index:number,bends:Wire['bends']=[],from:T.Vector3,to:T.Vector3,before:T.Vector3[],after:T.Vector3[]) {
  const start=a.clone(), end=b.clone();
  const span=start.distanceTo(end);
  const height=Math.max(32+index*2.5,start.y+5,end.y+5);
  if(!from.y || !to.y) {
    // Horizontal sockets need an outward tangent before the wire rises.
    const neck=(tip:T.Vector3,dir:T.Vector3)=>dir.y?[tip,tip.clone().setY(height-2)]:
      [tip,tip.clone().addScaledVector(dir,2.4),tip.clone().addScaledVector(dir,4.2).setY(tip.y+2.5),
        tip.clone().addScaledVector(dir,4.2).setY(height-2)];
    const a=neck(start,from),b=neck(end,to);
    const curve=new T.CatmullRomCurve3([...before,...a,...bends.map(p=>new T.Vector3(p.x,height,p.z)),...b.reverse(),...after.reverse()]);
    const geometry=new T.TubeGeometry(curve,Math.max(96,curve.points.length*16),.735,10,false);
    geometry.userData.bendOffset=a.length+before.length;
    return geometry;
  }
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

export function createBench(canvas:HTMLCanvasElement,layout:Layout,ready:()=>void,fail:()=>void,onServoMove?:(key:string,speed:number)=>void) {
  const scene=new T.Scene();
  const camera=new T.OrthographicCamera(-1,1,1,-1,.1,1500);
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true});
  const previewFrame=cameraPreview(renderer);
  const outline=createSelectionOutline(renderer);
  let selection:string|number|string[]=-1;
  const fullRatio=Math.min(devicePixelRatio,2);
  renderer.setPixelRatio(fullRatio);
  const gl=renderer.getContext();
  const adapter=gl.getExtension('WEBGL_debug_renderer_info');
  const software=adapter&&/SwiftShader|llvmpipe|Microsoft Basic Render/i.test(gl.getParameter(adapter.UNMASKED_RENDERER_WEBGL));
  let settling=0,restoreFrame=0;
  function cameraMoved(){
    if(!loaded||disposed)return;
    const ratio=software?Math.min(fullRatio,.6):Math.min(fullRatio,1.25);
    if(renderer.getPixelRatio()!==ratio)renderer.setPixelRatio(ratio);
    clearTimeout(settling);
    cancelAnimationFrame(restoreFrame);
    settling=window.setTimeout(()=>{
      // Re-render at the exact projection even on a 1x display.
      restoreFrame=requestAnimationFrame(()=>{
        restoreFrame=requestAnimationFrame(()=>{
          if(disposed)return;
          if(renderer.getPixelRatio()!==fullRatio)renderer.setPixelRatio(fullRatio);
          draw();
        });
      });
    },180);
    draw(true);
  }
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=.85;
  renderer.shadowMap.enabled=true;
  // Reuse the shadow map while the work area stays within its coverage.
  renderer.shadowMap.autoUpdate=false;
  renderer.shadowMap.needsUpdate=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  const controls=new OrbitControls(camera,canvas);
  controls.minPolarAngle=.001;
  controls.maxPolarAngle=Math.PI*.39;
  controls.screenSpacePanning=false;
  controls.zoomToCursor=true;
  const light=new T.DirectionalLight(0xfff9ee,2);
  light.position.set(-70,180,60);
  light.castShadow=true;
  light.shadow.mapSize.setScalar(software?1024:2048);
  Object.assign(light.shadow.camera,{left:-290,right:290,top:240,bottom:-240,near:1,far:420});
  light.shadow.normalBias=.09;
  light.shadow.bias=-.00015;
  scene.add(light,light.target,new T.HemisphereLight(0xffffff,0xb5bcc7,1.1));
  const room=new RoomEnvironment();
  const generator=new T.PMREMGenerator(renderer);
  const environment=generator.fromScene(room,.04);
  scene.environment=environment.texture;
  scene.environmentIntensity=.46;
  generator.dispose();
  room.dispose();
  const coverMat=cuttingMat(scene);
  const viewDirection=new T.Vector3();
  function frameGround(){
    const target=controls.target;
    viewDirection.subVectors(camera.position,target).normalize();
    // Include the tilted projection, the camera preview overscan and the
    // offset between the orbit pivot and the floor. Keep all rays above it.
    const span=Math.hypot(width,height/viewDirection.y)/camera.zoom;
    const radius=400+span*.6;
    camera.position.copy(target).addScaledVector(viewDirection,radius);
    if(camera.far!==radius*2){
      camera.far=radius*2;
      camera.updateProjectionMatrix();
    }
    coverMat(current.matSize??'full',target,span*.6+200);
    if(Math.hypot(target.x-light.target.position.x,target.z-light.target.position.z)>55){
      light.target.position.set(target.x,0,target.z);
      light.position.set(target.x-70,180,target.z+60);
      renderer.shadowMap.needsUpdate=true;
    }
  }
  const modules=['capacitor','diode','ldr','battery','batteryPair','batteryTriple','batteryQuad','buck','relay','espDev','nodeMcu','nano','ttMotor','wheel','driver',...carParts,'dfPlayer','speaker','sdModule','microSd'] as const;
  const groups:Record<string,T.Group>={...Object.fromEntries(modules.map(k=>[k,new T.Group()])),trimmer:new T.Group(),activeBuzzer:new T.Group(),passiveBuzzer:new T.Group(),button:new T.Group(),sonar:new T.Group(),rgb:new T.Group(),servo:new T.Group(),lcd:new T.Group(),halfboard:new T.Group(),fullboard:new T.Group(),breadboard:new T.Group(),uno:new T.Group(),led:new T.Group(),resistor:new T.Group()};
  const axles=new Map<string,{pivot:T.Object3D;rpm:number}>();
  const casters=new Map<string,{fork:T.Object3D;roller:T.Object3D}>();
  const discs=new Map<string,T.Object3D>();
  let road:string|undefined;
  let drive={linear:0,yaw:0};
  const robotRoot=new T.Group();
  scene.add(robotRoot);
  let pose:Pose|undefined;
  let collision=false;
  let atEdge=false;
  let obstacles:Obstacle[]=[];
  let armContacts=new Map<number,string>();
  let motionQuality=false;
  let lastShadow=-Infinity;
  let velocity={linear:0,yaw:0};
  let bodyMass:ReturnType<typeof vehicleMass>|undefined;
  function geometryChanged(){
    renderer.shadowMap.needsUpdate=true;
    draw();
  }
  const followed=new T.Vector3();
  function resetRobot(){
    camera.position.sub(followed);
    controls.target.sub(followed);
    followed.set(0,0,0);
    renderer.shadowMap.needsUpdate=true;
    robotRoot.position.set(0,0,0);robotRoot.rotation.y=0;
    velocity={linear:0,yaw:0};
    bodyMass=road?vehicleMass(current,road):undefined;
    pose=road?initialPose(current,road):undefined;collision=false;atEdge=false;
  }
  function roll(dt:number){
    if(!road||!pose||!bodyMass||(!drive.linear&&!drive.yaw&&!velocity.linear&&!velocity.yaw))return;
    velocity=advanceVehicle(velocity,drive,bodyMass,(current.physics?.traction??70)/100,dt);
    const before=pose;
    const moved=moveRobot(current,road,pose,velocity.linear,velocity.yaw,dt);
    if(moved.collision)velocity={linear:0,yaw:0};
    pose=moved.pose;collision=moved.collision;atEdge=moved.edge;
    // Track displacement only. Keep the user's pan, orbit and zoom.
    const delta=new T.Vector3(pose.x-before.x,0,pose.z-before.z);
    const previousTarget=controls.target.clone();
    controls.target.add(delta);
    camera.position.add(delta);
    limitView();
    followed.add(controls.target).sub(previousTarget);
    const start=initialPose(current,road);
    const angle=pose.angle-start.angle,c=Math.cos(angle),s=Math.sin(angle);
    robotRoot.rotation.y=-angle;
    robotRoot.position.set(pose.x-(start.x*c-start.z*s),0,pose.z-(start.x*s+start.z*c));
    for(const [id,{fork,roller}] of casters){
      if(current.parts[id]?.deck!==road)continue;
      const step=casterStep(before,pose,fork.rotation.y,dt);
      fork.rotation.y=step.swivel;
      roller.rotation.z+=step.roll;
    }
    if(moved.pose!==before||velocity.linear||velocity.yaw)geometryChanged();
  }
  const servos=new Map<string,{horn:T.Object3D;angle:number;target:number;speed:number}>();
  let arm:ReturnType<typeof makeArm>|undefined;
  let lastMotion=0;
  const surfaces=new Map<string,ReturnType<typeof lcdSurface>>();
  const indicatorLights=new Map<string,{mesh:T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;halo:T.Sprite}[]>();
  // Firmware reports arrive much faster than indicator states change.
  // Cache visible values per model, not full simulation packets.
  const visuals=new Map<string,string|number>();
  function changed(key:string,value:string|number){
    if(visuals.get(key)===value)return false;
    visuals.set(key,value);
    return true;
  }
  const buttonCaps=new Map<string,T.Object3D[]>();
  const rgbMaterials=new Map<string,T.MeshPhysicalMaterial>();
  const prints=new Map<string,ReturnType<typeof applyPrint>>();
  const resistorPaint=new Map<string,ReturnType<typeof resistorStripes>>();
  const falloff=ledFalloff();
  const glows=new Map<string,ReturnType<typeof ledGlow>>();
  const lamps:{key:string;material:T.MeshStandardMaterial;board:boolean;power:number}[]=[];
  const plug=new T.Group();
  const connectors:T.Group[]=[];
  const lines:T.Mesh<T.TubeGeometry,T.MeshStandardMaterial>[]=[];
  const abort=new AbortController();
  canvas.addEventListener('webglcontextrestored',geometryChanged,{signal:abort.signal});
  let disposed=false, queued=0, loaded=false;
  let current=layout;
  let activeSockets=getSockets(layout);
  const wired=new Set<string>();
  function position(id:string,moving=true) {
    const s=byId.get(id)!;
    const p=current.parts[s.part];
    const {x,y,z}=socketPoint(p,s,wired.has(s.part));
    const point=new T.Vector3(x,y,z);
    return moving&&road&&p.deck===road ? robotRoot.localToWorld(point) : point;
  }
  let width=canvas.clientWidth,height=canvas.clientHeight;
  function screen(p:T.Vector3) {
    const v=p.clone().project(camera);
    return new T.Vector2((v.x+1)*width/2,(1-v.y)*height/2);
  }
  // Hover changes only DOM overlays. Reproject socket labels without a GPU pass.
  function positionLabels(){
    if(disposed||!loaded)return;
    camera.updateMatrixWorld();
    const pitch=2.54*camera.zoom;
    const tag=canvas.parentElement?.parentElement?.querySelector<HTMLElement>('.joint-callout');
    if(tag&&arm?.root.visible){
      const {x,y}=screen(arm.gripperCenter());
      tag.hidden=x<200||x>=width||y<85||y>=height-78;
      tag.style.transform='translate('+(x-194)+'px,'+(y-17)+'px)';
    }
    for (const label of Array.from(canvas.parentElement!.querySelectorAll<HTMLElement>('[data-socket]:not([hidden])'))) {
      const id=label.dataset.socket!;
      const point=screen(position(id));
      if(label.dataset.hover==='true'){
        const margin=Math.min(width/2,12+(label.dataset.caption?.length??0)*3.75);
        label.style.setProperty('--caption-x',(T.MathUtils.clamp(point.x,margin,width-margin)-point.x)+'px');
        label.dataset.below=String(point.y<54);
      }
      label.style.transform='translate('+point.x+'px,'+point.y+'px) translate(-50%,-50%)';
      label.style.width=Math.max(5,Math.min(13,pitch*.75))+'px';
    }
    for(const flash of Array.from(canvas.parentElement!.querySelectorAll<HTMLElement>('[data-burst]'))) {
      const p=current.parts[flash.dataset.burst!];
      if(!p) continue;
      const position=screen(new T.Vector3(p.x,p.holes?18:17,p.z));
      flash.style.left=position.x+'px';flash.style.top=position.y+'px';
    }
  }
  let boxesMoving=false;
  let cameraOnly=false;
  function draw(viewChange=false) {
    if (!viewChange)previewFrame.invalidate();
    if (disposed) return;
    if (queued) {
      cameraOnly &&= viewChange;
      return;
    }
    cameraOnly=viewChange;
    queued=requestAnimationFrame(now=>{
      queued=0;
      const reuseView=cameraOnly && selection===-1;
      const ms=Math.min(50,Math.max(0,now-lastMotion));
      lastMotion=now;
      roll(ms/1000);
      for(const [key,shaft] of axles) {
        if(!groups[key].visible||!shaft.rpm)continue;
        shaft.pivot.rotation.z=(shaft.pivot.rotation.z+ms*shaft.rpm*Math.PI/30000)%(Math.PI*2);
        const motor=current.parts[key];
        if(motor?.deck){
          const axle=worldPoint(motor,{x:-22,z:0});
          for(const [id,disc] of discs){
            const p=current.parts[id];
            if(p?.deck===motor.deck&&Math.hypot(p.x-axle.x,p.z-axle.z)<18)
              disc.rotation.z=shaft.pivot.rotation.z;
          }
        }
        const wheel=current.parts[key]?.wheel;
        if(wheel)axles.get(wheel)!.pivot.rotation.z=shaft.pivot.rotation.z;
        const rear=current.parts[key]?.rearWheel;
        if(rear)axles.get(rear)!.pivot.rotation.z=-shaft.pivot.rotation.z;
        geometryChanged();
      }
      let safe:number[]|undefined;
      if(arm?.root.visible){
        const from=armKeys.map(key=>servos.get(key)?.angle??90);
        const next=armKeys.map((key,i)=>{
          const m=servos.get(key);
          return m&&m.speed?stepServo(m.angle,m.target,ms*m.speed):from[i];
        });
        const sweep=sweepArm(from,next,obstacles);
        safe=sweep.angles;
        if(ms)armContacts=sweep.blocked;
      }
      for(const [key,motor] of servos) {
        if(!groups[key].visible || !motor.speed || motor.angle===motor.target) continue;
        const previous=motor.angle;
        motor.angle=safe?.[armKeys.indexOf(key)]??stepServo(previous,motor.target,ms*motor.speed);
        if(armContacts.has(armKeys.indexOf(key))&&previous===motor.angle)continue;
        if(ms>0&&previous!==motor.angle)onServoMove?.(key,Math.abs(motor.angle-previous)*1000/ms);
        renderer.shadowMap.needsUpdate=true;
        motor.horn.rotation.y=T.MathUtils.degToRad(90-motor.angle);
        if(motor.angle!==motor.target&&!armContacts.has(armKeys.indexOf(key))) draw();
      }
      // On software GL, render animation frames at a reduced resolution.
      // The last frame restores full detail and refreshes the shadow map.
      if(software&&(motionQuality||queued||boxesMoving)){
        motionQuality=!!queued;
        const ratio=motionQuality?Math.min(fullRatio,.55):fullRatio;
        if(renderer.getPixelRatio()!==ratio)renderer.setPixelRatio(ratio);
        if(!motionQuality)renderer.shadowMap.needsUpdate=true;
      }
      if(arm?.root.visible){
        // Sub-pixel motor internals need no extra refractive scene pass.
        if(arm.detail(!motionQuality&&camera.zoom*renderer.getPixelRatio()>=4))renderer.shadowMap.needsUpdate=true;
        if(boxesMoving)renderer.shadowMap.needsUpdate=true;
        boxesMoving=arm.update(armKeys.map(k=>servos.get(k)?.angle??90),current,ms);
        if(boxesMoving)geometryChanged();
      }
      frameGround();
      positionLabels();
      for(const [key,{halo,spill}] of glows) {
        const group=groups[key];
        halo.visible=spill.visible=group.visible && halo.material.opacity>0;
        if(!halo.visible) continue;
        group.getWorldPosition(halo.position).y+=group.children[0].position.y+5.7;
        halo.quaternion.copy(camera.quaternion);
        group.getWorldPosition(spill.position).y+=current.parts[key].holes?8.04:6.52;
      }
      for(const [key,lights] of indicatorLights) for(const {mesh,halo} of lights) {
        halo.visible=groups[key].visible && !current.parts[key]?.flipped && mesh.material.emissiveIntensity>0;
        if(halo.visible) {
          if(!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
          mesh.localToWorld(mesh.geometry.boundingBox!.getCenter(halo.position));
          halo.position.y+=.43;
        }
      }
      if(reuseView && !queued && !renderer.shadowMap.needsUpdate) {
        previewFrame.draw(scene,camera);
        return;
      }
      previewFrame.invalidate();
      if(motionQuality&&now-lastShadow<500)renderer.shadowMap.needsUpdate=false;
      if(renderer.shadowMap.needsUpdate)lastShadow=now;
      renderer.render(scene,camera);
      if(Array.isArray(selection)){
        const targets=selection.map(id=>groups[id]).filter(g=>g?.visible);
        if(targets.length)outline.draw(scene,camera,targets);
      }else if(typeof selection==='string') {
        const target=groups[selection];
        if(target?.visible) outline.draw(scene,camera,[target]);
      } else if(lines[selection]) {
        outline.draw(scene,camera,[lines[selection],connectors[2*selection],connectors[2*selection+1]]);
      }
    });
  }
  let fitZoom=1;
  // Fit the actual projected rectangle, including oblique camera angles.
  // At minimum zoom the entire mat stays centered, even with zoom-to-cursor.
  const basis=new T.Matrix4();
  function limitView(showWhole=false){
    const mat=matSizes[current.matSize??'full'];
    const center=controls.target;
    const before=center.clone();
    center.y=T.MathUtils.clamp(center.y,0,60);
    if(mat){
      const e=basis.makeRotationFromQuaternion(camera.quaternion).elements;
      const w=Math.abs(e[0])*mat.width+Math.abs(e[2])*mat.depth;
      const h=Math.abs(e[4])*mat.width+Math.abs(e[6])*mat.depth;
      const min=.84*Math.min(width/w,height/h);
      controls.minZoom=min;
      if(showWhole||camera.zoom<min){
        camera.zoom=min;
        camera.updateProjectionMatrix();
      }
      const freedom=T.MathUtils.clamp((camera.zoom/min-1)*2,0,1);
      center.x=T.MathUtils.clamp(center.x,-mat.width*freedom/2,mat.width*freedom/2);
      center.z=T.MathUtils.clamp(center.z,-mat.depth*freedom/2,mat.depth*freedom/2);
      center.y=Math.min(center.y,60*freedom);
    }else controls.minZoom=Math.min(fitZoom*.45,Math.min(width,height)/2500);
    camera.position.add(center).sub(before);
  }
  function showMat(){
    if(!matSizes[current.matSize??'full'])return fit();
    followed.set(0,0,0);
    limitView(true);
    controls.update();
    draw();
  }
  function fit(top=false) {
    const bounds=new T.Box3();
    const highest=current.wires.reduce((h,w,i)=>(w.flat??current.flat)?h:Math.max(h,35+i*2.5),32);
    for(const [id,p] of Object.entries(current.parts)) {
      if(p.hidden || (p.holes && kindOf(id)!=='sonar'&&kindOf(id)!=='sdModule')) continue;
      const [w,d]=placedBounds(id,p);
      if(p.holes&&kindOf(id)==='sdModule')bounds.expandByPoint(new T.Vector3(p.x,lift(id,p)+53,p.z));
      bounds.expandByPoint(new T.Vector3(p.x-w,0,p.z-d));
      bounds.expandByPoint(new T.Vector3(p.x+w,p.deck||isChassis(id)?Math.max(88,highest):kindOf(id)==='wheel'?Math.max(66,highest):(p.wheel||p.rearWheel)?Math.max(45,highest):highest,p.z+d));
    }
    current.wires.forEach((wire,i)=>{
      for(const id of [wire.a,wire.b]) {
        const socket=byId.get(id);
        if(!socket?.entry) continue;
        const s=jumperSeat(current.parts[socket.part],socket);
        bounds.expandByPoint(new T.Vector3(s.x+18*s.direction.x,highest,s.z+18*s.direction.z));
      }
      for(const p of wire.bends??[]) bounds.expandByPoint(new T.Vector3(p.x,(wire.flat??current.flat)?12:32+i*2.5,p.z));
    });
    if(current.arm){
      // Frame the whole half-turn, including the rearward swing when the
      // shoulder leans back. Keep the camera stationary while servos move.
      const reach=35+104+86;
      bounds.expandByPoint(new T.Vector3(pedestal.x-reach,0,pedestal.z-reach));
      bounds.expandByPoint(new T.Vector3(pedestal.x+61,217,pedestal.z+reach));
    }
    if(bounds.isEmpty()) bounds.setFromCenterAndSize(new T.Vector3(),new T.Vector3(128,30,78));
    bounds.getCenter(controls.target);
    controls.target.add(followed);
    const car=Object.keys(current.parts).some(key=>isChassis(key)&&!current.parts[key].hidden);
    const upright=Object.entries(current.parts).some(([key,p])=>!p.hidden&&(kindOf(key)==='sonar'||(kindOf(key)==='sdModule'&&p.holes)));
    camera.position.copy(controls.target).add(top?new T.Vector3(0,400,.5):
      car?new T.Vector3(-220,270,370):current.arm?new T.Vector3(-112,214,390):upright?new T.Vector3(-105,186,340):new T.Vector3(-75,330,193));
    controls.update();
    camera.updateMatrixWorld();
    const size=bounds.applyMatrix4(camera.matrixWorldInverse).getSize(new T.Vector3());
    camera.zoom=Math.min(canvas.clientWidth/(size.x+12),canvas.clientHeight/(size.y+(current.arm?26:12)));
    fitZoom=camera.zoom;
    limitView();
    controls.maxZoom=Math.max(32,camera.zoom*4);
    camera.updateProjectionMatrix();
    controls.update();
    draw();
  }
  let lastSize=0;
  function resize() {
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if (!w || !h) return;
    width=w;height=h;
    renderer.setSize(w,h,false);
    Object.assign(camera,{left:-w/2,right:w/2,top:h/2,bottom:-h/2});
    // Keep the user's orbit, pan and relative magnification when the terminal opens.
    const size=Math.min(w,h);
    if(!lastSize) fit();
    else {
      const ratio=size/lastSize;
      camera.zoom*=ratio;
      fitZoom*=ratio;
      limitView();
      controls.maxZoom*=ratio;
      camera.updateProjectionMatrix();
      draw();
    }
    lastSize=size;
  }
  const observer=new ResizeObserver(resize);
  observer.observe(canvas);
  controls.addEventListener('change',()=>{
    limitView();
    cameraMoved();
  });
  resize();

  function turnDial(key:string,percent:number) {
    groups[key]?.children[0]?.traverse(node=>{
      if(node.name.startsWith('Rotor')) node.rotation.y=(50-percent)*2.8*Math.PI/180;
    });
  }

  function syncParts(next:Layout,wires:Wire[]){
    wired.clear();
    for(const wire of wires) for(const id of [wire.a,wire.b]) {
      const socket=byId.get(id);
      if(socket) wired.add(socket.part);
    }
    for(const group of Object.values(groups)) group.visible=false;
    for(const [key,p] of Object.entries(next.parts)) {
      const part=kindOf(key);
      if(part==='nodeWifi')continue;
      if(!groups[key]) {
        groups[key]=groups[part].clone(true);
        // A duplicated converter owns a separate live texture.
        groups[key].getObjectByName('Voltmeter')?.removeFromParent();
        register(key,groups[key],true);
      }
      const group=groups[key];
      prints.get(key)?.(p);
      if(part==='resistor') resistorPaint.get(key)?.(p.resistance??defaultOhms);
      group.visible=!p.hidden;
      if(part==='servo'&&!armKeys.includes(key)) group.children[0].children.forEach(n=>n.visible=true);
      const flip=(part==='lcd'||isCarrier(part)) && p.flipped;
      const player=part==='dfPlayer'?key:p.reader&&kindOf(p.reader)==='dfPlayer'?p.reader:undefined;
      const playerY=player?dfHeight(next.parts[player],wired.has(player)):0;
      group.position.set(p.x,lift(key,p)+playerY+(isCarrier(part)?espHeight(p,wired.has(key),part==='nano'):flip?lcdFlipHeight:0),p.z);
      group.rotation.set(0,-(p.turn??0)*Math.PI/2,flip?Math.PI:0,'YXZ');
      const reader=p.reader?next.parts[p.reader]:undefined;
      const upright=part==='sdModule'?p.holes:p.reader&&kindOf(p.reader)==='sdModule'&&reader?.holes;
      if(upright){
        // Pivot around the six pin axes. The card follows the same rotation
        // as the socket, with its insertion depth measured along the PCB.
        const card=part==='microSd';
        const base=card?reader!:p;
        const center=card?p:worldPoint(base,{x:0,z:-sdMount.axis});
        group.position.set(center.x,(base.deck?deckTop:0)+sdMount.originY-(card?sdMount.slotX:0),center.z);
        group.rotation.set(0,-((base.turn??0)+1)*Math.PI/2,-Math.PI/2,'YXZ');
      }
      (road&&(key===road||p.deck===road)?robotRoot:scene).add(group);
      if(part==='trimmer') turnDial(key,p.wiper??50);
      if(isHolder(part)) {
        const cells=installedCells(part,p);
        for(const mesh of group.children[0].children) {
          const found=/^(Cell|Spring)([1-4])/.exec(mesh.name);
          if(found) {
            const index=Number(found[2]);
            mesh.visible=(index<=cells)===(found[1]==='Cell');
          }
        }
      }
      if(isBuzzer(key)||part==='trimmer'||twoLeadParts.some(k=>k===part)) {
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
    if(next.arm&&!arm){
      arm=makeArm(groups.servo.children[0]);
      arm.root.position.set(pedestal.x,0,pedestal.z);
      scene.add(arm.root);
    }
    if(arm){
      arm.root.visible=!!next.arm;
      for(const key of armKeys){
        const group=groups[key];
        if(!group)continue;
        for(const child of group.children[0].children){
          child.visible=!next.arm||child.name.startsWith('Female');
        }
      }
    }
  }
  let rendered:Layout|undefined;
  // Reuse the unchanged prefix during jumper drags. Flat routing is ordered,
  // so replay the reserved lanes before routing a changed tail.
  let previousWires:Wire[]=[];
  let previousPreview='';
  const lanes=new Map<number,T.Vector3[]>();
  function update(next:Layout,preview?:{wire:Wire;point:T.Vector3}) {
    if(current.parts!==next.parts) activeSockets=getSockets(next);
    const resized=current.matSize!==next.matSize;
    const edited=current.parts!==next.parts||resized;
    const sameRouteInputs=rendered?.parts===next.parts && next.flat===rendered.flat && next.arm===rendered.arm &&
      previousPreview===(preview?.wire.a??'') && previousWires.length===next.wires.length &&
      next.wires.every((w,i)=>previousWires[i].a===w.a && previousWires[i].b===w.b);
    current=next;
    if (!loaded) return;
    const deck=Object.keys(next.parts).find(k=>isChassis(k)&&!next.parts[k].hidden);
    const follow=deck;
    if(road!==follow){

      road=follow;resetRobot();
    }
    if(edited)resetRobot();
    if(resized)showMat();
    const wires=preview?[...next.wires,preview.wire]:next.wires;
    if(!sameRouteInputs){
      syncParts(next,wires);
      armContacts.clear();
      obstacles=[];
      if(next.arm)for(const [key,p] of Object.entries(next.parts)){
        if(p.hidden||armKeys.includes(key)||!groups[key]?.visible)continue;
        const b=new T.Box3().setFromObject(groups[key]);
        // The linkage stops keep the lowest finger above 42 mm.
        if(!b.isEmpty()&&b.max.y>=42)obstacles.push({key,min:[b.min.x,b.min.y,b.min.z],max:[b.max.x,b.max.y,b.max.z]});
      }
    }
    while(lines.length>wires.length) {
      const line=lines.pop()!;
      lanes.delete(lines.length);
      line.removeFromParent();connectors.pop()!.removeFromParent();connectors.pop()!.removeFromParent();
      release(line);
    }
    let reuse=sameRouteInputs;
    const route=wires.some(w=>w.flat??next.flat)?flatRouter(next):undefined;
    wires.forEach((wire,i)=>{
      reuse &&= wire===previousWires[i] && !!lines[i];
      if(reuse){
        const path=lanes.get(i);
        if(path)route?.reserve(path);
        return;
      }
      lanes.delete(i);
      const flat=wire.flat??next.flat;
      const attached=road&&[wire.a,wire.b].every(id=>{
        const part=next.parts[byId.get(id)?.part??''];return part?.deck===road;
      });
      const parent=attached?robotRoot:scene;

      const a=position(wire.a,false);
      const b=wire.b?position(wire.b,false):preview!.point;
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
      parent.add(lines[i],connectors[i*2],connectors[i*2+1]);
      const exit=(end:T.Group,id:string,point:T.Vector3)=>{
        const socket=byId.get(id);
        const seat=socket && jumperSeat(next.parts[socket.part],socket);
        const dir=seat?new T.Vector3(seat.direction.x,seat.direction.y,seat.direction.z):new T.Vector3(0,1,0);
        end.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),dir);
        end.scale.set(1,1,socket?.entry==='header'?.93:1);
        if(seat) end.position.set(seat.x,seat.y,seat.z);
        else end.position.copy(point);
        for(const node of end.children) {
          node.visible=!seat?.female || !(node instanceof T.Mesh && node.material.name==='Polished tin');
        }
        const tip=end.position.clone().addScaledVector(dir,13.4);
        if(socket && dir.y<0) {
          // Bend the flexible tail under the board, then route outside the row.
          const p=next.parts[socket.part];
          const lateral=worldPoint({...p,x:0,z:0},{x:Math.sign(socket.x),z:0});
          const side=new T.Vector3(lateral.x,0,lateral.z);
          const h=lift(socket.part,p);
          const elbow=[tip,tip.clone().setY(h+2.6),tip.clone().addScaledVector(side,1.3).setY(h+1.35)];
          return {tip:tip.clone().addScaledVector(side,4.4).setY(h+1.35),dir:side,elbow};
        }
        return {tip,dir,elbow:[]};
      };
      connectors[i*2].visible=true;
      const left=exit(connectors[i*2],wire.a,a);
      const right=exit(connectors[i*2+1],wire.b,b);
      const start=left.tip,finish=right.tip;
      // The target reticle replaces the bulky plug until the jumper is seated.
      connectors[i*2+1].visible=!!wire.b;
      const line=lines[i];
      line.material.color.set(wire.color);
      line.geometry.dispose();
      // Soldered TT leads pass through the long bumper slot to the
      // underside. Keep loose motors and manually bent jumpers editable.
      const source=byId.get(wire.a),dest=byId.get(wire.b);
      const motor=dest&&next.parts[dest.part],driver=source&&next.parts[source.part];
      if(source&&dest&&kindOf(source.part)==='driver'&&source.entry==='clamp'&&kindOf(dest.part)==='ttMotor'
        &&motor?.deck&&driver?.deck===motor.deck&&!wire.bends?.length){
        const frame=next.parts[motor.deck];
        const sign=(driver.turn??0)===(frame.turn??0)?-1:1;
        const side=source.z;
        const local=(x:number,y:number,z:number)=>{
          const p=worldPoint(frame,{x,z});
          return new T.Vector3(p.x,y,p.z);
        };
        const slot=sign*(kindOf(motor.deck)==='chassisFour'?129:112);
        const lane=sign<0?22+side:18-side;
        const dir=right.dir;
        const anchor=position(wire.b,false);
        const row=side<0?-1:1;
        const offset=dest.id.endsWith('+')?1.2:-1.2;
        const low=29+offset;
        const points=[start,start.clone().addScaledVector(left.dir,4),local(slot*.98,53,lane),
          local(slot,48,lane),local(slot,43,lane),local(slot*.94,low,lane),
          local(slot*.73,low,21*row+offset),local(slot*.3,low,23*row+offset),
          anchor.clone().addScaledVector(dir,7).setY(low),anchor.clone().addScaledVector(dir,3),anchor];
        const path=new T.CatmullRomCurve3(points);
        line.geometry=new T.TubeGeometry(path,96,.78,10,false);
        connectors[i*2+1].visible=false;
        return;
      }
      if(flat && next.arm && !wire.bends?.length && /^SERVO[234]? /.test(wire.b) && !preview){
        // Four parallel signal lanes and short paired jumpers to the supply strip.
        const signal=wire.b.endsWith(' SIG');
        const lane=finish.z-7-2.7*armKeys.indexOf(byId.get(wire.b)!.part);
        const h=Math.max(start.y,finish.y)+3;
        const via=signal?[new T.Vector3(start.x,h,lane+3),new T.Vector3(start.x+3,h,lane),
          new T.Vector3(finish.x-3,h,lane),new T.Vector3(finish.x,h,lane+3)]:
          [new T.Vector3(start.x,start.y+4,start.z-4),new T.Vector3(finish.x,finish.y+3,finish.z+5)];
        const path=new T.CatmullRomCurve3([start,...via,finish]);
        line.geometry=new T.TubeGeometry(path,48,.735,9,false);
        line.geometry.userData.knots=[];
        return;
      }
      if(flat && route) {
        const {points,knots}=route(wire,start,wire.b?finish:b);
        lanes.set(i,points.slice());
        points.unshift(...left.elbow);
        points.push(...right.elbow.reverse());
        for(let j=0;j<knots.length;j++) knots[j]+=left.elbow.length;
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
      line.geometry=cable(start,finish,i,bends,left.dir,right.dir,left.elbow,right.elbow);
    });
    rendered=next;
    previousWires=next.wires;
    previousPreview=preview?.wire.a??'';
    geometryChanged();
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
    const [uno,led,resistor,jumper,lcd,servo,button,sonar,rgb,active,passive,trimmer,do41,...extra]=models;
    modules.forEach((kind,index)=>groups[kind].add(extra[index]));
    groups.diode.children[0].add(...[...do41.children]);
    for(const kind of twoLeadParts) {
      const holder=groups[kind];
      const [w,d]=boundsOf(kind);
      box(holder,0,.92,0,2*w-.6,1.78,d,0x313940);
      const pitch=kind==='diode'?7.62:1.27;
      for(const x of [-pitch,pitch]) {
        box(holder,x,2.13,0,1.95,.84,2.4,0x21252a);
        box(holder,x,2.59,0,1.61,.1,1.74,0xb29b68);
      }
      for(const s of sockets.filter(s=>s.part===kind)) {
        box(holder,s.x,4.05,0,3.38,5.28,3.38,0x212328);
        box(holder,s.x,6.8,0,3.3,.4,3.3,kind==='ldr'?0xb78a46:s.x<0?0xcb3638:0x141820);
        box(holder,s.x,7,0,1.48,.08,1.48,0x080910);
      }
    }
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
      visuals.clear();
      scene.add(group);
      const part=kindOf(key);
      if(part==='caster'||part==='encoderDisc'){
        const model=group.children[0];
        if(!copy){
          const pivot=new T.Group();
          pivot.name='Rolling hub';
          const fork=new T.Group();
          fork.name='Swivel fork';
          if(part==='caster')pivot.position.set(.006,.013,0);
          else pivot.position.set(0,.0116,0);
          for(const child of [...model.children]){
            if(part==='caster'&&child.name.startsWith('Yoke'))fork.add(child);
            else if(part==='encoderDisc'||child.name.startsWith('Idler')){
              child.position.sub(pivot.position);
              pivot.add(child);
            }
          }
          fork.add(pivot);
          model.add(fork);
        }
        const roller=model.getObjectByName('Rolling hub')!;
        if(part==='caster')casters.set(key,{fork:model.getObjectByName('Swivel fork')!,roller});
        else discs.set(key,roller);
      }
      if(part==='ttMotor'||part==='wheel'){
        const model=group.children[0];
        if(!copy){
          const pivot=new T.Group();
          pivot.name='DriveAxis';
          // GLB scene is in metres, with local geometry in millimetres.
          pivot.position.set(part==='wheel'?0:-.022,part==='wheel'?.0325:.0115,0);
          for(const node of [...model.children]){
            if(part==='ttMotor'&&!node.name.startsWith('Shaft'))continue;
            node.position.sub(pivot.position);
            pivot.add(node);
          }
          model.add(pivot);
        }
        const pivot=model.getObjectByName('DriveAxis')!;
        pivot.rotation.z=0;
        axles.set(key,{pivot,rpm:0});
      }
      if(part==='capacitor'||part==='diode'||part==='relay') prints.set(key,applyPrint(group.children[0],part));
      if(isCarrier(part)) {
        for(const name of ['Reset','Boot'])
          buttonCaps.set(key+':'+name,group.children[0].children.filter(node=>node.name.startsWith(name)));
      }
      if(kindOf(key)==='button') {
        const caps=group.children[0].children.filter(node=>node.name.startsWith('Actuator'));
        buttonCaps.set(key,caps);
      }
      if(kindOf(key)==='servo') {
        const horn=group.getObjectByName('ServoHorn')!;
        horn.rotation.y=0;
        servos.set(key,{horn,angle:90,target:90,speed:1});
      }
      if(kindOf(key)==='lcd') surfaces.set(key,lcdSurface(group));
      if(kindOf(key)==='resistor') resistorPaint.set(key,resistorStripes(group.children[0]));
      group.traverse(node=>{
        if(!(node instanceof T.Mesh)) return;
        node.castShadow=node.name!=='LCD pixels';
        if(/^(Cast acrylic|Polished acrylic edge)/.test(node.material.name)){
          const edge=node.material.name.startsWith('Polished');
          node.castShadow=false;
          node.material.transparent=true;
          node.material.opacity=edge?.52:.085;
          node.material.depthWrite=false;
          node.material.side=T.DoubleSide;
          node.renderOrder=edge?3:2;
        }
        if(node.material.name==='Sapphire polycarbonate') {
          node.material.side=T.FrontSide;
          node.material.transmission=.7;
          node.material.roughness=.12;
          node.material.transparent=true;
          node.material.opacity=.82;
        }
        if(isCarrier(part)||part==='driver'||part==='wheel'||part==='ttMotor') node.receiveShadow=true;
        const driverLens=part==='driver'&&node.material.name==='Driver LED';
        const meterLens=part==='buck' && /^Meter (IN|OUT) lens$/.test(node.material.name);
        if(driverLens || meterLens || (isCarrier(part) && node.material.name.endsWith(' lamp'))) {
          if(copy) node.material=node.material.clone();
          if(driverLens){
            node.material.emissive.setHex(0xff0701);
            node.material.emissiveIntensity=0;
          }
          const halo=new T.Sprite(new T.SpriteMaterial({map:falloff,transparent:true,depthWrite:false,
            color:['D0 lamp','IO2 lamp'].includes(node.material.name)?0x328cff:node.material.name==='Power lamp' && part==='nano'?0x57ff48:part==='nano'?0xffa528:0xff1810,blending:T.AdditiveBlending,opacity:.83}));
          halo.scale.setScalar(meterLens?7.8:5.6);
          scene.add(halo);
          if(!indicatorLights.has(key)) indicatorLights.set(key,[]);
          indicatorLights.get(key)!.push({mesh:node,halo});
        }
        if(kindOf(key)==='relay' && copy && node.material.name.startsWith('Relay ')) {
          node.material=node.material.clone();
        }
        if(kindOf(key)==='buck'||kindOf(key)==='relay'||isHolder(kindOf(key))) node.receiveShadow=true;
        if(kindOf(key)==='uno') {
          node.receiveShadow=true;
          if(/solder mask|PCB routes|Trace relief/i.test(node.material.name)) {
            node.material.roughness=.7;
            node.material.metalness=.18;
            node.material.color.multiplyScalar(.86);
          }
        }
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
  const boardIndex=new Map<string,Map<string,typeof activeSockets[number]>>();
  let otherSockets:typeof activeSockets=[];
  const strips=new Map<string,typeof activeSockets>();
  function candidates(radius:number) {
    if(indexedSockets!==activeSockets) {
      indexedSockets=activeSockets;
      boardIndex.clear();strips.clear();otherSockets=[];
      for(const socket of activeSockets) {
        if(current.parts[socket.part]?.hidden)continue;
        if(!isBoard(socket.part)){otherSockets.push(socket);continue;}
        const strip=net(socket.id);
        if(!strips.has(strip))strips.set(strip,[]);
        strips.get(strip)!.push(socket);
        let grid=boardIndex.get(socket.part);
        if(!grid) {grid=new Map();boardIndex.set(socket.part,grid);}
        grid.set(Math.round(socket.x/1.27)+','+Math.round(socket.z/1.27),socket);
      }
    }
    const result=otherSockets.slice();

    // Account for foreshortening at oblique camera angles.
    const reach=Math.min(30,radius/Math.max(.1,camera.zoom)/Math.max(.08,Math.abs(ray.ray.direction.y)));
    for(const [key,grid] of boardIndex) {
      const base=current.parts[key];
      if(!base || base.hidden) continue;
      const hit=ray.ray.intersectPlane(new T.Plane(new T.Vector3(0,1,0),-8-lift(key,base)),new T.Vector3());
      if(!hit)continue;
      if(road&&base.deck===road)robotRoot.worldToLocal(hit);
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
  function socketDistance(cursor:T.Vector2,s:typeof activeSockets[number]) {
    const point=position(s.id);
    const d=cursor.distanceTo(screen(point.clone()));
    if(s.entry==='header') {
      if(kindOf(s.part)==='dfPlayer')return d; // Use the solder pad, not the space below the module.
      const esp=isCarrier(kindOf(s.part));
      if(esp && !!current.parts[s.part].flipped===isIcsp(s)) return d;
      // Let the user pick any visible point on a male post.
      const segment=new T.Line3();
      const a=screen(point.clone()),b=screen(point.setY(esp?point.y-6.46:4.36));
      segment.set(new T.Vector3(a.x,a.y,0),new T.Vector3(b.x,b.y,0));
      const target=new T.Vector3(cursor.x,cursor.y,0);
      return segment.closestPointToPoint(target,true,new T.Vector3()).distanceTo(target);
    }
    if(s.entry!=='clamp') return d;
    // The top screw is also a handle for the same recessed side terminal.
    const {direction}=jumperSeat(current.parts[s.part],s);
    point.x-=direction.x*3.78;
    point.z-=direction.z*3.78;
    point.y=11.94;
    return Math.min(d,cursor.distanceTo(screen(point)));
  }
  function nearest(e:PointerEvent) {
    const p=pointer(e);
    const onCap=[...buttonCaps].some(([key,caps])=>groups[key.split(':')[0]].visible && !current.parts[key.split(':')[0]]?.flipped && ray.intersectObjects(caps,false).length>0);
    canvas.style.cursor=onCap?'pointer':'';
    if(onCap) return '';
    let distance=Math.min(16,Math.max(7,camera.zoom*1.35)),id='';
    for(const socket of candidates(distance)) {
      if(!available(current,socket)) continue;
      const d=socketDistance(p,socket);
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
      if(part.hidden || (part.holes && !isIcsp(socket))) continue;
      const d=socketDistance(cursor,socket);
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
    for(const s of strips.get(strip)??[]) {
      if(!free(s)) continue;
      const d=cursor.distanceTo(screen(position(s.id)));
      if(d<distance) {distance=d;result=s.id;}
    }
    return result;
  }
  function pickPart(e:PointerEvent){
    pointer(e);
    const hits=ray.intersectObjects(Object.values(groups).filter(g=>g.visible),true)
      .filter(h=>h.object.visible&&h.object.parent?.visible);
    const hit=hits.find(h=>!(h.object instanceof T.Mesh)||!/^(Cast acrylic|Polished acrylic edge)/.test(h.object.material.name))??hits[0];
    return hit&&Object.keys(groups).find(k=>groups[k].getObjectById(hit.object.id));
  }
  function uprightReaderAt(e:PointerEvent){
    pointer(e);
    const readers=Object.keys(current.parts).filter(id=>kindOf(id)==='sdModule'&&current.parts[id].holes&&groups[id]?.visible);
    const hit=ray.intersectObjects(readers.map(id=>groups[id]),true)[0];
    if(hit)return readers.find(id=>groups[id].getObjectById(hit.object.id));
  }
  function ground(e:PointerEvent,y=0) {
    pointer(e);
    return ray.ray.intersectPlane(new T.Plane(new T.Vector3(0,1,0),-y),new T.Vector3())!;
  }
  function pick(e:PointerEvent) {
    pointer(e);
    const hits=ray.intersectObjects(Object.values(groups).filter(g=>g.visible),true)
      .filter(hit=>hit.object.visible && hit.object.parent?.visible);
    // Let users grab the motor through the transparent top sheet.
    const body=hits.find(hit=>!(hit.object instanceof T.Mesh)||
      !/^(Cast acrylic|Polished acrylic edge)/.test(hit.object.material.name))??hits[0];
    const part=body && Object.keys(groups).find(key=>groups[key].getObjectById(body.object.id));
    // Prefer the plunger when a raised wire crosses it in the camera projection.
    if(part && isCarrier(kindOf(part)) && !current.parts[part].flipped) {
      for(const name of ['Reset','Boot']) if(body?.object.name.startsWith(name)) return {button:part+':'+name};
    }
    if(part && kindOf(part)==='buck' && body && onMeterButton(groups[part],body.point)) return {meter:part};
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
        const closest=Math.round(knot)-(lines[index].geometry.userData.bendOffset??2);
        const p=bends[closest];
        const replace=!!p && Math.hypot(p.x-origin.x,p.z-origin.z)<Math.max(3,10/camera.zoom);
        const slot=replace?closest:T.MathUtils.clamp(Math.floor(knot)-1,0,bends.length);
        return {index,height,slot,replace};
      }
    }
    if(part && kindOf(part)==='trimmer' && body?.object.name.startsWith('Rotor')) return {dial:part};
    if(part && current.parts[part].holes && body!.point.y>8.5) {
      if(nearby && byId.get(nearby)?.part===part && isIcsp(byId.get(nearby)!)) return nearby;
      return part;
    }
    return nearby || part;
  }
  return {controls,fit,showMat,update,positionLabels,nearest,snapSocket,pick,pickPart,uprightReaderAt,ground,position,
    adjustDial(next:Layout,key:string) {
      // A wiper change cannot alter jumper paths or socket positions.
      current=next;
      turnDial(key,next.parts[key].wiper??50);
      geometryChanged();
    },
    resetMotion(){resetRobot();draw();},
    panMode(on:boolean){controls.mouseButtons.LEFT=on?T.MOUSE.PAN:T.MOUSE.ROTATE;},
    zoomPercent(){return Math.round(camera.zoom*100/fitZoom);},
    snapshot(){
      if(disposed||!canvas.width||!canvas.height)return '';
      const preview=document.createElement('canvas');
      preview.width=450;preview.height=360;
      const ctx=preview.getContext('2d');
      if(!ctx||renderer.getContext().isContextLost())return '';
      const scale=Math.min(450/canvas.width,360/canvas.height);
      const w=canvas.width*scale,h=canvas.height*scale;
      renderer.render(scene,camera);
      ctx.drawImage(canvas,(450-w)/2,(360-h)/2,w,h);
      return preview.toDataURL();
    },
    motionState(){return {armContacts,collision,atEdge,pose,velocity,bodyMass,road,torque:arm?.root.visible?arm.torque():[]};},
    obstacleDistance(key:string){
      const sensor=groups[key];
      if(!sensor?.visible)return null;
      scene.updateMatrixWorld(true);
      const origin=sensor.localToWorld(new T.Vector3(0,14,14));
      const ray=new T.Raycaster();
      ray.near=.1;ray.far=4000;
      const objects=Object.entries(groups).filter(([id,g])=>id!==key&&g.visible&&current.parts[id]&&!current.parts[id].hidden).map(([,g])=>g);
      if(arm?.root.visible)objects.push(arm.root);
      let distance=Infinity;
      for(const x of [-.12,0,.12]){
        ray.set(origin,new T.Vector3(x,0,1).transformDirection(sensor.matrixWorld));
        const hit=ray.intersectObjects(objects,true).find(h=>h.object.visible&&h.object.parent?.visible);
        if(hit)distance=Math.min(distance,hit.distance);
      }
      return distance>=20&&distance<=4000?Math.round(distance/10):null;
    },
    mark(value:number|string|string[]) {
      if(value===selection)return;
      selection=value;
      draw();
    },
    zoom(factor:number) {
      camera.zoom=T.MathUtils.clamp(camera.zoom*factor,controls.minZoom,controls.maxZoom);
      camera.updateProjectionMatrix();
      controls.update();
      cameraMoved();
    },
    pressButtons(pressed:ReadonlySet<string>) {
      for(const [key,caps] of buttonCaps) for(const cap of caps){
        const y=pressed.has(key)?(key.includes(':')?-.00043:-.00068):0;
        if(cap.position.y===y)continue;
        cap.position.y=y;
        geometryChanged();
      }
    },
    espLamps(readings:EspReading[],powered:boolean,avrKey?:string,tx=false,rx=false,drives?:import('../../boards/boardSignals.ts').BoardDrive[]) {
      for(const r of readings){
        const board=drives?.find(b=>b.key===r.key);
        const transmit=board?board.tx:r.key===avrKey&&tx;
        const receive=board?board.rx:r.key===avrKey&&rx;
        const state=powered?1+Number(!!r.power)*2+Number(!!(r.enabled&&transmit))*4+
          Number(!!(r.enabled&&receive))*8+Number(!!r.aux)*16+Number(!!r.io2)*32:0;
        const lights=indicatorLights.get(r.key);
        if(!lights||!changed('board:'+r.key,state))continue;
        for(const {mesh} of lights){
          const m=mesh.material;
          if(m.name==='Power lamp') {m.emissive.setHex(r.kind==='nano'?0x53ff36:0xff1604);m.emissiveIntensity=powered&&r.power?2.5:0;}
          if(m.name==='TX lamp'||m.name==='RX lamp') {
            m.emissive.setHex(0xff9615);
            const flash=m.name==='TX lamp'?transmit:receive;
            m.emissiveIntensity=powered && r.enabled && flash?3:0;
          }
          if(m.name==='D0 lamp') {m.emissive.setHex(0x1672ff);m.emissiveIntensity=powered&&r.aux?3:0;}
          if(m.name==='D13 lamp') {m.emissive.setHex(0xff9412);m.emissiveIntensity=powered&&r.aux?3:0;}
          if(m.name==='IO2 lamp') {m.emissive.setHex(0x1672ff);m.emissiveIntensity=powered&&r.io2?3:0;}
        }
        draw();
      }
    },
    powerDevices(readings:PowerReading[],powered:boolean) {
      const tethered=road&&current.wires.some(w=>[w.a,w.b].filter(id=>current.parts[byId.get(id)!.part]?.deck===road).length===1);
      drive=powered&&road&&!tethered?driveSpeed(current,road,key=>readings.find(r=>r.key===key)?.rpm??0):{linear:0,yaw:0};
      if(road&&(drive.linear||drive.yaw||velocity.linear||velocity.yaw))draw();
      if(road&&!powered&&changed('vehicle',0)){
        resetRobot();
        draw();
        for(const {fork,roller} of casters.values()){fork.rotation.y=0;roller.rotation.z=0;}
      }
      if(road&&powered)changed('vehicle',1);
      for(const r of readings) {
        const group=groups[r.key];
        if(!group) continue;
        if(r.kind==='ttMotor'){
          const shaft=axles.get(r.key);
          if(shaft){
            const rpm=powered?r.rpm??0:0;
            if(rpm&&!shaft.rpm)draw();
            shaft.rpm=rpm;
          }
        }
        if(r.kind==='driver'){
          const light=powered?Math.min(1,Math.sqrt((r.indicatorMa??0)/3.15)):0;
          if(!changed('driver:'+r.key,Math.round(light*1000)))continue;
          draw();
          for(const {mesh,halo} of indicatorLights.get(r.key)??[]){
            mesh.material.emissiveIntensity=light*5;
            halo.material.opacity=light*.94;
            halo.scale.setScalar(4+light*3);
          }
        }
        if(r.kind==='buck') {
          const value=powered?r.meter:undefined;
          if(!changed('buck:'+r.key,(current.parts[r.key]?.showInput?'in':'out')+(value===undefined?'off':value.toFixed(value<9.995?2:1))))continue;
          draw();
          showMeter(group,value);
          const mode=current.parts[r.key]?.showInput?'IN':'OUT';
          for(const {mesh} of indicatorLights.get(r.key)??[]) {
            const m=mesh.material;
            m.emissive.setHex(0xff3623);
            m.emissiveIntensity=value!==undefined && m.name==='Meter '+mode+' lens'?5:0;
          }
        }
        if(r.kind==='relay'&&changed('relay:'+r.key,powered?Number(!!r.enabled)*2+Number(!!r.power):0)){
          draw();
          group.traverse(obj=>{
            if(!(obj instanceof T.Mesh)) return;
            const m=obj.material;
            if(m.name==='Relay signal lens') m.emissive.setHex(powered&&r.enabled?0xff1905:0);
            if(m.name==='Relay power lens') m.emissive.setHex(powered&&r.power?0x13fc28:0);
          });
        }
      }
    },
    paintRgb(currents:ReadonlyMap<string,number[]>) {
      for(const [key,material] of rgbMaterials) {
        const levels=currents.get(key);
        if(!changed('rgb:'+key,levels?.map(ma=>Math.round(ma*1000)).join(',')??'off'))continue;
        draw();
        const {light,tint,core,power}=rgbLight(levels??[]);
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
    },
    resetBoxes(){arm?.reset();geometryChanged();},
    servoAngle(key:string) {
      return Math.round(servos.get(key)?.angle??90);
    },
    driveServos(targets:Map<string,number>,speeds?:Map<string,number>) {
      for(const [key,motor] of servos) {
        // Hold the last shaft position if power or the signal disappears.
        const target=targets.get(key)??motor.angle;
        const speed=speeds?.get(key)??1;
        if(target===motor.target&&speed===motor.speed) continue;
        motor.speed=speed;
        motor.target=target;
        draw();
      }
    },
    display(bus:LcdBus,frames:LcdFrames,enabled:boolean) {
      for(const [key,paint] of surfaces) {
        if(paint(enabled && !!bus[key],frames[key])) draw();
      }
    },
    illuminate(board:boolean,external:Map<string,number>,failed:Set<string>,litBoards?:Set<string>) {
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
        const level=lamp.board?Number(litBoards?litBoards.has(lamp.key):board):failed.has(lamp.key)?0:external.get(lamp.key)??0;
        const value=lamp.power*level;
        const tintChanged=!lamp.board&&changed('lens:'+lamp.key,String(current.parts[lamp.key]?.ledColor)+failed.has(lamp.key));
        if(tintChanged||lamp.material.emissiveIntensity!==value)draw();
        lamp.material.emissiveIntensity=value;
      }
    },
    dispose() {
      disposed=true;
      abort.abort();
      clearTimeout(settling);
      cancelAnimationFrame(restoreFrame);
      cancelAnimationFrame(queued);
      observer.disconnect();
      controls.dispose();
      arm?.dispose();
      release(scene);
      release(plug);
      environment.dispose();
      light.shadow.dispose();
      outline.dispose();
      previewFrame.dispose();
      renderer.dispose();
    },
  };
}
