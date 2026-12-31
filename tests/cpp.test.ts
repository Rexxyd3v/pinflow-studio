import test from 'node:test';
import assert from 'node:assert/strict';
import * as Blockly from 'blockly';
import '../src/editor/blocks.ts';
import {cppWorkspace,importedBlockTypes} from '../src/editor/cppImport.ts';
import {generate} from '../src/editor/generator.ts';
import {sketchSymbols} from '../src/editor/cppSymbols.ts';
import {createProject,parseProject,restoreProject} from '../src/app/projects.ts';

const source=`#include <LiquidCrystal_I2C.h>
LiquidCrystal_I2C lcd(0x27, 16, 2);
void setup() {
  lcd.init();
  lcd.print("Ready; { }");
}
void loop() {
  long duty = map(analogRead(A0), 0, 1023, 0, 255);
  analogWrite(9, duty);
  if (duty > 64) { lcd.setCursor(0, 1); }
  delay(20);
}
`;

test('pasted C++ is exactly preserved by Blocks and project save/reopen',()=>{
  const sourceWorkspace=cppWorkspace(source);
  const w=new Blockly.Workspace();
  const p=createProject('LCD', 'uno', sourceWorkspace);
  restoreProject(w,parseProject(JSON.stringify(p)));
  const code=generate(w,'uno');
  assert.deepEqual(code.diagnostics,[]);
  assert.equal(code.code,source);
  assert.deepEqual(code.libraries,['LiquidCrystal_I2C']);
  const all=w.getAllBlocks(false);
  for(const type of importedBlockTypes) assert.ok(all.some(block=>block.type===type),type);
  all.find(block=>block.type==='pf_cpp_lcd')!.setFieldValue('"Changed"','ARGS');
  assert.equal(generate(w,'uno').code,source.replace('"Ready; { }"','"Changed"'));
  w.dispose();
});

test('helper definitions appear in the outline and editable Blocks, preserving parameters and calls',()=>{
  const code='// void fake() {}\nint forward(int);\nstruct X {void member() {}};\n'+
    'static unsigned long\n timer(int value) { return millis()+value; }\n'+
    'void flash(byte pin) { digitalWrite(pin,HIGH); }\nvoid setup(){ flash(4); } void loop(){}';
  assert.deepEqual(sketchSymbols(code).functions.map(f=>[f.name,f.line]),[['timer',4],['flash',6],['setup',7],['loop',7]]);
  const w=new Blockly.Workspace();
  restoreProject(w,parseProject(JSON.stringify(createProject('Helpers','nano',cppWorkspace(code)))));
  assert.equal(generate(w,'nano').code,code);
  assert.equal(w.getBlocksByType('pf_cpp_function',false).length,4);
  w.getBlocksByType('pf_cpp_call',false).find(b=>b.getFieldValue('NAME')==='digitalWrite')!.setFieldValue('pin,LOW','ARGS');
  assert.equal(generate(w,'nano').code,code.replace('pin,HIGH','pin,LOW'));
  w.dispose();
});

test('complex or incomplete C++ stays intact when loaded and emitted',()=>{
  for(const text of ['#if DEBUG\r\nvoid setup(){}\r\n#endif\r\n', 'void setup() { R"(})"; } void loop() {}',
    'void setup() { lcd.print("hi");', '', 'void setup() {}\nvoid loop(){}\n']) {
    const w=new Blockly.Workspace();
    Blockly.serialization.workspaces.load(cppWorkspace(text),w);
    assert.equal(generate(w,'uno').code,text);
    w.dispose();
  }
});

test('an executable statement at file scope is flagged before invoking the compiler',()=>{
  const w=new Blockly.Workspace();
  Blockly.serialization.workspaces.load(cppWorkspace('void setup(){}\nvoid loop(){}'),w);
  const first=w.getTopBlocks(false)[0].getInputTargetBlock('DO')!;
  const wait=w.newBlock('pf_wait'),num=w.newBlock('math_number');
  num.setFieldValue('25','NUM');
  wait.getInput('MS')!.connection!.connect(num.outputConnection!);
  first.nextConnection!.disconnect();
  first.nextConnection!.connect(wait.previousConnection!);
  const result=generate(w,'uno');
  assert.equal(result.code,'');
  assert.ok(result.diagnostics.some(d=>d.blockId===wait.id&&d.message.includes('inside setup()')));
  wait.previousConnection!.disconnect();
  first.getInput('DO')!.connection!.connect(wait.previousConnection!);
  assert.match(generate(w,'uno').code,/delay\(25\)/);
  w.dispose();
});
