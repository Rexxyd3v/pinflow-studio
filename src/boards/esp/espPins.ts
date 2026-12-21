// Component side, antenna at the top. scripts/esp_boards.py reads this table too.
export const espBoards = {
  "wroomU": {
    "name":"ESP32-WROOM-32U","prefix":"WROOM","span":10,"width":27.94,"length":48.26,
    "left":["3V3","EN","VP","VN","IO34","IO35","IO32","IO33","IO25","IO26","IO27","IO14","IO12","GND1","IO13","SD2","SD3","CMD","5V"],
    "right":["GND2","IO23","IO22","TX","RX","IO21","GND3","IO19","IO18","IO5","IO17","IO16","IO4","IO0","IO2","IO15","SD1","SD0","CLK"]
  },
  "espDev": {
    "name":"ESP32 DevKit V1","prefix":"ESP","span":10,"width":28.2,"length":51.8,
    "left":["EN","VP","VN","D34","D35","D32","D33","D25","D26","D27","D14","D12","D13","GND1","VIN"],
    "right":["D23","D22","TX0","RX0","D21","D19","D18","D5","TX2","RX2","D4","D2","D15","GND2","3V3"]
  },
  "espCam": {
    "name":"ESP32-CAM","prefix":"CAM","span":9,"width":27,"length":40.5,
    "left":["5V","GND1","D12","D13","D15","D14","D2","D4"],
    "right":["3V3","D16","D0","GND2","VCC","RX0","TX0","GND3"]
  },
  "nodeMcu": {
    "name":"NodeMCU ESP-32S","prefix":"MCU","span":9,"width":25.4,"length":48.25,
    "left":["3V3","EN","SVP","SVN","P34","P35","P32","P33","P25","P26","P27","P14","P12","GND1","P13","SD2","SD3","CMD","5V"],
    "right":["GND2","P23","P22","TX","RX","P21","GND3","P19","P18","P5","P17","P16","P4","P0","P2","P15","SD1","SD0","CLK"]
  },
  "nodeWifi": {
    "name":"NodeMCU ESP8266 V2","prefix":"WIFI","span":9,"width":25.4,"length":48.26,
    "left":["A0","RSV1","RSV2","SD3","SD2","SD1","CMD","SD0","CLK","GND1","3V3","EN","RST","GND2","VIN"],
    "right":["D0","D1","D2","D3","D4","3V3B","GND3","D5","D6","D7","D8","RX","TX","GND4","3V3C"]
  }
} as const;

// The classic Nano shares the two-row mechanical mounting system with the
// ESP carriers. Orient all of them USB down, looking at the component side.
export const nanoBoard = {
  "name":"Arduino Nano","prefix":"NANO","span":6,"width":17.78,"length":43.18,
  "left":["TX1","RX0","RST1","GND1","D2","D3","D4","D5","D6","D7","D8","D9","D10","D11","D12"],
  "right":["VIN","GND2","RST2","5V","A7","A6","A5","A4","A3","A2","A1","A0","AREF","3V3","D13"]
} as const;
export const headerBoards={...espBoards,nano:nanoBoard};
export type HeaderKind=keyof typeof headerBoards;
export function isCarrier(kind:string):kind is HeaderKind {return Object.hasOwn(headerBoards,kind);}
export const wifiPins:Record<string,number>={D0:16,D1:5,D2:4,D3:0,D4:2,D5:14,D6:12,D7:13,D8:15,RX:3,TX:1,A0:17};
export function allowedPull(kind:HeaderKind,gpio:number,mode:string) {
  if(mode!=='up' && mode!=='down') return true;
  if(kind==='nodeWifi') return (gpio===16)===(mode==='down');
  return kind!=='nano' || mode==='up';
}

export type EspKind=keyof typeof espBoards;
export function isEsp(kind:string):kind is EspKind {return Object.hasOwn(espBoards,kind);}
export const espFlipHeight=15.6;
export const espPitch=2.54;
export type GpioMode='high'|'low'|'up'|'down';
export type EspSettings={usb?:boolean;gpio?:Record<string,GpioMode>};
const aliases:Record<string,number|undefined>={VP:36,VN:39,SVP:36,SVN:39,TX:1,RX:3,TX0:1,RX0:3,TX2:17,RX2:16};
export function headerPins(kind:HeaderKind) {
  const {left,right,prefix,span}=headerBoards[kind];
  return [left,right].flatMap((row,side)=>row.map((name,i)=>{
    const gpio:number|undefined=kind==='nodeWifi'?wifiPins[name]:
      kind==='nano'?(name==='RX0'?0:name==='TX1'?1:/^A[0-7]$/.test(name)?14+Number(name.slice(1)):/^D/.test(name)?Number(name.slice(1)):undefined):
      /^(?:IO|[DP])\d+$/.test(name)?Number(name.replace(/^\D+/,'')):aliases[name];
    return {id:prefix+' '+name,name,gpio,dx:side*span,dz:i,
      x:(side-.5)*span*espPitch,z:(i-(row.length-1)/2)*espPitch,
      inputOnly:gpio!==undefined && (kind==='nano'?gpio>=20:kind==='nodeWifi'?gpio===17:gpio>=34),
      adc:gpio!==undefined && (kind==='nano'?gpio>=14:kind==='nodeWifi'?gpio===17:[0,2,4,12,13,14,15,25,26,27,32,33,34,35,36,39].includes(gpio)),
      flash:kind==='espCam'&&gpio===16||/^(SD[0-3]|CMD|CLK)$/.test(name)};
  }));
}
export const espPins=headerPins;
export function validSettings(kind:HeaderKind,p:EspSettings) {
  if(p.usb!==undefined && typeof p.usb!=='boolean') return false;
  if(p.gpio===undefined) return true;
  const pins=espPins(kind);
  return !!p.gpio && typeof p.gpio==='object' && !Array.isArray(p.gpio) &&
    Object.entries(p.gpio).every(([n,mode])=>['high','low','up','down'].includes(mode) &&
      pins.some(s=>s.gpio!==undefined && String(s.gpio)===n && !s.inputOnly && allowedPull(kind,s.gpio,mode)));
}
