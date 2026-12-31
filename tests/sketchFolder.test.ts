import test from 'node:test';
import assert from 'node:assert/strict';
import {readSketchFolder,buildSources,folderIndex,localHeaders,validateFolder} from '../src/editor/sketchFolder.ts';
import {createProject,parseProject} from '../src/app/projects.ts';
import {completions} from '../src/editor/completions.ts';

function file(path:string,code=''){
  return {webkitRelativePath:'Lamp/'+path,size:code.length,text:async()=>code};
}
test('folder entry, subfolders, sibling includes and additional Arduino tabs round-trip per board',async()=>{
  const {folder,code}=await readSketchFolder([
    file('Extra.ino','void helper(){}'),file('src/driver/pin.h','#define PIN 4\r\n'),
    file('src/driver/pin.cpp','#include "pin.h"'),file('Lamp.ino','#include "src/driver/pin.h"'),
    file('build/stale.cpp'),file('.git/objects/test.h'),file('README.md'),
  ]);
  assert.equal(folder.main,'Lamp.ino');
  assert.equal(folder.files['src/driver/pin.h'],'#define PIN 4\n');
  assert.equal(Object.keys(folder.files).length,3);
  assert.deepEqual(localHeaders(folder,'src/driver/pin.cpp'),['pin.h']);
  const line='#include "src/d';
  assert.equal(completions(line,line.length,'uno',localHeaders(folder,folder.main))!.items[0].label,'src/driver/pin.h');
  const project={...createProject('Lamp','uno'),activePart:'uno',folder,code,sketches:{nano:{code,folder}}};
  const loaded=parseProject(JSON.stringify(project));
  assert.deepEqual(loaded.folder,folder);
  assert.deepEqual(loaded.sketches?.nano.folder,folder);
  assert.deepEqual(buildSources(code,loaded.folder),{source:code,files:folder.files});
  assert.equal(buildSources(code).files,undefined);
});
test('src/main.cpp is compiled separately, header-only folders receive a blank sketch',async()=>{
  const {folder,code}=await readSketchFolder([file('src/main.cpp','void setup(){} void loop(){}'), file('include/config.hpp')]);
  assert.equal(folder.main,'src/main.cpp');
  assert.deepEqual(localHeaders(folder,folder.main),['config.hpp']);
  assert.equal(buildSources(code,folder).files?.['src/main.cpp'],code);
  assert.match((await readSketchFolder([file('a.h')])).code,/void setup/);
});

test('a single wrapped sketch retains its own src directory and same-name .ino',async()=>{
  const {folder}=await readSketchFolder([file('LampKit/Extra.ino'),file('LampKit/LampKit.ino'),file('LampKit/src/ui/screen.h')]);
  assert.equal(folder.main,'LampKit.ino');
  assert.deepEqual(localHeaders(folder,folder.main),['src/ui/screen.h']);
});
test('an unrecognized nested sketch cannot turn into a successful blank firmware build',async()=>{
  await assert.rejects(readSketchFolder([file('firmware/Lamp.ino','void setup(){} void loop(){}'),
    file('include/Config.h')]),/firmware\/Lamp\.ino/);
});
test('unrelated examples and file-local functions do not leak into sketch completions',async()=>{
  const {folder,code}=await readSketchFolder([file('Lamp.ino'),file('src/io.cpp',
    'static void internal(){}\nvoid blinkLed(){}'),file('examples/Other/Other.ino',
    '#include <Unused.h>\nvoid otherHelper(){}')]);
  const index=folderIndex(folder,code,folder.main);
  assert.deepEqual(index.helpers,['blinkLed']);
  assert.deepEqual(index.libraries([]),[]);
});
test('invalid paths, binary content, duplicate names and oversized selections are rejected',async()=>{
  for(const path of ['../a.h','/abs.h','a\\x.hpp','x:stream.h','cfg/COM1.h','x.exe'])
    assert.throws(()=>validateFolder({main:'a.ino',name:'x',files:{[path]:''}}));
  await assert.rejects(readSketchFolder([file('x.h'),file('X.h')]));
  await assert.rejects(readSketchFolder([file('x.h','a\0b')]));
  await assert.rejects(readSketchFolder([{...file('x.h'),size:3*1024*1024}]));
  await assert.rejects(readSketchFolder([file('readme.md')]));
});

test('other files supply helper completions and external library dependencies without indexing local headers as packages',async()=>{
  const {folder,code}=await readSketchFolder([
    file('Lamp.ino','#include "settings.h"'),file('settings.h','#include <Wire.h>'),
    file('src/hw/io.cpp','#include "io.h"\nvoid showState(){}'),file('src/hw/io.h'),
  ]);
  const index=folderIndex(folder,code,folder.main);
  assert.deepEqual(index.libraries(['settings.h','SPI.h']),['Wire.h','SPI.h']);
  assert.equal(completions('showS',5,'uno',[],false,undefined,index.helpers)?.items[0].text,'showState()');
});
