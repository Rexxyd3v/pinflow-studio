import {createHash,createPrivateKey,createPublicKey,sign,verify} from 'node:crypto';
import {readFileSync,writeFileSync,readdirSync,openSync,closeSync} from 'node:fs';
import {gzipSync,gunzipSync} from 'node:zlib';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {strict as assert} from 'node:assert';
import {sync} from './version.mjs';

const sha=data=>createHash('sha256').update(data).digest('hex');
const setup='PinFlow-Studio-Setup.exe';
const pack='PinFlow.files.gz';
const manifest='PinFlow.update.json';
const app='pinflow-studio-3d.exe';

// One independent gzip member per file. Unchanged files cost no network bytes.
export function bundle(unpacked,out,version){
  const files=[];
  let offset=0;
  const fd=openSync(join(out,pack),'w');
  function add(name,path){
    const raw=readFileSync(path);
    const member=gzipSync(raw,{level:6});
    writeFileSync(fd,member);
    files.push({name,offset,length:member.length,size:raw.length,hash:sha(raw)});
    offset+=member.length;
  }
  function walk(name,path){
    for(const f of readdirSync(path,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){
      const next=name+'/'+f.name;
      const full=join(path,f.name);
      if(f.isDirectory())walk(next,full);
      else if(f.isFile())add(next,full);
      else throw Error('Unsupported release input '+full);
    }
  }
  try{
    // Tauri restores the pre-bundle EXE after NSIS exits. Only the extracted
    // binary contains the exact bundle marker installed on users' machines.
    add(app,join(unpacked,app));
    for(const dir of ['esp-sdk','tools','picsimlab_win64'])walk(dir,join(unpacked,dir));
  }finally{closeSync(fd)}
  const exe=readFileSync(join(out,setup));
  const payload={tag:'v'+version,setup:{size:exe.length,hash:sha(exe)},files};
  writeFileSync(join(out,manifest),JSON.stringify(payload));
}

export function seal(out,version,modulus,secret){
  assert.ok(secret,'Set PINFLOW_SIGNING_KEY in GitHub Actions secrets before publishing.');
  const privateKey=createPrivateKey({key:Buffer.from(secret,'base64'),format:'der',type:'pkcs8'});
  const pub=createPublicKey(privateKey);
  const {n,e}=pub.export({format:'jwk'});
  assert.equal(e,'AQAB');
  assert.equal(Buffer.from(n,'base64url').toString('hex'),modulus.trim(),'Signing key mismatch');
  const path=join(out,manifest);
  const data=readFileSync(path);
  const info=JSON.parse(data);
  assert.equal(info.tag,'v'+version);
  assert.equal(info.setup.hash,sha(readFileSync(join(out,setup))));
  const archive=readFileSync(join(out,pack));
  let offset=0;
  for(const entry of info.files){
    assert.equal(entry.offset,offset);
    offset+=entry.length;
    const file=gunzipSync(archive.subarray(entry.offset,offset));
    assert.equal(file.length,entry.size);
    assert.equal(sha(file),entry.hash);
  }
  assert.equal(offset,archive.length);
  const signature=sign('sha256',data,privateKey);
  assert.ok(verify('sha256',data,pub,signature));
  writeFileSync(join(out,'PinFlow.update.sig'),signature);
}
if(resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [, ,action,out='releases',unpacked='.verification/unpacked']=process.argv;
  const version=sync(process.cwd());
  if(action==='pack')bundle(unpacked,out,version);
  else if(action==='sign')seal(out,version,readFileSync('src-tauri/update-key.hex','utf8'),process.env.PINFLOW_SIGNING_KEY);
  else throw Error('Expected pack or sign');
}
