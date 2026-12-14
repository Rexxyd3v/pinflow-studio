export type BoardId = 'uno' | 'esp32';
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
const espOutput = ['4', '13', '14', '18', '19', '21', '22', '23', '25', '26', '27', '32', '33'];
const espInputOnly = ['34', '35', '36', '39'];

export const boards: Record<BoardId, Board> = {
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
    name: 'ESP32 Dev Module',
    fqbn: 'esp32:esp32:esp32',
    core: 'esp32:esp32',
    digital: [...espOutput, ...espInputOnly],
    analog: ['4', '13', '14', '25', '26', '27', '32', '33', ...espInputOnly],
    pwm: espOutput,
    inputOnly: espInputOnly,
    restrictions: {
      '0': 'GPIO0 is reserved by this profile because it sets the boot mode.',
      '1': 'GPIO1 is reserved for the USB-serial adapter.',
      '2': 'GPIO2 is reserved by this profile because it is a boot strapping pin.',
      '3': 'GPIO3 is reserved for the USB-serial adapter.',
      '5': 'GPIO5 is reserved by this profile because it is a boot strapping pin.',
      '6': 'GPIO6 is reserved for flash.', '7': 'GPIO7 is reserved for flash.',
      '8': 'GPIO8 is reserved for flash.', '9': 'GPIO9 is reserved for flash.',
      '10': 'GPIO10 is reserved for flash.', '11': 'GPIO11 is reserved for flash.',
      '12': 'GPIO12 is reserved by this profile because it is a boot strapping pin.',
      '15': 'GPIO15 is reserved by this profile because it is a boot strapping pin.',
      '16': 'GPIO16 is reserved by this profile for modules that use PSRAM.',
      '17': 'GPIO17 is reserved by this profile for modules that use PSRAM.',
    },
    cautions: {},
    peripherals: ['USB serial', 'ADC', 'LEDC PWM', 'Servo via LEDC'],
  },
};

export function pinError(board: Board, pin: string, use: PinUse): string | undefined {
  if (Object.hasOwn(board.restrictions, pin)) return board.restrictions[pin];
  if (!board.digital.includes(pin)) return `Pin ${pin} is unavailable on ${board.name}.`;
  if (board.inputOnly.includes(pin) && ['output', 'pwm', 'pullup'].includes(use)) {
    return `Pin ${pin} is input-only and has no internal pull-up.`;
  }
  if (use === 'analog' && !board.analog.includes(pin)) return `Pin ${pin} has no analog input.`;
  if (use === 'pwm' && !board.pwm.includes(pin)) return `Pin ${pin} does not support PWM.`;
}
