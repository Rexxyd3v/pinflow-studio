// Run after building the frontend. Requires playwright-core and PINFLOW_CHROMIUM.
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright-core');
import {preview} from 'vite';
import {build} from 'esbuild';
import assert from 'node:assert/strict';
const v=await preview({preview:{host:'127.0.0.1',port:5421,open:false},logLevel:'error'});
console.log('server listening');
let browser;
try {
  browser=await chromium.launch({executablePath:process.env.PINFLOW_CHROMIUM,headless:true});
  const ctx=await browser.newContext();
  const errors=[];ctx.on('page',p=>p.on('pageerror',e=>{console.error(e.message);errors.push(e.message)}));
  const a=await ctx.newPage(),b=await ctx.newPage();
  const url=v.resolvedUrls.local[0];
  await a.goto(url);console.log('first tab');await a.locator('.file-name').first().waitFor({timeout:60000});
  await b.goto(url);console.log('second tab');await b.getByText('PinFlow Studio is already open.',{exact:false}).waitFor();
  await a.getByRole('button',{name:'Project menu'}).click();
  await a.getByLabel('Project name').fill('QA recovery');
  await a.waitForFunction(()=>JSON.parse(localStorage.getItem('pinflow.session.1')||'{}').name==='QA recovery');
  assert.equal(await b.locator('.file-name').count(),0);
  await a.close();console.log('first closed');await b.locator('.file-name').filter({hasText:'QA recovery'}).waitFor({timeout:45000});
  assert.ok(await b.evaluate(()=>navigator.locks.query().then(q=>q.held.some(l=>l.name==='pinflow.session.1'))));
  console.log('PASS editor lock, no competing mount and takeover on close');
  const js=await build({stdin:{resolveDir:process.cwd(),contents:`
    import {cardDirectory,readCardFile} from './src/storage/cardStorage.ts';
    import {packProject,unpackProject} from './src/app/portable.ts';
    import {blankProject} from './src/app/session.ts';
    import {place} from './src/circuit/bench.ts';
    import {SdBridge} from './src/storage/sdBridge.ts';
    window.checks={cardDirectory,readCardFile,packProject,unpackProject,blankProject,place,SdBridge};
  `},bundle:true,write:false});
  const tab=await ctx.newPage();
  await tab.route('http://localhost/test',r=>r.fulfill({contentType:'text/html',body:'<html></html>'}));
  await tab.goto('http://localhost/test');
  await tab.addScriptTag({content:js.outputFiles[0].text});
  const result=await tab.evaluate(async()=>{
    const {cardDirectory,readCardFile,packProject,unpackProject,blankProject,place,SdBridge}=window.checks;
    const p=blankProject(),id=crypto.randomUUID();
    p.circuit=place(p.circuit,'dfPlayer',{x:0,z:0});
    Object.assign(p.circuit.parts.dfPlayer,{usbInserted:true,usbDrive:id});
    await cardDirectory(id,{add:[new File(['track one'],'A.mp3')],folder:'MUSIC'});
    await cardDirectory(id,{add:[new File(['hello'],'root.txt')]});
    const pack=await packProject(p);
    const one=await unpackProject(pack),two=await unpackProject(pack);
    const oneId=one.circuit.parts.dfPlayer.usbDrive,twoId=two.circuit.parts.dfPlayer.usbDrive;
    const paths=await cardDirectory(oneId);
    const text=await (await readCardFile(paths.find(r=>r.name==='MUSIC/A.mp3'))).text();
    const sd=new SdBridge('espCam',true,console.warn);
    const request=(q)=>sd.request('254|'+q,{storageCards:new Map([['espCam:254',oneId]])});
    await request('B|0|');
    const str=async q=>new TextDecoder().decode(await request(q));
    const info=await request('S|0|/music');
    for(const [op,success] of [
      ['M|0|/data/logs',true],['M|0|/data/logs',true],['M|0|/root.txt',false],
      ['C|0|/data/logs/test.txt',true],['W|0|4142|/data/logs/test.txt',true],
      ['N|0|/data/logs/test.txt|/data/logs/NEW.txt',true],
      ['X|0|/DATA/logs',false],['D|0|/data/logs',false],['X|0|/data/logs/NEW.txt',false],
      ['D|0|/data/logs/new.txt',true],['D|0|/data/logs/new.txt',false],
      ['X|0|/data/logs',true],['X|0|/data',true],['X|0|/',false],['M|0|/../bad',false]
    ]){
      if((await request(op)!==null)!==success)throw Error('SD operation failed: '+op);
    }
    return {ids:new Set([id,oneId,twoId]).size,text,root:[await str('L|0|/'),await str('L|1|/')].sort(),directory:info?.[4],nested:await str('L|0|/MUSIC'),read:await str('R|0|/MUSIC/A.mp3')};
  });
  console.log(result);
  assert.deepEqual(result,{ids:3,text:'track one',root:['MUSIC','root.txt'],directory:1,nested:'MUSIC/A.mp3',read:'track one'});
  console.log('PASS IndexedDB USB archive and ESP SD bridge folder reads');
  assert.deepEqual(errors,[]);
}finally{await browser?.close();v.httpServer.close()}
