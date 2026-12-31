import test from 'node:test';
import assert from 'node:assert/strict';
import {EditorSessions} from '../src/editor/documentHistory.ts';

const at=(start:number)=>({start,end:start,direction:'none' as const,top:420,left:20});
test('switching boards and nested files preserves independent undo and selection',()=>{
  const sessions=new EditorSessions();
  const a=sessions.open('uno','src/a.h','x');
  a.record('xy',at(1),at(2),'insertText',1);
  a.record('xyz',at(2),at(3),'insertText',2);
  assert.equal(sessions.open('nano','src/a.h','xyz').travel(false,at(3)),undefined);
  assert.equal(sessions.open('uno','','xyz').travel(false,at(3)),undefined);
  const back=sessions.open('uno','src/a.h','xyz');
  assert.deepEqual(back.travel(false,at(3)),{text:'x',view:at(1)});
  assert.deepEqual(back.travel(true,at(1)),{text:'xyz',view:at(3)});
});
test('source replacement, reimport and new edits cannot replay stale text',()=>{
  const sessions=new EditorSessions();
  const a=sessions.open('uno','','x');
  a.record('xy',at(1),at(2),'insertText',1);
  a.travel(false,at(2));
  a.record('xz',at(1),at(2),'insertText',2);
  assert.equal(a.travel(true,at(2)),undefined);
  const replaced=sessions.open('uno','','new code');
  assert.equal(replaced.travel(false,at(0)),undefined);
  sessions.forget('uno');
  assert.notEqual(sessions.open('uno','','new code'),replaced);
});
