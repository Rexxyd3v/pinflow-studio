export const ledProfiles = {
  red:    { label:'Red',    knee:1.90, tint:0xa80918, light:0xff1016, core:0xff3a18 },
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

// Nominal Yageo CFR axial body and lead dimensions in mm. The bent leads
// keep the same five-hole spacing so existing breadboard wiring stays put.
export const resistorPackages=[
  {watts:.125,label:'⅛ W',length:3.4,diameter:1.9,lead:.45},
  {watts:.25, label:'¼ W',length:6.3,diameter:2.4,lead:.55},
  {watts:.5,  label:'½ W',length:9,diameter:3.3,lead:.55},
  {watts:1,   label:'1 W',length:11.5,diameter:4.5,lead:.8},
] as const;
export type ResistorWatts=typeof resistorPackages[number]['watts'];
export const resistorPackage=(rating?:ResistorWatts)=>resistorPackages.find(p=>p.watts===rating)??resistorPackages[1];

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

// 25 °C nominal linearizations for circuit previews. Reverse ratings and
// average forward-current limits follow the Vishay 1N58xx / 1N400x families.
export const diodeProfiles={
  '1N4148':{knee:.58,ohms:6.5,amps:.15,reverse:75},
  '1N5822':{knee:.27,ohms:.08,amps:3,reverse:40},
  '1N5821':{knee:.25,ohms:.08,amps:3,reverse:30},
  '1N5820':{knee:.23,ohms:.08,amps:3,reverse:20},
  '1N5819':{knee:.26,ohms:.32,amps:1,reverse:40},
  '1N5818':{knee:.24,ohms:.3,amps:1,reverse:30},
  '1N5817':{knee:.21,ohms:.23,amps:1,reverse:20},
  '1N4001':{knee:.65,ohms:.43,amps:1,reverse:50},
  '1N4004':{knee:.65,ohms:.43,amps:1,reverse:400},
  '1N4007':{knee:.65,ohms:.43,amps:1,reverse:1000},
} as const;
export type Diode=keyof typeof diodeProfiles;
export const capacitorRatings=[6.3,10,16,25,35,50,63,100,160,200,250,400,450];
