// Generate the shared PDIP mesh and all catalogue images from its runtime GLB.
import {createRequire} from 'node:module';
import {build} from 'esbuild';
import {writeFileSync} from 'node:fs';
const {chromium}=createRequire(import.meta.url)('playwright-core');
const js=await build({stdin:{resolveDir:process.cwd(),contents:`
  import * as T from 'three';
  import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
  import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
  import {exportPackage} from './scripts/logic-package.mjs';
  import {markedLogicPackage,formLogicLeads} from './src/circuit/scene/logicPackage.ts';
  import {logicKinds,logicChips} from './src/electronics/logicIC.ts';
  window.renderChips=async()=>{
    const templates={},glbs={};
    for(const pins of [14,16]){
      const data=await exportPackage(pins);
      const {scene:base}=await new GLTFLoader().parseAsync(data,'');
      base.scale.setScalar(1000);
      templates[pins]=base;
      glbs[pins]=await new Promise(resolve=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(reader.result);
        reader.readAsDataURL(new Blob([data]));
      });
    }
    const scene=new T.Scene();
    const renderer=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});
    const pmrem=new T.PMREMGenerator(renderer);
    scene.environment=pmrem.fromScene(new RoomEnvironment(),.04).texture;
    scene.environmentIntensity=.48;
    renderer.toneMapping=T.ACESFilmicToneMapping;
    renderer.toneMappingExposure=.85;
    const camera=new T.OrthographicCamera(-11.6,11.6,8.7,-8.7,.1,200);
    camera.position.set(-22,49,69);camera.lookAt(0,.24,0);
    scene.add(new T.HemisphereLight(0xffffff,0xcdddff,1.55));
    for(const [x,y,z,power] of [[-35,42,26,1.62],[14,23,-33,1.15],[4,6,26,.76]]){
      const light=new T.DirectionalLight(0xfffaf5,power);
      light.position.set(x,y,z);scene.add(light);
    }
    const thumbs={};
    for(const kind of logicKinds){
      const group=markedLogicPackage(templates[logicChips[kind].count],kind);
      scene.add(group);
      const legs=group.getObjectByName('TinLeads');
      if(!legs?.morphTargetInfluences?.length)throw Error('Missing formed pin profile');
      renderer.setSize(360,270);
      renderer.render(scene,camera);
      thumbs[kind]=renderer.domElement.toDataURL();
      if(kind==='cd4017be'){
        renderer.setSize(960,720);
        renderer.render(scene,camera);
        thumbs.counter=renderer.domElement.toDataURL();
      }
      if(kind==='sn74hc02n'){
        renderer.setSize(960,720);
        renderer.render(scene,camera);
        thumbs.detail=renderer.domElement.toDataURL();
        formLogicLeads(group,true);
        renderer.render(scene,camera);
        thumbs.formed=renderer.domElement.toDataURL();
      }
      scene.remove(group);
    }
    renderer.dispose();
    return {thumbs,glbs};
  }
`},bundle:true,write:false});
const browser=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader']});
try{
  const page=await browser.newPage();
  page.on('console',m=>console.log(m.text()));
  await page.addScriptTag({content:js.outputFiles[0].text});
  const {glbs,thumbs}=await page.evaluate(()=>window.renderChips());
  const save=(file,url)=>writeFileSync(file,Buffer.from(url.split(',')[1],'base64'));
  save('PinFlow-3D/74hc-pdip14.glb',glbs[14]);
  save('PinFlow-3D/cd4000-pdip16.glb',glbs[16]);
  for(const [id,url] of Object.entries(thumbs)){
    if(id==='formed'||id==='detail'||id==='counter'){
      if(process.argv.includes('--proof'))save('.verification/gates/'+id+'.png',url);
    }else save('public/parts/'+id+'.png',url);
  }
}finally{await browser.close();}
