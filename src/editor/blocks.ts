import * as Blockly from 'blockly';
import 'blockly/blocks';
import {boards,isUnoFamily,pinError,type BoardId,type PinUse} from '../boards/boards.ts';
import {importedBlockTypes} from './cppImport.ts';

class CppTextField extends Blockly.FieldTextInput {
  protected override getDisplayText_() {
    const text=(this.getValue()??'').trim().replace(/\s+/g,' ');
    return text.length>74?text.slice(0,73)+'…':text||(this.name==='BEFORE'?'':'Edit code');
  }

  protected override showEditor_() {
    const dialog=document.createElement('dialog');
    dialog.className='cpp-field-editor';
    const form=document.createElement('form');
    form.method='dialog';
    const label=document.createElement('label');
    label.textContent='Edit C++';
    const value=document.createElement('textarea');
    value.value=this.getValue()??'';
    value.spellcheck=false;
    label.append(value);
    const buttons=document.createElement('div');
    for(const action of ['Cancel','Apply']) {
      const button=document.createElement('button');
      button.textContent=action;
      button.value=action;
      buttons.append(button);
    }
    form.append(label,buttons);
    dialog.append(form);
    dialog.addEventListener('close',()=>{
      if(dialog.returnValue==='Apply') this.setValue(value.value);
      dialog.remove();
    },{once:true});
    document.body.append(dialog);
    dialog.showModal();
    value.focus();
  }
}

function hiddenCode(input:Blockly.Input,name:string,initial='') {
  const field=new Blockly.FieldTextInput(initial);
  input.appendField(field,name);
  field.setVisible(false);
}

Blockly.Blocks.pf_cpp_sketch={
  init(this:Blockly.Block) {
    this.appendDummyInput().appendField('Arduino C++ sketch');
    this.appendStatementInput('DO');
    this.setColour('#334E67');
  },
};

Blockly.Blocks.pf_cpp_function={
  init(this:Blockly.Block) {
    const input=this.appendDummyInput().appendField('Function').appendField(new Blockly.FieldLabelSerializable('setup'),'NAME');
    hiddenCode(input,'HEAD');
    this.appendStatementInput('DO');
    this.setPreviousStatement(true);
    this.setNextStatement(true);
    this.setColour('#334E67');
  },
};

Blockly.Blocks.pf_cpp_raw={
  init(this:Blockly.Block) {
    this.appendDummyInput().appendField('C++').appendField(new CppTextField(''),'CODE');
    this.setPreviousStatement(true);
    this.setNextStatement(true);
    this.setColour('#546680');
  },
};

for(const [type,title] of [['pf_cpp_call','Call'],['pf_cpp_map','Map range'],['pf_cpp_lcd','LCD print']]) {
  Blockly.Blocks[type]={
    init(this:Blockly.Block) {
      const input=this.appendDummyInput().appendField(title)
        .appendField(new CppTextField(''),'BEFORE')
        .appendField(new Blockly.FieldTextInput(type==='pf_cpp_map'?'map':type==='pf_cpp_lcd'?'lcd.print':'delay'),'NAME')
        .appendField('(').appendField(new CppTextField(''),'ARGS').appendField(')');
      hiddenCode(input,'SPACE');hiddenCode(input,'AFTER',';');
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(type==='pf_cpp_lcd'?'#147560':type==='pf_cpp_map'?'#665295':'#316895');
    },
  };
}


type Menu = [string, string][];
const menu = (options: string[]): Menu => options.map((item) => [item, item]);
const pinValues = [...Array.from({ length: 54 }, (_, i) => String(i)), ...Array.from({length:16},(_,i)=>'A'+i), ...Array.from({length:9},(_,i)=>'D'+i)];
const targets=new WeakMap<Blockly.Workspace,BoardId>();
export function setPinTarget(ws:Blockly.Workspace,target:BoardId){
  targets.set(ws,target);
}
function pinMenu(block:Blockly.Block,name:string,initial:string){
  const ws=block.workspace;
  const target=targets.get((ws as Blockly.WorkspaceSvg).targetWorkspace??ws);
  if(!target)return; // Validation workspaces must accept saved pins from any board.
  const board=boards[target];
  const use:PinUse=block.type==='pf_pwm'?'pwm':block.type==='pf_analog'?'analog':
    name==='ECHO'||block.type==='pf_digital'||(block.type==='pf_mode'&&block.getFieldValue('MODE')==='INPUT')?'digital':'output';
  if(name==='SDA'||name==='SCL'){
    const pair=target==='esp32cam'?['13','14']:target==='mega'?['20','21']:isUnoFamily(target)?['A4','A5']:['21','22'];
    initial=pair[Number(name==='SCL')];
    if(isUnoFamily(target))return [initial];
  }
  const values=(use==='analog'?board.analog:board.digital).filter(id=>!pinError(board,id,use));
  const preferred=target==='esp32cam'?['13','14','15','4']:['18','19','32','34','13'];
  const fallback=name==='ECHO'?preferred[1]:use==='analog'?'34':preferred[0];
  const first=[initial,fallback,...preferred,...values].find(id=>values.includes(id))!;
  return [first,...values.filter(id=>id!==first)];
}
class BoardPin extends Blockly.FieldDropdown {
  static override fromJson(config:Parameters<typeof Blockly.FieldDropdown.fromJson>[0]&{name?:string}){
    const field=new BoardPin(config.options!);
    field.name=config.name??'PIN';
    return field;
  }
  override setSourceBlock(block:Blockly.Block){
    super.setSourceBlock(block);
    const options=pinMenu(block,this.name??'PIN',super.getOptions(false)[0][1]);
    if(options)this.setValue(options[0]);
  }
  override getOptions(useCache?:boolean){
    const all=super.getOptions(useCache);
    const block=this.getSourceBlock();
    const values=block&&pinMenu(block,this.name??'PIN',all[0][1]);
    if(!values)return all;
    const current=this.getValue();
    if(current&&!values.includes(current))values.push(current);
    return menu(values);
  }
  protected override doClassValidation_(value?:string){
    // Keep imported assignments intact so the generator can diagnose them.
    return value&&pinValues.includes(value)?value:null;
  }
}
Blockly.fieldRegistry.register('field_pinflow_pin',BoardPin);
const pins = (name = 'PIN', initial = '13') => ({
  type: 'field_pinflow_pin', name, options: menu([initial, ...pinValues.filter((pin) => pin !== initial)]),
});
const mode = { type: 'field_dropdown', name: 'MODE', options: menu(['OUTPUT', 'INPUT', 'INPUT_PULLUP']) };
const baud = { type: 'field_dropdown', name: 'BAUD', options: menu(['9600', '19200', '38400', '57600', '115200']) };
const value = (name: string, check?: string | string[]) => ({ type: 'input_value', name, check });
const body = (name: string) => ({ type: 'input_statement', name });

const blockColors: Record<number, string> = {
  42: '#965728', 265: '#6753A6', 190: '#206B83', 156: '#117455', 325: '#964875',
};

function statement(type: string, hue: number, message0: string, args0: object[], hats = false) {
  const colour = blockColors[hue];
  return { type, colour, message0, args0, ...(hats ? {} : { previousStatement: null, nextStatement: null }) };
}

function expression(type: string, hue: number, message0: string, args0: object[], output: string) {
  const colour = blockColors[hue];
  return { type, colour, message0, args0, output, inputsInline: true };
}

Blockly.common.defineBlocksWithJsonArray([
  statement('pf_setup', 42, 'When program starts %1 %2', [{type:'input_dummy'}, body('DO')], true),
  statement('pf_loop', 265, 'Repeat forever %1 %2', [{type:'input_dummy'}, body('DO')], true),
  statement('pf_if', 265, 'if %1 do %2', [value('COND', ['Boolean', 'Number']), body('DO')]),
  statement('pf_if_else', 265, 'if %1 do %2 else %3', [value('COND', ['Boolean', 'Number']), body('DO'), body('ELSE')]),
  statement('pf_repeat', 265, 'repeat %1 times %2', [value('COUNT', 'Number'), body('DO')]),
  statement('pf_wait', 265, 'Wait %1 ms', [value('MS', 'Number')]),
  statement('pf_wait_us', 265, 'Wait %1 µs', [value('US', 'Number')]),
  expression('pf_millis', 265, 'elapsed milliseconds', [], 'Number'),
  expression('pf_micros', 265, 'elapsed microseconds', [], 'Number'),
  statement('pf_mode', 190, 'Set pin %1 to %2', [pins(), mode]),
  statement('pf_high', 190, 'Write pin %1 to HIGH', [pins()]),
  statement('pf_write',190,'Write pin %1 to %2',[pins(),value('LEVEL',['Boolean','Number'])]),
  statement('pf_tone',190,'play tone on pin %1 at %2 Hz',[pins('PIN','8'),value('HZ','Number')]),
  statement('pf_no_tone',190,'stop tone on pin %1',[pins('PIN','8')]),
  statement('pf_low', 190, 'Write pin %1 to LOW', [pins()]),
  expression('pf_digital', 190, 'read digital pin %1', [pins()], 'Number'),
  expression('pf_analog', 156, 'read analog pin %1', [pins('PIN', 'A0')], 'Number'),
  { ...statement('pf_pwm', 156, 'write PWM pin %1 duty %2', [pins('PIN', '9'), value('DUTY', 'Number')]), inputsInline: true },
  statement('pf_servo', 156, 'set servo pin %1 angle %2', [pins('PIN', '9'), value('ANGLE', 'Number')]),
  expression('pf_map',156,'map %1 from %2 to %3 into %4 to %5',
    ['VALUE','LOW','HIGH','FROM','TO'].map(name=>value(name,'Number')),'Number'),
  expression('pf_distance', 156, 'ultrasonic distance (cm) trig %1 echo %2', [pins('TRIG', '7'), pins('ECHO', '8')], 'Number'),
  statement('pf_lcd_print',156,'LCD row %1 col %2 print %3',[
    {type:'field_dropdown',name:'ROW',options:menu(['1','2'])},
    {type:'field_number',name:'COL',value:1,min:1,max:16,precision:1},
    value('VALUE',['String','Number','Boolean'])
  ]),
  statement('pf_lcd_bus',156,'LCD I²C SDA %1 SCL %2',[pins('SDA','21'),pins('SCL','22')]),
  statement('pf_lcd_clear',156,'clear LCD',[]),
  statement('pf_lcd_light',156,'LCD backlight %1',[{type:'field_dropdown',name:'LIGHT',options:menu(['ON','OFF'])}]),
  statement('pf_serial_begin', 325, 'start serial at %1 baud', [baud]),
  statement('pf_serial_print', 325, 'Serial.%1 %2', [
    {type:'field_dropdown',name:'METHOD',options:menu(['println','print'])},value('VALUE', ['String', 'Number', 'Boolean'])]),
  expression('pf_serial_available', 325, 'serial bytes available', [], 'Number'),
  expression('pf_serial_read', 325, 'read serial byte', [], 'Number'),
]);

export const categories = [
  { name: 'Events', colour: '#a17113', types: ['pf_setup'] },
  { name: 'Control', colour: '#7353ac', types: ['pf_loop', 'pf_if', 'pf_if_else', 'pf_repeat', 'pf_wait','pf_wait_us','pf_millis','pf_micros'] },
  { name: 'Digital I/O', colour: '#167b90', types: ['pf_mode', 'pf_digital', 'pf_high', 'pf_low','pf_write', 'pf_tone', 'pf_no_tone'] },
  { name: 'Analog I/O', colour: '#168562', types: ['pf_analog', 'pf_pwm', 'pf_servo', 'pf_distance','pf_map'] },
  { name: 'Logic', colour: '#52729e', types: ['math_number','math_arithmetic','logic_boolean','logic_compare','logic_operation','logic_negate'] },
  { name: 'Variables', colour: '#a04b75', types: ['variables_set', 'variables_get','math_change'] },
  { name: 'Serial', colour: '#a24c79', types: ['pf_serial_begin', 'pf_serial_print', 'text', 'pf_serial_available', 'pf_serial_read'] },
  { name:'LCD I²C',colour:'#117455',types:['pf_lcd_print','pf_lcd_clear','pf_lcd_light','pf_lcd_bus'] },
  { name:'C++',colour:'#546680',types:['pf_cpp_raw','pf_cpp_call'] },
] as const;

export const blockTypes = new Set<string>([...categories.flatMap(category=>category.types as readonly string[]),...importedBlockTypes]);
export const numberBlock = (n: number) => ({ type: 'math_number', fields: { NUM: n } });

const withNumber = (type: string, input: string, n: number) => ({
  kind: 'block', type, inputs: { [input]: { shadow: numberBlock(n) } },
});

const flyout = (type: string) => ({ kind: 'block', type });
export const toolbox = {
  kind: 'categoryToolbox',
  contents: categories.map(({ name, colour, types }) => {
    if(name==='LCD I²C') return {kind:'category',name,colour,contents:[
      {...flyout('pf_lcd_print'),inputs:{VALUE:{shadow:{type:'text',fields:{TEXT:'Hello, world!'}}}}},
      flyout('pf_lcd_clear'),flyout('pf_lcd_light'),flyout('pf_lcd_bus')
    ]};
    if (name === 'Variables') return { kind: 'category', name, colour, custom: 'VARIABLE' };
    if (name === 'Logic') return {
      kind: 'category', name, colour,
      contents: [
        flyout('math_number'),
        {...flyout('math_arithmetic'),inputs:{A:{shadow:numberBlock(1)},B:{shadow:numberBlock(1)}}},
        ...['TRUE', 'FALSE'].map((BOOL) => ({ ...flyout('logic_boolean'), fields: { BOOL } })),
        ...['EQ', 'NEQ', 'GT', 'LT', 'GTE', 'LTE'].map((OP) => ({ ...flyout('logic_compare'), fields: { OP } })),
        ...['AND', 'OR'].map((OP) => ({ ...flyout('logic_operation'), fields: { OP } })),
        flyout('logic_negate'),
      ],
    };

    const defaults: Record<string, [string, number]> = {
      pf_wait_us:['US',10],
      pf_tone: ['HZ', 440], pf_wait: ['MS', 1000], pf_repeat: ['COUNT', 5], pf_pwm: ['DUTY', 128], pf_servo: ['ANGLE', 90],
    };
    return {
      kind: 'category', name, colour,
      contents: types.map((type) => type==='pf_map'?{
        ...flyout(type),inputs:Object.fromEntries(['VALUE','LOW','HIGH','FROM','TO'].map((name,index)=>[name,{shadow:numberBlock([0,0,1023,0,255][index])}]))
      }:defaults[type] ? withNumber(type, ...defaults[type]) : flyout(type)),
    };
  }),
};
