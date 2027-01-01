import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {strict as assert} from 'node:assert';

export function sync(root, requested) {
  const file = name => resolve(root,name);
  const read = name => readFileSync(file(name),'utf8');
  const current = JSON.parse(read('package.json')).version;
  const version = requested || current;
  assert.match(version,/^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-beta\.[1-9]\d*)?$/);
  const changes = [];
  for (const name of ['package.json','package-lock.json','src-tauri/tauri.conf.json','src-tauri/Cargo.toml','src-tauri/Cargo.lock']) {
    const original = read(name);
    const count = name === 'package-lock.json' ? 2 : 1;
    const pattern = name.endsWith('json') ? /("version":\s*")[^"]+/g :
      /(name = "pinflow-studio"\r?\nversion = ")[^"]+/g;
    let hits=0;
    const next=original.replace(pattern,(match,prefix)=> ++hits<=count ? prefix+version : match);
    assert.ok(hits>=count,'Missing version field in '+name);
    if(name.endsWith('json')){
      const expected=JSON.parse(original);
      expected.version=version;
      if(count===2)expected.packages[''].version=version;
      assert.deepEqual(JSON.parse(next),expected);
    }
    if (!requested) assert.equal(original===next,true,'Version mismatch in '+name);
    else if(original!==next) changes.push([name,next]);
  }
  for (const [name,next] of changes) writeFileSync(file(name),next);
  return version;
}
if (resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const v=sync(process.cwd(), process.argv[2]);
  if(process.env.GITHUB_REF_TYPE==='tag')assert.equal(process.env.GITHUB_REF_NAME,'v'+v);
  console.log('PinFlow v'+v);
}
