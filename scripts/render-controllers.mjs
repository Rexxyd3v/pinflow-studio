// Run with playwright-core and Edge installed. The live scene generates the
// same meshes locally, so the optional GLB does not add to the desktop bundle.
import {createRequire} from 'node:module';
import {build} from 'esbuild';
import {mkdirSync,writeFileSync} from 'node:fs';
const {chromium}=createRequire(import.meta.url)('playwright-core');
const js=await build({stdin:{resolveDir:process.cwd(),contents:`
  import * as T from 'three';
  import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
  import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
  import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
  import {controllerModel} from './src/circuit/scene/controllerModels.ts';
  import {scaleExample,getSockets,lift} from './src/circuit/bench.ts';
  import {jumperCurve,jumperPath,flatRouter,wireEnd} from './src/circuit/flatWires.ts';
  import {hxModel,loadCellModel,scalePlateModel} from './src/circuit/scene/scaleModels.ts';
  import {moduleSizes} from './src/circuit/controllerModules.ts';
  window.render=async kind=>{
    const hx=kind==='hxAmp',cell=kind==='loadCell';
    const kit=kind==='scaleKit',plate=kit||kind==='scalePan'||kind==='scaleBase';
    const group=hx?hxModel():cell?loadCellModel():kit?new T.Group():plate?scalePlateModel(kind):controllerModel(kind);
    if(kit){
      const layout=scaleExample();
      layout.wires=layout.wires.slice(0,4);
      const base=layout.parts.scaleBase;
      for(const id of ['scaleBase','hxAmp','loadCell','scalePan']){
        const at=layout.parts[id],model=id==='hxAmp'?hxModel():id==='loadCell'?loadCellModel():scalePlateModel(id);
        model.position.set(at.x-base.x,lift(id,at),at.z-base.z);
        model.rotation.y=-(at.turn||0)*Math.PI/2;
        group.add(model);
      }
      getSockets(layout);
      const route=flatRouter(layout);
      for(const wire of layout.wires){
        const {points}=jumperPath(layout,wire,route);
        const tube=new T.Mesh(new T.TubeGeometry(jumperCurve(points),80,.5,12),new T.MeshStandardMaterial({color:wire.color}));
        tube.position.set(-base.x,0,-base.z);
        const {seat,length}=wireEnd(layout,wire,wire.b);
        const sleeve=new T.Mesh(new T.BoxGeometry(2.45,length,2.4),new T.MeshStandardMaterial({color:0x191920}));
        sleeve.position.set(seat.x-base.x,seat.y+length/2,seat.z-base.z);
        group.add(tube,sleeve);
      }
    }
    const w=plate?60:hx?12.3:cell?40:moduleSizes[kind][0],tft=kind==='tft';
    const boost=kind==='boost';
    const span=plate?146:hx?40:cell?106:boost?64:tft?78:kind==='lBridge'?80:kind==='tbBridge'?40:w*2.59;
    const renderer=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});
    renderer.toneMapping=T.ACESFilmicToneMapping;
    renderer.toneMappingExposure=.85;
    const scene=new T.Scene(),light=new T.DirectionalLight(0xfff9ee,2);
    light.position.set(-70,180,60);
    renderer.shadowMap.enabled=true;
    renderer.shadowMap.type=T.PCFShadowMap;
    group.traverse(n=>{if(n.isMesh){n.castShadow=!n.material.transparent&&n.name!=='Header legend';n.receiveShadow=true;}});
    light.castShadow=true;
    light.shadow.mapSize.setScalar(2048);
    Object.assign(light.shadow.camera,{left:-76,right:76,top:76,bottom:-76,near:1,far:300});
    light.shadow.normalBias=.035;
    light.shadow.bias=-.000035;
    scene.add(light,new T.HemisphereLight(0xffffff,0xb5bcc7,1.1),group);
    scene.environment=new T.PMREMGenerator(renderer).fromScene(new RoomEnvironment(),.04).texture;
    scene.environmentIntensity=.46;
    function shot(w,h,x,y,z,size){
      const c=new T.OrthographicCamera(-size/2,size/2,size*h/w/2,-size*h/w/2,.1,2200);
      const target=new T.Vector3(kind==='pcaPwm'?-3:cell?-6:0,kit?16:plate?5:kind==='lBridge'?10:kind==='pcaPwm'||cell||hx?5:boost?4:1,cell?-6:0);
      c.position.set(x,y,z).add(target);
      c.lookAt(target);
      renderer.setSize(w,h);
      renderer.render(scene,c);
      if(!renderer.info.render.calls)throw new Error('Empty preview');
      return renderer.domElement.toDataURL().split(',')[1];
    }
    const angle=plate?[-170,kit?196:295,252]:hx?[-90,371,192]:cell?[-211,290,245]:boost?[168,435,192]:null;
    const preview=angle?shot(900,700,...angle,span):shot(900,700,tft?320:-130,tft?222:kind==='lBridge'?218:350,tft?-183:kind==='lBridge'?230:195,span);
    const thumb=angle?shot(360,280,...angle,span):shot(360,280,tft?320:-130,tft?222:320,tft?-183:220,span);
    group.scale.setScalar(.001);
    group.name=kind;
    const buffer=await new GLTFExporter().parseAsync(group,{binary:true});
    const loaded=await new GLTFLoader().parseAsync(buffer,'');
    const size=new T.Box3().setFromObject(loaded.scene).getSize(new T.Vector3());
    if(size.x<w*.00198)throw new Error('Invalid controller GLB');
    const file=await new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(reader.result.split(',')[1]);
      reader.onerror=reject;
      reader.readAsDataURL(new Blob([buffer]));
    });
    return {thumb,file,preview};
  };
`},bundle:true,write:false,format:'iife'});
const browser=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader']});
try{
  const page=await browser.newPage();
  await page.addScriptTag({content:js.outputFiles[0].text});
  for(const kind of ['tbBridge','lBridge','pcaPwm','tft','boost','hxAmp','loadCell','scaleBase','scalePan','scaleKit'].filter(k=>process.argv.length===2||process.argv.slice(2).includes(k))){
  const {thumb,file,preview}=await page.evaluate(kind=>window.render(kind),kind);
  mkdirSync('releases',{recursive:true});
  if(kind!=='scaleKit')writeFileSync('public/parts/'+kind+'.png',Buffer.from(thumb,'base64'));
  writeFileSync('releases/'+kind+'.glb',Buffer.from(file,'base64'));
  writeFileSync('releases/'+kind+'.png',Buffer.from(preview,'base64'));
  }
}finally{await browser.close();}
