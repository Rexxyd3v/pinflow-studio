// NEC command bytes in transmission order (LSB first), address 0.
export const remoteKeys = [
  ['CH-',0x45],['CH',0x46],['CH+',0x47],
  ['PREV',0x44],['NEXT',0x40],['PLAY',0x43],
  ['−',0x07],['+',0x15],['EQ',0x09],
  ['0',0x16],['100+',0x19],['200+',0x0d],
  ['1',0x0c],['2',0x18],['3',0x5e],
  ['4',0x08],['5',0x1c],['6',0x5a],
  ['7',0x42],['8',0x52],['9',0x4a],
] as const;

export function remoteSignal(pressed:ReadonlySet<string>,parts:Record<string,{hidden?:boolean}>){
  for(const id of pressed){
    if(!id.startsWith('irRemote'))continue;
    const [remote,glyph]=id.split(':');
    const key=remoteKeys.find(([name])=>name===glyph);
    if(key&&parts[remote]&&!parts[remote].hidden)return {id,command:key[1]};
  }
}
