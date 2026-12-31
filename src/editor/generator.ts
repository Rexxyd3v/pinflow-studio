import {cppLibraries} from './cppImport.ts';
import type * as Blockly from 'blockly';
import { boards, isUnoFamily, pinError } from '../boards/boards.ts';
import type { BoardId, PinUse } from '../boards/boards.ts';

export type Diagnostic = { severity: 'error' | 'warning'; message: string; blockId?: string };
type Scalar = 'number' | 'boolean' | 'text';
type Expression =
  | { kind: 'number'; type: 'number'; value: number }
  | { kind: 'boolean'; type: 'boolean'; value: boolean }
  | { kind: 'text'; type: 'text'; value: string }
  | { kind: 'variable'; type: 'number'; name: string }
  | { kind: 'read'; type: 'number'; api: 'digitalRead' | 'analogRead'; pin: string }
  | { kind: 'distance'; type: 'number'; trig: string; echo: string }
  | { kind: 'serialRead'; type: 'number'; api: 'read' | 'available' }
  | { kind:'clock'; type:'number'; api:'millis'|'micros' }
  | { kind:'negate'; type:'boolean'; value:Expression }
  | { kind:'arithmetic'; type:'number'; operator:string; left:Expression; right:Expression }
  | { kind:'map'; type:'number'; values:Expression[] }
  | { kind: 'binary'; type: 'boolean'; operator: string; left: Expression; right: Expression };
type Statement =
  | { kind:'cpp'; source:string }
  | { kind:'cppFunction'; head:string; body:Statement[] }
  | { kind: 'mode'; pin: string; mode: 'INPUT' | 'INPUT_PULLUP' | 'OUTPUT' }
  | { kind: 'digital'; pin: string; level: 'HIGH' | 'LOW' | Expression }
  | { kind:'noTone'; pin:string }
  | { kind: 'pwm' | 'servo' | 'tone'; pin: string; value: Expression }
  | { kind: 'wait'|'waitUs'; value: Expression }
  | { kind: 'assign'|'change'; name: string; value: Expression }
  | { kind: 'if'; condition: Expression; yes: Statement[]; no?: Statement[] }
  | { kind: 'repeat'; count: Expression; body: Statement[] }
  | { kind:'lcdPrint';row:number;col:number;value:Expression }
  | { kind:'lcdClear' } | { kind:'lcdLight';on:boolean }
  | { kind: 'serialBegin'; baud: string }
  | { kind: 'serialPrint'; newline:boolean; value: Expression };

export type Generation = {
  code: string;
  diagnostics: Diagnostic[];
  pins: Record<string, PinUse[]>;
  libraries: string[];
};

const comparisons: Readonly<Record<string, string>> = {
  EQ: '==', NEQ: '!=', GT: '>', LT: '<', GTE: '>=', LTE: '<=',
};
const logic: Readonly<Record<string, string>> = { AND: '&&', OR: '||' };
const arithmetic:Readonly<Record<string,string>>={ADD:'+',MINUS:'-',MULTIPLY:'*',DIVIDE:'/',POWER:'pow'};
const rates = ['9600', '19200', '38400', '57600', '115200'];
const number = (value = 0): Expression => ({ kind: 'number', type: 'number', value });
const maxWait = 86400000;
const maxRepeat = 1000000;

export function generate(workspace: Blockly.Workspace, boardId: BoardId): Generation {
  const board = boards[boardId];
  const diagnostics: Diagnostic[] = [];
  const pins: Generation['pins'] = {};
  const servoPins = new Set<string>();
  const pwmPins = new Set<string>();
  const outputModes = new Set<string>();
  const writtenPins = new Map<string, Blockly.Block>();
  const usesSerial = new Set<Blockly.Block>();
  const variables = new Map(workspace.getVariableMap().getAllVariables().map((variable, index) =>
    [variable.getId(), `pf_var_${index}`] as const,
  ));
  let usesLcd=false;
  const lcdDefault=boardId==='esp32cam'?['13','14']:boardId==='mega'?['20','21']:isUnoFamily(boardId)?['A4','A5']:['21','22'];
  let lcdBus:string[]|undefined;
  let startsSerial = false;
  const triggers = new Set<string>(), echoes = new Set<string>();
  const issue = (message: string, block?: Blockly.Block, severity: Diagnostic['severity'] = 'error') =>
    diagnostics.push({ severity, message, blockId: block?.id });

  function field(block: Blockly.Block, name: string): string {
    return String(block.getFieldValue(name) ?? '');
  }

  function pin(block: Blockly.Block, use: PinUse, name = 'PIN'): string {
    const id = field(block, name);
    const error = pinError(board, id, use);
    if (error) {
      issue(error, block);
      return '0';
    }
    pins[id] ??= [];
    if (!pins[id].includes(use)) pins[id].push(use);
    const caution = board.cautions[id];
    if (caution && !diagnostics.some((item) => item.message === caution)) issue(caution, block, 'warning');
    return id;
  }

  function variable(block: Blockly.Block): string {
    const name = variables.get(field(block, 'VAR'));
    if (!name) issue('Select an existing variable.', block);
    return name ?? 'pf_invalid_variable';
  }

  function input(block: Blockly.Block, name: string, allowed: Scalar[]): Expression {
    const child = block.getInputTargetBlock(name);
    if (!child?.isEnabled()) {
      issue(`Connect a value to ${name.toLowerCase()} on ${block.toString(44)}.`, block);
      return number();
    }
    const result = readExpression(child);
    if (!allowed.includes(result.type)) issue(`Use a ${allowed.join(' or ')} value for ${name.toLowerCase()}.`, child);
    return result;
  }

  function readExpression(block: Blockly.Block): Expression {
    switch (block.type) {
      case 'math_number': {
        const raw = field(block, 'NUM');
        const value = Number(raw);
        if (raw === '' || !Number.isFinite(value) || Math.abs(value) > 3.4e38) {
          issue('Enter a finite number within the board’s floating-point range.', block);
          return number();
        }
        return number(value);
      }
      case 'logic_boolean': return { kind: 'boolean', type: 'boolean', value: field(block, 'BOOL') === 'TRUE' };
      case 'text': return { kind: 'text', type: 'text', value: field(block, 'TEXT') };
      case 'variables_get': return { kind: 'variable', type: 'number', name: variable(block) };
      case 'pf_millis':
      case 'pf_micros': return {kind:'clock',type:'number',api:block.type==='pf_millis'?'millis':'micros'};
      case 'logic_negate': return {kind:'negate',type:'boolean',value:input(block,'BOOL',['boolean','number'])};
      case 'math_arithmetic': {
        const op=field(block,'OP');
        if(!Object.hasOwn(arithmetic,op))issue('Select a supported math operator.',block);
        const left=input(block,'A',['number']),right=input(block,'B',['number']);
        if(op==='DIVIDE'&&right.kind==='number'&&right.value===0)issue('Cannot divide by zero.',block);
        return {kind:'arithmetic',type:'number',operator:arithmetic[op],left,right};
      }
      case 'pf_digital': return { kind: 'read', type: 'number', api: 'digitalRead', pin: pin(block, 'digital') };
      case 'pf_analog': return { kind: 'read', type: 'number', api: 'analogRead', pin: pin(block, 'analog') };
      case 'pf_serial_read':
      case 'pf_serial_available':
        usesSerial.add(block);
        return { kind: 'serialRead', type: 'number', api: block.type === 'pf_serial_read' ? 'read' : 'available' };
      case 'pf_map': {
        const values=['VALUE','LOW','HIGH','FROM','TO'].map(name=>input(block,name,['number']));
        const [,lo,hi]=values;
        if(lo.kind==='number'&&hi.kind==='number'&&Math.trunc(lo.value)===Math.trunc(hi.value))
          issue('Map input limits must be different whole numbers.',block);
        return {kind:'map',type:'number',values};
      }
      case 'pf_distance': {
        const trig = pin(block, 'output', 'TRIG');
        const echo = pin(block, 'digital', 'ECHO');
        if (trig === echo) issue('Choose different trigger and echo pins.', block);
        triggers.add(trig); echoes.add(echo);
        return { kind: 'distance', type: 'number', trig, echo };
      }
      case 'logic_compare':
      case 'logic_operation': {
        const compare = block.type === 'logic_compare';
        const op = field(block, 'OP');
        const operators = compare ? comparisons : logic;
        if (!Object.hasOwn(operators, op)) issue('Select a supported logic operator.', block);
        const types: Scalar[] = compare && !['EQ', 'NEQ'].includes(op) ? ['number'] : ['number', 'boolean'];
        return {
          kind: 'binary', type: 'boolean', operator: Object.hasOwn(operators, op) ? operators[op] : '==',
          left: input(block, 'A', types), right: input(block, 'B', types),
        };
      }
      default:
        issue(`Unsupported value block ${block.type}.`, block);
        return number();
    }
  }

  function bounded(block: Blockly.Block, name: string, max: number): Expression {
    const value = input(block, name, ['number']);
    if (value.kind === 'number') {
      if (!Number.isInteger(value.value) || value.value < 0 || value.value > max) {
        issue(`Enter a whole number from 0 to ${max} for ${name.toLowerCase()}.`, block);
      }
    }
    return value;
  }

  function readStatement(block: Blockly.Block): Statement | undefined {
    switch (block.type) {
      case 'pf_mode': {
        const mode = field(block, 'MODE');
        if (mode !== 'OUTPUT' && mode !== 'INPUT' && mode !== 'INPUT_PULLUP') {
          issue('Select a valid pin mode.', block);
          return;
        }
        const id = pin(block, mode === 'OUTPUT' ? 'output' : mode === 'INPUT_PULLUP' ? 'pullup' : 'digital');
        if (mode === 'OUTPUT') outputModes.add(id);
        return { kind: 'mode', pin: id, mode };
      }
      case 'pf_high':
      case 'pf_write':
      case 'pf_low': {
        const id = pin(block, 'output');
        writtenPins.set(id, block);
        return { kind: 'digital', pin: id, level: block.type==='pf_write'?input(block,'LEVEL',['number','boolean']):block.type === 'pf_high' ? 'HIGH' : 'LOW' };
      }
      case 'pf_wait': return { kind: 'wait', value: bounded(block, 'MS', maxWait) };
      case 'pf_wait_us': return {kind:'waitUs',value:bounded(block,'US',16383)};
      case 'pf_tone': {
        const value=bounded(block,'HZ',20000);
        if(value.kind==='number' && value.value<31) issue('Use 31–20000 Hz for a tone.',block);
        return { kind:'tone',pin:pin(block,'output'),value };
      }
      case 'pf_no_tone': return {kind:'noTone',pin:pin(block,'output')};
      case 'pf_pwm': {
        const id = pin(block, 'pwm');
        pwmPins.add(id);
        return { kind: 'pwm', pin: id, value: bounded(block, 'DUTY', 255) };
      }
      case 'pf_servo': {
        const id = pin(block, 'output');
        servoPins.add(id);
        return { kind: 'servo', pin: id, value: bounded(block, 'ANGLE', 180) };
      }
      case 'variables_set':
        return { kind: 'assign', name: variable(block), value: input(block, 'VALUE', ['number', 'boolean']) };
      case 'math_change':
        return {kind:'change',name:variable(block),value:input(block,'DELTA',['number'])};
      case 'pf_if':
      case 'pf_if_else':
        return {
          kind: 'if', condition: input(block, 'COND', ['boolean', 'number']), yes: readBody(block, 'DO'),
          no: block.type === 'pf_if_else' ? readBody(block, 'ELSE') : undefined,
        };
      case 'pf_repeat':
        return { kind: 'repeat', count: bounded(block, 'COUNT', maxRepeat), body: readBody(block, 'DO') };
      case 'pf_lcd_bus': {
        const parent=block.getSurroundParent();
        if(parent?.type!=='pf_setup' && !(parent?.type==='pf_cpp_function' && field(parent,'NAME')==='setup'))
          issue('Place the LCD bus directly in When program starts.',block);
        if(lcdBus)issue('Use only one LCD bus configuration.',block);
        usesLcd=true;
        lcdBus=['SDA','SCL'].map(name=>field(block,name));
        if(lcdBus[0]===lcdBus[1])issue('SDA and SCL must use different pins.',block);
        for(const [i,id] of lcdBus.entries()){
          const error=pinError(board,id,'output');
          if(error)issue(error,block);
          else if(isUnoFamily(boardId)&&id!==lcdDefault[i])issue('Use the fixed I²C pins for '+board.name+'.',block);
        }
        return;
      }
      case 'pf_lcd_print': {
        usesLcd=true;
        const row=Number(field(block,'ROW')),col=Number(field(block,'COL'));
        if(![1,2].includes(row)||!Number.isInteger(col)||col<1||col>16) issue('Choose LCD row 1–2 and column 1–16.',block);
        return {kind:'lcdPrint',row:row-1,col:col-1,value:input(block,'VALUE',['text','number','boolean'])};
      }
      case 'pf_lcd_clear': usesLcd=true;return {kind:'lcdClear'};
      case 'pf_lcd_light': usesLcd=true;return {kind:'lcdLight',on:field(block,'LIGHT')==='ON'};
      case 'pf_cpp_raw': return {kind:'cpp',source:field(block,'CODE')};
      case 'pf_cpp_function': return {kind:'cppFunction',head:field(block,'HEAD'),body:readBody(block,'DO')};
      case 'pf_cpp_call':
      case 'pf_cpp_map':
      case 'pf_cpp_lcd': {
        const source=field(block,'BEFORE')+field(block,'NAME')+field(block,'SPACE')+
          '('+field(block,'ARGS')+')'+field(block,'AFTER');
        return {kind:'cpp',source};
      }
      case 'pf_serial_begin': {
        const baud = field(block, 'BAUD');
        if (!rates.includes(baud)) issue('Choose a supported baud rate.', block);
        startsSerial = true;
        return { kind: 'serialBegin', baud };
      }
      case 'pf_serial_print':
        usesSerial.add(block);
        return { kind: 'serialPrint', newline:field(block,'METHOD')!=='print', value: input(block, 'VALUE', ['text', 'number', 'boolean']) };
      default: issue(`Unsupported statement block ${block.type}.`, block);
    }
  }

  function readBody(block: Blockly.Block, name: string): Statement[] {
    const result: Statement[] = [];
    for (let child = block.getInputTargetBlock(name); child; child = child.getNextBlock()) {
      if (child.isEnabled()) {
        if(block.type==='pf_cpp_sketch' && !['pf_cpp_raw','pf_cpp_function'].includes(child.type)){
          issue('Move this statement inside setup(), loop() or a helper function.',child);
          continue;
        }
        if(child.type==='pf_cpp_function' && block.type!=='pf_cpp_sketch'){
          issue('Move this function to the top level of the Arduino C++ sketch.',child);
          continue;
        }
        const statement = readStatement(child);
        if (statement) result.push(statement);
      }
    }
    return result;
  }

  const entries: Record<string, Statement[]> = {};
  const imported=workspace.getTopBlocks(true).filter(block=>block.isEnabled() && block.type==='pf_cpp_sketch');
  if(imported.length>1) issue('Keep one Arduino C++ sketch block.');
  const cpp=imported.length?readBody(imported[0],'DO'):undefined;
  for (const block of workspace.getTopBlocks(true)) {
    if (!block.isEnabled()) continue;
    if(block.type==='pf_cpp_sketch') continue;
    if(cpp && (block.type==='pf_setup'||block.type==='pf_loop')) {
      issue('Move the statements into the setup or loop function on the Arduino C++ sketch block.',block);
      continue;
    }
    if (block.type !== 'pf_setup' && block.type !== 'pf_loop') {
      issue(`Connect the detached block ${block.toString(44)} to an entry block.`, block, 'warning');
      continue;
    }
    if (Object.hasOwn(entries, block.type)) {
      issue(`Only one ${block.type === 'pf_setup' ? 'When program starts' : 'Repeat forever'} block is allowed.`, block);
      continue;
    }
    entries[block.type] = readBody(block, 'DO');
  }
  if (!cpp && !entries.pf_setup && !entries.pf_loop) issue('Add When program starts or Repeat forever to the workspace.');
  for (const [id, block] of writtenPins) {
    if (!cpp && !outputModes.has(id)) issue(`Set pin ${id} as OUTPUT before writing to it.`, block);
  }
  for (const id of servoPins) {
    if (pwmPins.has(id) || writtenPins.has(id)) issue(`Pin ${id} cannot be shared between servo and digital or PWM output.`);
  }
  if (boardId!=='unoWifi' && isUnoFamily(boardId) && servoPins.size) {
    const groups = boardId==='mega' ? [[5,44,45,46],[1,11,12],[3,2,3,5],[4,6,7,8]] : [[1,9,10]];
    for(const [timer,...channels] of groups.slice(0, Math.ceil(servoPins.size/12))) {
      const conflict=channels.find(id=>pwmPins.has(String(id)));
      if(conflict!==undefined) issue('The AVR Servo library uses Timer'+timer+'. Move PWM on pin '+conflict+' to another PWM pin.');
    }
  }
  if (!cpp && !startsSerial && usesSerial.size) issue('Add Start serial at the beginning of the program.', usesSerial.values().next().value);
  if(!cpp&&startsSerial&&usesSerial.size){
    // A begin inside one side of a conditional does not cover the other side.
    const checkOrder=(owner:Blockly.Block,name:string,ready:boolean):boolean=>{
      for(let b=owner.getInputTargetBlock(name);b;b=b.getNextBlock()){
        if(!b.isEnabled())continue;
        if(b.type==='pf_serial_begin'){ready=true;continue;}
        if(!ready){
          const early=usesSerial.has(b)||b.inputList.some(i=>{
            const input=b!.getInputTargetBlock(i.name);
            return input?.outputConnection&&input.getDescendants(false).some(child=>usesSerial.has(child));
          });
          if(early)issue('Start serial before reading or printing on this path.',b,'warning');
        }
        if(b.type==='pf_if'||b.type==='pf_if_else'||b.type==='pf_repeat'){
          const yes=checkOrder(b,'DO',ready);
          if(b.type==='pf_if_else')ready=checkOrder(b,'ELSE',ready)&&yes;
        }
      }
      return ready;
    };
    const roots=workspace.getTopBlocks(false).filter(b=>b.isEnabled());
    const setup=roots.find(b=>b.type==='pf_setup'),loop=roots.find(b=>b.type==='pf_loop');
    const ready=setup?checkOrder(setup,'DO',false):false;
    if(loop)checkOrder(loop,'DO',ready);
  }
  const useServoLibrary=isUnoFamily(boardId);
  const libraries = useServoLibrary && servoPins.size ? ['Servo'] : [];
  if(usesLcd) {
    libraries.push('Wire','LiquidCrystal_I2C');
    for(const id of lcdBus??lcdDefault) if(pins[id]) issue(id+' is reserved for LCD I2C.');
  }
  if (diagnostics.some(({ severity }) => severity === 'error')) return { code: '', diagnostics, pins, libraries };

  function emitExpression(expr: Expression, conditional=false): string {
    switch (expr.kind) {
      case 'number': return Number.isInteger(expr.value) && Math.abs(expr.value) > 2147483647
        ? expr.value.toExponential() : String(expr.value);
      case 'boolean': return String(expr.value);
      case 'text': {
        const bytes = new TextEncoder().encode(expr.value);
        const escaped = Array.from(bytes, (byte) => byte >= 32 && byte <= 126 && byte !== 34 && byte !== 92
          ? String.fromCharCode(byte) : '\\' + byte.toString(8).padStart(3, '0')).join('');
        return `"${escaped}"`;
      }
      case 'variable': return expr.name;
      case 'clock': return expr.api+'()';
      case 'negate': return '(!'+emitExpression(expr.value,conditional)+')';
      case 'arithmetic': {
        const a=emitExpression(expr.left,conditional), b=emitExpression(expr.right,conditional);
        if(expr.operator==='pow') return 'pow('+a+', '+b+')';
        return '((double)('+a+') '+expr.operator+' '+b+')';
      }
      case 'read': return `${expr.api}(${expr.pin})`;
      case 'distance': {
        const duration='echoUs'+temporary++;
        const pulse=[
          `digitalWrite(${expr.trig}, LOW)`, 'delayMicroseconds(2)',
          `digitalWrite(${expr.trig}, HIGH)`, 'delayMicroseconds(10)',
          `digitalWrite(${expr.trig}, LOW)`,
        ];
        const measure=`${duration} = pulseIn(${expr.echo}, HIGH, 30000UL)`;
        const distance=`${duration} ? ${duration} / 58.0 : -1.0`;
        if(conditional){
          // A skipped branch of && or || must not send a trigger pulse.
          declarations.push(`unsigned long ${duration};`);
          return '('+[...pulse,measure,distance].join(', ')+')';
        }
        declarations.push(...pulse.map(call=>call+';'),`const unsigned long ${measure};`);
        return '('+distance+')';
      }
      case 'serialRead': return `Serial.${expr.api}()`;
      case 'map': {
        const args=expr.values.map(value=>emitExpression(value,conditional)).join(', ');
        if(expr.values[1].kind==='number'&&expr.values[2].kind==='number')return 'map('+args+')';
        // Evaluate sensor reads only once. Fall back to the output minimum
        // when a variable input range collapses after conversion to long.
        return '([](long v,long lo,long hi,long a,long b){ return lo==hi ? a : map(v,lo,hi,a,b); })('+args+')';
      }
      case 'binary': {
        const skip=conditional||expr.operator==='&&'||expr.operator==='||';
        return `(${emitExpression(expr.left,conditional)} ${expr.operator} ${emitExpression(expr.right,skip)})`;
      }
    }
  }

  let temporary=0;
  let declarations:string[]=[];
  function count(expr: Expression, max: number): string {
    let code = emitExpression(expr);
    if(expr.kind==='number') return code;
    // Arduino constrain() can evaluate its argument several times.
    if(expr.kind!=='variable'){
      const name='reading'+temporary++;
      declarations.push('const double '+name+' = '+code+';');
      code=name;
    }
    return `(unsigned long)constrain(${code}, 0.0, ${max}.0)`;
  }

  function servoName(id: string) { return `pf_servo_${id}`; }

  function emitCpp(body:Statement[],insideFunction=false):string {
    return body.map(statement=>{
      if(statement.kind==='cpp') return statement.source;
      if(statement.kind==='cppFunction') {
        const generated=emitCpp(statement.body,true);
        const startup=/\bsetup\s*\(/.test(statement.head)?setupLines().join('\n'):'';
        return statement.head+(startup?'\n'+startup+'\n':'')+generated+'}';
      }
      return '\n'+emitBody([statement],insideFunction?1:0).join('\n')+'\n';
    }).join('');
  }

  function setupLines(): string[] {
    const setup:string[]=[];
    if(usesLcd&&!isUnoFamily(boardId))setup.push('  Wire.begin('+(lcdBus??lcdDefault).join(', ')+');');
    if(usesLcd) setup.push('  blockLcd.init();','  blockLcd.backlight();');
    for(const trig of triggers) setup.push('  pinMode('+trig+', OUTPUT);');
    for(const echo of echoes) setup.push('  pinMode('+echo+', INPUT);');
    for(const id of servoPins) {
      setup.push(useServoLibrary?`  ${servoName(id)}.attach(${id});`:`  ledcAttach(${id}, 50, 16);`);
    }
    return setup;
  }

  function emitBody(body: Statement[], depth: number): string[] {
    const pad = '  '.repeat(depth);
    return body.flatMap(statement=>{
      const outer=declarations;
      declarations=[];
      const lines=emitStatement(statement,depth);
      const result=[...declarations,...lines].map(line=>pad+line);
      declarations=outer;
      return result;
    });
  }

  function emitStatement(statement: Statement, depth: number): string[] {
    const nested = (body: Statement[]) => emitBody(body, 1);
    switch (statement.kind) {
      case 'cpp': return statement.source.split('\n');
      case 'cppFunction': return [emitCpp([statement])];
      case 'mode': return [`pinMode(${statement.pin}, ${statement.mode});`];
      case 'digital': {
        const level=typeof statement.level==='string'?statement.level:'('+emitExpression(statement.level)+' ? HIGH : LOW)';
        return [`digitalWrite(${statement.pin}, ${level});`];
      }
      case 'tone': return [`tone(${statement.pin}, max(31L, (long)${count(statement.value,20000)}));`];
      case 'noTone': return [`noTone(${statement.pin});`];
      case 'pwm': return [`analogWrite(${statement.pin}, ${count(statement.value, 255)});`];
      case 'servo': {
        const angle = count(statement.value, 180);
        return useServoLibrary
          ? [`${servoName(statement.pin)}.write(${angle});`]
          : [`ledcWrite(${statement.pin}, (544UL + ${angle} * 1856UL / 180UL) * 65536UL / 20000UL);`];
      }
      case 'wait': return [`delay(${count(statement.value, maxWait)});`];
      case 'waitUs': return [`delayMicroseconds(${count(statement.value,16383)});`];
      case 'change': return [`${statement.name} += ${emitExpression(statement.value)};`];
      case 'assign': return [`${statement.name} = ${emitExpression(statement.value)};`];
      case 'if': {
        const lines = [`if (${emitExpression(statement.condition)}) {`, ...nested(statement.yes)];
        if (statement.no) lines.push('} else {', ...nested(statement.no));
        return [...lines, '}'];
      }
      case 'repeat': {
        const index = `pf_i${depth}`;
        const limit = `pf_limit${depth}`;
        return [
          `for (unsigned long ${index} = 0, ${limit} = ${count(statement.count, maxRepeat)}; ${index} < ${limit}; ++${index}) {`,
          ...nested(statement.body), '}',
        ];
      }
      case 'lcdPrint': return [
        `blockLcd.setCursor(${statement.col}, ${statement.row});`,
        `blockLcd.print(String(${emitExpression(statement.value)}).substring(0, ${16-statement.col}));`,
      ];
      case 'lcdClear': return ['blockLcd.clear();'];
      case 'lcdLight': return [statement.on?'blockLcd.backlight();':'blockLcd.noBacklight();'];
      case 'serialBegin': return [`Serial.begin(${statement.baud});`];
      case 'serialPrint': return [`Serial.${statement.newline?'println':'print'}(${emitExpression(statement.value)});`];
    }
  }

  const lines = ['#include <Arduino.h>', ...libraries.map((name) => `#include <${name}.h>`), ''];
  for (const name of variables.values()) lines.push(`double ${name} = 0;`);
  if (useServoLibrary) for (const id of servoPins) lines.push(`Servo ${servoName(id)};`);
  if (variables.size || (useServoLibrary && servoPins.size)) lines.push('');
  if(usesLcd) lines.push('LiquidCrystal_I2C blockLcd(0x27, 16, 2);','');
  if(cpp) {
    const body=emitCpp(cpp);
    // Pure imports preserve all original bytes. Add generated declarations only when a native block needs them.
    const globals=lines.slice(2+libraries.length).join('\n').trim();
    // Generated global objects must see their class definitions before the pasted code.
    const importedLibraries=cppLibraries(body);
    const headers=libraries.filter(name=>name==='Servo'||name==='LiquidCrystal_I2C'||!importedLibraries.includes(name));
    const prefix=[...headers.map(name=>`#include <${name}.h>`),globals].filter(Boolean).join('\n');
    return {code:prefix?prefix+'\n'+body:body,diagnostics,pins,
      libraries:[...new Set([...libraries,...importedLibraries])]};
  }
  lines.push('void setup() {',...setupLines());
  lines.push(...emitBody(entries.pf_setup ?? [], 1), '}', '', 'void loop() {', ...emitBody(entries.pf_loop ?? [], 1), '}', '');
  return { code: lines.join('\n'), diagnostics, pins, libraries };
}
