import test from 'node:test';
import assert from 'node:assert/strict';
import {sketchEdit} from '../src/editor/codeEditing.ts';
import {sketchSymbols} from '../src/editor/cppSymbols.ts';

// One marker denotes a caret and two markers bound a selection.
function key(marked:string,pressed:string,shift=false){
  const start=marked.indexOf('|'),last=marked.lastIndexOf('|');
  const code=marked.replaceAll('|','');
  const edit=sketchEdit(code,start,last===start?start:last-1,pressed,shift,sketchSymbols(code));
  if(!edit)return;
  const result=code.slice(0,edit.from)+edit.text+code.slice(edit.to);
  return result.slice(0,edit.start)+'|'+(edit.end>edit.start?result.slice(edit.start,edit.end)+'|':'')+result.slice(edit.end);
}

test('paired delimiters put the caret inside and respect a second closer and paired Backspace',()=>{
  for(const [open,close] of [['(',')'],['[',']'],['{','}']]){
    const mid='a'+open+'|'+close;
    assert.equal(key('a|',open),mid);
    assert.equal(key(mid,close),'a'+open+close+'|');
    assert.equal(key(mid,'Backspace'),'a|');
    assert.equal(key('a|x|',open),'a'+open+'|x|'+close);
  }
  assert.equal(key('digitalWrite(13, HIGH|)',')'),'digitalWrite(13, HIGH)|');
  assert.equal(key('f(|)','('),'f((|))');
  assert.equal(key('a|name','('),undefined);
});

test('typing inside comments and literals remains native, including unfinished and raw strings',()=>{
  for(const source of ['// abc|','/*| */','/* text\n|','"hello|','"a|b"',"'|'",'R"doc(\n|)doc"','"abc\\"|']){
    assert.equal(key(source,'{'),undefined,source);
  }
  assert.equal(key('/* done */|','('),'/* done */(|)');
  assert.equal(key('"done"|','['),'"done"[|]');
  assert.equal(key('// (|)','Backspace'),undefined);
});

test('Enter carries indentation, splits brace pairs and skips commented or quoted braces',()=>{
  assert.equal(key('void loop() {|}','Enter'),'void loop() {\n  |\n}');
  assert.equal(key('  if(x) {  | }','Enter'),'  if(x) {  \n    |\n  }');
  assert.equal(key('  fn(|);','Enter'),'  fn(\n    |\n  );');
  assert.equal(key('  x();|','Enter'),'  x();\n  |');
  assert.equal(key('  // {|','Enter'),'  // {\n  |');
  assert.equal(key('  foo("{");|','Enter'),'  foo("{");\n  |');
  assert.equal(key('\tif (x) {|','Enter'),'\tif (x) {\n\t\t|');
  assert.equal(key('if(x){\n  f();\n  |\n}','}'),'if(x){\n  f();\n}|');
  assert.equal(key('if(x){\n  |','}'),'if(x){\n}|');
});

test('Tab and Shift+Tab handle selections, trailing newlines and indentation without touching siblings',()=>{
  assert.equal(key(' |x','Tab'),'  |x');
  assert.equal(key('    |x','Tab',true),'  |x');
  assert.equal(key('    |x','Backspace'),'  |x');
  assert.equal(key('a\n|b\nc\n|d','Tab'),'a\n  |b\n  c\n|d');
  assert.equal(key('a\n  |b\n  c\n|d','Tab',true),'a\n|b\nc\n|d');
  assert.equal(key('  fi|rst\n\tse|cond','Tab',true),'fi|rst\nse|cond');
  assert.equal(key('  |one\n  two|','{'),'  {|one\n  two|}');
});
