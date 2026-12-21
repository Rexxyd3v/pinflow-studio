// Run after npm run build. Provide a local thumbs-up test JPG as the optional argument.
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import {readFileSync,readdirSync} from 'node:fs';
import {resolve,extname} from 'node:path';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch({executablePath:process.env.PINFLOW_CHROMIUM});
try{
  const page=await browser.newPage();
  const policy=JSON.parse(readFileSync('src-tauri/tauri.conf.json','utf8')).app.security.csp;
  page.on('console',msg=>{if(msg.type()==='error')console.error(msg.text().slice(0,300));});
  await page.route('**/*',route=>{
    const {origin,pathname}=new URL(route.request().url());
    if(origin!=='http://localhost')return route.abort();
    if(pathname==='/')return route.fulfill({contentType:'text/html',headers:{'Content-Security-Policy':policy},body:'<html></html>'});
    if(pathname==='/hand.jpg')return route.fulfill({path:resolve(process.argv[2]),contentType:'image/jpeg'});
    if(!/^\/(assets|gestures)\/[\w.-]+$/.test(pathname))return route.abort();
    return route.fulfill({path:resolve('dist'+pathname),contentType:({'.wasm':'application/wasm','.js':'text/javascript'})[extname(pathname)]||'application/octet-stream'});
  });
  await page.goto('http://localhost/');
  const bundle=await build({stdin:{resolveDir:process.cwd(),contents:`
    import {packProject,unpackProject} from './src/app/portable.ts';
    import {createProject} from './src/app/projects.ts';
    import {place,emptyBench} from './src/circuit/bench.ts';
    import {cardDirectory,readCardFile} from './src/storage/cardStorage.ts';
    window.exercise=async()=>{
      let circuit=place(emptyBench(),'microSd',{x:0,z:0});
      circuit=place(circuit,'microSd2',{x:32,z:0});
      const ids=l=>Object.values(l.parts).flatMap(p=>p.cardId?[p.cardId]:[]);
      const [a,b]=ids(circuit);
      const data=new Uint8Array(3000000);data[2999999]=249;
      await cardDirectory(a,{add:[new File([data],'sound.mp3')]});
      await cardDirectory(b,{save:{card:b,name:'images',directory:true,blob:new Blob(),modified:1}});
      await cardDirectory(b,{save:{card:b,name:'images/test.txt',blob:new Blob(['saved']),modified:2}});
      const pack=await packProject({...createProject('Two cards','uno'),view:'circuit',circuit,code:'void loop(){}'});
      const restore=await unpackProject(pack);
      const [x,y]=ids(restore.circuit);
      const [song]=await cardDirectory(x);
      const rows=await cardDirectory(y);
      const file=await readCardFile(rows.find(r=>!r.directory));
      let rejected=0;
      for(const invalid of [pack.slice(0,-1),new Blob([pack.slice(0,-1),'!'])]){
        try{await unpackProject(invalid)}catch{rejected++}
      }
      await cardDirectory(x,{remove:'sound.mp3'});
      return [restore.code,new Set([a,b,x,y]).size,song.size,rows.length,await file.text(),rejected,(await cardDirectory(a)).length];
    };
  `},write:false,bundle:true,platform:'browser'});
  await page.evaluate(bundle.outputFiles[0].text);
  assert.deepEqual(await page.evaluate(()=>window.exercise()),['void loop(){}',4,3000000,2,'saved',2,1]);
  console.log('Portable project PASS');
  if(process.argv[2]){
    const worker=readdirSync('dist/assets').find(f=>/^gestures\.worker-.*\.js$/.test(f));
    assert.ok(worker);
    const name=await page.evaluate(async url=>{
      const hand=await createImageBitmap(await (await fetch('/hand.jpg')).blob());
      return new Promise((resolve,reject)=>{
        const w=new Worker(url);
        const timer=setTimeout(()=>reject(Error('Gesture model timeout')),18000);
        w.onerror=e=>reject(Error(e.message));
        w.onmessage=({data})=>{
          if(data.ready){w.postMessage(hand,[hand]);return;}
          clearTimeout(timer);w.terminate();
          if(data.error)reject(Error(data.error));
          else resolve(data.name);
        };
      });
    },'/assets/'+worker);
    assert.equal(name,'Thumb_Up');
    console.log('Local gesture model PASS',name);
  }
}finally{await browser.close();}
