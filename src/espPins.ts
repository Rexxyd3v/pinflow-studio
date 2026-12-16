// Component side, antenna at the top. scripts/esp_boards.py reads this table too.
export const espBoards = {
  "espDev": {
    "name":"ESP32 DevKit V1","prefix":"ESP","span":10,"width":28.2,"length":51.8,
    "left":["EN","VP","VN","D34","D35","D32","D33","D25","D26","D27","D14","D12","D13","GND1","VIN"],
    "right":["D23","D22","TX0","RX0","D21","D19","D18","D5","TX2","RX2","D4","D2","D15","GND2","3V3"]
  },
  "nodeMcu": {
    "name":"NodeMCU ESP-32S","prefix":"MCU","span":9,"width":25.4,"length":48.25,
    "left":["3V3","EN","SVP","SVN","P34","P35","P32","P33","P25","P26","P27","P14","P12","GND1","P13","SD2","SD3","CMD","5V"],
    "right":["GND2","P23","P22","TX","RX","P21","GND3","P19","P18","P5","P17","P16","P4","P0","P2","P15","SD1","SD0","CLK"]
  }
} as const;

export type EspKind=keyof typeof espBoards;
export function isEsp(kind:string):kind is EspKind {return Object.hasOwn(espBoards,kind);}
export const espFlipHeight=15.6;
export const espPitch=2.54;
export type GpioMode='high'|'low'|'up'|'down';
export type EspSettings={usb?:boolean;gpio?:Record<string,GpioMode>};
const aliases:Record<string,number|undefined>={VP:36,VN:39,SVP:36,SVN:39,TX:1,RX:3,TX0:1,RX0:3,TX2:17,RX2:16};
export function espPins(kind:EspKind) {
  const {left,right,prefix,span}=espBoards[kind];
  return [left,right].flatMap((row,side)=>row.map((name,i)=>{
    const gpio:number|undefined=/^[DP]\d+$/.test(name)?Number(name.slice(1)):aliases[name];
    return {id:prefix+' '+name,name,gpio,dx:side*span,dz:i,
      x:(side-.5)*span*espPitch,z:(i-(row.length-1)/2)*espPitch,
      inputOnly:gpio!==undefined && gpio>=34,adc:gpio!==undefined && [0,2,4,12,13,14,15,25,26,27,32,33,34,35,36,39].includes(gpio),
      flash:/^(SD[0-3]|CMD|CLK)$/.test(name)};
  }));
}
export function validSettings(kind:EspKind,p:EspSettings) {
  if(p.usb!==undefined && typeof p.usb!=='boolean') return false;
  if(p.gpio===undefined) return true;
  const pins=espPins(kind);
  return !!p.gpio && typeof p.gpio==='object' && !Array.isArray(p.gpio) &&
    Object.entries(p.gpio).every(([n,mode])=>['high','low','up','down'].includes(mode) &&
      pins.some(s=>s.gpio!==undefined && String(s.gpio)===n && !s.inputOnly));
}
