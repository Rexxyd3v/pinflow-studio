import {zlibSync,unzlibSync,strToU8,strFromU8} from 'fflate';
const prefix='pfz1:';
export function packSession(json:string){
  if(json.length<128*1024)return json;
  const bytes=zlibSync(strToU8(json),{level:1});
  let text='';
  for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return prefix+btoa(text);
}
export function unpackSession(text:string){
  if(!text.startsWith(prefix))return text;
  const raw=atob(text.slice(prefix.length));
  const packed=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++)packed[i]=raw.charCodeAt(i);
  const bytes=unzlibSync(packed);
  // fflate inflates the payload but doesn't validate its zlib Adler-32 trailer.
  // Reject silent damage before the autosave can replace a known-good backup.
  let a=1,b=0;
  for(let i=0;i<bytes.length;){
    const end=Math.min(i+4096,bytes.length);
    while(i<end){a+=bytes[i++];b+=a;}
    a%=65521;b%=65521;
  }
  const expected=new DataView(packed.buffer).getUint32(packed.length-4);
  if(expected!==b*65536+a)throw Error('Damaged autosave');
  return strFromU8(bytes);
}
