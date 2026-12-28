// Render catalogue thumbnails from the same meshes and AVR frames used in Circuit.
import {createRequire} from 'node:module';
import {build} from 'esbuild';
import {readFileSync,writeFileSync} from 'node:fs';
const {chromium}=createRequire(import.meta.url)('playwright-core');
const js=await build({stdin:{resolveDir:process.cwd(),contents:`
  import * as T from 'three';
  import {oledModule,oledSurface} from './src/circuit/scene/oled.ts';
  window.draw=({kind,pixels})=>{
    const scene=new T.Scene();
    const renderer=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});
    renderer.setSize(448,448);
    const group=oledModule(kind);
    scene.add(group);
    const camera=new T.OrthographicCamera(-19,19,19,-19,.1,300);
    camera.position.set(-21,78,49);camera.lookAt(0,1,0);
    scene.add(new T.HemisphereLight(0xffffff,0xccddff,1.95));
    const main=new T.DirectionalLight(0xfffaf4,2.2);
    main.position.set(-20,80,18);scene.add(main);
    const rim=new T.DirectionalLight(0xdcefff,1.6);
    rim.position.set(22,33,-29);scene.add(rim);
    oledSurface(group)(true,{oled:{pixels:new Uint8Array(pixels),contrast:255}});
    renderer.render(scene,camera);
    const url=renderer.domElement.toDataURL();
    renderer.dispose();
    return url;
  };
`},bundle:true,write:false});
const browser=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader']});
try{
  const page=await browser.newPage();
  await page.addScriptTag({content:js.outputFiles[0].text});
  for(const kind of ['oled','oledSpi']){
    const pixels=[...readFileSync('.verification/'+kind+'.pixels')];
    const url=await page.evaluate(data=>window.draw(data),{kind,pixels});
    writeFileSync('public/parts/'+kind+'.png',Buffer.from(url.split(',')[1],'base64'));
  }
}finally{await browser.close();}
