// Compile tests/fixtures/CardBusQA to .verification/CardBusQA-{uno,nano} before running.
// Requires Playwright Core, Chromium and the project's development dependencies.
import {build} from 'esbuild';
import {mkdtempSync,readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {zipSync,strToU8} from 'fflate';
import {parseProject,serializeProject} from '../src/app/projects.ts';
const {chromium}=createRequire(import.meta.url)('playwright-core');
const worker=await build({entryPoints:['src/boards/avr/uno.worker.ts'],bundle:true,write:false});
const ui=await build({stdin:{contents:`
import {cardDirectory,readCardFile,persistCard} from './src/storage/cardStorage.ts';
import {CardFiles} from './src/storage/CardFiles.tsx';
import {createRoot} from 'react-dom/client';
import {createElement} from 'react';

window.render=layout=>createRoot(document.body).render(createElement(CardFiles,{layout}));
window.run=async({src,hex,ids})=>{
  const [a,b,c]=ids;
  const worker=new Worker(URL.createObjectURL(new Blob([src],{type:'text/javascript'})));

  const jobs=[];
  let out='';
  try{
    await new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>reject(Error('Timed out '+out)),12000);
      worker.onerror=e=>reject(Error(e.message));
      worker.onmessage=({data})=>{
        if(data.error)return reject(Error(data.error));
        if(data.spi?.call)return worker.postMessage({spi:{result:{id:data.spi.call.id,byte:255}}});
        if(data.save){jobs.push(persistCard(data.save));return;}
        if(!data.text)return;
        out+=data.text;
        if(out.includes('FAIL'))return reject(Error(out));
        if(!out.endsWith('\\n'))return;
        if(out.trim()==='PASS'){
          worker.postMessage({cards:[[10,a]]});
          worker.postMessage({cards:[[10,a],[9,c]],command:'C'});
        }else if(out.includes('SWAP PASS')){clearTimeout(timeout);resolve();}
      };
      worker.postMessage({hex,cards:[[10,a],[9,b]]});
    });
    await Promise.all(jobs);
  }finally{worker.terminate();}
  return out;
};
window.seed=async([a,b,c])=>{
  for(const [i,id] of [a,b,c].entries()){
    await cardDirectory(id,{add:[new File(['ABC'[i]],'ID.TXT')]});
  }
};
window.contents=async id=>{
  const rows=await cardDirectory(id);
  return Array.from(new Uint8Array(await (await readCardFile(rows.find(f=>f.name==='BLOCK.BIN'))).arrayBuffer()));
};
`,resolveDir:process.cwd()},bundle:true,write:false,jsx:'automatic',loader:{'.css':'empty'},define:{'process.env.NODE_ENV':'"production"'}});
function workbook(){
  const xml={
    '[Content_Types].xml':'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    '_rels/.rels':'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml':'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Test" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels':'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml':'<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1"><v>12345</v></c></row></sheetData></worksheet>'
  };
  return Buffer.from(zipSync(Object.fromEntries(Object.entries(xml).map(([k,v])=>[k,strToU8(v)]))));
}
for(const board of ['uno','nano']){
  const dir=mkdtempSync('.verification/card-browser-');
  const project=parseProject(readFileSync('examples/SDLog.pinflow.json','utf8'));
  const ids=Array.from({length:3},()=>crypto.randomUUID());
  project.circuit.parts.microSd.cardId=ids[0];
  const files={
    'BLOCK.BIN':Buffer.from(Array.from({length:1024},(_,i)=>i)),
    'longname-one.txt':Buffer.from('1 hello'),
    'longname-two.txt':Buffer.from('2 world'),
    'table.csv':Buffer.from('x,y\r\n"hello,there",12345\r\n'),
    'table.xlsx':workbook(),
    'music.mp3':readFileSync('public/audio/micro-servo.mp3')
  };
  const saved=serializeProject({...project,view:'circuit'});
  for(const restart of [false,true]){
    const browser=await chromium.launchPersistentContext(dir,{executablePath:process.env.PINFLOW_CHROMIUM||undefined,headless:true});
    try{
      const page=await browser.newPage();
      page.setDefaultTimeout(6000);
      page.on('pageerror',e=>console.error(e.message));
      await page.route('http://localhost/**',r=>r.fulfill({body:'<html><body></body></html>',contentType:'text/html'}));
      await page.goto('http://localhost/');
      await page.addScriptTag({content:ui.outputFiles[0].text});
      const layout=parseProject(saved).circuit;
      if(!restart)await page.evaluate(ids=>window.seed(ids),ids);
      await page.evaluate(l=>window.render(l),layout);
      if(!restart){
        await page.getByText('ID.TXT',{exact:true}).waitFor();
        await page.locator('input[type=file]').last().setInputFiles(Object.entries(files).map(([name,buffer])=>({name,buffer,mimeType:'application/octet-stream'})));
        await page.getByText('BLOCK.BIN',{exact:true}).waitFor();
        const hex=readFileSync('.verification/CardBusQA-'+board+'/CardBusQA.ino.hex','utf8');
        const result=await page.evaluate(args=>window.run(args),{ids,hex,src:worker.outputFiles[0].text});
        assert.equal(result.trim().replaceAll('\r',''),'PASS\nSWAP PASS');
        files['BLOCK.BIN'].set([42,0,255,13,10],510);
      }
      assert.deepEqual(Buffer.from(await page.evaluate(id=>window.contents(id),layout.parts.microSd.cardId)),files['BLOCK.BIN']);
      if(restart)for(const [name,bytes] of Object.entries(files)){
        await page.getByText(name,{exact:true}).click();
        if(name.startsWith('table.'))await page.getByText('12345',{exact:true}).waitFor();
        const done=page.waitForEvent('download');
        await page.getByLabel('Download file').click();
        const file=await done;
        assert.ok(readFileSync(await file.path()).equals(bytes),name);
        await page.getByTitle('All files').click();
      }
      console.log(board,restart?'reopen and six byte-exact downloads passed':'seek, overwrite, aliases, two readers and swap passed');
    }finally{await browser.close();}
  }
}
