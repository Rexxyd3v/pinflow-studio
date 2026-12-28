// Run with the same headless Edge setup as render-logic.mjs.
import {createRequire} from 'node:module';
import {build} from 'esbuild';
import {writeFileSync} from 'node:fs';
const {chromium}=createRequire(import.meta.url)('playwright-core');
const js=await build({stdin:{resolveDir:process.cwd(),contents:`
  import * as T from 'three';
  import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
  import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
  import {exportCarrier} from './scripts/a4988-model.mjs';
  window.renderPart=async()=>{
    const data=await exportCarrier();
    const {scene:model}=await new GLTFLoader().parseAsync(data,'');
    model.scale.setScalar(1000);
    const glb=await new Promise(resolve=>{
      const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.readAsDataURL(new Blob([data]));
    });
    const scene=new T.Scene();
    const renderer=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});
    const pmrem=new T.PMREMGenerator(renderer);
    scene.environment=pmrem.fromScene(new RoomEnvironment(),.04).texture;
    scene.environmentIntensity=.53;
    renderer.toneMapping=T.ACESFilmicToneMapping;
    renderer.toneMappingExposure=.93;
    const camera=new T.OrthographicCamera(-16.95,16.95,13.1,-13.1,.1,230);
    scene.add(model,new T.HemisphereLight(0xffffff,0xcdddff,1.55));
    for(const [x,y,z,power] of [[-35,42,26,1.62],[14,23,-33,1.15],[4,6,26,.76]]){
      const light=new T.DirectionalLight(0xfffaf5,power);
      light.position.set(x,y,z);scene.add(light);
    }
    const show=(w,x,y,z)=>{
      renderer.setSize(w,w*3/4);camera.position.set(x,y,z);camera.lookAt(0,.38,0);
      renderer.render(scene,camera);return renderer.domElement.toDataURL();
    };
    const thumb=show(360,-57,65,48),front=show(960,-57,65,48),rear=show(800,18,-76,25);
    return {glb,thumb,front,rear,draws:renderer.info.render.calls,triangles:renderer.info.render.triangles};
  };
`},bundle:true,write:false});
const browser=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader']});
try{
  const page=await browser.newPage();
  await page.addScriptTag({content:js.outputFiles[0].text});
  const {glb,thumb,front,rear,draws,triangles}=await page.evaluate(()=>window.renderPart());
  const save=(file,url)=>writeFileSync(file,Buffer.from(url.split(',')[1],'base64'));
  save('PinFlow-3D/a4988.glb',glb);
  save('public/parts/stepStick.png',thumb);
  if(process.argv.includes('--proof')){
    save('.verification/gates/stepStick.png',front);
    save('.verification/gates/stepStickBack.png',rear);
  }
  console.log({draws,triangles});
}finally{await browser.close();}
