import {kindOf,type Layout} from '../circuit/bench.ts';
import {isUnoFamily,type BoardId} from '../boards/boards.ts';

export type Peer={board:BoardId;code:string;key?:string};
export function boardKey(layout:Layout,id:BoardId){
  const kind={unoWifi:'unoWifi',uno:'uno',mega:'mega',nano:'nano',esp32:'espDev',nodemcu:'nodeMcu',wroom32u:'wroomU',esp32cam:'espCam'}[id];
  return Object.keys(layout.parts).find(k=>kindOf(k)===kind&&!layout.parts[k].hidden);
}
export function partner(layout:Layout,board:BoardId){
  const choices:BoardId[]=isUnoFamily(board)?['esp32','nodemcu','wroom32u','esp32cam']:['uno','nano','mega','unoWifi'];
  return boardKey(layout,board)&&choices.find(id=>boardKey(layout,id));
}
export function baudMatches(a?:number,b?:number){
  return !!a && !!b && Math.abs(a-b)<=Math.min(a,b)*.04;
}
// In combined actuator maps the ESP keeps GPIO 0–39, AVR starts at 64.
export function combined<T>(esp?:Record<number,T>,avr?:Record<number,T>):Record<number,T>{
  const result={...esp};
  for(const [pin,value] of Object.entries(avr??{})) result[64+Number(pin)]=value as T;
  return result;
}
export const pairingSketch=`void setup() {
  Serial.begin(9600);
}

void loop() {
  if (Serial.available()) {
    int value = Serial.read();
    if (value == '?') Serial.println("OK");
  }
}
`;
