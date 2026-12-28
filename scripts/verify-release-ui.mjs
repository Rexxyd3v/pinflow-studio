// Exercise the real dialog in a fresh browser profile without running setup.
import {createRequire} from 'node:module';
import {build} from 'esbuild';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright-core');
const js=await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
  import {createRoot} from 'react-dom/client';
  import {ReleaseNotice} from './src/app/ReleaseNotice.tsx';
  const root=createRoot(document.body);
  window.render=(blocked)=>root.render(<ReleaseNotice open blocked={blocked} close={()=>{}} review={()=>{}}/>);
  window.render(true);
`},jsx:'automatic',bundle:true,write:false});
const browser=await chromium.launch({channel:'msedge'});
try{
  const page=await browser.newPage();
  await page.route('http://localhost/**',r=>r.fulfill({contentType:'text/html',body:'<body></body>'}));
  await page.goto('http://localhost/');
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
  await page.getByRole('checkbox').check();
  const action=page.getByRole('button',{name:'Install v0.2.0'});
  await action.waitFor();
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
