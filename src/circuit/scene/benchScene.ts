import {jumperTether} from './tether.ts';
import {matrixLights} from './matrixLights.ts';
import {controllerModel,tftSurface} from './controllerModels.ts';
import {boostDial,isControllerModule} from '../controllerModules.ts';
import {pin as terminalId} from '../bench.ts';
import {isStrip,stripPin,stripBase} from '../pinStrip.ts';
import {stripModel,sizeStrip} from './pinStripModel.ts';
import {exposedWhenMounted} from '../bench.ts';
import {irRemoteModel} from './irRemoteModel.ts';
import {keypadModel} from './keypadModel.ts';
import {routerModel,showRouter} from './routerModel.ts';
import {routerDefaults,type RouterButton} from '../../preview/radio/router.ts';
import {carrierLamp,relayLamp,ledBloom,shadeRelayLens,indicatorColor,lampName,reverseLamp,statusLevels,type ModuleReading} from './indicatorLights.ts';
import {isSensor,isProbeKit,probeParts,tcrtSpec} from '../../electronics/sensors.ts';
import {prepareServo,poseCable,cableHit,nearCable} from './deviceCable.ts';
import {hasCable,maxCableBends} from '../bench.ts';
import {probeHead,leadPair,cableHandle,poseProbe,probeObstacles} from './probeCable.ts';
import {poseSensor,sensorModel} from './sensorModels.ts';
import {scalePlateModel} from './scaleModels.ts';
import {isScalePlate} from '../scaleKit.ts';
import {isTransistor} from '../../electronics/transistors.ts';
import {signalDiodeModel,transistorModel} from './semiconductors.ts';
import {isLogic,logicChips} from '../../electronics/logicIC.ts';
import {markedLogicPackage,formLogicLeads} from './logicPackage.ts';
import {perfKind} from '../perfboard.ts';
import {motionBudget,advanceMechanics,frameMeter,renderRatio,type RenderQuality} from './motionQuality.ts';
import {onlyVehicle,syncShadow} from './vehicleShadow.ts';
import {dialRotation,screwHit} from './vrefScrew.ts';
import {wireClearance} from './wireClearance.ts';
import {createPerf,syncSolder} from './perfModel.ts';
import {basilModel} from './basil.ts';
import {hoseModel,pumpModel,tankModel} from './irrigationModels.ts';
import {spillLayer,openPumpJet} from './spills.ts';
import {pumpState} from '../irrigation.ts';
import {waterBottle,waterStream,bottleShadow} from './waterBottle.ts';
import {waterLeft,waterSpot} from '../water.ts';
import {rainModel} from './rain.ts';
import {lineTrack} from '../../robotics/lineTrack.ts';
import {lightOffset,roomLight} from './roomLight.ts';
import {soilMoisture,sensorValues} from '../../electronics/sensors.ts';
import {belt,beltSpeed,convey,type BeltDrive,type BeltLoad} from '../../robotics/conveyor.ts';
import type {ConveyorDrops} from '../../robotics/conveyorDrops.ts';
import {conveyorModel} from './conveyorModel.ts';
import {parcelModel} from './parcel.ts';
import { cameraPreview } from './cameraPreview';
import {advanceDriveTime,fleetGeometry,casterStep,advanceVehicle,vehicleMass,initialPose,restartMotion,moveFleet,type Speed,type Pose} from '../../robotics/robotMotion.ts';
import {isCarrier} from '../../boards/esp/espPins.ts';
import {boardIndicatorOn} from '../../boards/boardSignals.ts';
import {driveSpeed} from '../../robotics/car.ts';
import {connectCamera,poseCameraPart,poseFlex} from './onboardCamera';
import {accessory,carParts,contactBoxes,topOf,lift,isChassis,deckTop,espHeight,pirLift,dfHeight,worldPoint,isIcsp} from '../bench.ts';
import type {EspReading} from '../../boards/esp/espCircuit.ts';
import {bandHex,defaultOhms,ledProfile,resistanceBands,resistorPackage,type ResistorWatts} from '../../electronics/componentValues.ts';
import { rgbLight } from './rgbLight.ts';
import { flatRouter,wireEnd,jumperPath,jumperCurve } from '../flatWires.ts';
import {sweepArm,type Obstacle} from '../../robotics/armCollision.ts';
import {makeArm} from '../../robotics/armRig.ts';
import {mountedServos,armOrigin} from '../../robotics/armMount.ts';
import { stepServo } from '../../electronics/servo.ts';
import {oledModule,oledSurface} from './oled.ts';
import {isOled,logicHeight} from '../bench.ts';
import { lcdSurface } from './lcdSurface.ts';
import type { LcdFrames,LcdBus } from '../../electronics/lcd.ts';
import { createSelectionOutline } from './selectionOutline';
import * as T from 'three';
import {cuttingMat} from './cuttingMat.ts';
import {soilAnchor,sdMount,placementExtent,dhtMount,uprightHeader} from '../bench.ts';
import {matSizes} from '../mat.ts';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {applyPrint} from './partMarkings';
import type {PowerReading} from '../../electronics/powerParts';
import { isHolder,installedCells,isBoard,boardSpecs,boardHoles,type BoardKind,net,available,byId,isScrewTerminal,boundsOf,jumperSeat,socketPoint,lcdFlipHeight,getSockets,kindOf,type Layout, type Wire } from '../bench';
import {hasLeads} from '../freeLeads.ts';
import {fitFreeLeads} from './freeLeadMesh.ts';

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
  new URL('../../../PinFlow-3D/esp32-cam.glb',import.meta.url),
  new URL('../../../PinFlow-3D/esp32-cam-mb.glb',import.meta.url),
  new URL('../../../PinFlow-3D/ov2640.glb',import.meta.url),
  new URL('../../../PinFlow-3D/arduino-mega-2560-r3.glb',import.meta.url),
  new URL('../../../PinFlow-3D/esp32-wroom-32u.glb',import.meta.url),
  new URL('../../../PinFlow-3D/a4988.glb',import.meta.url),
  new URL('../../../PinFlow-3D/arduino-uno-r4-wifi.glb',import.meta.url),
  new URL('../../../PinFlow-3D/74hc-pdip14.glb',import.meta.url),
  new URL('../../../PinFlow-3D/cd4000-pdip16.glb',import.meta.url),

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

// Keep both solder points at ±6.35 mm, even for the longest 1 W body.
function resistorLead({length,lead}:ReturnType<typeof resistorPackage>) {
  const bend=Math.min(.95,(6.35-length/2)*.9);
  const start=new T.Vector3(length/2-.22,0,0),corner=new T.Vector3(6.35,0,0);
  const a=new T.Vector3(6.35-bend,0,0),b=new T.Vector3(6.35,-bend,0);
  const path=new T.CurvePath<T.Vector3>();
  path.add(new T.LineCurve3(start,a));
  path.add(new T.QuadraticBezierCurve3(a,corner,b));
  path.add(new T.LineCurve3(b,new T.Vector3(6.35,-6.3,0)));
  return new T.TubeGeometry(path,56,lead/2,12,false);
}

function resistorStripes(model:T.Object3D,leads:Map<ResistorWatts,T.TubeGeometry>) {
  model.getObjectByName('Resistor color bands')?.removeFromParent();
  const bodies:T.Object3D[]=[],terminals:T.Mesh[]=[],collars:T.Mesh[]=[];
  model.traverse(node=>{
    if(!(node instanceof T.Mesh))return;
    const name=node.material.name;
    if(/^(?:Band 1|Multiplier|Tolerance)/.test(name)) node.visible=false;
    if(name==='Ivory enamel')bodies.push(node);
    if(name==='Polished tin')terminals.push(node);
    if(name==='Nickel plating')collars.push(node);
  });
  const stripes=new T.Group();
  stripes.name='Resistor color bands';
  bodies.push(stripes);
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
  let previous=-1,lastRating:ResistorWatts|undefined;
  return (ohms:number,watts?:ResistorWatts)=>{
    const pkg=resistorPackage(watts);
    if(lastRating!==pkg.watts){
      lastRating=pkg.watts;
      // The source GLB has a 6.38 × 2.30 mm enamel body and metre-based transforms.
      const radial=.001*pkg.diameter/2.30;
      for(const body of bodies)body.scale.set(.001*pkg.length/6.38,radial,radial);
      let lead=leads.get(pkg.watts);
      if(!lead){
        lead=resistorLead(pkg);
        leads.set(pkg.watts,lead);
      }
      for(const terminal of terminals){
        terminal.geometry=lead;
        // Clones can represent the same half-turn with X and Z both at π.
        terminal.rotation.set(0,terminal.name.startsWith('Terminal_A')?Math.PI:0,0);
      }
      for(const collar of collars){
        const side=collar.name.startsWith('Terminal_A')?-1:1;
        collar.position.x=side*(pkg.length/2-3.19)*.001;
        collar.scale.set(.001,.001*pkg.lead/.55,.001*pkg.lead/.55);
      }
    }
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

// Keep the connector elbows smooth even on long jumpers.
// Uniform arc-length tessellation used to skip short turns on long jumpers.
function wireTube(points:T.Vector3[],radius=.735,preview=false){
  const path=jumperCurve(points);
  const steps=Math.max(48,Math.min(8192,Math.ceil(path.getLength()/(preview?1.2:.58))));
  return new T.TubeGeometry(path,steps,radius,preview?8:12,false);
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
        float red=step(.95,emissive.r/max(intensity,.001))*(1.-smoothstep(.02,.1,coreTint.g));
        float shine=0.04*focus+0.54*chip*chip+coreTint.b*focus*2.75
                    +red*(1.2*chip*chip*chip+.28*focus*focus*focus);
        light+=red*(.48*body+.65*rim);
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
function ledFalloff(redIndicator=false) {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=128;
  const ctx=canvas.getContext('2d')!;
  const fade=ctx.createRadialGradient(64,64,0,64,64,64);
  if(redIndicator){
    // A small SMD emitter has a bright die surrounded by a saturated lens.
    // Keep the optical bloom in the same pass as the other indicators.
    fade.addColorStop(0,'rgba(255,236,202,1)');
    fade.addColorStop(.08,'rgba(255,160,119,.95)');
    fade.addColorStop(.2,'rgba(255,48,24,.74)');
    fade.addColorStop(.44,'rgba(255,17,10,.36)');
    fade.addColorStop(.7,'rgba(255,6,2,.11)');
    fade.addColorStop(1,'rgba(255,0,0,0)');
  }else for(const [r,a] of [[0,1],[.3,.68],[.5,.32],[.7,.1],[1,0]]) {
    fade.addColorStop(r,'rgba(255,255,255,'+a+')');
  }
  ctx.fillStyle=fade;
  ctx.fillRect(0,0,128,128);
  const map=new T.CanvasTexture(canvas);
  if(redIndicator)map.colorSpace=T.SRGBColorSpace;
  return map;
}

function ledGlow(scene:T.Scene,map:T.CanvasTexture) {
  const plane=(size:number)=>new T.Mesh(new T.PlaneGeometry(size,size),
    new T.MeshBasicMaterial({map,transparent:true,opacity:0,toneMapped:false,depthWrite:false}));
  const halo=plane(14),spill=plane(18);
  halo.material.blending=spill.material.blending=T.AdditiveBlending;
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
  const budget=motionBudget(fullRatio,!!software);
  const meter=frameMeter();
  let submissionMs=0,calls=0,triangles=0;
  let quality:RenderQuality='auto';
  const ratioFor=(adaptive:number)=>renderRatio(quality,fullRatio,adaptive);
  let settling=0,restoreFrame=0;
  function cameraMoved(){
    if(!loaded||disposed)return;
    const ratio=ratioFor(software?Math.min(fullRatio,.6):Math.min(fullRatio,1.25));
    if(renderer.getPixelRatio()!==ratio)renderer.setPixelRatio(ratio);
    clearTimeout(settling);
    cancelAnimationFrame(restoreFrame);
    settling=window.setTimeout(()=>{
      // Re-render at the exact projection even on a 1x display.
      restoreFrame=requestAnimationFrame(()=>{
        restoreFrame=requestAnimationFrame(()=>{
          if(disposed)return;
          if(!motionQuality&&renderer.getPixelRatio()!==ratioFor(fullRatio))renderer.setPixelRatio(ratioFor(fullRatio));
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
  scene.add(light,light.target);
  const lighting=roomLight(scene,light);
  let lastLighting:import('../room.ts').Lighting|undefined;
  let bloom=ledBloom();
  let sunOffset=lightOffset();
  const room=new RoomEnvironment();
  const generator=new T.PMREMGenerator(renderer);
  const environment=generator.fromScene(room,.04);
  scene.environment=environment.texture;
  scene.environmentIntensity=.46;
  generator.dispose();
  room.dispose();
  const coverMat=cuttingMat(scene);
  const viewDirection=new T.Vector3();
  // Make space for the environment panel without changing the orbit target,
  // zoom, or the independently rendered ESP camera. All picks use this projection.
  let roomPanel=false,offset=0;
  function frameGround(){
    const target=controls.target;
    const desired=roomPanel?Math.min(175,Math.max(0,(width-520)*.5)):0;
    // A pointer press can close the panel and begin a drag in the same event.
    const space=controls.enabled?desired:offset;
    if(space!==offset||(offset&&(camera.view?.fullWidth!==width||camera.view?.fullHeight!==height))){
      offset=space;
      if(space)camera.setViewOffset(width,height,space,0,width,height);
      else camera.clearViewOffset();
    }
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
    const settings=current.physics?.room?.lighting;
    if(lastLighting!==settings){
      const next=lightOffset(settings);
      if(!next.equals(sunOffset))renderer.shadowMap.needsUpdate=true;
      sunOffset=next;lastLighting=settings;
      bloom=ledBloom(settings);
      light.shadow.radius=settings?.window?1.85:settings?(software?1.6:2.65):1;
    }
    coverMat(current.matSize??'full',target,span*.6+200,current.physics?.lineTrack,lighting(settings),settings,sunOffset,current.physics?.trackDesign);
  }
  const modules=['capacitor','diode','ldr','battery','batteryPair','batteryTriple','batteryQuad','buck','relay','espDev','nodeMcu','nano','ttMotor','wheel','driver',...carParts,'dfPlayer','speaker','sdModule','microSd','espCam','camMb','ovLens','mega','wroomU','stepStick','unoWifi'] as const;
  const dipTemplates:Record<number,T.Group>={};
  const groups:Record<string,T.Group>= {oled:oledModule("oled"),oledSpi:oledModule("oledSpi"),parcel:parcelModel(),...Object.fromEntries(modules.map(k=>[k,new T.Group()])),trimmer:new T.Group(),activeBuzzer:new T.Group(),passiveBuzzer:new T.Group(),button:new T.Group(),sonar:new T.Group(),rgb:new T.Group(),servo:new T.Group(),lcd:new T.Group(),halfboard:new T.Group(),fullboard:new T.Group(),breadboard:new T.Group(),uno:new T.Group(),led:new T.Group(),resistor:new T.Group()};
  const tanks=new Map<string,ReturnType<typeof tankModel>>();
  const hoses=new Map<string,ReturnType<typeof hoseModel>>();
  const flowing=new Set<string>();
  const spills=spillLayer(scene);
  const openJets=new Map<string,ReturnType<typeof openPumpJet>>();
  const bottles=new Map<string,ReturnType<typeof waterBottle> & {shadow:ReturnType<typeof bottleShadow>}>();
  let stream:ReturnType<typeof waterStream>|undefined;
  const conveyors=new Map<string,ReturnType<typeof conveyorModel>>();
  const beltDrives=new Map<string,BeltDrive>();
  const beltLoads:(BeltLoad&{id:string})[]=[];
  let drops:ConveyorDrops|undefined,loadingDrops=false;
  function beltParent(l:Layout,id:string){
    let parent=l.parts[id]?.support;
    const visited=new Set<string>();
    while(parent&&kindOf(parent)==='parcel'&&!visited.has(parent)){
      visited.add(parent);parent=l.parts[parent]?.support;
    }
    return parent&&beltDrives.has(parent)?parent:undefined;
  }
  function configureDrops(next:Layout){
    if(!drops){
      if(loadingDrops||![...beltDrives.values()].some(d=>d.motorStop===false||d.idlerStop===false))return;
      // Keep the physics engine out of the startup path for ordinary circuits.
      loadingDrops=true;
      void import('../../robotics/conveyorDrops.ts').then(m=>m.createDrops()).then(physics=>{
        if(disposed){physics.dispose();return}
        drops=physics;
        configureDrops(current);
        draw();
      }).catch(error=>console.error('Could not start conveyor physics',error)).finally(()=>{loadingDrops=false});
      return;
    }
    if(!beltDrives.size){drops.dispose();drops=undefined;return}
    const obstacles=Object.entries(next.parts).flatMap(([id,p])=>{
      if(p.hidden||beltDrives.has(id)||beltParent(next,id))return [];
      if(next.arm&&(armKeys.includes(id)||kindOf(id)==='parcel'))return [];
      const top=topOf(id,p);
      return contactBoxes(id,p).map(b=>({...b,top,x:b.x-(next.arm?pedestal.x:0),z:b.z-(next.arm?pedestal.z:0)}));
    });
    drops.configure(beltDrives.values(),obstacles);
  }
  function showLoad(q:BeltLoad&{id:string}){
    const group=groups[q.id],r=q.rotation;
    group.position.set(q.x,q.y,q.z);
    if(r)group.quaternion.set(r.x,r.y,r.z,r.w);
    else group.rotation.set(0,q.yaw,0);
  }
  function resetBelts(){
    drops?.reset();
    for(const conveyor of conveyors.values())conveyor.reset();
    for(const q of beltLoads){
      const p=current.parts[q.id];
      if(!p)continue;
      q.x=p.x;q.z=p.z;q.y=lift(q.id,p);
      showLoad(q);
    }
    geometryChanged();
  }
  function syncBelts(next:Layout){
    if(!conveyors.size)return;
    const active=new Set<string>();
    for(const [key,model] of conveyors){
      if(!model.group.visible)continue;
      const p=next.parts[key];
      active.add(key);
      model.setStops(p.idlerStop,p.motorStop);
      // The gripper physics uses coordinates relative to the arm pedestal.
      beltDrives.set(key,{x:p.x-(next.arm?pedestal.x:0),z:p.z-(next.arm?pedestal.z:0),
        top:belt.height,idlerStop:p.idlerStop,motorStop:p.motorStop,turn:p.turn??0,speed:beltDrives.get(key)?.speed??0});
    }
    for(const key of beltDrives.keys())if(!active.has(key))beltDrives.delete(key);
    configureDrops(next);
    const previous=new Map(beltLoads.map(q=>[q.id,q]));
    beltLoads.length=0;
    if(!active.size||next.arm)return;
    for(const [id,p] of Object.entries(next.parts)){
      if(p.hidden||kindOf(id)!=='parcel'||!beltParent(next,id))continue;
      const last=previous.get(id),old=rendered?.parts[id];
      const same=old&&old.support===p.support&&p.x===old.x&&p.z===old.z&&p.turn===old.turn;
      const load=same&&last?last:{id,x:p.x,z:p.z,y:lift(id,p),yaw:-(p.turn??0)*Math.PI/2,massGrams:p.massGrams};
      load.massGrams=p.massGrams??next.physics?.payload;
      beltLoads.push(load);
      showLoad(load);
    }
  }
  function animateBelts(ms:number){
    if(ms<=0||!beltDrives.size)return;
    let moving=false,moved=false;
    for(const [key,drive] of beltDrives){
      if(!drive.speed)continue;
      moving=true;
      conveyors.get(key)!.advance(drive.speed*ms/1000);
      if(!current.arm&&convey(beltLoads,drive,ms/1000,-1,drops))moved=true;
    }
    // Boxes in flight continue to fall even if the motor loses power.
    if(!current.arm&&drops?.step(beltLoads,ms/1000))moved=true;
    if(moved){
      for(const p of beltLoads)showLoad(p);
      renderer.shadowMap.needsUpdate=true;
    }
    if(moving||moved)draw();
  }
  const plants=new Map<string,ReturnType<typeof basilModel>>();
  const rainHeads=new Map<string,ReturnType<typeof rainModel>>();
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  let breezeTimer=0;
  const axles=new Map<string,{pivot:T.Object3D;rpm:number}>();
  const casters=new Map<string,{fork:T.Object3D;roller:T.Object3D}>();
  const discs=new Map<string,T.Object3D>();
  type Vehicle={
    key:string;root:T.Group;pose:Pose;start:Pose;impact?:Speed;bodyMass:ReturnType<typeof vehicleMass>;
    drive:Speed;velocity:Speed;collision:boolean;atEdge:boolean;tethered:boolean;
  };
  const fleet=new Map<string,Vehicle>();
  const solo=()=>fleet.size===1?fleet.values().next().value:undefined;
  function driving(){
    for(const {drive,velocity} of fleet.values())if(drive.linear||drive.yaw||velocity.linear||velocity.yaw)return true;
    return false;
  }
  let isolatedVehicle=false;
  let obstacles:Obstacle[]=[];
  let armContacts=new Map<number,string>();
  let motionQuality=false,heavyScene=false;
  let lastShadow=-Infinity;
  function geometryChanged(){
    renderer.shadowMap.needsUpdate=true;
    draw();
  }
  const followed=new T.Vector3();
  let followKey='';
  const trackedVehicle=()=>followKey?fleet.get(followKey):solo();
  function resetFollow(){
    camera.position.sub(followed);
    controls.target.sub(followed);
    followed.set(0,0,0);
    lastShadow=-Infinity;
    renderer.shadowMap.needsUpdate=true;
  }
  function resetRobot(car:Vehicle){
    car.start=car.pose=initialPose(current,car.key);
    car.velocity={linear:0,yaw:0};
    car.drive={linear:0,yaw:0};
    car.impact=undefined;
    car.collision=car.atEdge=false;
    car.root.position.set(0,0,0);
    car.root.rotation.y=0;
    for(const [id,{fork,roller}] of casters)if(current.parts[id]?.deck===car.key){
      fork.rotation.y=0;roller.rotation.z=0;
    }
  }
  let contacts:ReturnType<typeof fleetGeometry>|undefined;
  function syncFleet(previous:Layout){
    const tracked=trackedVehicle();
    for(const [key,car] of fleet){
      if(current.parts[key]&&!current.parts[key].hidden)continue;
      // Keep reusable part groups in the scene for disposal and reattachment.
      for(const child of car.root.children.slice())scene.add(child);
      car.root.removeFromParent();
      fleet.delete(key);
    }
    for(const [key,p] of Object.entries(current.parts)){
      if(p.hidden||!isChassis(key))continue;
      const existing=fleet.get(key);
      const bodyMass=vehicleMass(current,key);
      if(!existing){
        const root=new T.Group(),pose=initialPose(current,key);
        scene.add(root);
        fleet.set(key,{key,root,pose,start:pose,bodyMass,tethered:false,collision:false,atEdge:false,
          drive:{linear:0,yaw:0},velocity:{linear:0,yaw:0}});
      }else{
        existing.bodyMass=bodyMass;
        if(restartMotion(previous,current,key,existing.pose)){
          resetRobot(existing);
          if(existing===tracked)resetFollow();
        }
      }
    }
    if(!fleet.has(followKey))followKey='';
    if(!trackedVehicle())followKey='';
    if(tracked!==trackedVehicle())resetFollow();
    for(const car of fleet.values())car.tethered=false;
    const aboard=(id:string)=>current.parts[byId.get(id)?.part??'']?.deck;
    for(const wire of current.wires){
      const a=aboard(wire.a),b=aboard(wire.b);
      if(a===b)continue;
      for(const deck of [a,b]){
        const car=deck&&fleet.get(deck);
        if(car)car.tethered=true;
      }
    }
    contacts=fleet.size?fleetGeometry(current,fleet.keys()):undefined;
    const only=solo();
    isolatedVehicle=!!only&&onlyVehicle(current,only.key);
    checkClearance();
  }
  // A stalled motor reports zero RPM. Re-test its last blocked direction
  // without applying motion or removing the stall current while obstructed.
  function checkClearance(){
    for(const car of fleet.values()){
      if(!car.collision||!car.impact)continue;
      const probe=[...fleet.values()].map(v=>({key:v.key,pose:v.pose,
        velocity:v===car?car.impact!:{linear:0,yaw:0}}));
      if(!moveFleet(current,probe,.01,contacts).get(car.key)!.collision){
        car.collision=car.atEdge=false;
        car.impact=undefined;
      }
    }
  }
  function roll(dt:number){
    if(!driving()||dt<=0)return;
    const cars=[...fleet.values()];
    const grip=(current.physics?.traction??70)/100;
    for(const car of cars)car.velocity=advanceVehicle(car.velocity,car.drive,car.bodyMass,grip,dt);
    const moves=moveFleet(current,cars,dt,contacts);
    let changedPose=false;
    for(const car of cars){
      const {root,start,pose:before,key}=car;
      const moved=moves.get(key)!;
      const {pose}=moved;
      car.pose=pose;
      if(car.velocity.linear||car.velocity.yaw){
        car.collision=moved.collision;car.atEdge=moved.edge;
        car.impact=moved.collision?car.velocity:undefined;
      }
      if(moved.collision)car.velocity={linear:0,yaw:0};
      if(pose===before)continue;
      changedPose=true;
      if(car===trackedVehicle()){
        const delta=new T.Vector3(pose.x-before.x,0,pose.z-before.z);
        const previousTarget=controls.target.clone();
        controls.target.add(delta);
        camera.position.add(delta);
        limitView();
        followed.add(controls.target).sub(previousTarget);
      }
      const angle=pose.angle-start.angle,c=Math.cos(angle),s=Math.sin(angle);
      root.rotation.y=-angle;
      root.position.set(pose.x-(start.x*c-start.z*s),0,pose.z-(start.x*s+start.z*c));
      for(const [id,{fork,roller}] of casters){
        if(current.parts[id]?.deck!==key)continue;
        const step=casterStep(before,pose,fork.rotation.y,dt);
        fork.rotation.y=step.swivel;
        roller.rotation.z+=step.roll;
      }
    }
    if(changedPose){checkClearance();geometryChanged();}
  }
  const servos=new Map<string,{horn:T.Object3D;angle:number;target:number;speed:number}>();
  let arm:ReturnType<typeof makeArm>|undefined;
  let armKeys:string[]=[];
  let pedestal=armOrigin(layout);
  let lastMotion=0;
  // An idle canvas does not request frames. Start new motion at the input
  // event so time spent stationary never becomes a jump on the first frame.
  function wakeMechanics(){
    if(!queued&&!boxesMoving)lastMotion=performance.now();
    draw();
  }
  let lastRenderedPose:Pose|undefined;
  const surfaces=new Map<string,ReturnType<typeof lcdSurface>>();
  const matrices=new Map<string,(frame:string)=>void>();
  const indicatorLights=new Map<string,{mesh:T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;halo:T.Sprite;reverse:boolean;diameter:number;opacity:number}[]>();
  const lampNormal=new T.Vector3(),lampView=new T.Vector3();
  function registerLamp(key:string,mesh:T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>,color:number,diameter=5.6){
    const m=mesh.material;
    m.emissive.setHex(color);m.emissiveIntensity=0;
    const reverse=m.name==='Backpack lamp'||m.name==='Camera status lamp';
    const relay=m.name.startsWith('Relay ');
    if(relay)shadeRelayLens(mesh);
    const red=!relay&&m.emissive.r>.85&&m.emissive.g<.07&&m.emissive.b<.07;
    const halo=new T.Sprite(new T.SpriteMaterial({map:red?redFalloff:falloff,color:red?0xffffff:color,transparent:true,
      depthWrite:false,blending:T.AdditiveBlending,toneMapped:false}));
    halo.visible=false;scene.add(halo);
    if(!indicatorLights.has(key))indicatorLights.set(key,[]);
    indicatorLights.get(key)!.push({mesh,halo,reverse,diameter,opacity:relay?.62:.72});
  }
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
  const resistorLeads=new Map<ResistorWatts,T.TubeGeometry>();
  const falloff=ledFalloff(),redFalloff=ledFalloff(true);
  const glows=new Map<string,ReturnType<typeof ledGlow>>();
  const lamps:{key:string;material:T.MeshStandardMaterial;board:boolean;indicator?:string;power:number}[]=[];
  const plug=new T.Group();
  const connectors:T.Group[]=[];
  const lines:T.Mesh<T.TubeGeometry,T.MeshStandardMaterial>[]=[];
  // Leave picking and bend handles on the original route. Only substitute a
  // lighter tube during distant driving renders, including the shadow pass.
  const tethers=new Map<number,ReturnType<typeof jumperTether>>();
  const movingTubes=new WeakMap<T.TubeGeometry,T.TubeGeometry>();
  function driveTube(full:T.TubeGeometry){
    const {path,tubularSegments,radius}=full.parameters;
    const light=new T.TubeGeometry(path,Math.max(32,Math.ceil(tubularSegments/3)),radius,6,false);
    movingTubes.set(full,light);
    full.addEventListener('dispose',()=>light.dispose());
  }
  const abort=new AbortController();
  canvas.addEventListener('webglcontextrestored',geometryChanged,{signal:abort.signal});
  let disposed=false, queued=0, loaded=false;
  let current=layout;
  let sceneRevision=0;
  const disconnectCamera=connectCamera(renderer,scene,groups,()=>current,()=>sceneRevision);
  let activeSockets=getSockets(layout);
  const wired=new Set<string>();
  function position(id:string,moving=true) {
    const s=byId.get(id)!;
    const p=current.parts[s.part];
    const {x,y,z}=socketPoint(p,s,wired.has(s.part));
    const point=new T.Vector3(x,y,z);
    if(moving&&p.deck)fleet.get(p.deck)?.root.localToWorld(point);
    return point;
  }
  let width=canvas.clientWidth,height=canvas.clientHeight;
  function screen(p:T.Vector3) {
    const v=p.clone().project(camera);
    return new T.Vector2((v.x+1)*width/2,(1-v.y)*height/2);
  }
  // Hover changes only DOM overlays. Reproject socket labels without a GPU pass.
  // Socket overlays are direct children. Refresh only on React DOM changes,
  // including synchronous updates before the observer callback runs.
  let overlaysDirty=true;
  const labels:HTMLElement[]=[],flashes:HTMLElement[]=[];
  const overlays=new MutationObserver(()=>{overlaysDirty=true;});
  if(canvas.parentElement)overlays.observe(canvas.parentElement,{childList:true});
  function positionLabels(){
    if(disposed||!loaded)return;
    camera.updateMatrixWorld();
    const pitch=2.54*camera.zoom;

    if(overlays.takeRecords().length||overlaysDirty){
      labels.length=flashes.length=0;
      const root=canvas.parentElement;
      if(!root)return;
      for(const el of Array.from(root.children)){
        if(!(el instanceof HTMLElement))continue;
        if(el.hasAttribute('data-socket'))labels.push(el);
        if(el.hasAttribute('data-burst'))flashes.push(el);
      }
      overlaysDirty=false;
    }
    const socketWidth=Math.max(5,Math.min(13,pitch*.75))+'px';
    for(const label of labels){
      if(label.hidden)continue;
      const id=label.dataset.socket!;
      const socket=byId.get(id);
      if(!socket||!current.parts[socket.part])continue;
      const point=screen(position(id));
      if(label.dataset.hover==='true'){
        const margin=Math.min(width/2,12+(label.dataset.caption?.length??0)*3.75);
        label.style.setProperty('--caption-x',(T.MathUtils.clamp(point.x,margin,width-margin)-point.x)+'px');
        label.dataset.below=String(point.y<54);
      }
      label.style.transform='translate('+point.x+'px,'+point.y+'px) translate(-50%,-50%)';
      if(label.style.width!==socketWidth)label.style.width=socketWidth;
    }
    for(const flash of flashes){
      const p=current.parts[flash.dataset.burst!];
      if(!p) continue;
      const position=screen(new T.Vector3(p.x,p.holes?18:17,p.z));
      flash.style.left=position.x+'px';flash.style.top=position.y+'px';
    }
  }
  let driveTime=0;
  function driveActive(){
    if(driving())return true;
    for(const [key,shaft] of axles)if(shaft.rpm&&groups[key].visible)return true;
    return false;
  }
  // Share one clock between the renderer and the electrical timer. A slow
  // paint consumes bounded substeps. Discard long suspend gaps.
  let playbackRate=1,pendingSteps=0;
  function advanceTo(now:number){
    if(!playbackRate)return;
    if(current.physics?.lineTrack||!driveActive()){driveTime=0;return;}
    if(!driveTime){driveTime=now;return;}
    if(now<=driveTime)return;
    const elapsed=Math.min(250,now-driveTime)*playbackRate;
    driveTime=now;
    advanceDriveTime(elapsed,advanceDrive);
  }
  function readDrive(readings:PowerReading[],powered:boolean){
    if(!powered||!driveTime||!driveActive()){driveTime=powered?performance.now():0;}
    if(!fleet.size)return;
    const rpm=new Map(readings.map(r=>[r.key,r.rpm??0]));
    for(const car of fleet.values())car.drive=powered&&!car.tethered?
      driveSpeed(current,car.key,key=>rpm.get(key)??0):{linear:0,yaw:0};
  }
  function advanceDrive(ms:number){
    roll(ms/1000);
    let spinning=false;
    for(const [key,shaft] of axles) {
      if(!groups[key].visible||!shaft.rpm)continue;
      spinning=true;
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
    }
    if(spinning)geometryChanged();
  }
  let boxesMoving=false;
  let cameraOnly=false;
  const roomFrustum=new T.Frustum(),roomProjection=new T.Matrix4(),roomBounds=new T.Sphere();
  function inView(root:T.Object3D,offset:number,radius:number){
    roomBounds.center.set(0,offset,0);
    root.localToWorld(roomBounds.center);
    roomBounds.radius=radius;
    return roomFrustum.intersectsSphere(roomBounds);
  }
  function animateRoom(now:number) {
    camera.updateMatrixWorld();
    roomFrustum.setFromProjectionMatrix(roomProjection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    let active=spills.frame(now,reduced.matches,current),phase=0;
    const seconds=reduced.matches?0:now/1000;
    for(const [id,spout] of openJets){
      const on=groups[id].visible&&flowing.has(id);
      spout.animate(seconds,on);
      if(on)active=true;
    }
    for(const [id,hose] of hoses)if(hose.group.visible){
      const on=flowing.has(id);
      hose.animate(seconds,on);
      if(on)active=true;
    }
    for(const [id,tank] of tanks)if(tank.group.visible){
      const on=flowing.has(id);
      tank.animate(seconds,on);
      if(on)active=true;
    }
    for(const plant of plants.values()){
      phase+=1.72;
      if(!plant.root.visible||!inView(plant.root,130,72))continue;
      plant.move(seconds,phase);
      active=true;
    }
    for(const [id,water] of rainHeads){
      if(!groups[id].visible||!water.root.visible||!water.spray.visible||!inView(water.root,26,41))continue;
      water.move(seconds);
      active=true;
    }
    // Piggyback on existing draws. A slow, independent wakeup keeps a still
    // workspace alive without engaging vehicle motion quality or shadow redraws.
    if(active&&!breezeTimer&&!reduced.matches&&!document.hidden){
      breezeTimer=window.setTimeout(()=>{
        breezeTimer=0;
        if(!disposed&&!hiddenCanvas&&!document.hidden&&!queued)draw();
      },software?105:38);
    }
  }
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
      const interval=lastMotion?now-lastMotion:0;
      lastMotion=now;
      // On a line course the electrical clock advances the car and its sensors
      // together. Repainting a wheel must never advance a stale motor command.
      advanceTo(now);
      if(playbackRate&&!current.physics?.lineTrack&&driveActive())draw();
      const moved=new Map<string,number>();
      const updateMotion=(ms:number,paint:boolean)=>{
        let safe:number[]|undefined;
        if(arm?.root.visible){
          const from=armKeys.map(key=>servos.get(key)?.angle??90);
          const next=armKeys.map((key,i)=>{
            const m=servos.get(key);
            return m&&m.speed?stepServo(m.angle,m.target,ms*m.speed):from[i];
          });
          const sweep=sweepArm(from,next,obstacles,pedestal);
          safe=sweep.angles;
          if(ms)armContacts=sweep.blocked;
        }
        for(const [key,motor] of servos) {
          if(!groups[key].visible || !motor.speed || motor.angle===motor.target) continue;
          const previous=motor.angle;
          motor.angle=safe?.[armKeys.indexOf(key)]??stepServo(previous,motor.target,ms*motor.speed);
          if(armContacts.has(armKeys.indexOf(key))&&previous===motor.angle)continue;
          if(ms>0&&previous!==motor.angle)moved.set(key,Math.abs(motor.angle-previous)*1000/ms);
          renderer.shadowMap.needsUpdate=true;
          motor.horn.rotation.y=T.MathUtils.degToRad(90-motor.angle);
          if(paint&&playbackRate&&motor.angle!==motor.target&&!armContacts.has(armKeys.indexOf(key))) draw();
        }
        animateBelts(ms);
        if(arm?.root.visible){
          if(boxesMoving)renderer.shadowMap.needsUpdate=true;
          boxesMoving=arm.update(armKeys.map(k=>servos.get(k)?.angle??90),current,ms,groups,beltDrives.values(),drops,paint);
          if(paint&&playbackRate&&boxesMoving)geometryChanged();
        }
      };
      if(servos.size||beltDrives.size||arm?.root.visible){
        if(!playbackRate&&pendingSteps){
          while(pendingSteps>0){
            const dt=Math.min(pendingSteps,20);
            pendingSteps-=dt;
            updateMotion(dt,!pendingSteps);
          }
        }else advanceMechanics(interval,playbackRate,updateMotion);
      }
      pendingSteps=0;
      for(const [key,speed] of moved)onServoMove?.(key,speed);
      const moving=driving();
      if(motionQuality||queued||boxesMoving||moving){
        motionQuality=!!queued||moving;
        const ratio=ratioFor(budget(motionQuality,interval,heavyScene));
        if(renderer.getPixelRatio()!==ratio)renderer.setPixelRatio(ratio);
        if(!motionQuality)renderer.shadowMap.needsUpdate=true;
      }
      if(arm?.root.visible){
        // Sub-pixel motor internals need no extra refractive scene pass.
        if(arm.detail(quality!=='performance'&&(!motionQuality||quality==='high')&&camera.zoom*renderer.getPixelRatio()>=4))renderer.shadowMap.needsUpdate=true;
      }
      // Keep physics and world transforms alive while Code or Blocks is visible.
      // ResizeObserver requests a fresh frame on return to Circuit.
      if(hiddenCanvas){sceneRevision++;return;}
      meter.record(now);
      for(const tether of tethers.values())tether.update();
      if(stream?.active){
        if(reduced.matches)stream.stop();else stream.frame(now);
        renderer.shadowMap.needsUpdate=true;
        if(stream.active)draw();
      }
      if(plants.size||rainHeads.size||tanks.size||hoses.size||bottles.size)animateRoom(now);
      frameGround();
      for(const [key,bottle] of bottles)
        bottle.shadow(groups[key].visible,sunOffset,light,matSizes[current.matSize??'full']);
      const pose=solo()?.pose;
      const freshShadow=syncShadow(light,controls.target,lastRenderedPose,pose,isolatedVehicle,sunOffset);
      lastRenderedPose=pose;
      if(freshShadow)renderer.shadowMap.needsUpdate=true;
      positionLabels();
      for(const [key,{halo,spill}] of glows) {
        const group=groups[key];
        halo.visible=spill.visible=group.visible && halo.material.opacity>0;
        if(!halo.visible) continue;
        group.getWorldPosition(halo.position).y+=group.children[0].position.y+5.7;
        halo.quaternion.copy(camera.quaternion);
        halo.scale.setScalar(bloom.size);
        spill.scale.setScalar(bloom.size);
        group.getWorldPosition(spill.position).y+=current.parts[key].holes?8.04:6.52;
      }
      camera.getWorldDirection(lampView);
      for(const [key,lights] of indicatorLights)for(const {mesh,halo,reverse,diameter,opacity} of lights){
        const group=groups[key];
        halo.visible=group.visible&&mesh.material.emissiveIntensity>0;
        if(!halo.visible)continue;
        group.updateWorldMatrix(true,false);
        lampNormal.set(0,reverse?-1:1,0).transformDirection(group.matrixWorld);
        if(lampNormal.dot(lampView)>-.025){halo.visible=false;continue;}
        halo.scale.setScalar(diameter*bloom.size);
        halo.material.opacity=Math.min(1,opacity*bloom.gain);
        if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();
        mesh.localToWorld(mesh.geometry.boundingBox!.getCenter(halo.position));
        halo.position.addScaledVector(lampNormal,mesh.material.name.startsWith('Relay ')?2.19:.43);
      }
      if(reuseView && !queued && !renderer.shadowMap.needsUpdate) {
        previewFrame.draw(scene,camera);
        return;
      }
      previewFrame.invalidate();
      if(!freshShadow&&motionQuality&&quality!=='high'&&now-lastShadow<(software?500:quality==='performance'?200:fleet.size>1?45:heavyScene?130:fleet.size?75:90))renderer.shadowMap.needsUpdate=false;
      if(renderer.shadowMap.needsUpdate)lastShadow=now;
      const renderStart=performance.now();
      if(quality!=='high'&&moving&&camera.zoom*renderer.getPixelRatio()<3){
        const originals=lines.map(line=>line.geometry);
        for(const line of lines)line.geometry=movingTubes.get(line.geometry)??line.geometry;
        try{renderer.render(scene,camera);}
        finally{lines.forEach((line,i)=>line.geometry=originals[i]);}
      }else renderer.render(scene,camera);
      submissionMs=performance.now()-renderStart;
      calls=renderer.info.render.calls;
      triangles=renderer.info.render.triangles;
      if(!queued&&!motionQuality&&!previousPreview&&selection===-1&&heavyScene)previewFrame.capture(camera);
      sceneRevision++;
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
  let maxTargetHeight=60;
  // Fit the actual projected rectangle, including oblique camera angles.
  // At minimum zoom the entire mat stays centered, even with zoom-to-cursor.
  const basis=new T.Matrix4();
  function limitView(showWhole=false){
    const mat=matSizes[current.matSize??'full'];
    const center=controls.target;
    const before=center.clone();
    center.y=T.MathUtils.clamp(center.y,0,maxTargetHeight);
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
      center.y=Math.min(center.y,maxTargetHeight*freedom);
    }else controls.minZoom=Math.min(fitZoom*.45,Math.min(width,height)/2500);
    camera.position.add(center).sub(before);
  }
  function showMat(){
    if(!matSizes[current.matSize??'full'])return fit();
    followKey='';followed.set(0,0,0);
    limitView(true);
    controls.update();
    draw();
  }
  function fit(top=false,only='',vehiclesOnly=false) {
    const bounds=new T.Box3();
    const visible=(key:string)=>only?key===only:!vehiclesOnly||fleet.has(key);
    function include(v:T.Vector3,key:string){
      if(!visible(key))return;
      const car=fleet.get(key);
      if(car)car.root.localToWorld(v);
      bounds.expandByPoint(v);
    }
    const highest=current.wires.reduce((h,w,i)=>(w.flat??current.flat)?h:Math.max(h,35+i*2.5),32);
    for(const [id,p] of Object.entries(current.parts)) {
      if(p.hidden || (p.holes && kindOf(id)!=='sonar'&&!uprightHeader(kindOf(id)))) continue;
      const {x,z,w,d}=placementExtent(id,p);
      const key=p.deck??id;
      if(!visible(key))continue;
      const height=p.holes&&kindOf(id)==='sdModule'?lift(id,p)+53:Math.max(topOf(id,p),p.deck||isChassis(id)?Math.max(88,highest):kindOf(id)==='wheel'?Math.max(66,highest):(p.wheel||p.rearWheel)?Math.max(45,highest):highest);
      include(new T.Vector3(x-w,0,z-d),key);
      include(new T.Vector3(x+w,height,z+d),key);
      if(fleet.has(key)){
        include(new T.Vector3(x+w,0,z-d),key);
        include(new T.Vector3(x-w,height,z+d),key);
      }
    }
    current.wires.forEach((wire,i)=>{
      for(const id of [wire.a,wire.b]) {
        const socket=byId.get(id);
        if(!socket?.entry) continue;
        const s=jumperSeat(current.parts[socket.part],socket);
        include(new T.Vector3(s.x+18*s.direction.x,highest,s.z+18*s.direction.z),current.parts[socket.part].deck??socket.part);
      }
      const deck=current.parts[byId.get(wire.a)?.part??'']?.deck??'';
      for(const p of wire.bends??[])include(new T.Vector3(p.x,(wire.flat??current.flat??wire.solid)?12:32+i*2.5,p.z),deck);
    });
    if(current.arm&&(!only||only==='armBase')&&!vehiclesOnly){
      // Frame the whole half-turn, including the rearward swing when the
      // shoulder leans back. Keep the camera stationary while servos move.
      const reach=35+104+86;
      for(const x of [-reach,61])for(const z of [-reach,reach]){
        const at=worldPoint(pedestal,{x,z});
        bounds.expandByPoint(new T.Vector3(at.x,217,at.z));
      }
    }
    if(!only&&!vehiclesOnly&&current.physics?.lineTrack&&(top||bounds.isEmpty())){
      const {path,verge}=lineTrack(current.matSize,current.physics.trackDesign);
      const lane=new T.Box3(),point=new T.Vector3();
      for(const p of path)lane.expandByPoint(point.set(p.x,0,p.z));
      bounds.union(lane.expandByVector(point.set(verge+12,0,verge+12)));
    }
    if(bounds.isEmpty()) bounds.setFromCenterAndSize(new T.Vector3(),new T.Vector3(128,30,78));
    bounds.getCenter(controls.target);
    followKey=fleet.has(only)?only:'';
    followed.set(0,0,0);
    const tracking=trackedVehicle();
    if(tracking)followed.set(tracking.pose.x-tracking.start.x,0,tracking.pose.z-tracking.start.z);
    const car=Object.keys(current.parts).some(key=>isChassis(key)&&!current.parts[key].hidden);
    const garden=Object.keys(current.parts).some(key=>['basil','waterBottle','waterHose','waterTank','waterPump'].includes(kindOf(key))&&!current.parts[key].hidden);
    const router=Object.keys(current.parts).some(key=>kindOf(key)==='router'&&!current.parts[key].hidden);
    // Keep tall antenna tips in frame, including when Web Preview leaves a narrow mat.
    maxTargetHeight=router||garden?Math.max(60,controls.target.y):60;
    const upright=Object.entries(current.parts).some(([key,p])=>!p.hidden&&(kindOf(key)==='sonar'||(uprightHeader(kindOf(key))&&p.holes)));
    camera.position.copy(controls.target).add(top?new T.Vector3(0,400,.5):
      router?new T.Vector3(-58,166,410):garden?new T.Vector3(94,300,403):car?new T.Vector3(-220,270,370):current.arm?new T.Vector3(-112,214,390):upright?new T.Vector3(-105,186,340):new T.Vector3(-75,330,193));
    controls.update();
    camera.updateMatrixWorld();
    const size=bounds.applyMatrix4(camera.matrixWorldInverse).getSize(new T.Vector3());
    camera.zoom=Math.min(canvas.clientWidth/(size.x+(router?70:12)),canvas.clientHeight/(size.y+(router?54:garden?48:current.arm?26:12)));
    fitZoom=camera.zoom;
    limitView();
    controls.maxZoom=Math.max(32,camera.zoom*4);
    camera.updateProjectionMatrix();
    controls.update();
    draw();
  }
  let lastSize=0,hiddenCanvas=false;
  function resize() {
    const w=canvas.clientWidth,h=canvas.clientHeight;
    hiddenCanvas=!w||!h;
    if(hiddenCanvas)return;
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
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)draw();},{signal:abort.signal});
  reduced.addEventListener('change',()=>update(current),{signal:abort.signal});
  controls.addEventListener('change',()=>{
    limitView();
    cameraMoved();
  });
  resize();

  const screws=new Map<string,T.Object3D>();
  function turnDial(key:string,percent:number) {
    const screw=screws.get(key);
    if(screw){screw.rotation.y=dialRotation(percent);return;}
    groups[key]?.children[0]?.traverse(node=>{
      if(node.name.startsWith('Rotor'))node.rotation.y=dialRotation(percent);
    });
  }

  const builtBoards=new Set<string>();
  function syncParts(next:Layout,wires:Wire[]){
    wired.clear();
    for(const wire of wires) for(const id of [wire.a,wire.b]) {
      const socket=byId.get(id);
      if(socket) wired.add(socket.part);
    }
    for(const group of Object.values(groups)) group.visible=false;
    armKeys=next.arm?mountedServos(next):[];
    pedestal=armOrigin(next);
    if(next.arm&&!arm){
      arm=makeArm(groups.servo.children[0]);
      scene.add(arm.root);
    }
    if(arm){
      arm.root.visible=!!next.arm;
      arm.root.position.set(pedestal.x,0,pedestal.z);
      arm.root.rotation.y=-(pedestal.turn??0)*Math.PI/2;
      if(next.parts.armBase)groups.armBase=arm.root;
      else delete groups.armBase;
    }
    for(const [key,p] of Object.entries(next.parts)) {
      const part=kindOf(key);
      if(Object.hasOwn(boardSpecs,part)&&!builtBoards.has(part)){
        buildBoard(groups[part],part as BoardKind);
        register(part,groups[part],false);
        builtBoards.add(part);
      }
      if(!groups[key]&&part==='conveyor'){
        const model=conveyorModel();conveyors.set(key,model);
        groups[key]=model.group;register(key,model.group,false);
      }
      if(!groups[key]&&part==='waterPump'){
        const spout=openPumpJet();
        openJets.set(key,spout);
        groups[key]=pumpModel().add(spout.jet);register(key,groups[key],false);
      }
      if(!groups[key]&&part==='waterTank'){
        const tank=tankModel();tanks.set(key,tank);
        groups[key]=tank.group;register(key,tank.group,false);
      }
      if(!groups[key]&&part==='waterHose'){
        const hose=hoseModel();hoses.set(key,hose);
        hose.shape(next,p);
        groups[key]=hose.group;register(key,hose.group,false);
      }
      if(part==='waterBottle'&&!groups[key]){
        const bottle=waterBottle();
        bottles.set(key,{...bottle,shadow:bottleShadow(scene,bottle)});
        groups[key]=new T.Group().add(bottle.root);register(key,groups[key],false);
      }
      if(part==='basil'&&!groups[key]){
        const plant=basilModel(plants.values().next().value?.root);plants.set(key,plant);
        groups[key]=plant.root;register(key,plant.root,false);
      }
      if(isControllerModule(part)&&!groups[part]){
        groups[part]=controllerModel(part);
        groups[part].visible=false;
        register(part,groups[part],false);
      }
      if(isStrip(part)&&!groups[part]){
        groups[part]=stripModel(part);
        groups[part].visible=false;
        register(part,groups[part],false);
      }
      if((part==='irRemote'||part==='keypad')&&!groups[part]){
        groups[part]=part==='irRemote'?irRemoteModel():keypadModel();
        groups[part].visible=false;
        register(part,groups[part],false);
      }
      if(part==='router'&&!groups[key]){
        groups[key]=routerModel();
        register(key,groups[key],false);
      }
      if(isScalePlate(part)&&!groups[part]){
        groups[part]=scalePlateModel(part);
        groups[part].visible=false;
        register(part,groups[part],false);
      }
      if(isSensor(part)&&!groups[part]){
        groups[part]=new T.Group().add(sensorModel(part));
        groups[part].visible=false;
        register(part,groups[part],false);
      }
      if(isTransistor(part)&&!groups[part]){
        groups[part]=new T.Group().add(transistorModel(part));
        groups[part].visible=false;
        register(part,groups[part],false);
      }
      if(isLogic(part)&&!groups[part]){
        groups[part]=markedLogicPackage(dipTemplates[logicChips[part].count],part);
        groups[part].visible=false;
        register(part,groups[part],false);
      }
      const perf=perfKind(key);
      if(perf){
        if(!groups[key]){
          groups[key]=createPerf(perf);
          register(key,groups[key],false);
        }
        syncSolder(groups[key],perf,p.solder??[]);
      }
      if(!groups[key]) {
        // Each wettable probe owns its droplets and cable geometry.
        if(isProbeKit(part))groups[key]=new T.Group().add(sensorModel(part));
        else groups[key]=groups[part].clone(true);
        // A duplicated converter owns a separate live texture.
        groups[key].getObjectByName('Voltmeter')?.removeFromParent();
        register(key,groups[key],true);
      }
      const group=groups[key];
      if(part==='router'&&!p.hidden)showRouter(group,p.router??routerDefaults(key),group.userData.uplink??false,group.userData.wps??false);
      prints.get(key)?.(p);
      if(isProbeKit(part)&&!p.hidden)poseProbe(group,part,p,probeObstacles(next,key),soilAnchor(next,key));
      if(isSensor(part))poseSensor(group,part,p);
      if(part==='waterTank')tanks.get(key)!.level(p);
      if(part==='waterHose'&&!p.hidden)hoses.get(key)!.shape(next,p);
      if(part==='waterBottle')bottles.get(key)!.level(waterLeft(p));
      if(part==='basil')plants.get(key)!.moisture(soilMoisture(p),p.saucerMl);
      if(isProbeKit(part)&&!p.hidden&&!rainHeads.has(key)){
        rainHeads.set(key,rainModel(group.getObjectByName(probeHead)!,part==='soilProbe'));
      }
      if(part==='resistor') resistorPaint.get(key)?.(p.resistance??defaultOhms,p.resistorWatts);
      group.visible=!p.hidden;
      if(hasCable(part)&&!p.hidden)poseCable(group,next,key);
      const flip=(part==='lcd'||part==='tcrt'||isCarrier(part)) && p.flipped;
      const player=part==='tbBridge'||part==='dfPlayer'||part==='stepStick'?key:p.reader&&kindOf(p.reader)==='dfPlayer'?p.reader:undefined;
      const playerY=player?dfHeight(next.parts[player],wired.has(player)):0;
      const flipHeight=part==='tcrt'?tcrtSpec.height:lcdFlipHeight;
      group.position.set(p.x,lift(key,p)+playerY+(isCarrier(part)?espHeight(p,wired.has(key),part==='nano'):flip?flipHeight:0),p.z);
      if(isStrip(part)){
        sizeStrip(group,p.pinCount??40);
        group.position.y+=stripBase(!!p.holes);
      }
      if(part==='pir')group.position.y+=pirLift(wired.has(key));
      group.rotation.set(0,-(p.turn??0)*Math.PI/2,flip?Math.PI:0,'YXZ');
      if(part==='tcrt')group.getObjectByName('Chassis standoff')!.visible=!!p.deck&&!p.support&&!flip;
      if(isLogic(part)){
        group.position.y+=logicHeight(p,wired.has(key));
        formLogicLeads(group,!!p.holes&&!perfKind(byId.get(p.holes[0])!.part));
      }
      if(part==='lBridge')for(const name of ['regulator','enableA','enableB'] as const)group.getObjectByName(name)!.traverse(n=>n.visible=p[name]!==false);
      if(part==='pcaPwm'){
        for(let i=0;i<6;i++)group.getObjectByName('Address A'+i)!.visible=!!((p.lcdAddress??64)&(1<<i));
      }
      if(part==='tft'){
        const center=p.holes?worldPoint(p,{x:0,z:26}):p;
        group.position.set(center.x,lift(key,p)+dfHeight(p,wired.has(key)),center.z);
      }
      if(isOled(part)){
        const center=p.holes?worldPoint(p,{x:0,z:11.45}):p;
        group.position.set(center.x,lift(key,p)+dfHeight(p,wired.has(key)),center.z);
      }
      const reader=p.reader?next.parts[p.reader]:undefined;
      const cam=part==='espCam'?key:p.host??(p.reader&&kindOf(p.reader)==='espCam'?p.reader:undefined);
      if(cam && !flip){
        const host=next.parts[cam];
        const height=accessory(next,cam,'camMb')?2.44:espHeight(host,wired.has(cam),false);
        poseCameraPart(next,cam,group,part,host.upright?(accessory(next,cam,'camMb')?2.44:0):height);
      }
      if(part==='ovLens')poseFlex(group,!!p.host,p.host?next.parts[p.host].tilt??0:0);
      const upright=uprightHeader(part)?p.holes:p.reader&&kindOf(p.reader)==='sdModule'&&reader?.holes;
      if(upright){
        // Rotate about the header row and seat its plastic shoulder on the board.
        const mount=part==='dhtBlue'?dhtMount:sdMount;
        const card=part==='microSd';
        const base=card?reader!:p;
        const center=card?p:worldPoint(base,{x:0,z:-mount.axis});
        group.position.set(center.x,lift(key,base)+mount.originY-(card?sdMount.slotX:0),center.z);
        group.rotation.set(0,-((base.turn??0)+1)*Math.PI/2,-Math.PI/2,'YXZ');
      }
      (fleet.get(p.deck??key)?.root??scene).add(group);
      if(part==='boost')turnDial(key,boostDial(p.setpoint));
      else if(part==='trimmer'||part==='stepStick') turnDial(key,p.wiper??(part==='stepStick'?16:50));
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
      if(part==='sonar') group.children[0].position.y=p.holes?2.35:0;
      if(!p.hidden&&hasLeads(part))fitFreeLeads(group,part,p,wired.has(key));
    }
    syncBelts(next);
    // Leave the cable and plug in the scene. The rig owns the SG90 bodies.
    if(arm)for(const key of servos.keys()){
      const integrated=armKeys.includes(key);
      for(const child of groups[key].children[0].children)child.visible=!integrated;
    }
  }
  let rendered:Layout|undefined;
  // Reuse the unchanged prefix during jumper drags. Flat routing is ordered,
  // so replay the reserved lanes before routing a changed tail.
  let previousWires:Wire[]=[];
  let previousPreview='',previewSocket='';
  let dragRouter:ReturnType<typeof flatRouter>|undefined;
  const lanes=new Map<number,T.Vector3[]>();
  const samplesByTube=new WeakMap<T.TubeGeometry,T.Vector3[]>();
  function update(next:Layout,preview?:{wire:Wire;point:T.Vector3}) {
    if(current.parts!==next.parts){
      stream?.stop();
      activeSockets=getSockets(next);
    }
    const resized=current.matSize!==next.matSize;
    const edited=current.parts!==next.parts||resized;
    const previewId=preview?.wire.a??'';
    const startPart=byId.get(previewId||previousPreview)?.part;
    // Starting or cancelling a free jumper leaves the installed routes intact
    // if its source part was already wired at the same height.
    const stablePlug=previousPreview===previewId||!!(startPart&&(!previousPreview||!previewId)&&
      next.wires.some(w=>byId.get(w.a)?.part===startPart||byId.get(w.b)?.part===startPart));
    const clampChanged=(a:string,b:string)=>a!==b&&(isScrewTerminal(a)||isScrewTerminal(b));
    const sameRouteInputs=!clampChanged(previewId,previousPreview)&&!clampChanged(preview?.wire.b??'',previewSocket)&&rendered?.parts===next.parts && next.flat===rendered.flat && next.arm===rendered.arm &&
      stablePlug && previousWires.length===next.wires.length &&
      next.wires.every((w,i)=>previousWires[i].a===w.a && previousWires[i].b===w.b && previousWires[i].solid===w.solid);
    const previous=current;
    current=next;
    if (!loaded) return;
    if(!rendered||edited||previous.wires!==next.wires&&!sameRouteInputs)syncFleet(previous);
    heavyScene=next.wires.length>=12||Object.values(next.parts).filter(p=>!p.hidden).length>=16;
    if(resized)showMat();
    const wires=preview?[...next.wires,preview.wire]:next.wires;
    if(!sameRouteInputs){
      syncParts(next,wires);
      armContacts.clear();
      obstacles=[];
      if(next.arm)for(const [key,p] of Object.entries(next.parts)){
        if(p.hidden||key==='armBase'||armKeys.includes(key)||kindOf(key)==='parcel'||!groups[key]?.visible)continue;
        const b=new T.Box3().setFromObject(groups[key]);
        // The linkage stops keep the lowest finger above 42 mm.
        if(!b.isEmpty()&&b.max.y>=42)obstacles.push({key,min:[b.min.x,b.min.y,b.min.z],max:[b.max.x,b.max.y,b.max.z]});
      }
    }
    while(lines.length>wires.length) {
      const line=lines.pop()!;
      lanes.delete(lines.length);tethers.delete(lines.length);
      line.removeFromParent();connectors.pop()!.removeFromParent();connectors.pop()!.removeFromParent();
      release(line);
    }
    // Repainting selection, power or color doesn't change wire geometry.
    // Only replay occupied lanes if a later wire actually needs routing.
    let first=0;
    if(sameRouteInputs)while(first<wires.length&&lines[first]){
      const wire=wires[first],old=previousWires[first];
      if(!old||wire.flat!==old.flat||wire.bends!==old.bends)break;
      if(wire.color!==old.color)lines[first].material.color.set(wire.color);
      first++;
    }
    const reuse=preview&&previewSocket===preview.wire.b&&previousPreview===previewId&&first===next.wires.length&&sameRouteInputs&&dragRouter;
    const routing=preview?{...next,wires}:next;
    const route=reuse||(first<wires.length?flatRouter(routing):undefined);
    dragRouter=preview?route:undefined;
    for(let i=0;!reuse&&route&&i<first;i++){
      const path=lanes.get(i);
      if(path)route.reserve(path);
    }
    wires.forEach((wire,i)=>{
      if(i<first||!route)return;
      lanes.delete(i);
      const deck=next.parts[byId.get(wire.a)?.part??'']?.deck;
      const parent=deck&&next.parts[byId.get(wire.b)?.part??'']?.deck===deck?fleet.get(deck)?.root??scene:scene;

      const a=position(wire.a,false);
      const b=wire.b?position(wire.b,false):preview!.point;
      if (!lines[i]) {
        const line=new T.Mesh(new T.TubeGeometry(),new T.MeshStandardMaterial({roughness:.44}));
        line.castShadow=true;
        lines.push(line);
        scene.add(line);
        for(let j=0;j<2;j++) {
          const end=plug.clone();
          connectors.push(end);
          scene.add(end);
        }
      }
      if(lines[i].parent!==parent)parent.add(lines[i]);
      const leftRoot=deck?fleet.get(deck)?.root:undefined;
      const toDeck=next.parts[byId.get(wire.b)?.part??'']?.deck;
      const rightRoot=toDeck?fleet.get(toDeck)?.root:undefined;
      const from=leftRoot??scene,to=rightRoot??scene;
      if(connectors[i*2].parent!==from)from.add(connectors[i*2]);
      if(connectors[i*2+1].parent!==to)to.add(connectors[i*2+1]);
      const exit=(end:T.Group,id:string,point:T.Vector3)=>{
        const socket=byId.get(id);
        const profile=wireEnd(routing,wire,id);
        const seat=profile?.seat;
        const dir=seat?new T.Vector3(seat.direction.x,seat.direction.y,seat.direction.z):new T.Vector3(0,1,0);
        end.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),dir);
        const bare=!!profile?.bare;
        const direct=socket?.leg!==undefined||!!socket&&kindOf(socket.part)==='loadCell';
        end.scale.set(1,!bare&&profile?profile.length/13.4:1,socket?.entry==='header'?.93:1);
        if(seat) end.position.set(seat.x,seat.y,seat.z);
        else end.position.copy(point);
        for(const node of end.children) {
          if(node.name==='Stripped conductor'){
            node.visible=bare;
            const length=profile?.length??0;
            node.scale.y=direct?(length+.24)/4.2:1;
            node.position.y=direct?length/2:length-2;
          }else if(node.name==='Pin joint'){
            node.visible=direct;
          }else node.visible=!bare&&(!seat?.female || !(node instanceof T.Mesh && node.material.name==='Polished tin'));
        }
      };
      const floating=!!preview&&i===next.wires.length;
      if(floating)route.preview();
      lines[i].castShadow=!floating;
      const {points,lanes:lane,knots,motorLead}=jumperPath(routing,wire,route,b);
      connectors[i*2].visible=true;
      connectors[i*2+1].visible=!!wire.b&&!motorLead;
      if(!reuse)exit(connectors[i*2],wire.a,a);
      if(wire.b)exit(connectors[i*2+1],wire.b,b);
      const line=lines[i];
      line.material.color.set(wire.color);
      line.geometry.dispose();
      lanes.set(i,lane);
      const scaleLead=[wire.a,wire.b].some(id=>kindOf(byId.get(id)?.part??'')==='hxAmp');
      line.geometry=wireTube(points,motorLead ? .78 : scaleLead ? .5 : wire.solid ? .54 : .735,floating);
      line.geometry.userData.knots=knots;
      tethers.delete(i);
      if(!floating&&from!==to){
        const tether=jumperTether(line.geometry,leftRoot,rightRoot);
        tethers.set(i,tether);
        samplesByTube.set(line.geometry,tether.points);
      }else if(parent!==scene&&!floating)driveTube(line.geometry);
    });
    for(const [id,water] of rainHeads){
      const p=next.parts[id],room=next.physics?.room;
      if(!p||p.hidden)continue;
      const fork=kindOf(id)==='soilProbe';
      water.set(fork?(p.soilSeat?0:sensorValues('soilProbe',p)[0]):sensorValues('rainPlate',p,room)[0],
        !fork&&!!room?.rain&&!reduced.matches);
    }
    rendered=next;
    previousWires=next.wires;
    const transientOnly=first===next.wires.length&&sameRouteInputs&&!!(preview||previousPreview);
    previousPreview=previewId;previewSocket=preview?.wire.b??'';
    if(transientOnly||sameRouteInputs&&previous.wires===next.wires&&!preview&&previous.physics!==next.physics)draw();
    else geometryChanged();
  }

  async function load() {
    const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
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
    [dipTemplates[14],dipTemplates[16]]=extra.slice(modules.length);
    modules.forEach((kind,index)=>groups[kind].add(extra[index]));
    const glass=signalDiodeModel();
    glass.scale.setScalar(.001);
    groups.diode.children[0].add(...[...do41.children],glass);
    groups.trimmer.add(trimmer);
    groups.activeBuzzer.add(active);
    groups.passiveBuzzer.add(passive);
    groups.button.add(button);
    groups.sonar.add(sonar);
    groups.rgb.add(rgb);
    groups.servo.add(servo);
    prepareServo(groups.servo);
    groups.lcd.add(lcd);
    // Breadboard meshes are initialized on first placement.
    groups.mega.children[0].position.set(-50.8,3.6,26.67);
    groups.unoWifi.children[0].position.set(-30,3.6,26.67);
    uno.position.set(-30,3.6,26.67);
    groups.uno.add(uno);
    groups.led.add(led);
    groups.resistor.add(resistor);
    for(const node of [...jumper.children]) {
      if (!node.name.startsWith('Red_A')) continue;
      jumper.remove(node);
      node.scale.multiplyScalar(1000);
      node.position.set(30,0,6.8);
      if(node instanceof T.Mesh && node.material.name.includes('PVC')) node.material=new T.MeshStandardMaterial({color:0x222429});
      plug.add(node);
    }
    release(jumper);
    const conductor=new T.Mesh(new T.CylinderGeometry(.265,.265,4.2,14),
      new T.MeshStandardMaterial({color:0xd1d4d6,metalness:.55,roughness:.28}));
    conductor.name='Stripped conductor';
    conductor.castShadow=true;
    plug.add(conductor);
    const joint=new T.Mesh(new T.SphereGeometry(.49,14,10),conductor.material);
    joint.name='Pin joint';
    joint.castShadow=true;
    plug.add(joint);
    for (const [key,group] of Object.entries(groups)) if(!Object.hasOwn(boardSpecs,key))register(key,group,false);
    loaded=true;
    update(current);
    ready();
  }

  function register(key:string,group:T.Group,copy:boolean) {
      visuals.clear();
      scene.add(group);
      const part=kindOf(key);
      if(part==='keypad'||part==='irRemote')for(const cap of group.children){
        if(cap.userData.keycap)buttonCaps.set(key+':'+cap.userData.keycap,[cap]);
      }
      if(!copy&&(part==='espCam'||part==='lcd'))group.add(reverseLamp(part));
      if(part==='stepStick'||part==='boost'){
        const screw=group.getObjectByName('VrefScrew');
        if(screw)screws.set(key,screw);
      }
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
      if(isCarrier(part)||part==='camMb') {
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
      if(part==='tft')surfaces.set(key,tftSurface(group));
      if(isOled(part))surfaces.set(key,oledSurface(group));
      if(kindOf(key)==='lcd') surfaces.set(key,lcdSurface(group));
      if(kindOf(key)==='resistor') resistorPaint.set(key,resistorStripes(group.children[0],resistorLeads));
      group.traverse(node=>{
        if(!(node instanceof T.Mesh)) return;
        if(part==='waterPump'||part==='waterTank'||part==='waterHose')return;
        node.castShadow=node.name!=='Router print'&&node.name!=='IC marking'&&node.name!=='LCD pixels'&&node.name!=='TFT pixels'&&node.name!=='OLED pixels'&&node.name!=='Header legend';
        if(part==='basil'&&node.material.transparent){node.castShadow=false;return;}
        if(part==='waterBottle'){
          node.castShadow=!node.material.transparent;
          node.receiveShadow=!node.material.transparent;
          return;
        }
        if(/^(Cast acrylic|Polished acrylic edge)/.test(node.material.name)){
          const edge=node.material.name.startsWith('Polished');
          node.castShadow=false;
          node.material.transparent=true;
          node.material.opacity=edge?.52:node.material.name.endsWith('· scale')?.045:.085;
          node.material.forceSinglePass=true;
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
        if(isCarrier(part)||part==='driver'||part==='stepStick'||part==='wheel'||part==='ttMotor') node.receiveShadow=true;
        if(part==='unoWifi'&&node.material.name==='Matrix optics'){
          if(copy)node.geometry=node.geometry.clone();
          const paint=matrixLights(node);
          matrices.set(key,frame=>{if(paint(frame))draw();});
          paint('');
          return;
        }
        if(node.name==='Matrix light spill'){node.castShadow=false;return;}
        const name=lampName(node.material.name);
        const color=indicatorColor(name,part);
        if(typeof color==='number'){
          if(copy)node.material=node.material.clone();
          node.material.name=name;
          const size=name==='Flash lamp'?8.8:name==='Blue indicator'?3.65:
            name.startsWith('Relay ')?10.4:name.startsWith('Sensor')?4.85:5.6;
          registerLamp(key,node,color,size);
        }
        if(kindOf(key)==='buck'||kindOf(key)==='relay'||isHolder(kindOf(key))) node.receiveShadow=true;
        if(part==='unoWifi'||part==='uno'||part==='mega') {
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
        const indicator=(part==='mega'||part==='uno'||part==='unoWifi')&&['Indicator amber','Power LED'].includes(node.material.name)
          ?/^Indicator[_ ](L|TX|RX|ON)/.exec(node.name)?.[1]:undefined;
        const board=!!indicator;
        const lens=node.material.name.startsWith('Ruby red');
        if(!board && !lens && !(node.name.startsWith('Emitter') && node.material.name==='Crimson ABS')) return;
        if(copy||board) node.material=node.material.clone();
        const material=node.material as T.MeshStandardMaterial;
        if(lens) {
          const glow=ledGlow(scene,falloff);
          shadeLedLens(material,glow.core);
          glows.set(key,glow);
        }
        material.emissive.setHex(indicator==='ON'?0x57ed35:board?0xffb020:0xff1015);
        material.emissiveIntensity=0;
        if(board)registerLamp(key,node,indicator==='ON'?0x57ed35:0xffb020,4.9);
        lamps.push({key,material,board,indicator,power:board?3:lens?1:2.5});
      });
  }
  load().catch(()=>{if(!disposed)fail()});
  const ray=new T.Raycaster();
  function pointer(e:MouseEvent) {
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
      if(base.deck)fleet.get(base.deck)?.root.worldToLocal(hit);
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
      if(kindOf(s.part)==='tft'||kindOf(s.part)==='tbBridge'||kindOf(s.part)==='stepStick'||kindOf(s.part)==='dfPlayer'||isLogic(kindOf(s.part))||isOled(kindOf(s.part)))return d; // Use the solder pad, not the space below the module.
      const esp=isCarrier(kindOf(s.part));
      if(esp && !!current.parts[s.part].flipped===isIcsp(s)) return d;
      // Let the user pick any visible point on a male post.
      const segment=new T.Line3();
      const a=screen(point.clone()),b=screen(point.setY(esp?point.y-6.46:isStrip(kindOf(s.part))||isControllerModule(kindOf(s.part))?point.y-6:4.36));
      segment.set(new T.Vector3(a.x,a.y,0),new T.Vector3(b.x,b.y,0));
      const target=new T.Vector3(cursor.x,cursor.y,0);
      return segment.closestPointToPoint(target,true,new T.Vector3()).distanceTo(target);
    }
    if(s.entry!=='clamp') return d;
    // The top screw is also a handle for the same recessed side terminal.
    const {direction}=jumperSeat(current.parts[s.part],s);
    point.x-=direction.x*3.78;
    point.z-=direction.z*3.78;
    point.y=lift(s.part,current.parts[s.part])+11.94;
    return Math.min(d,cursor.distanceTo(screen(point)));
  }
  // Treat the small gap between tines as part of the grab area. No invisible
  // mesh, and a real hit on another object or on a wire always takes priority.
  const forkRay=new T.Ray(),forkInverse=new T.Matrix4(),forkHit=new T.Vector3();
  const forkPlane=new T.Plane(new T.Vector3(0,1,0),-1.8);
  const forkOrigin=probeParts('soilProbe',{});
  function betweenTines(key:string){
    if(kindOf(key)!=='soilProbe'||current.parts[key].soilSeat)return;
    const head=groups[key].getObjectByName(probeHead);
    if(!head)return;
    forkRay.copy(ray.ray).applyMatrix4(forkInverse.copy(head.matrixWorld).invert());
    if(forkRay.intersectPlane(forkPlane,forkHit)&&Math.abs(forkHit.x-forkOrigin.x)<=4.1&&
      forkHit.z>=forkOrigin.z+14&&forkHit.z<=forkOrigin.z+59)
      return {probe:key,height:forkHit.applyMatrix4(head.matrixWorld).y,bend:undefined};
  }
  function nearest(e:PointerEvent) {
    const p=pointer(e);
    const onCap=[...buttonCaps].some(([key,caps])=>groups[key.split(':')[0]].visible && !current.parts[key.split(':')[0]]?.flipped && ray.intersectObjects(caps,false).length>0);
    canvas.style.cursor=onCap?'pointer':'';
    if(onCap) return '';
    for(const [key,g] of Object.entries(groups)){
      if(g.visible&&kindOf(key)==='router'&&ray.intersectObject(g,true)[0]?.object.userData.routerButton){
        canvas.style.cursor='pointer';
        return '';
      }
    }
    for(const [key,screw] of screws){
      if(groups[key].visible&&screwHit(screw,ray.ray,camera.zoom)){
        canvas.style.cursor='grab';
        return '';
      }
    }
    for(const [key,p] of Object.entries(current.parts)){
      const kind=kindOf(key);
      if(p.hidden||!groups[key]?.visible)continue;
      if(hasCable(kind)){
        const front=ray.intersectObject(groups[key],true).find(h=>h.object.visible&&h.object.parent?.visible);
        if(front&&cableHit(front.object)){canvas.style.cursor='grab';break;}
        continue;
      }
      if(!isProbeKit(kind))continue;
      const hit=ray.intersectObject(groups[key],true)[0];
      if(hit?(hit.object.parent?.name===leadPair||hit.object.parent?.name===probeHead):betweenTines(key)){
        canvas.style.cursor='grab';
        break;
      }
    }
    let distance=Math.min(16,Math.max(7,camera.zoom*1.35)),id='';
    for(const socket of candidates(distance)) {
      if(!available(current,socket)) continue;
      const d=socketDistance(p,socket);
      if(perfKind(socket.part)&&d>Math.max(3,camera.zoom*.95))continue;
      if(d<distance){id=socket.id;distance=d}
    }
    return id;
  }
  function snapSocket(e:PointerEvent,layout:Layout,start='',index=-1,probe=false) {
    const cursor=pointer(e);
    const radius=T.MathUtils.clamp(camera.zoom*1.85,14,34);
    const used=new Set<string>([start]);
    layout.wires.forEach((wire,i)=>{
      if(i===index)return;
      if(!isScrewTerminal(wire.a))used.add(wire.a);
      if(!isScrewTerminal(wire.b))used.add(wire.b);
    });
    let closest='',distance=radius;
    for(const socket of candidates(radius)) {
      const part=layout.parts[socket.part];
      if(!part || part.hidden || (part.holes && !exposedWhenMounted(socket))) continue;
      const d=socketDistance(cursor,socket);
      if(d<distance) {distance=d;closest=socket.id;}
    }
    if(probe||!closest) return closest;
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
  function pickPart(e:MouseEvent,except?:string){
    pointer(e);
    const hits=ray.intersectObjects(Object.values(groups).filter(g=>g.visible&&g!==groups[except??""]),true)
      .filter(h=>h.object.visible&&h.object.parent?.visible);
    const hit=hits.find(h=>!(h.object instanceof T.Mesh)||!/^(Cast acrylic|Polished acrylic edge|Reservoir )/.test(h.object.material.name))??hits[0];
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
      !/^(Cast acrylic|Polished acrylic edge|Reservoir )/.test(hit.object.material.name))??hits[0];
    const part=body && Object.keys(groups).find(key=>groups[key].getObjectById(body.object.id));
    if(part&&(kindOf(part)==='keypad'||kindOf(part)==='irRemote')&&body?.object.userData.keycap){
      return {button:part+':'+body.object.userData.keycap};
    }
    if(part&&kindOf(part)==='router'&&body?.object.userData.routerButton){
      return {router:part,control:body.object.userData.routerButton as RouterButton};
    }
    // Prefer the plunger when a raised wire crosses it in the camera projection.
    if(part && (isCarrier(kindOf(part))||kindOf(part)==='camMb') && !current.parts[part].flipped) {
      for(const name of ['Reset','Boot']) if(body?.object.name.startsWith(name)) return {button:part+':'+name};
    }
    if(part && kindOf(part)==='buck' && body && onMeterButton(groups[part],body.point)) return {meter:part};
    if(part && kindOf(part)==='button' && body?.object.name.startsWith('Actuator')) return {button:part};
    const nearby=nearest(e);
    const hit=ray.intersectObjects([...connectors,...lines],true)
      .find(h=>h.object.visible&&h.object.parent?.visible);
    if(hit && lines.length===current.wires.length && (!body || hit.distance<body.distance)) {
      const endpoint=connectors.findIndex(c=>c===hit.object.parent);
      if(endpoint>=0){
        const index=endpoint>>1,w=current.wires[index];
        const id=endpoint%2?w.b:w.a;
        // Drag an individual conductor to reroute it. Picking the screw
        // itself starts another lead, even when the terminal is in use.
        if(isScrewTerminal(id)){
          if(nearby===id&&socketDistance(pointer(e),byId.get(id)!)<Math.min(7,camera.zoom*1.05))return id;
          return {index,start:endpoint%2?w.a:w.b};
        }
        return id;
      }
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
        const tether=tethers.get(index);
        if(tether&&path instanceof T.CatmullRomCurve3){
          let closest=0,best=Infinity;
          tether.points.forEach((p,i)=>{
            const distance=p.distanceToSquared(hit.point);
            if(distance<best){best=distance;closest=i;}
          });
          knot=path.getUtoTmapping(closest/(tether.points.length-1),0)*(path.points.length-1);
        }else if(path instanceof T.CatmullRomCurve3) {
          let best=Infinity;
          const count=path.points.length-1;
          const precision=flatKnots?2:16;
          for(let j=0;j<=count*precision;j++) {
            const distance=path.getPoint(j/(count*precision)).applyMatrix4(lines[index].matrixWorld).distanceToSquared(hit.point);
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
    if(!body&&!nearby)for(const [key,p] of Object.entries(current.parts)){
      if(p.hidden||!groups[key]?.visible)continue;
      const grab=betweenTines(key);
      if(grab)return grab;
    }
    if(!nearby&&(!body||part&&kindOf(part)==='waterTank')){
      for(const [id,p] of Object.entries(current.parts)){
        if(p.hidden||!hasCable(kindOf(id))||!groups[id]?.visible)continue;
        const close=nearCable(groups[id],ray.ray,Math.min(4,5/camera.zoom));
        if(close){
          const bend=cableHandle(close.object,close.point,camera.zoom,maxCableBends);
          return {cable:id,bend,height:close.point.y};
        }
      }
    }
    if(part&&body&&hasCable(kindOf(part))){
      const grip=cableHit(body.object);
      if(grip){
        // Keep the contacts available for wiring. The back of the housing
        // moves the entire plug, while dragging the jacket edits the path.
        if(grip==='end'&&nearby&&byId.get(nearby)?.part===part&&
          socketDistance(pointer(e),byId.get(nearby)!)<Math.min(7,camera.zoom*2.4))return nearby;
        const bend=grip==='bend'?cableHandle(body.object as T.Mesh<T.TubeGeometry>,body.point,camera.zoom,maxCableBends):undefined;
        return {cable:part,bend,height:body.point.y};
      }
    }
    if(part&&body&&isProbeKit(kindOf(part))){
      const parent=body.object.parent?.name;
      if(parent===probeHead||parent===leadPair){
        const bend=parent===leadPair?cableHandle(body.object as T.Mesh<T.TubeGeometry>,body.point,camera.zoom):undefined;
        return {probe:part,bend,height:body.point.y};
      }
    }
    const screw=part&&screws.get(part);
    if(screw){
      const face=screwHit(screw,ray.ray,camera.zoom);
      if(face)return {dial:part,face};
    }
    if(part && kindOf(part)==='trimmer' && body?.object.name.startsWith('Rotor')) return {dial:part};
    if(part&&body?.instanceId!==undefined){
      const kind=kindOf(part);
      if(isStrip(kind)){
        const local=groups[part].worldToLocal(body.point.clone());
        // Grip the insulator to move the strip, or click a contact to wire it.
        if(kind==='maleHeader'?local.y<=2.55:body.object.name==='Socket housing'&&local.y<8.1&&Math.abs(local.z)>1.2)return part;
        return terminalId(part,stripPin(kind,body.instanceId));
      }
    }
    if(part&&kindOf(part)==='parcel')return part;
    if(part && current.parts[part].holes && body!.point.y>8.5) {
      if(nearby && byId.get(nearby)?.part===part && exposedWhenMounted(byId.get(nearby)!)) return nearby;
      return part;
    }
    return nearby || part;
  }
  return {controls,fit,showMat,update,positionLabels,
    environmentPanel(open:boolean){
      if(roomPanel!==open||(!open&&offset)){roomPanel=open;draw()}
    },
    nearest,snapSocket,pick,pickPart,uprightReaderAt,ground,position,
    waterTarget(e:PointerEvent,source:string){
      const hit=pickPart(e,source);
      if(hit&&['basil','waterTank'].includes(kindOf(hit)))return hit;
      for(const [key,p] of Object.entries(current.parts)){
        if(p.hidden||p.soilSeat||!groups[key]?.visible)continue;
        const spot=waterSpot(key,p);
        if(!spot)continue;
        const model=groups[key];
        model.updateWorldMatrix(true,false);
        const localRay=ray.ray.clone().applyMatrix4(new T.Matrix4().copy(model.matrixWorld).invert());
        const pt=localRay.intersectPlane(new T.Plane(new T.Vector3(0,1,0),-spot.y),new T.Vector3());
        if(!pt)continue;
        const dx=Math.abs(pt.x-spot.x),dz=Math.abs(pt.z-spot.z);
        if(kindOf(key)==='basil'?Math.hypot(dx,dz)<=spot.w:dx<=spot.w&&dz<=spot.d)return key;
      }
    },
    // Level changes leave the wire routes, firmware and mechanical state intact.
    updateWater(next:Layout){
      if(!loaded||current.parts===next.parts)return;
      current=next;
      if(rendered)rendered=next;
      for(const [id,tank] of tanks)if(tank.group.visible)tank.level(next.parts[id]);
      for(const [id,hose] of hoses)if(hose.group.visible)hose.shape(next,next.parts[id]);
      for(const [id,plant] of plants)if(plant.root.visible)plant.moisture(soilMoisture(next.parts[id]),next.parts[id].saucerMl);
      for(const [id,water] of rainHeads){
        const p=next.parts[id],room=next.physics?.room;
        if(!p||p.hidden)continue;
        const fork=kindOf(id)==='soilProbe';
        water.set(fork?(p.soilSeat?0:sensorValues('soilProbe',p)[0]):sensorValues('rainPlate',p,room)[0],
          !fork&&!!room?.rain&&!reduced.matches);
      }
      draw();
    },
    spill(id:string,ml:number,bottle=false){
      spills.add(current,id,ml,bottle&&!reduced.matches?700:0);
      draw();
    },
    pour(source:string,target:string,ml:number){
      const mat=target==='mat';
      if(mat)target=source;
      const bottle=bottles.get(source),p=current.parts[target];
      if(!bottle||!p||!groups[target]?.visible||reduced.matches)return;
      const spot=mat?{x:46,z:0,y:0}:waterSpot(target,p);
      if(!spot)return;
      const kind=kindOf(target);
      // Aim at the FC-28 electrode, clear of the gap between the tines.
      const end=groups[target].localToWorld(new T.Vector3(spot.x+(kind==='soilProbe'?7.18:0),spot.y,spot.z));
      stream??=waterStream(scene);
      const view=kind==='basil'?camera.getWorldDirection(new T.Vector3()):undefined;
      stream.play(groups[source],bottle,end,view,waterLeft(current.parts[source]),ml);
      draw();
    },
    routerLights(key:string,uplink:boolean,wps:boolean){
      const g=groups[key];
      if(!g?.visible||!current.parts[key]||(g.userData.uplink===uplink&&g.userData.wps===wps))return;
      g.userData.uplink=uplink;g.userData.wps=wps;
      showRouter(g,current.parts[key].router??routerDefaults(key),uplink,wps);
      draw();
    },
    previewCable(next:Layout,key:string){
      poseCable(groups[key],next,key);
      geometryChanged();
    },
    previewProbe(next:Layout,key:string){
      const kind=kindOf(key);
      if(!isProbeKit(kind))return;
      // Preview locally without rebuilding external wires or resetting a vehicle.
      poseProbe(groups[key],kind,next.parts[key],probeObstacles(next,key),soilAnchor(next,key));
      geometryChanged();
    },
    adjustTilt(next:Layout,key:string) {
      current=next;
      const lens=accessory(next,key,'ovLens');
      if(lens&&groups[lens]?.children.length)poseFlex(groups[lens],true,next.parts[key].tilt??0);
      geometryChanged();
    },
    adjustDial(next:Layout,key:string) {
      // A wiper change cannot alter jumper paths or socket positions.
      current=next;
      turnDial(key,kindOf(key)==='boost'?boostDial(next.parts[key].setpoint):next.parts[key].wiper??(kindOf(key)==='stepStick'?16:50));
      geometryChanged();
    },
    setPlaybackRate(rate:number){
      if(rate===playbackRate)return;
      playbackRate=rate;
      lastMotion=driveTime=performance.now();
      draw();
    },
    setQuality(mode:RenderQuality){
      if(mode===quality)return;
      quality=mode;
      renderer.setPixelRatio(ratioFor(fullRatio));
      renderer.shadowMap.needsUpdate=true;
      draw();
    },
    telemetry(){return {submissionMs,calls,triangles,fps:meter.fps(performance.now()),grip:arm?.root.visible?arm.grip():undefined};},
    viewCorners(){
      const dir=camera.getWorldDirection(new T.Vector3());
      return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>{
        const p=new T.Vector3(x,y,0).unproject(camera);
        return p.addScaledVector(dir,-p.y/dir.y);
      });
    },
    project(x:number,z:number){return screen(new T.Vector3(x,.5,z));},
    partPosition(id:string){return groups[id]?.position;},
    stepPaused(ms:number){
      if(playbackRate)return;
      if(!current.physics?.lineTrack)advanceDriveTime(ms,advanceDrive);
      pendingSteps+=ms;
      draw();
    },
    panTo(x:number,z:number){
      followKey='';
      const delta=new T.Vector3(x-controls.target.x,0,z-controls.target.z);
      camera.position.add(delta);controls.target.add(delta);
      limitView();controls.update();draw(true);
    },
    topView(){return controls.getPolarAngle()<.015;},
    followTarget(){return followKey;},
    focusPart(key:string){
      const p=current.parts[key];
      if(!p)return;
      const target=new T.Vector3(p.x,Math.min(60,topOf(key,p)/2),p.z);
      fleet.get(p.deck??key)?.root.localToWorld(target);
      camera.position.add(target).sub(controls.target);
      controls.target.copy(target);
      const [w,d]=boundsOf(key);
      camera.zoom=Math.min(controls.maxZoom,Math.min(width,height)/(Math.max(w,d)*2+70));
      limitView();camera.updateProjectionMatrix();controls.update();draw();
    },
    resetMotion(key?:string){
      if(!key)pendingSteps=0;
      if(!key||key===trackedVehicle()?.key)resetFollow();
      if(!key){
        lastMotion=driveTime=performance.now();
        if(beltDrives.size)resetBelts();
        arm?.reset();
      }
      for(const car of fleet.values()){
        if(key&&car.key!==key)continue;
        const drive=car.drive;
        resetRobot(car);
        car.drive=drive;
      }
      checkClearance();
      geometryChanged();
    },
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
    stepTrack(dt:number,readings?:PowerReading[]){
      if(!current.physics?.lineTrack){
        // A visible canvas uses only the display clock. Timer callbacks can
        // otherwise move the fleet past the next animation timestamp.
        if(hiddenCanvas)advanceTo(performance.now());
        return;
      }
      if(readings)readDrive(readings,true);
      advanceDrive(dt*1000);
    },
    motionState(){return {armContacts,vehicles:fleet as ReadonlyMap<string,Readonly<Vehicle>>,torque:arm?.root.visible?arm.torque():[]};},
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
    wireSpacing(index:number){
      if(!lines[index])return;
      function tube(line:typeof lines[number]){
        const {path,radius,tubularSegments}=line.geometry.parameters;
        let points=samplesByTube.get(line.geometry);
        if(!points){points=path.getSpacedPoints(tubularSegments);samplesByTube.set(line.geometry,points);}
        if(line.parent!==lines[index].parent){
          line.updateWorldMatrix(true,false);
          lines[index].updateWorldMatrix(true,false);
          const transform=lines[index].matrixWorld.clone().invert().multiply(line.matrixWorld);
          points=points.map(p=>p.clone().applyMatrix4(transform));
        }
        return {points,radius};
      }
      return wireClearance(tube(lines[index]),lines.filter((_,i)=>i!==index).map(tube));
    },
    highlightWires(indices:Set<number>,fault=false){
      let changed=false;
      lines.forEach(({material},i)=>{
        const tint=indices.has(i)?(fault?0xe74709:0x157c52):0;
        if(material.emissive.getHex()===tint)return;
        material.emissive.setHex(tint);
        changed=true;
      });
      if(changed)draw();
    },
    zoom(factor:number) {
      camera.zoom=T.MathUtils.clamp(camera.zoom*factor,controls.minZoom,controls.maxZoom);
      camera.updateProjectionMatrix();
      controls.update();
      cameraMoved();
    },
    pressButtons(pressed:ReadonlySet<string>) {
      for(const [key,caps] of buttonCaps) for(const cap of caps){
        const y=pressed.has(key)?(cap.userData.keycap?-(cap.userData.travel??.28):key.includes(':')?-.00043:-.00068):0;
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
          m.emissiveIntensity=powered&&carrierLamp(m.name,r,!!transmit,!!receive)?(m.name==='Flash lamp'?5:3):0;
        }
        draw();
      }
    },
    sensorLights(readings:ModuleReading[],powered:boolean){
      for(const s of readings){
        const lights=indicatorLights.get(s.key);
        if(!lights)continue;
        const {power,signal}=statusLevels(s,powered);
        for(const lamp of lights){
          const m=lamp.mesh.material;
          const level=Math.round(100*(m.name==='SensorPower'?power:signal))/100;
          if(m.emissiveIntensity===level*4)continue;
          m.emissiveIntensity=level*4;
          lamp.opacity=level*.78;
          draw();
        }
      }
    },
    peripheralLights(displays:{key:string;power:boolean}[],players:{key:string;powered:boolean;busy:boolean}[],running:boolean){
      function update(key:string,on:boolean){
        const lights=indicatorLights.get(key);
        if(!lights||!changed('peripheral:'+key,Number(on)))return;
        for(const {mesh} of lights)mesh.material.emissiveIntensity=on?4:0;
        draw();
      }
      for(const d of displays)update(d.key,running&&d.power);
      for(const player of players)update(player.key,running&&player.powered&&player.busy);
    },
    powerDevices(readings:PowerReading[],powered:boolean,waterEnabled=powered) {
      readDrive(readings,powered);
      if(beltDrives.size){
        if(!powered&&changed('belts',0)){resetBelts();if(current.arm)arm?.reset()}
        if(powered)changed('belts',1);
        for(const [key,drive] of beltDrives){
          const reading=readings.find(r=>r.key===key);
          const speed=powered?beltSpeed(reading?.rpm??0):0;
          if(drive.speed!==speed){drive.speed=speed;wakeMechanics()}
        }
      }
      if(openJets.size||flowing.size){
        const before=[...flowing].join('/');
        flowing.clear();
        if(waterEnabled)for(const r of readings)if(r.kind==='waterPump'){
          const route=pumpState(current,r.key,r);
          if(route.flow&&route.source){
            flowing.add(route.hose??r.key);flowing.add(route.source);
            if(route.target)flowing.add(route.target);
          }
        }
        if(before!==[...flowing].join('/'))draw();
      }
      for(const [key,shaft] of axles)if(shaft.rpm&&(!powered||!readings.some(r=>r.key===key)))shaft.rpm=0;
      if(driving())draw();
      if(fleet.size&&changed('vehicle',Number(powered))&&!powered){
        resetFollow();
        for(const car of fleet.values())resetRobot(car);
        geometryChanged();
      }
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
        if(r.kind==='driver'||r.kind==='lBridge'){
          const light=powered?Math.min(1,Math.sqrt((r.indicatorMa??0)/3.15)):0;
          if(!changed('driver:'+r.key,Math.round(light*1000)))continue;
          draw();
          for(const lamp of indicatorLights.get(r.key)??[]){
            lamp.mesh.material.emissiveIntensity=light*5;
            lamp.opacity=light*.94;
            lamp.diameter=4+light*3;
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
          for(const {mesh} of indicatorLights.get(r.key)??[]){
            const m=mesh.material;
            m.emissiveIntensity=Number(relayLamp(m.name,powered,r.power,r.enabled));
          }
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
    resetBoxes(){arm?.reset();resetBelts();},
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
        wakeMechanics();
      }
    },
    display(bus:LcdBus,frames:LcdFrames,enabled:boolean,dark:Set<string>) {
      for(const [key,paint] of surfaces) {
        if(paint(enabled && !!bus[key]&&!dark.has(key),frames[key])) draw();
      }
    },
    illuminate(board:boolean,external:Map<string,number>,failed:Set<string>,litBoards?:Set<string>,powered:string[]=[],drives?:import('../../boards/boardSignals.ts').BoardDrive[]) {
      for(const [key,paint] of matrices)paint(powered.includes(key)?drives?.find(d=>d.key===key)?.matrix??'':'');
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
        const level=lamp.board?Number(boardIndicatorOn(lamp.indicator,powered.includes(lamp.key),
          litBoards?.has(lamp.key)??board,drives?.find(b=>b.key===lamp.key)))
          :failed.has(lamp.key)?0:external.get(lamp.key)??0;
        const value=lamp.power*level;
        const tintChanged=!lamp.board&&changed('lens:'+lamp.key,String(current.parts[lamp.key]?.ledColor)+failed.has(lamp.key));
        if(tintChanged||lamp.material.emissiveIntensity!==value)draw();
        lamp.material.emissiveIntensity=value;
      }
    },
    dispose() {
      disposed=true;
      overlays.disconnect();
      drops?.dispose();
      abort.abort();
      clearTimeout(settling);
      cancelAnimationFrame(restoreFrame);
      cancelAnimationFrame(queued);
      clearTimeout(breezeTimer);
      observer.disconnect();
      controls.dispose();
      arm?.dispose();
      for(const geometry of resistorLeads.values())geometry.dispose();
      for(const lights of indicatorLights.values())for(const {halo} of lights)halo.material.dispose();
      falloff.dispose();
      redFalloff.dispose();
      release(scene);
      release(plug);
      environment.dispose();
      light.shadow.dispose();
      outline.dispose();
      disconnectCamera();
      previewFrame.dispose();
      renderer.dispose();
    },
  };
}
