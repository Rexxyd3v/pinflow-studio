import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import * as Blockly from 'blockly';
import { blockTypes, numberBlock } from '../src/editor/blocks.ts';
import { generate } from '../src/editor/generator.ts';
import type { BoardId } from '../src/boards/boards.ts';
import { createProject, parseProject, restoreProject } from '../src/app/projects.ts';

const sample = readFileSync(new URL('../examples/uno-led-blink.pinflow.json', import.meta.url), 'utf8');
type BlockState = Parameters<typeof Blockly.serialization.blocks.append>[0];
const covered = new Set<string>();

function block(type: string, fields?: BlockState['fields'], inputs?: Record<string, BlockState>): BlockState {
  covered.add(type);
  return {
    type, fields,
    inputs: inputs && Object.fromEntries(Object.entries(inputs).map(([name, child]) => [name, { block: child }])),
  };
}

function stack(...blocks: BlockState[]) {
  for (let index = 0; index < blocks.length - 1; index++) blocks[index].next = { block: blocks[index + 1] };
  return blocks[0];
}

function value(n: number) {
  covered.add('math_number');
  return numberBlock(n);
}
const variable = { id: 'reading', name: 'while' };
const field = { VAR: { id: variable.id } };
const get = () => block('variables_get', field);

function fromBlocks(roots: BlockState[], board: BoardId = 'uno', withVariable = false) {
  const workspace = new Blockly.Workspace();
  try {
    Blockly.serialization.workspaces.load({
      variables: withVariable ? [variable] : undefined,
      blocks: { languageVersion: 0, blocks: roots },
    }, workspace);
    return generate(workspace, board);
  } finally {
    workspace.dispose();
  }
}

test('the saved Blink project generates the Uno setup and loop without manual code', () => {
  const project = parseProject(sample);
  const workspace = new Blockly.Workspace();
  try {
    restoreProject(workspace, project);
    assert.equal(generate(workspace, 'uno').code, [
      '#include <Arduino.h>', '', 'void setup() {', '  pinMode(13, OUTPUT);', '}', '',
      'void loop() {', '  digitalWrite(13, HIGH);', '  delay(1000);', '  digitalWrite(13, LOW);', '  delay(1000);', '}', '',
    ].join('\n'));
  } finally {
    workspace.dispose();
  }
});

test('GPIO mode, reads, HIGH and LOW, delays, variables and PWM generate typed statements', () => {
  const result = fromBlocks([
    block('pf_setup', undefined, { DO: stack(
      block('pf_mode', { PIN: '13', MODE: 'OUTPUT' }),
      block('pf_mode', { PIN: '2', MODE: 'INPUT_PULLUP' }),
      block('variables_set', field, { VALUE: block('pf_digital', { PIN: '2' }) }),
    ) }),
    block('pf_loop', undefined, { DO: stack(
      block('pf_high', { PIN: '13' }),
      block('pf_wait', undefined, { MS: value(1000) }),
      block('pf_low', { PIN: '13' }),
      block('variables_set', field, { VALUE: block('pf_analog', { PIN: 'A0' }) }),
      block('pf_pwm', { PIN: '9' }, { DUTY: get() }),
    ) }),
  ], 'uno', true);
  assert.deepEqual(result.diagnostics, []);
  for (const code of ['double pf_var_0 = 0;', 'pinMode(2, INPUT_PULLUP);', 'digitalRead(2)', 'digitalWrite(13, HIGH)',
    'delay(1000)', 'digitalWrite(13, LOW)', 'analogRead(A0)', 'analogWrite(9, (unsigned long)constrain(pf_var_0, 0.0, 255.0))']) {
    assert.ok(result.code.includes(code), code);
  }
  assert.deepEqual(result.pins.A0, ['analog']);
  assert.ok(!result.code.includes('while'));
});

test('if, if / else, bounded repeat, both booleans and all comparison and logical operators emit C++', () => {
  const comparisons = { EQ: '==', NEQ: '!=', GT: '>', LT: '<', GTE: '>=', LTE: '<=' };
  const wait = () => block('pf_wait', undefined, { MS: value(4) });
  const conditional = Object.keys(comparisons).map((OP) => block('pf_if', undefined, {
    COND: block('logic_compare', { OP }, { A: value(4), B: value(6) }), DO: wait(),
  }));
  const binary = (OP: string) => block('logic_operation', { OP }, {
    A: block('logic_boolean', { BOOL: 'TRUE' }), B: block('logic_boolean', { BOOL: 'FALSE' }),
  });
  const result = fromBlocks([block('pf_loop', undefined, { DO: stack(
    ...conditional,
    block('pf_if_else', undefined, { COND: binary('AND'), DO: wait(), ELSE: wait() }),
    block('pf_repeat', undefined, { COUNT: value(3), DO: block('pf_if', undefined, { COND: binary('OR'), DO: wait() }) }),
  ) })]);
  assert.deepEqual(result.diagnostics, []);
  for (const operator of Object.values(comparisons)) assert.ok(result.code.includes(`(4 ${operator} 6)`));
  assert.match(result.code, /\(true && false\)/);
  assert.match(result.code, /\(true \|\| false\)/);
  assert.match(result.code, /} else {/);
  assert.match(result.code, /for \(unsigned long pf_i\d = 0, pf_limit\d = 3;/);
});

test('servo and ultrasonic use standard APIs on AVR and ESP32', () => {
  for (const target of ['uno', 'nano', 'mega', 'esp32', 'nodemcu'] as const) {
    const avr = ['uno','nano','mega'].includes(target);
    const servo = avr ? '9' : '23';
    const [trig, echo] = avr ? ['7', '8'] : ['19', '35'];
    const result = fromBlocks([block('pf_loop', undefined, { DO: stack(
      block('pf_servo', { PIN: servo }, { ANGLE: value(90) }),
      block('variables_set', field, { VALUE: block('pf_distance', { TRIG: trig, ECHO: echo }) }),
    ) })], target, true);
    assert.deepEqual(result.diagnostics, []);
    assert.ok(result.code.includes(`pinMode(${trig}, OUTPUT)`));
    assert.ok(result.code.includes(`pulseIn(${echo}, HIGH, 30000UL)`));
    assert.doesNotMatch(result.code, /\bpf[A-Z]\w*\s*\(/);
    if (avr) {
      assert.deepEqual(result.libraries, ['Servo']);
      assert.match(result.code, /#include <Servo.h>/);
      assert.match(result.code, /pf_servo_9\.attach\(9\)/);
      assert.match(result.code, /pf_servo_9\.write\(90\)/);
    } else {
      assert.deepEqual(result.libraries, []);
      assert.match(result.code, /ledcAttach\(23, 50, 16\)/);
      assert.match(result.code, /ledcWrite\(23, \(544UL \+ 90 \* 1856UL/);
    }
  }
});

test('serial start, available, read and print generate real Arduino Serial calls', () => {
  const result = fromBlocks([
    block('pf_setup', undefined, { DO: block('pf_serial_begin', { BAUD: '115200' }) }),
    block('pf_loop', undefined, { DO: block('pf_if', undefined, {
      COND: block('pf_serial_available'),
      DO: stack(block('pf_serial_print', undefined, { VALUE: block('pf_serial_read') }),
        block('pf_serial_print', undefined, { VALUE: block('text', { TEXT: 'a"\\ñ' }) })),
    }) }),
  ]);
  assert.deepEqual(result.diagnostics, []);
  assert.match(result.code, /Serial\.begin\(115200\);/);
  assert.match(result.code, /if \(Serial\.available\(\)\)/);
  assert.match(result.code, /Serial\.println\(Serial\.read\(\)\);/);
  assert.ok(result.code.includes(String.raw`Serial.println("a\042\134\303\261");`));

});

test('generation rejects missing entries, inputs, output modes and board-incompatible pins', () => {
  const errors = (result: ReturnType<typeof generate>) => {
    assert.equal(result.code, '');
    return result.diagnostics.map(({ message }) => message).join('\n');
  };
  const loopOf = (item: BlockState, target: BoardId = 'uno') =>
    fromBlocks([block('pf_loop', undefined, { DO: item })], target);
  assert.match(errors(fromBlocks([])), /Add When program starts/);
  assert.match(errors(fromBlocks([block('pf_loop'), block('pf_loop')])), /Only one Repeat forever/);
  assert.match(errors(loopOf(block('pf_wait'))), /Connect a value/);
  assert.match(errors(loopOf(block('pf_high', { PIN: '13' }))), /Set pin 13 as OUTPUT/);
  assert.match(errors(loopOf(block('pf_pwm', { PIN: '13' }, { DUTY: value(40) }))), /does not support PWM/);
  assert.match(errors(loopOf(block('pf_mode', { PIN: '34', MODE: 'INPUT_PULLUP' }), 'esp32')), /input-only/);
  assert.match(errors(loopOf(block('pf_mode', { PIN: '6', MODE: 'OUTPUT' }), 'esp32')), /reserved for flash/);
  assert.match(errors(loopOf(block('pf_mode', { PIN: '20', MODE: 'OUTPUT' }), 'esp32')), /unavailable/);
  assert.match(errors(loopOf(block('pf_wait', undefined, { MS: value(-1) }))), /whole number/);
  assert.match(errors(loopOf(block('pf_serial_print', undefined, { VALUE: value(2) }))), /Add Start serial/);
});

test('detached blocks give a warning and are excluded from generated code', () => {
  const result = fromBlocks([block('pf_loop'), block('pf_wait', undefined, { MS: value(583) })]);
  assert.equal(result.diagnostics[0]?.severity, 'warning');
  assert.ok(result.code.includes('void loop()'));
  assert.ok(!result.code.includes('583'));
});

test('project save and reopen preserve workspace state, name, board, pins, libraries and creation date', () => {
  const original = parseProject(sample);
  const workspace = new Blockly.Workspace();
  const reopened = new Blockly.Workspace();
  try {
    restoreProject(workspace, original);
    const model = workspace.getVariableMap().createVariable('reading', '', 'test-variable');
    const detached = workspace.newBlock('variables_get');
    detached.setFieldValue(model.getId(), 'VAR');
    const generated = generate(workspace, original.board);
    const project = createProject(' New file ', original.board, Blockly.serialization.workspaces.save(workspace),
      generated, original.metadata.createdAt);
    const loaded = parseProject(JSON.stringify(project));
    restoreProject(reopened, loaded);
    assert.equal(loaded.name, 'New file');
    assert.deepEqual(loaded.boardConfiguration, { fqbn: 'arduino:avr:uno' });
    assert.deepEqual(loaded.pinConfiguration, { '13': ['output'] });
    assert.deepEqual(loaded.requiredLibraries, []);
    assert.equal(loaded.metadata.createdAt, original.metadata.createdAt);
    assert.equal(reopened.getVariableMap().getVariableById('test-variable')?.getName(), 'reading');
    assert.equal(generate(reopened, loaded.board).code, generated.code);
  } finally {
    workspace.dispose();
    reopened.dispose();
  }
});

test('project validation reports broken JSON, outdated format, unknown blocks, missing variables and incompatible connections', () => {
  const project = parseProject(sample);
  assert.throws(() => parseProject('{'), /valid JSON/);
  assert.throws(() => parseProject(JSON.stringify({ ...project, formatVersion: 0 })), /version: 0/);
  assert.throws(() => parseProject(JSON.stringify({ ...project, board: 'esp32' })), /invalid settings/);
  const projectWith = (root: BlockState) => JSON.stringify({
    ...project, workspace: { blocks: { languageVersion: 0, blocks: [root] } },
  });
  assert.throws(() => parseProject(projectWith(block('unknown_block'))), /unknown block/);
  assert.throws(() => parseProject(projectWith(get())), /variable that does not exist/);
  assert.throws(() => parseProject(projectWith(block('pf_high', { PIN: 'pin injection' }))), /Invalid pin/);
  assert.throws(() => parseProject(projectWith(block('pf_setup', undefined, { DO: value(123) }))), /Incompatible block connection/);
});

test('passive buzzer blocks generate tone and stop on the selected pin',()=>{
  const result=fromBlocks([block('pf_loop',undefined,{DO:stack(
    block('pf_tone',{PIN:'8'},{HZ:value(440)}),
    block('pf_wait',undefined,{MS:value(300)}),
    block('pf_no_tone',{PIN:'8'}),
  )})]);
  assert.deepEqual(result.diagnostics,[]);
  assert.match(result.code,/tone\(8, .*440.*\);[\s\S]*noTone\(8\);/);
});

test('CAM LCD uses exposed defaults and detects I2C conflicts',()=>{
  const lcd=(...blocks:BlockState[])=>fromBlocks([block('pf_setup',undefined,{DO:stack(...blocks,block('pf_lcd_clear'))})],'esp32cam');
  assert.match(lcd().code,/Wire.begin\(13, 14\);\s+blockLcd.init/);
  assert.match(lcd(block('pf_lcd_bus',{SDA:'14',SCL:'15'})).code,/Wire.begin\(14, 15\)/);
  assert.equal(lcd(block('pf_lcd_bus',{SDA:'14',SCL:'14'})).code,'');
  assert.equal(lcd(block('pf_mode',{PIN:'13',MODE:'OUTPUT'})).code,'');
});

test('Map guards zero ranges and serial checks respect setup order',()=>{
  const print=block('pf_serial_print',undefined,{VALUE:value(777)});
  const begin=block('pf_serial_begin',{BAUD:'9600'});
  const order=fromBlocks([block('pf_setup',undefined,{DO:stack(print,begin)})]);
  assert.ok(order.diagnostics.some(d=>d.severity==='warning'&&d.message.includes('Start serial before')));
  const mapped=(hi:BlockState)=>fromBlocks([block('pf_setup',undefined,{DO:
    block('pf_wait',undefined,{MS:block('pf_map',undefined,{VALUE:value(3),LOW:value(5),HIGH:hi,FROM:value(0),TO:value(10)})})})]);
  assert.equal(mapped(value(5)).code,'');
  assert.match(mapped(value(0)).code,/map\(3, 5, 0, 0, 10\)/);
  const dynamic=mapped(block('pf_analog',{PIN:'A0'})).code;
  assert.match(dynamic,/lo==hi/);
  assert.equal(dynamic.match(/analogRead/g)?.length,1);
});

test('timer, computed digital output, arithmetic, variable change and Serial.print blocks emit Arduino C++',()=>{
  const result=fromBlocks([
    block('pf_setup',undefined,{DO:stack(block('pf_serial_begin',{BAUD:'115200'}),block('pf_mode',{MODE:'OUTPUT',PIN:'13'}))}),
    block('pf_loop',undefined,{DO:stack(
      block('pf_wait_us',undefined,{US:value(10)}),
      block('pf_write',{PIN:'13'},{LEVEL:block('logic_negate',undefined,{BOOL:block('logic_boolean',{BOOL:'FALSE'})})}),
      block('math_change',field,{DELTA:block('math_arithmetic',{OP:'DIVIDE'},{A:block('pf_millis'),B:value(2)})}),
      block('pf_serial_print',{METHOD:'print'},{VALUE:block('pf_micros')}),
    )}),
  ],'uno',true);
  assert.deepEqual(result.diagnostics,[]);
  assert.match(result.code,/delayMicroseconds\(10\);/);
  assert.match(result.code,/digitalWrite\(13, \(\(!false\) \? HIGH : LOW\)\);/);
  assert.match(result.code,/pf_var_0 \+= \(\(double\)\(millis\(\)\) \/ 2\);/);
  assert.match(result.code,/Serial.print\(micros\(\)\);/);
});

test('LCD blocks use LiquidCrystal_I2C and cover the block catalog', () => {
  const result=fromBlocks([
    block('pf_setup',undefined,{DO:stack(
      block('pf_lcd_bus',{SDA:'A4',SCL:'A5'}),
      block('pf_lcd_clear'),
      block('pf_lcd_light',{LIGHT:'OFF'}),
      block('pf_lcd_print',{ROW:'2',COL:3},{VALUE:block('text',{TEXT:'Hi'})}),
    )}),
  ]);
  assert.deepEqual(result.diagnostics,[]);
  assert.ok(result.libraries.includes('Wire'));
  assert.match(result.code, /#include <Wire\.h>/);
  assert.ok(result.libraries.includes('LiquidCrystal_I2C'));
  assert.match(result.code, /#include <LiquidCrystal_I2C\.h>/);
  assert.match(result.code, /blockLcd\.setCursor\(2, 1\)/);
  assert.match(result.code, /blockLcd\.print\(String\("Hi"\)\.substring\(0, 14\)\)/);
  assert.match(result.code, /blockLcd\.noBacklight\(\)/);
  assert.doesNotMatch(result.code, /\bpf[A-Z]\w*\s*\(/);

  const map=fromBlocks([block('pf_setup',undefined,{DO:block('pf_lcd_print',{ROW:'1',COL:1},{VALUE:
    block('pf_map',undefined,Object.fromEntries(['VALUE','LOW','HIGH','FROM','TO'].map((key,i)=>[key,numberBlock([42,0,1023,0,255][i])])))
  })})]);
  assert.match(map.code,/map\(42, 0, 1023, 0, 255\)/);
  assert.deepEqual([...blockTypes].filter((type) => !type.startsWith('pf_cpp_') && !covered.has(type)), []);

});

test('bounded blocks read sensors and serial only once before constrain',()=>{
  const result=fromBlocks([
    block('pf_setup',undefined,{DO:block('pf_serial_begin',{BAUD:'9600'})}),
    block('pf_loop',undefined,{DO:stack(
      block('pf_wait',undefined,{MS:block('pf_serial_read')}),
      block('pf_servo',{PIN:'9'},{ANGLE:block('pf_analog',{PIN:'A0'})}),
    )}),
  ]);
  assert.deepEqual(result.diagnostics,[]);
  assert.equal(result.code.split('Serial.read()').length,2);
  assert.equal(result.code.split('analogRead(A0)').length,2);
  assert.ok(result.code.includes('constrain(reading0, 0.0, 86400000.0)'));
  assert.ok(result.code.includes('constrain(reading1, 0.0, 180.0)'));
});

test('shipped sketches and project tabs never call simulator-only component APIs',()=>{
  const root='examples';
  const internal=/\b(?:SD(?:_MMC)?\s*\.\s*(?:playMP3|pauseMP3|stopMP3|resumeMP3)|pf[A-Z]\w*|pf_\w+|pinflow\w*)\s*\(|#\s*include\s*[<"]PinFlow/i;
  for(const file of readdirSync(root,{recursive:true,encoding:'utf8'})){
    if(!/\.(?:ino|pinflow\.json)$/.test(file))continue;
    const raw=readFileSync(join(root,file),'utf8');
    if(file.endsWith('.ino')) assert.doesNotMatch(raw,internal,file);
    else JSON.parse(raw,(key,value)=>{
      if(key.toLowerCase()==='code'&&typeof value==='string')assert.doesNotMatch(value,internal,file);
      return value;
    });
  }
});
