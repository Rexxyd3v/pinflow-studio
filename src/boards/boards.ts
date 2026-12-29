export const supportedBoards=['uno','unoWifi','nano','mega','esp32','nodemcu','wroom32u','esp32cam'] as const;
export type BoardId = typeof supportedBoards[number];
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
  unoWifi:{...baseBoards.uno,name:'Arduino UNO R4 WiFi',fqbn:'arduino:renesas_uno:unor4wifi',core:'arduino:renesas_uno',
    cautions:{0:'D0 is Serial1 RX.',1:'D1 is Serial1 TX.'},
    peripherals:['USB serial','ADC','PWM','I²C','SPI','12×8 LED matrix','WiFiS3']},
  mega:{...baseBoards.uno,name:'Arduino Mega 2560 R3',fqbn:'arduino:avr:mega:cpu=atmega2560',
    digital:[...sequence(54),...sequence(16,'A')],analog:sequence(16,'A'),
    pwm:[...sequence(14).slice(2),'44','45','46'],
    peripherals:['USB serial','ADC','PWM','Servo','I²C','SPI']},
  nano:{...baseBoards.uno,name:'Arduino Nano',fqbn:'arduino:avr:nano:cpu=atmega328',analog:sequence(8,'A')},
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
export const isUnoFamily=(board:BoardId)=>isAvr(board)||board==='unoWifi';
export function pinError(board: Board, pin: string, use: PinUse): string | undefined {
  if(use==='analog' && board.analog.includes(pin)) return;
  if(!board.digital.includes(pin) && board.analog.includes(pin)) return pin+' is analog input only.';
  if (Object.hasOwn(board.restrictions, pin)) return board.restrictions[pin];
  if (!board.digital.includes(pin)) return `Pin ${pin} is unavailable on ${board.name}.`;
  if (board.inputOnly.includes(pin) && ['output', 'pwm', 'pullup'].includes(use)) {
    return `Pin ${pin} is input-only and has no internal pull-up.`;
  }
  if (use === 'analog' && !board.analog.includes(pin)) return `Pin ${pin} has no analog input.`;
  if (use === 'pwm' && !board.pwm.includes(pin)) return `Pin ${pin} does not support PWM.`;
}
