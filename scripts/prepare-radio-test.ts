// node scripts/prepare-radio-test.ts NetworkExtended [output folder]
import {readFileSync,writeFileSync,copyFileSync,mkdirSync,existsSync} from 'node:fs';
import {simulationSource} from '../src/preview/radio/radio.ts';
const name=process.argv[2]??'NetworkExtended';
if(!/^[A-Za-z0-9]+$/.test(name))throw new Error('Invalid fixture name');
const folder=process.argv[3]??'.verification/'+name;
mkdirSync(folder,{recursive:true});
writeFileSync(folder+'/'+name+'.ino',simulationSource(readFileSync('tests/fixtures/'+name+'/'+name+'.ino','utf8')));
for(const file of ['PinFlowRadio.h','PinFlowESPNow.h','PinFlowBLEClient.h'])copyFileSync('scripts/'+file,folder+'/'+file);
copyFileSync('scripts/esp32-peripherals.c',folder+'/PinFlowPeripherals.c');
const native=readFileSync('src-tauri/src/esp_cache.rs','utf8');
const names=native.match(/const SHIMS:[\s\S]*?=&\[([\s\S]*?)\];/)?.[1].match(/"[^"]+"/g)??[];
for(const raw of names)writeFileSync(folder+'/'+JSON.parse(raw)+'.h','#pragma once\n#include "PinFlowRadio.h"\n');
if(existsSync('tests/fixtures/'+name+'/LibraryProbe.cpp'))copyFileSync('tests/fixtures/'+name+'/LibraryProbe.cpp',folder+'/LibraryProbe.cpp');
