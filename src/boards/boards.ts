import {wifiPins} from './esp/espPins.ts';
export type BoardId = 'mega' | 'uno' | 'nano' | 'esp8266' | 'esp32' | 'nodemcu' | 'wroom32u' | 'esp32cam';
// Keep the legacy ID decodable so the file picker can explain incompatible projects.
export const supportedBoards=['uno','nano','mega','esp32','nodemcu','wroom32u','esp32cam'] as const satisfies readonly BoardId[];
export type PinUse = 'digital' | 'analog' | 'pwm' | 'output' | 'pullup';

interface Board {
  name: string;
  fqbn: string;
  core: string;
  digital: readonly string[];
  analog: readonly string[];
  pwm: readonly string[];
  inputOnly: readonly string[];
  restrictions: Readonly<Record<string, string>>;
  cautions: Readonly<Record<string, string>>;
  peripherals: readonly string[];
}

const sequence = (length: number, prefix = '') => Array.from({ length }, (_, i) => prefix + i);
const espOutput = ['0', '1', '2', '3', '4', '5', '12', '13', '14', '15', '16', '17', '18', '19', '21', '22', '23', '25', '26', '27', '32', '33'];
const espInputOnly = ['34', '35', '36', '39'];

const baseBoards: Record<'uno'|'esp32', Board> = {
  uno: {
    name: 'Arduino Uno R3',
    fqbn: 'arduino:avr:uno',
    core: 'arduino:avr',
    digital: [...sequence(14), ...sequence(6, 'A')],
    analog: sequence(6, 'A'),
    pwm: ['3', '5', '6', '9', '10', '11'],
    inputOnly: [],
    restrictions: {},
    cautions: { '0': 'D0 is shared with USB serial RX.', '1': 'D1 is shared with USB serial TX.' },
    peripherals: ['USB serial', 'ADC', 'PWM', 'Servo'],
  },
  esp32: {
    name: 'ESP32 DevKit V1',
    fqbn: 'esp32:esp32:esp32',
    core: 'esp32:esp32',
    digital: [...espOutput, ...espInputOnly],
    analog: ['0', '2', '4', '12', '13', '14', '15', '25', '26', '27', '32', '33', ...espInputOnly],
    pwm: espOutput,
    inputOnly: espInputOnly,
    restrictions: {
      '6': 'GPIO6 is reserved for flash.', '7': 'GPIO7 is reserved for flash.',
      '8': 'GPIO8 is reserved for flash.', '9': 'GPIO9 is reserved for flash.',
      '10': 'GPIO10 is reserved for flash.', '11': 'GPIO11 is reserved for flash.',
    },
    cautions: {
      ...Object.fromEntries(['0','2','5','12','15'].map(n=>[n,'GPIO'+n+' is a strapping pin. Check its level during reset.'])),
      '0':'GPIO0 selects boot mode during reset.',
      '1':'GPIO1 is shared with USB serial TX.', '3':'GPIO3 is shared with USB serial RX.',
      '16':'GPIO16 requires a module without PSRAM.', '17':'GPIO17 requires a module without PSRAM.',
    },
    peripherals: ['USB serial', 'ADC', 'LEDC PWM', 'Servo via LEDC'],
  },
};

export const boards:Record<BoardId,Board>={
  uno:baseBoards.uno,
  mega:{...baseBoards.uno,name:'Arduino Mega 2560 R3',fqbn:'arduino:avr:mega:cpu=atmega2560',
    digital:[...sequence(54),...sequence(16,'A')],analog:sequence(16,'A'),
    pwm:[...sequence(14).slice(2),'44','45','46'],
    peripherals:['USB serial','ADC','PWM','Servo','I²C','SPI']},
  nano:{...baseBoards.uno,name:'Arduino Nano',fqbn:'arduino:avr:nano:cpu=atmega328',analog:sequence(8,'A')},
  esp8266:{
    name:'NodeMCU ESP8266 V2',fqbn:'esp8266:esp8266:nodemcuv2',core:'esp8266:esp8266',
    digital:['16','5','4','0','2','14','12','13','15','3','1'],
    analog:['A0'],pwm:['16','5','4','0','2','14','12','13','15','3','1'],inputOnly:[],
    restrictions:baseBoards.esp32.restrictions,
    cautions:{
      '0':'D3 (GPIO0) must be HIGH for normal boot.', '2':'D4 (GPIO2) must be HIGH for normal boot.',
      '15':'D8 (GPIO15) must be LOW for normal boot.',
      '1':'GPIO1 is shared with serial TX.', '3':'GPIO3 is shared with serial RX.',
    },
    peripherals:['USB serial','ADC','PWM','Servo','I²C'],
  },
  esp32:baseBoards.esp32,
  esp32cam:{...baseBoards.esp32,name:'AI Thinker ESP32-CAM',fqbn:'esp32:esp32:esp32cam',
    digital:['0','1','2','3','4','12','13','14','15'],analog:['0','2','4','12','13','14','15'],
    pwm:['0','1','2','3','4','12','13','14','15'],inputOnly:[],
    restrictions:{'16':'GPIO16 is reserved for PSRAM.'},
    cautions:{...baseBoards.esp32.cautions,'0':'GPIO0 selects boot mode and supplies camera XCLK.','4':'GPIO4 drives the flash LED and SD D1.'},
    peripherals:['OV2640','microSD','Wi-Fi','Bluetooth','UART via MB','PWM']},
  wroom32u:{...baseBoards.esp32,name:'ESP32-WROOM-32U'},
  nodemcu:{...baseBoards.esp32,name:'NodeMCU ESP-32S'},
};

export const isAvr=(board:BoardId)=>boards[board].core==='arduino:avr';
export function pinNumber(board:Board,pin:string) {
  return board===boards.esp8266 && /^D[0-8]$/.test(pin)?String(wifiPins[pin]):pin;
}
export function pinError(board: Board, pin: string, use: PinUse): string | undefined {
  pin=pinNumber(board,pin);
  if(use==='analog' && board.analog.includes(pin)) return;
  if(!board.digital.includes(pin) && board.analog.includes(pin)) return pin+' is analog input only.';
  if(board===boards.esp8266 && use==='pullup' && pin==='16') return 'D0 (GPIO16) has no internal pull-up.';
  if (Object.hasOwn(board.restrictions, pin)) return board.restrictions[pin];
  if (!board.digital.includes(pin)) return `Pin ${pin} is unavailable on ${board.name}.`;
  if (board.inputOnly.includes(pin) && ['output', 'pwm', 'pullup'].includes(use)) {
    return `Pin ${pin} is input-only and has no internal pull-up.`;
  }
  if (use === 'analog' && !board.analog.includes(pin)) return `Pin ${pin} has no analog input.`;
  if (use === 'pwm' && !board.pwm.includes(pin)) return `Pin ${pin} does not support PWM.`;
}
