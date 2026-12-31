import test from 'node:test';
import assert from 'node:assert/strict';
import {strFromU8,unzipSync} from 'fflate';
import {format} from '@wasm-fmt/clang-format';
import {sketchSymbols} from '../src/editor/cppSymbols.ts';
import {changeFile,buildSources,folderIndex,localHeaders,readSketchFolder} from '../src/editor/sketchFolder.ts';
import {compilerLocation,cppStyle,findText,matchPair,projectZip,replaceText} from '../src/editor/sourceTools.ts';

const code='#include "src/io/Pins.h"\n// #include "src/io/Pins.h"\nvoid setup() {}\n';
const folder={name:'Test',main:'Test.ino',files:{'src/io/Pins.h':'#include "Data.h"\n','src/io/Data.h':'#pragma once\n'}};
import {describe,fileIssues,foldRanges,indexDefinitions,wordAt} from '../src/editor/insights.ts';
test('renamed ZIP keeps the intended sketch even if a tab matches the destination',async()=>{
  const data=unzipSync(projectZip({...folder,main:'Entry.ino',files:{...folder.files,'Copy.ino':'void helper() {}'}},code));
  const imported=await readSketchFolder(Object.entries(data).map(([p,v])=>({
    webkitRelativePath:'Copy/'+p,size:v.length,text:async()=>strFromU8(v)
  })));
  assert.equal(imported.folder.main,'Entry.ino');
  assert.equal(imported.code,code);
  assert.equal(imported.folder.files['Copy.ino'],'void helper() {}');
  assert.deepEqual(buildSources(code,{...folder,files:{}}),{source:code,files:undefined});
});
test('editor warnings yield to errors and a namesake in a library opens no local header',()=>{
  const kit={...folder,files:{...folder.files,'Config.h':''}};
  const foreign='C:/Arduino/libraries/Another/src/Config.h:3:4: error: missing value';
  assert.equal(compilerLocation(foreign,kit.main,kit),undefined);
  assert.equal(compilerLocation('/external/Foo/Config.h:2:4: error: unknown',kit.main,kit),undefined);
  assert.equal(compilerLocation('C:/projects/Test/Config.h:2:4: error: bad',kit.main,kit)?.path,'Config.h');
  const log=[foreign,'Simulation/Config.h:2:4: warning: old','Simulation/Config.h:2:8: error: missing pin','Config.h:2:9: warning: second'].join('\n');
  assert.deepEqual([...fileIssues(log,'Config.h',kit)],[[2,{column:8,text:'error · missing pin',warning:false}]]);
});
test('symbol inspection indexes functions and shows help while skipping commented declarations',()=>{
  const s='// int ghost;\nconst int led = 13;\nvoid blink() {\n  digitalWrite(led, HIGH);\n  delay(1);\n}\n';
  const defs=indexDefinitions(s,'Test.ino');
  assert.ok(!defs.has('ghost'));
  assert.equal(defs.get('led')?.line,2);
  assert.equal(defs.get('blink')?.line,3);
  assert.match(describe(wordAt(s,s.indexOf('digital')+4)),/digitalWrite\(pin/);
  assert.equal(foldRanges(s,sketchSymbols(s)).get(2),5);
});

test('create, move and remove nested files without mutating the imported source',()=>{
  const added=changeFile(folder,code,folder.main,'new','src\\other\\Device.hpp');
  assert.equal(added.folder.files['src/other/Device.hpp'],'#pragma once\n');
  const moved=changeFile(added.folder,added.code,'src/io/Pins.h','rename','src/device/Board.h');
  assert.equal(moved.code,code.replace('src/io/Pins.h','src/device/Board.h'));
  assert.equal(moved.folder.files[moved.path],'#include "src/io/Data.h"\n');
  const removed=changeFile(moved.folder,moved.code,added.path,'delete','');
  assert.equal(removed.path,folder.main);
  assert.ok(!(added.path in removed.folder.files));
  assert.deepEqual(Object.keys(folder.files),['src/io/Pins.h','src/io/Data.h']);
});
test('project edits protect the entry point and reject conflicts and invalid paths',()=>{
  for(const name of ['../hidden.h','src//deeper.h','src/io/Pins.H','src/io/Pins.h/file.c','nul.h','src/tab.ino'])
    assert.throws(()=>changeFile(folder,code,folder.main,'new',name));
  assert.throws(()=>changeFile(folder,code,folder.main,'delete',''));
  assert.throws(()=>changeFile(folder,code,folder.main,'rename','Test.h'));
  assert.throws(()=>changeFile(folder,code,'src/io/Pins.h','rename','src/io/Data.h'));
});
test('ZIP contains the current draft and nested sources with exact relative paths',()=>{
  const data=unzipSync(projectZip(folder,code+'// µs'));
  assert.deepEqual(Object.keys(data).sort(),[folder.main,...Object.keys(folder.files)].sort());
  assert.equal(strFromU8(data[folder.main]),code+'// µs');
  assert.equal(strFromU8(data['src/io/Pins.h']),folder.files['src/io/Pins.h']);
});
test('nested main resolves siblings and parent headers without editing strings or comments',async()=>{
  const file=(p:string,text='')=>({webkitRelativePath:'Kit/'+p,size:text.length,text:async()=>text});
  const input='#include "Pins.h"\n# include "../include/Config.h"\n#include <Wire.h>\n// #include "Pins.h"\nconst char *s = "#include <Pins.h>";';
  const kit=await readSketchFolder([file('src/Kit.ino',input),file('src/Pins.h','#include "board/led.h"'),file('src/board/led.h'),file('include/Config.h')]);
  const out=buildSources(kit.code,kit.folder);
  assert.equal(out.source,input.replace('"Pins.h"','"src/Pins.h"').replace('../include','include'));
  assert.equal(kit.code,input);
  assert.ok(localHeaders(kit.folder,kit.folder.main).includes('Pins.h'));
  assert.deepEqual(folderIndex(kit.folder,input,kit.folder.main).libraries(sketchSymbols(input).headers),['Wire.h']);
});
test('compiler messages locate the project source, including staged entry points',()=>{
  const lookup=(s:string)=>compilerLocation(s,folder.main,folder);
  assert.deepEqual(lookup('C:\\Temp\\Sketch\\src\\io\\Pins.h:13:7: error: typo'),{path:'src/io/Pins.h',line:13,column:7});
  for(const entry of ['Simulation.ino','PinFlowSketch.ino','Test.ino']){
    assert.deepEqual(lookup('\x1b[36m/test/'+entry+':9: error\x1b[0m'),{path:'Test.ino',line:9,column:1});
  }
  assert.equal(lookup('C:\\Arduino\\Wire.h:15:3: error'),undefined);
  assert.equal(lookup('No compilation errors'),undefined);
});
test('find is literal and replace preserves dollar signs and case settings',()=>{
  const input='a[0] A[0] a[0]';
  assert.deepEqual(findText(input,'',false),[]);
  assert.deepEqual(findText(input,'a[0]',true),[0,10]);
  const matches=findText(input,'a[0]',false);
  assert.deepEqual(matches,[0,5,10]);
  assert.equal(replaceText(input,matches,4,'$&'),'$& $& $&');
  assert.equal(replaceText(input,matches,4,''),'  ');
});
test('brackets skip quoted text, comments and nested pairs',()=>{
  const s='{ call("}"); /* } */ if(a[1]) { } }';
  const masked=sketchSymbols(s).masked;
  assert.deepEqual(matchPair(masked,0),[0,s.length-1]);
  assert.deepEqual(matchPair(masked,s.length),[0,s.length-1]);
  assert.deepEqual(matchPair(masked,s.indexOf('[')),[s.indexOf('['),s.indexOf(']')]);
  assert.deepEqual(matchPair('(',1),[0]);
  assert.deepEqual(matchPair('([)]',0),[0]);
  assert.equal(matchPair(masked,s.indexOf('"')+1),undefined);
});
test('Arduino formatting preserves include order and properly indents bodies',()=>{
  const out=format('#include <Zed.h>\n#include <A.h>\nvoid setup(){digitalWrite(2,HIGH);}','main.cpp',cppStyle);
  assert.match(out,/Zed.h>\n#include <A.h>/);
  assert.match(out,/void setup\(\) \{\n  digitalWrite\(2, HIGH\);\n\}/);
  assert.equal(format(out,'main.cpp',cppStyle),out);
});
