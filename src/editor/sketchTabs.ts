import {kindOf,type Layout} from '../circuit/bench.ts';
import {boards,type BoardId} from '../boards/boards.ts';

const types={uno:'uno',mega:'mega',nano:'nano',espDev:'esp32',nodeMcu:'nodemcu',wroomU:'wroom32u',espCam:'esp32cam'} as const;
export function boardFor(key:string):BoardId|undefined {
  if(!/^(uno|mega|nano|espDev|espCam|nodeMcu|wroomU)(?:[2-9]|[1-9]\d+)?$/.test(key))return;
  return types[kindOf(key) as keyof typeof types];
}
export function defaultKey(board:BoardId){
  return {uno:'uno',mega:'mega',nano:'nano',esp32:'espDev',nodemcu:'nodeMcu',wroom32u:'wroomU',esp32cam:'espCam',esp8266:'nodeWifi'}[board];
}
export function tabLabel(key:string){
  const board=boardFor(key)!;
  const suffix=key.slice(kindOf(key).length);
  return boards[board].name+(suffix?' #'+suffix:'');
}
export function tabKeys(layout:Layout,active:string,others:string[]){
  const visible=Object.keys(layout.parts).filter(k=>boardFor(k)&&!layout.parts[k].hidden);
  const extras=[...new Set([active,...others])].filter(k=>boardFor(k)&&!visible.includes(k));
  return [...visible,...extras.sort()];
}
export const blankSketch='void setup() {\n}\n\nvoid loop() {\n}\n';
