// node scripts/prepare-radio-test.ts NetworkExtended [output folder]
import {readFileSync,writeFileSync,copyFileSync,mkdirSync,existsSync} from 'node:fs';
import {simulationSource} from '../src/preview/radio/radio.ts';
const name=process.argv[2]??'NetworkExtended';
if(!/^[A-Za-z0-9]+$/.test(name))throw new Error('Invalid fixture name');
const folder=process.argv[3]??'.verification/'+name;
mkdirSync(folder,{recursive:true});
const source=simulationSource(readFileSync('tests/fixtures/'+name+'/'+name+'.ino','utf8'));
writeFileSync(folder+'/'+name+'.ino',source.replace(/^[ \t]*#[ \t]*include[ \t]*[<"]SD\.h[>"]/m,
  ()=>readFileSync('src/storage/PinFlowSD.h','utf8')));
for(const file of ['PinFlowRadio.h','PinFlowESPNow.h','PinFlowBLEClient.h'])copyFileSync('scripts/'+file,folder+'/'+file);
// The SDK factory validates the base adapter byte for byte. The native
// simulator appends its UART and SD hooks at sketch build time.
copyFileSync('scripts/esp32-peripherals.c',folder+'/PinFlowPeripherals.c');
if(name==='EspMediaQA'){
  writeFileSync(folder+'/PinFlowPeripherals.c',['peripherals','uart','sd'].map(part=>readFileSync('scripts/esp32-'+part+'.c','utf8')).join('\n'));
}
const native=readFileSync('src-tauri/src/esp_cache.rs','utf8');
const names=native.match(/const SHIMS:[\s\S]*?=&\[([\s\S]*?)\];/)?.[1].match(/"[^"]+"/g)??[];
for(const raw of names)writeFileSync(folder+'/'+JSON.parse(raw)+'.h','#pragma once\n#include "PinFlowRadio.h"\n');
if(existsSync('tests/fixtures/'+name+'/LibraryProbe.cpp'))copyFileSync('tests/fixtures/'+name+'/LibraryProbe.cpp',folder+'/LibraryProbe.cpp');
