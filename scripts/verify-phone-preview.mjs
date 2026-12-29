// Exercise the real layout at laptop and desktop sizes, including native view coordinates.
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
const {chromium}=createRequire(import.meta.url)('playwright-core');
const out=await build({stdin:{loader:'tsx',resolveDir:process.cwd(),contents:`
  import './src/styles/style.css';
  import './src/styles/studio.css';
  import {createRoot} from 'react-dom/client';
  import {WebPreview} from './src/preview/WebPreview';
  import {RadioNetwork} from './src/preview/radio/radio';
  const sim={air:new RadioNetwork(),keys:[],portFor:()=>undefined};
  createRoot(document.querySelector('.web-layout')).render(
    <WebPreview board="uno" layout={{parts:{}}} sim={sim} hidden={false} minimize={()=>{}} close={()=>{}}/>);
`},bundle:true,write:false,outdir:'out',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},
loader:{'.woff2':'dataurl','.woff':'dataurl','.svg':'dataurl','.png':'dataurl','.html':'text'}});
const browser=await chromium.launch({executablePath:process.env.PINFLOW_CHROMIUM});
try{
  const p=await browser.newPage({viewport:{width:1366,height:768}});
  p.setDefaultTimeout(5500);
  const errors=[];
  p.on('pageerror',error=>errors.push(error.message));
  await p.setContent('<div class="web-layout" style="height:calc(100vh - 152px);justify-content:flex-end"></div>');
  await p.evaluate(()=>{
    document.documentElement.dataset.theme='light';
    window.isTauri=true;
    window.commands=[];
    window.__TAURI_INTERNALS__={transformCallback:fn=>fn,invoke:async(cmd,data)=>{
      if(cmd==='browser_action')window.commands.push(data);
    }};
  });
  await p.addStyleTag({content:out.outputFiles.find(f=>f.path.endsWith('.css')).text});
  await p.addScriptTag({content:out.outputFiles.find(f=>f.path.endsWith('.js')).text});
  const btn=name=>p.getByRole('button',{name,exact:true});
  const pane=p.locator('.web-pane');
  const waitPaint=()=>p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  const shot=async name=>{
    if(!process.env.PINFLOW_PHONE_SHOTS)return;
    mkdirSync('.verification/phone',{recursive:true});
    await pane.screenshot({path:'.verification/phone/'+name+'.png'});
  };
  const separator=p.getByRole('separator');
  await separator.press('ArrowLeft');
  const savedWidth=(await pane.boundingBox()).width;
  await btn('Phone').click();
  for(const [w,h,theme] of [[1366,768,'light'],[1920,1080,'dark'],[1280,720,'light']]){
    await p.setViewportSize({width:w,height:h});
    await p.evaluate(value=>document.documentElement.dataset.theme=value,theme);
    await waitPaint();
    const device=p.locator('.device-frame');
    const box=await device.boundingBox(),stage=await p.locator('.device-stage').boundingBox();
    assert.equal((await pane.boundingBox()).width,428);
    assert.ok(Math.abs(box.height-Math.min(760,stage.height-28))<1);
    assert.ok(Math.abs(box.height/box.width-2)<.001);
    assert.ok(box.y>=stage.y&&box.y+box.height<=stage.y+stage.height);
    assert.deepEqual(await device.evaluate(el=>[el.offsetWidth,el.offsetHeight]),[380,760]);
    assert.equal(await p.locator('.web-divider,.window-grip,[title="Expand"],[title="Restore"]').count(),0);
    assert.equal(await p.locator('.phone-launcher button').count(),8);
    await shot('home-'+w);
  }
  await btn('Settings').click();
  await btn('Dusk').click();
  await shot('settings');
  await btn('Home').click();
  await btn('Browser').click();
  await shot('browser');
  const address=p.getByLabel('Web address');
  await address.fill('https://example.org/');
  await address.press('Enter');
  await p.waitForFunction(()=>commands.some(c=>c.action==='go'));
  const go=await p.evaluate(()=>commands.find(c=>c.action==='go'));
  assert.ok(Math.abs(go.bounds[2]/go.zoom-360)<1);
  await btn('Home').click();
  await btn('Recent apps').click();
  await p.locator('.desk-start').getByText('Chrome').click();
  assert.equal(await address.inputValue(),'https://example.org/');
  await p.setViewportSize({width:1366,height:768});
  await btn('Desktop').click();
  await p.waitForFunction(()=>commands.some(c=>c.action==='bounds'&&c.zoom===1));
  assert.equal((await pane.boundingBox()).width,savedWidth);
  assert.equal(await address.inputValue(),'https://example.org/');
  assert.equal(await p.evaluate(()=>commands.filter(c=>c.action==='go').length),1);
  assert.deepEqual(errors,[]);
  console.log('PASS: fixed phone, 3 viewport sizes, settings, recents, native scale, same browser session and restored desktop width');
}finally{await browser.close()}
