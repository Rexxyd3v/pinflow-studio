import test from 'node:test';
import assert from 'node:assert/strict';
import * as Blockly from 'blockly';
import '../src/editor/blocks.ts';
import {cppWorkspace,importedBlockTypes} from '../src/editor/cppImport.ts';
import {generate} from '../src/editor/generator.ts';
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

test('complex or incomplete C++ stays intact when loaded and emitted',()=>{
  for(const text of ['#if DEBUG\r\nvoid setup(){}\r\n#endif\r\n', 'void setup() { R"(})"; } void loop() {}',
    'void setup() { lcd.print("hi");', '', 'void setup() {}\nvoid loop(){}\n']) {
    const w=new Blockly.Workspace();
    Blockly.serialization.workspaces.load(cppWorkspace(text),w);
    assert.equal(generate(w,'uno').code,text);
    w.dispose();
  }
});
