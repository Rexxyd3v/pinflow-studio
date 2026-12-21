import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as Blockly from 'blockly';
import {lcdExample,parseBench} from '../src/circuit/bench.ts';
import {espSketch} from '../src/boards/esp/espSketch.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {generate} from '../src/editor/generator.ts';
import {parseProject,restoreProject} from '../src/app/projects.ts';

const code=`#include <Wire.h>
#include <LiquidCrystal_I2C.h>
LiquidCrystal_I2C lcd(0x27,16,2);
void setup(){
  Wire.begin(21,22); lcd.init(); lcd.backlight(); lcd.clear();
  lcd.setCursor(2,0); lcd.print("ESP32");
  lcd.setCursor(0,1); lcd.print(123);
}
void loop(){delay(500);lcd.noBacklight();delay(500);lcd.clear();lcd.backlight();}`;
for(const key of ['espDev','nodeMcu','wroomU'] as const) {
  test(key+' LCD sketch accepts only powered, addressed and correctly wired screens',()=>{
    const l=parseBench(lcdExample(key));
    const fresh=(source=code)=>espSketch(source,key).tick(0,l,new Set()).lcd.lcd;
    const p=espSketch(code,key);
    const start=p.tick(0,l,new Set()).lcd.lcd;
    assert.deepEqual(start.rows,['  ESP32         ','123             ']);
    assert.equal(p.tick(500,l,new Set()).lcd.lcd.backlight,false);
    assert.equal(p.tick(1000,l,new Set()).lcd.lcd.rows[0].trim(),'');
    assert.equal(fresh(code.replace('0x27','0x3F')).initialized,false);
    assert.equal(fresh(code.replace('21,22','18,19')).initialized,false);
    [l.wires[2].a,l.wires[3].a]=[l.wires[3].a,l.wires[2].a];
    assert.match(solveDC(l).displays[0].issue,/swapped/);
    assert.equal(fresh().initialized,false);
    assert.equal(fresh(code.replace('21,22','22,21')).initialized,true);
    l.wires.shift();
    assert.equal(fresh(),undefined);
  });
  test(key+' LCD blocks generate an executable Wire sketch',()=>{
    const project=parseProject(readFileSync('examples/uno-lcd.pinflow.json','utf8'));
    const workspace=new Blockly.Workspace();
    try {
      restoreProject(workspace,project);
      const result=generate(workspace,key==='nodeMcu'?'nodemcu':key==='wroomU'?'wroom32u':'esp32');
      assert.ok(result.code,JSON.stringify(result.diagnostics));
      const sketch=espSketch(result.code,key);
      const l=lcdExample(key);
      const f=sketch.tick(0,l,new Set()).lcd.lcd;
      assert.equal(f.rows[0].trim(),'PinFlow Studio');
      assert.equal(f.rows[1].trim(),'Hello, world!');
      assert.equal(sketch.tick(2000,l,new Set()).lcd.lcd.rows[1].trim(),'I2C 0x27   READY');
    } finally {workspace.dispose();}
  });
}

test('boot sequence draws one custom glyph per delay and then replaces both lines',()=>{
  const p=espSketch(`#include <LiquidCrystal_I2C.h>
    LiquidCrystal_I2C lcd(0x27,16,2);
    byte bar[8]={B11110,B11110,B11110,B11110,B11110,B11110,B11110,B11110};
    void setup(){lcd.init();lcd.backlight();lcd.createChar(0,bar);lcd.clear();
      lcd.print("BOOTING SYSTEM");
      for(int i=0;i<16;i++){lcd.setCursor(i,1);lcd.write((uint8_t)0);delay(300);}
      delay(1000);lcd.clear();lcd.print("SYSTEM ONLINE");lcd.setCursor(0,1);lcd.print("READY!");
    }
    void loop(){}`,'espDev');
  const layout=lcdExample('espDev');
  const frame=(ms:number)=>p.tick(ms,layout,new Set()).lcd.lcd;
  for(let i=0;i<16;i++) {
    const f=frame(i*300);
    assert.deepEqual(f.glyphs[0],Array(8).fill(30));
    assert.equal(f.rows[1].trim().length,i+1);
  }
  frame(4800);
  assert.deepEqual(frame(5800).rows.map(r=>r.trim()),['SYSTEM ONLINE','READY!']);
});
