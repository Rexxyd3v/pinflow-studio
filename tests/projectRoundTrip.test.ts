import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';
import * as Blockly from 'blockly';
import {blankProject} from '../src/app/session.ts';
import {parseProject,serializeProject,restoreProject} from '../src/app/projects.ts';
import {generate} from '../src/editor/generator.ts';
import {supportedBoards} from '../src/boards/boards.ts';

test('All bundled projects open with a supported board',()=>{
  const names=readdirSync('examples').filter(f=>f.endsWith('.pinflow.json'));
  assert.ok(names.length);
  for(const name of names){
    const project=parseProject(readFileSync('examples/'+name,'utf8'));
    assert.ok(supportedBoards.includes(project.board),name);
  }
});

test('Long sequential Wait blocks survive export and restore including numeric inputs',()=>{
  const ws=new Blockly.Workspace();
  Blockly.Events.disable();
  try{
    const setup=ws.newBlock('pf_setup');
    ws.newBlock('pf_loop');
    let conn=setup.getInput('DO')!.connection!;
    for(let i=0;i<256;i++){
      const next=ws.newBlock('pf_wait');
      const ms=ws.newBlock('math_number');
      ms.setFieldValue(1000,'NUM');
      next.getInput('MS')!.connection!.connect(ms.outputConnection!);
      conn.connect(next.previousConnection!);
      conn=next.nextConnection!;
    }
    const project={...blankProject(),workspace:Blockly.serialization.workspaces.save(ws),code:generate(ws,'uno').code};
    const copy=parseProject(serializeProject(project));
    restoreProject(ws,copy);
    assert.equal(ws.getBlocksByType('pf_wait').length,256);
    assert.equal(generate(ws,'uno').code,project.code);
  }finally{ws.dispose();Blockly.Events.enable();}
});

test('Save rejects invalid active or inactive workspaces before writing',()=>{
  const invalid={blocks:{languageVersion:0,blocks:[{type:'missing_block'}]}};
  assert.throws(()=>serializeProject({...blankProject(),workspace:invalid}),/unknown block/);
  assert.throws(()=>serializeProject({...blankProject(),sketches:{nano:{code:'',workspace:invalid}}}),/unknown block/);
});
