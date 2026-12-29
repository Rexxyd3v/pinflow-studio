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
  import {irRemoteModel} from './src/circuit/scene/irRemoteModel.ts';
  window.render=async()=>{
    const group=irRemoteModel();
    const renderer=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});
    renderer.toneMapping=T.ACESFilmicToneMapping;
    renderer.toneMappingExposure=.85;
    const scene=new T.Scene(),light=new T.DirectionalLight(0xfff9ee,2);
    light.position.set(-70,180,60);
    scene.add(light,new T.HemisphereLight(0xffffff,0xb5bcc7,1.1),group);
    scene.environment=new T.PMREMGenerator(renderer).fromScene(new RoomEnvironment(),.04).texture;
    scene.environmentIntensity=.46;
    function shot(w,h,x,y,z,size){
      const c=new T.OrthographicCamera(-size/2,size/2,size*h/w/2,-size*h/w/2,.1,2200);
      const target=new T.Vector3(0,3,0);
      c.position.set(x,y,z).add(target);
      c.lookAt(target);
      renderer.setSize(w,h);
      renderer.render(scene,c);
      return renderer.domElement.toDataURL().split(',')[1];
    }
    const thumb=shot(360,280,-363,512,178,108);
    group.scale.setScalar(.001);
    group.name='21-key IR remote';
    const buffer=await new GLTFExporter().parseAsync(group,{binary:true});
    const loaded=await new GLTFLoader().parseAsync(buffer,'');
    const keys=new Set();
    loaded.scene.traverse(part=>{if(part.userData.keycap)keys.add(part.userData.keycap)});
    const size=new T.Box3().setFromObject(loaded.scene).getSize(new T.Vector3());
    if(keys.size!==21||Math.abs(size.z-.0855)>.0001)throw new Error('Invalid IR remote GLB');
    const file=await new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(reader.result.split(',')[1]);
      reader.onerror=reject;
      reader.readAsDataURL(new Blob([buffer]));
    });
    scene.remove(group);
    loaded.scene.scale.setScalar(1000);
    scene.add(loaded.scene);
    return {thumb,file,preview:shot(640,830,-112,510,314,70)};
  };
`},bundle:true,write:false,format:'iife'});
const browser=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader']});
try{
  const page=await browser.newPage();
  await page.addScriptTag({content:js.outputFiles[0].text});
  const {thumb,file,preview}=await page.evaluate(()=>window.render());
  mkdirSync('releases',{recursive:true});
  writeFileSync('public/parts/irRemote.png',Buffer.from(thumb,'base64'));
  writeFileSync('releases/IR-Remote.glb',Buffer.from(file,'base64'));
  writeFileSync('releases/IR-Remote.png',Buffer.from(preview,'base64'));
}finally{await browser.close();}
