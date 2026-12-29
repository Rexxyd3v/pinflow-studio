// Render the catalog directly from the simulator's loose components.
import {createRequire} from 'node:module';
import {build} from 'esbuild';
import {readFileSync,writeFileSync} from 'node:fs';
const {chromium}=createRequire(import.meta.url)('playwright-core');
const models={
  led:'led-red-5mm',rgb:'rgb-led-5mm',resistor:'resistor-220-ohm',
  diode:'diode-1n5822',capacitor:'capacitor-1uf',ldr:'ldr-gl5528',
  button:'tactile-pushbutton',trimmer:'trimmer-103',
  activeBuzzer:'buzzer-active',passiveBuzzer:'buzzer-passive'
};
const presets={rectifier:'1N4007',schottky:'1N5819',signalDiode:'1N4148'};
const js=await build({stdin:{resolveDir:process.cwd(),contents:`
  import * as T from 'three';
  import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
  import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
  import {transistorModel,signalDiodeModel} from './src/circuit/scene/semiconductors.ts';
  import {transistorKinds as kinds} from './src/electronics/transistors.ts';
  import {applyPrint} from './src/circuit/scene/partMarkings.ts';
  import {sensorKinds,sensors,isBareSensor} from './src/electronics/sensors.ts';
  import {sensorModel} from './src/circuit/scene/sensorModels.ts';
  import {fitFreeLeads} from './src/circuit/scene/freeLeadMesh.ts';
  const renderer=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});
  renderer.setSize(576,576);
  const loader=new GLTFLoader();
  let metalRoom;
  window.kinds=kinds;window.sensors=sensorKinds;
  window.draw=async ({kind,data,diode})=>{
    let model;
    if(sensorKinds.includes(kind))model=sensorModel(kind);
    else if(kind==='signalDiode')model=signalDiodeModel();
    else if(kinds.includes(kind))model=transistorModel(kind);
    else{
    const source=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
    model=(await loader.parseAsync(source.buffer,'')).scene;
    model.scale.setScalar(1000);
    if(diode)applyPrint(model,'diode')({diode});
    }
    const group=new T.Group();
    group.add(model);
    if(kind==='tcrt'){
      const optics=new T.Group();
      optics.add(model.clone());
      optics.rotation.z=Math.PI;
      optics.position.set(-8.6,sensors.tcrt.height,0);
      model.position.x=8.6;
      group.add(optics);
    }
    if(!sensorKinds.includes(kind)||isBareSensor(kind))fitFreeLeads(group,diode?'diode':kind,{diode},false);
    const scene=new T.Scene();
    scene.add(group);
    const camera=new T.OrthographicCamera(-1,1,1,-1,.1,300);
    const mq=kind==='gasSmoke'||kind==='gasAir';
    if(kind==='joystick')camera.position.set(110,85,-41);
    else if(kind==='tcrt')camera.position.set(-6,140,23);
    else if(kind==='soilProbe'||kind==='rainPlate')camera.position.set(29,129,47);
    else if(mq)camera.position.set(-73,73,-54);
    else if(kind==='pir')camera.position.set(-42,53,101);
    else if(kind==='dhtBlue')camera.position.set(24,125,47);
    else if(sensorKinds.includes(kind))camera.position.set(-36,isBareSensor(kind)?37:98,kind==='obstacle'||kind==='soundMic'?-77:79);
    else if(kinds.includes(kind))camera.position.set(-40,kind==='t2222can'?47:34,96);
    else camera.position.set(-30,kind==='ldr'?90:55,85);
    camera.lookAt(0,0,0);
    camera.updateMatrixWorld();
    group.updateMatrixWorld();
    const box=new T.Box3();
    group.traverseVisible(node=>{
      if(!node.isMesh)return;
      const matrix=camera.matrixWorldInverse.clone().multiply(node.matrixWorld);
      const attr=node.geometry.attributes.position;
      const point=new T.Vector3();
      for(let i=0;i<attr.count;i++)box.expandByPoint(point.fromBufferAttribute(attr,i).applyMatrix4(matrix));
    });
    const center=box.getCenter(new T.Vector3()),size=box.getSize(new T.Vector3());
    const scale=Math.max(size.x,size.y)*.55;
    camera.left=center.x-scale;camera.right=center.x+scale;
    camera.bottom=center.y-scale;camera.top=center.y+scale;
    camera.updateProjectionMatrix();
    scene.add(new T.HemisphereLight(0xffffff,0xccddff,2.2));
    const key=new T.DirectionalLight(0xfffaf4,2.2);
    key.position.set(-20,80,18);scene.add(key);
    const rim=new T.DirectionalLight(0xdcefff,1.6);
    rim.position.set(22,33,-29);scene.add(rim);
    if(sensorKinds.includes(kind)){
      renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=.9;
      key.intensity=2.05;rim.intensity=.64;
      scene.children.find(n=>n.isHemisphereLight).intensity=1.42;
    }else renderer.toneMapping=T.NoToneMapping;
    if(mq||kind==='tcrt'){
      // Match the reflections on the workbench even in the catalog thumbnails.
      if(!metalRoom){
        const room=new RoomEnvironment(),pmrem=new T.PMREMGenerator(renderer);
        metalRoom=pmrem.fromScene(room,.04);
        pmrem.dispose();room.dispose();
      }
      scene.environment=metalRoom.texture;scene.environmentIntensity=.46;
      renderer.toneMappingExposure=.85;
      key.position.set(-70,180,60);key.intensity=2;rim.intensity=0;
      scene.children.find(n=>n.isHemisphereLight).intensity=1.1;
    }
    renderer.render(scene,camera);
    if(kind==='tcrt')return renderer.domElement.toDataURL();
    const icon=document.createElement('canvas');
    icon.width=icon.height=192;
    const context=icon.getContext('2d');
    context.imageSmoothingQuality='high';
    context.drawImage(renderer.domElement,0,0,192,192);
    return icon.toDataURL();
  };
`},bundle:true,write:false});
const browser=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader']});
try{
  const page=await browser.newPage();
  await page.addScriptTag({content:js.outputFiles[0].text});
  const extra={rectifier:'diode-do41',signalDiode:null,schottky:'diode-do41'};
  for(const kind of await page.evaluate(()=>window.kinds))extra[kind]=null;
  const sensors=Object.fromEntries((await page.evaluate(()=>window.sensors)).map(k=>[k,null]));
  const all={...models,...extra,...sensors};
  const only=process.argv.find(arg=>arg.startsWith('--only='))?.slice('--only='.length);
  if(only&&!Object.hasOwn(all,only))throw new Error('Unknown render target: '+only);
  const selection=only?{[only]:all[only]}:process.argv.includes('--mq')?{gasSmoke:null,gasAir:null}:process.argv.includes('--sensors')?sensors:process.argv.includes('--semiconductors')?extra:all;
  for(const [kind,file] of Object.entries(selection)){
    const data=file?readFileSync('PinFlow-3D/'+file+'.glb').toString('base64'):'';
    const url=await page.evaluate(input=>window.draw(input),{kind,data,diode:presets[kind]});
    writeFileSync('public/parts/'+kind+'.png',Buffer.from(url.split(',')[1],'base64'));
  }
}finally{await browser.close();}
