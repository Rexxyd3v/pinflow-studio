import test from 'node:test';
import assert from 'node:assert/strict';
import {completions,selectCompletion} from '../src/editor/completions.ts';
import {sketchSymbols} from '../src/editor/cppSymbols.ts';

const installed=['LiquidCrystal.h','OtherSensor.hpp','LiquidCrystal.h','LiquidCrystal_I2C.h'];
function options(text:string,headers=installed){
  const caret=text.indexOf('|');
  assert.ok(caret>=0);
  const code=text.replace('|','');
  return completions(code,caret,'uno',headers);
}
function insert(text:string,label:string){
  const list=options(text)!;
  const index=list.items.findIndex(i=>i.label===label);
  assert.notEqual(index,-1,label);
  const result=selectCompletion(text.replace('|',''),list,index);
  return result.code.slice(0,result.caret)+'|'+result.code.slice(result.caret);
}
test('directive menu starts on #, filters and continues into a header',()=>{
  assert.equal(options('#|')!.items[0].label,'include');
  assert.equal(insert('  #inc|','include'),'  #include <|>');
  assert.equal(insert('# de|','define'),'# define |');
  assert.equal(insert('#inc|lude <Wire.h>','include'),'#include| <Wire.h>');
  assert.equal(options('#nonsense|'),undefined);
  assert.equal(options('x #|'),undefined);
});
test('installed library headers drive normal, angled, bare and quoted completions',()=>{
  assert.equal(options('L|')!.items[0].label,'LiquidCrystal');
  assert.equal(insert('Liq| lcd;','LiquidCrystal'),'LiquidCrystal| lcd;');
  assert.equal(options('Liqu|',[]),undefined);
  assert.equal(options('#include <Oth|',[]),undefined);
  assert.deepEqual(options('#include <liq|>')!.items.map(i=>i.label),['LiquidCrystal.h','LiquidCrystal_I2C.h']);
  assert.equal(insert('#include <Liq|> // test','LiquidCrystal.h'),'#include <LiquidCrystal.h>| // test');
  assert.equal(insert('#include "ot|her.hpp"','OtherSensor.hpp'),'#include "OtherSensor.hpp"|');
  assert.equal(insert('# include Ot|','OtherSensor.hpp'),'# include <OtherSensor.hpp>|');
  assert.equal(insert('#include<Liq|','LiquidCrystal.h'),'#include<LiquidCrystal.h>|');
  assert.equal(insert('#include "Liq|uid Old.h" // x','LiquidCrystal.h'),'#include "LiquidCrystal.h"| // x');
  assert.equal(insert('#include <Liq|uid Old.h>','LiquidCrystal.h'),'#include <LiquidCrystal.h>|');
  assert.equal(insert('#include <Liq|//note','LiquidCrystal.h'),'#include <LiquidCrystal.h>|//note');
});
test('Arduino, keywords, sketch names, members and replacements respect their context',()=>{
  assert.equal(insert('digita|','digitalWrite'),'digitalWrite(|)');
  assert.equal(insert('analo|gRead(A3);','analogRead'),'analogRead|(A3);');
  assert.equal(insert('Serial.pr|','println'),'Serial.println(|)');
  assert.ok(options('Serial.|')!.items.every(i=>i.detail==='Serial method'));
  assert.equal(insert('con|','const'),'const|');
  assert.equal(options('int|'),undefined);
  assert.equal(insert('void setu|','setup'),'void setup(|)');
  assert.equal(insert('int ledPin=5;\ndigitalWrite(ledP|,HIGH);','ledPin'),'int ledPin=5;\ndigitalWrite(ledPin|,HIGH);');
  assert.equal(insert('void flashLed(){}\nvoid loop(){ fla|; }','flashLed'),'void flashLed(){}\nvoid loop(){ flashLed(|); }');
  assert.equal(options('pinMode(13,O|')!.items[0].label,'OUTPUT');
  assert.equal(options('A15|'),undefined);
  assert.ok(completions('A1',2,'mega',[],true)!.items.some(i=>i.label==='A15'));
  assert.equal(options('ledcA|'),undefined);
  assert.ok(completions('ledcA',5,'esp32',[])!.items.some(i=>i.label==='ledcAttach'));
  assert.ok(completions('',0,'uno',[],true));
});
test('comments, strings, numbers and invalid prefixes stay quiet',()=>{
  for(const text of ['// #inc|','/*\n#include <Li|','"L|','R"str(\n#include "Li|)str"','\'a|','124L|','foo.xyz|','|','x = |','Serial.unknown|'])
    assert.equal(options(text),undefined,text);
  assert.deepEqual(sketchSymbols('/*\n#include <Ghost.h>\n*/\n#include "real.h"').headers,['real.h']);
});
