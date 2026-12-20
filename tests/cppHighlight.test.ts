import test from 'node:test';
import assert from 'node:assert/strict';
import {cppHighlight} from '../src/editor/cppHighlight.ts';

test('Arduino token colors recognize library calls, includes and multiline comments',()=>{
  const source='#include <Wire.h>\n/* 123\nlcd.print(HIGH); */\nvoid setup() {\n lcd.print("text 42");\n long duty = map(0x27, 0, 255, -1, 0b11);\n}';
  const tokens=cppHighlight(source).map(token=>[source.slice(token.start,token.end),token.kind]);
  assert.deepEqual(tokens,[
    ['#include','keyword'],['<Wire.h>','string'],['/* 123\nlcd.print(HIGH); */','comment'],
    ['void','keyword'],['setup','function'],['print','call'],['"text 42"','string'],
    ['long','keyword'],['map','call'],['0x27','number'],['0','number'],['255','number'],['1','number'],['0b11','number']
  ]);
});

test('in-progress and raw string literals retain a single syntax color',()=>{
  const code='String message = R"lcd(line 1\n// raw LCD data)lcd";\nlcd.print("typing 123';
  const tokens=cppHighlight(code).filter(token=>token.kind==='string').map(token=>code.slice(token.start,token.end));
  assert.deepEqual(tokens,['R"lcd(line 1\n// raw LCD data)lcd"','"typing 123']);
});
