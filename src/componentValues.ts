export const ledProfiles = {
  red:    { label:'Red',    knee:1.90, tint:0xa80918, light:0xff151f, core:0xff9005 },
  green:  { label:'Green',  knee:2.10, tint:0x05843a, light:0x12ff49, core:0xb0ff19 },
  blue:   { label:'Blue',   knee:2.90, tint:0x1638b7, light:0x245bff, core:0x33e1ff },
  yellow: { label:'Yellow', knee:2.00, tint:0xc79007, light:0xffd00b, core:0xfff33d },
  amber:  { label:'Amber',  knee:1.95, tint:0xc75508, light:0xff800d, core:0xffd13b },
  white:  { label:'White',  knee:2.95, tint:0x95a6b3, light:0xf6f9ff, core:0xeaf7ff },
} as const;

// Nominal profiles for the simulated LEDs, independent of hardware tolerances.
export type LedColor=keyof typeof ledProfiles;
export const ledLimits={dynamicOhms:5,maxMA:30,reverseVolts:5};
export const ledProfile=(color:LedColor='red')=>ledProfiles[color];
export const defaultOhms=220;

const digits=['Black','Brown','Red','Orange','Yellow','Green','Blue','Violet','Gray','White'] as const;
export const bandHex={
  Black:'#181617', Brown:'#703817', Red:'#be2026', Orange:'#eb6615', Yellow:'#eabf22',
  Green:'#188943', Blue:'#245ad0', Violet:'#8544a2', Gray:'#828488', White:'#f0eee5',
  Gold:'#c79b43', Silver:'#b7c3cc',
};
export type BandColor=keyof typeof bandHex;

export function resistanceBands(ohms:number):BandColor[]|undefined {
  if(!Number.isFinite(ohms)||ohms<.1||ohms>99_000_000) return;
  // Prefer the standard four-band code. Use five for three significant digits.
  for(const significant of [2,3]) {
    for(let multiplier=-2;multiplier<=7;multiplier++) {
      const power=10**multiplier;
      const value=Math.round(ohms/power);
      if(value<10**(significant-1)||value>=10**significant ||
         Math.abs(value*power-ohms)>ohms*1e-10) continue;
      const color=multiplier===-2?'Silver':multiplier===-1?'Gold':digits[multiplier];
      return [...Array.from(String(value),digit=>digits[Number(digit)]),color,'Gold'];
    }
  }
}

export function parseResistance(text:string) {
  const match=/^(\d+(?:\.\d+)?|\.\d+)\s*(k|K|M)?\s*(?:Ω|ohms?)?$/.exec(text.trim());
  if(!match) return;
  const ohms=Number(match[1])*(match[2]==='M'?1e6:match[2]?1e3:1);
  if(resistanceBands(ohms)) return ohms;
}

export function formatResistance(ohms:number) {
  const unit=ohms>=1e6?'MΩ':ohms>=1e3?'kΩ':'Ω';
  const divisor=ohms>=1e6?1e6:ohms>=1e3?1e3:1;
  return Number((ohms/divisor).toPrecision(4))+' '+unit;
}
