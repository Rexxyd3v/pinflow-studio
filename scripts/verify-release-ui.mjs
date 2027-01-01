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
    window.installed=[];
    window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{
      if(cmd==='release_started')return null;
      if(cmd==='check_release')return {tag:args.beta?'v0.3.0-beta.1':'v0.2.2',notes:'Changed files only.',size:120000000};
      if(cmd==='install_release'){window.installed.push(args.tag);return}
      if(cmd!=='download_release')throw Error(cmd);
      window.qaAttempts.push(args.tag);
      if(window.qaAttempts.length===1)throw 'Download interrupted.';
      args.progress.onmessage({done:500000,total:1000000,speed:120000,phase:'Downloading'});
      if(window.qaAttempts.length===2)await new Promise(r=>window.resume=r);
    }};
  });
  page.setDefaultTimeout(6500);
  await page.addScriptTag({content:js.outputFiles[0].text});
  const button=name=>page.getByRole('button',{name,exact:true});
  assert.ok(await page.getByRole('checkbox').isChecked());
  await button('Close').click();
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  const notice=page.locator('.release-toast');
  await notice.waitFor();
  assert.ok(await notice.evaluate(el=>getComputedStyle(el).position==='fixed'&&el.offsetLeft>innerWidth/2));
  await button('Review update').click();
  await page.getByText('Changed files only.').waitFor();
  await button('Skip this version').click();
  assert.equal(await page.evaluate(()=>localStorage.getItem('pinflow.skipRelease.stable')),'v0.2.2');
  await page.evaluate(()=>window.render(true));
  await page.getByRole('combobox').selectOption('beta');
  await button('Check now').click();
  await page.getByText('PinFlow v0.3.0-beta.1').waitFor();
  await button('Download').click();
  await page.getByText('Download interrupted.').waitFor();
  await button('Retry download').click();
  await page.getByText('Downloading · 50%').waitFor();
  await button('Continue working').click();
  await page.evaluate(()=>window.resume());
  await page.getByText('Ready to restart').waitFor();
  await button('Review update').click();
  assert.ok(await button('Restart to update').isDisabled());
  assert.deepEqual(await page.evaluate(()=>window.installed),[]);
  await page.evaluate(()=>window.render(false));
  await button('Restart to update').click();
  await page.waitForFunction(()=>window.installed.length===1);
  assert.deepEqual(await page.evaluate(()=>window.installed),['v0.3.0-beta.1']);
  console.log('Automatic notice, skip, beta, notes, progress, background download, blocked restart and retry passed.');
}finally{await browser.close();}
