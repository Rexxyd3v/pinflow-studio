import {bundle,seal} from './update-pack.mjs';
import {generateKeyPairSync} from 'node:crypto';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {strict as assert} from 'node:assert';
import {gunzipSync} from 'node:zlib';
import {join} from 'node:path';
const root='.verification/update-test';
const files=['pinflow-studio-3d.exe','esp-sdk/manifest.json','tools/arduino-cli.exe','picsimlab_win64/lib/test.dll'];
const setup='PinFlow-Studio-Setup.exe';
mkdirSync(root,{recursive:true});
for(const file of files){
  mkdirSync(join(root,file,'..'),{recursive:true});
  writeFileSync(join(root,file),'fixture '+file);
}
writeFileSync(join(root,setup),'test setup');
const {privateKey:k,publicKey:p}=generateKeyPairSync('rsa',{modulusLength:3072});
const n=Buffer.from(p.export({format:'jwk'}).n,'base64url').toString('hex');
writeFileSync(root+'/key',n);
bundle(root,root,'0.2.1');
const secret=k.export({format:'der',type:'pkcs8'}).toString('base64');
seal(root,'0.2.1',n,secret);
assert.throws(()=>seal(root,'0.2.1','wrong',secret));
assert.throws(()=>seal(root,'0.2.2',n,secret));
const info=JSON.parse(readFileSync(root+'/PinFlow.update.json'));
const pack=readFileSync(root+'/PinFlow.files.gz');
for(const [i,f] of info.files.entries()){
  assert.equal(gunzipSync(pack.subarray(f.offset,f.offset+f.length)).toString(),'fixture '+files[i]);
}
console.log('Package, per-file decompression, signing and rejection checks passed.');
