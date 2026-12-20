import type {Layout} from '../../circuit/bench.ts';
import type {EspI2c} from '../../electronics/lcd.ts';
import type {GpioMode} from './espPins.ts';
export type EspDrive=EspI2c & {servoRanges?:Record<number,[number,number]>;gpio:Record<string,GpioMode>};
export function withDrive(layout:Layout,drive?:EspDrive):Layout {
  if(!drive || !layout.parts[drive.key]) return layout;
  return {...layout,parts:{...layout.parts,[drive.key]:{...layout.parts[drive.key],gpio:drive.gpio}}};
}
