// Exercise the real dialog in a fresh browser profile without running setup.
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright-core');
const js=await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
  import {createRoot} from 'react-dom/client';
  import {ReleaseNotice} from './src/app/ReleaseNotice.tsx';
  const root=createRoot(document.body);
  window.render=(blocked,open=true)=>root.render(<ReleaseNotice open={open} blocked={blocked}
    close={()=>window.render(blocked,false)} review={()=>window.render(blocked,true)}/>);
  window.render(true);
`},jsx:'automatic',bundle:true,write:false});
const browser=await chromium.launch({channel:'msedge'});
try{
  const page=await browser.newPage();
  await page.route('http://localhost/**',r=>r.fulfill({contentType:'text/html',body:'<body></body>'}));
  await page.goto('http://localhost/');
  await page.addStyleTag({content:readFileSync('src/styles/studio.css','utf8')});
  await page.evaluate(()=>{
    window.qaAttempts=[];
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd==='check_release')return 'v0.2.0';
      if(cmd!=='install_release')throw Error(cmd);
      window.qaAttempts.push(args.tag);
      if(window.qaAttempts.length===1)throw 'Download interrupted.';
    }};
  });
  await page.addScriptTag({content:js.outputFiles[0].text});
  assert.equal(await page.getByRole('checkbox').isChecked(),false);
  await page.getByRole('checkbox').check();
  const action=page.getByRole('button',{name:'Install v0.2.0'});
  await action.waitFor();
  await page.getByRole('button',{name:'Close'}).click();
  await page.evaluate(()=>{
    localStorage.setItem('pinflow.lastReleaseCheck',String(Date.now()-86400001));
    window.dispatchEvent(new Event('focus'));
  });
  const notice=page.locator('.release-toast');
  await notice.waitFor();
  assert.ok(await notice.evaluate(el=>getComputedStyle(el).position==='fixed'&&el.offsetLeft>innerWidth/2));
  await page.getByRole('button',{name:'Review update'}).click();
  await notice.waitFor({state:'hidden'});
  await action.waitFor();
  assert.deepEqual(await page.evaluate(()=>window.qaAttempts),[]);
  assert.ok(await action.isDisabled());
  await page.evaluate(()=>window.render(false));
  await action.click();
  await page.getByText('Download interrupted.').waitFor();
  await action.click();
  await page.getByText(/Setup opened/).waitFor();
  assert.deepEqual(await page.evaluate(()=>window.qaAttempts),['v0.2.0','v0.2.0']);
  assert.ok(await action.isDisabled());
  console.log('Update review, blocked project, interrupted download and retry passed.');
}finally{await browser.close();}
