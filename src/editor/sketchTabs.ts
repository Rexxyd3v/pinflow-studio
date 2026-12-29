import {kindOf,type Layout} from '../circuit/bench.ts';
import {boards,type BoardId} from '../boards/boards.ts';

const types={unoWifi:'unoWifi',uno:'uno',mega:'mega',nano:'nano',espDev:'esp32',nodeMcu:'nodemcu',wroomU:'wroom32u',espCam:'esp32cam'} as const;
export function boardFor(key:string):BoardId|undefined {
  if(!/^(unoWifi|uno|mega|nano|espDev|espCam|nodeMcu|wroomU)(?:[2-9]|[1-9]\d+)?$/.test(key))return;
  return types[kindOf(key) as keyof typeof types];
}
export function defaultKey(board:BoardId){
  return {unoWifi:'unoWifi',uno:'uno',mega:'mega',nano:'nano',esp32:'espDev',nodemcu:'nodeMcu',wroom32u:'wroomU',esp32cam:'espCam'}[board];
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
// Only adopt the first physical controller. Adding another board or moving
// parts must never redirect the active sketch to a different controller.
export function firstController(before:Layout,after:Layout){
  const visible=(layout:Layout)=>Object.keys(layout.parts).filter(k=>boardFor(k)&&!layout.parts[k].hidden);
  const added=visible(after);
  if(added.length!==1||visible(before).length)return;
  const key=added[0];
  return {key,board:boardFor(key)!};
}

// A removed controller keeps its sketch tab. Leave intentionally selected
// offline tabs alone when unrelated components move.
export function replacementController(before:Layout,after:Layout,active:string,peer?:string){
  const present=(l:Layout,k:string)=>!!l.parts[k]&&!l.parts[k].hidden;
  if(!present(before,active)||present(after,active))return;
  const remaining=Object.keys(after.parts).filter(k=>boardFor(k)&&present(after,k));
  return remaining.find(k=>boardFor(k)===boardFor(active))??
    remaining.find(k=>k===peer)??remaining[0];
}

// A populated sketch can drive onboard peripherals without a single jumper.
// Only treat the empty editor template as a power-only circuit.
export function hasSketch(source:string){
  const trimmed=source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,'').replace(/\s+/g,'');
  return trimmed!==''&&!/^(?:#include<Arduino\.h>)?voidsetup\(\)\{\}voidloop\(\)\{\}$/.test(trimmed);
}
export const blankSketch='void setup() {\n}\n\nvoid loop() {\n}\n';
