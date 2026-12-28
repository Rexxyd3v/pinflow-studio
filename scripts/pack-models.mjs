// Lossless packing of the shipped GLBs. Keep the artist sources, texture bytes,
// material names and vertex/index order intact for picking and animation.
import meshopt from 'meshoptimizer';
const {MeshoptEncoder,MeshoptDecoder}=meshopt;
const ext='EXT_meshopt_compression';
const pad=n=>(4-n%4)%4;
export async function packModel(source){
  const input=Buffer.from(source);
  if(input.toString('ascii',0,4)!=='glTF'||input.readUInt32LE(4)!==2)return input;
  const end=20+input.readUInt32LE(12);
  const json=JSON.parse(input.subarray(20,end));
  if(json.buffers?.length!==1||json.buffers[0].uri||!json.bufferViews||json.extensionsUsed?.includes(ext))return input;
  await Promise.all([MeshoptEncoder.ready,MeshoptDecoder.ready]);
  const bin=input.subarray(end+8);
  const chunks=[];
  let offset=0,virtual=0;
  for(const [i,view] of json.bufferViews.entries()){
    const start=view.byteOffset??0;
    const raw=bin.subarray(start,start+view.byteLength);
    const [accessor,other]=json.accessors.filter(a=>a.bufferView===i);
    const mode=view.target===34963?'INDICES':'ATTRIBUTES';
    const stride=accessor&&view.byteLength/accessor.count;
    let bytes=raw;
    if(accessor&&!other&&!view.extensions&&!accessor.byteOffset&&raw.length>=256&&
       Number.isInteger(stride)&&(mode==='INDICES'?[2,4].includes(stride):stride%4===0&&stride<=256)){
      const count=accessor.count;
      const encoded=MeshoptEncoder.encodeGltfBuffer(raw,count,stride,mode);
      if(encoded.length+128<raw.length){
        const decoded=Buffer.alloc(raw.length);
        MeshoptDecoder.decodeGltfBuffer(decoded,count,stride,encoded,mode);
        if(!raw.equals(decoded))throw Error('Mesh buffer failed round trip');
        bytes=encoded;
        view.buffer=1;
        view.byteOffset=virtual;
        virtual+=raw.length+pad(raw.length);
        view.extensions={[ext]:{buffer:0,byteOffset:offset,byteLength:bytes.length,byteStride:stride,count,mode}};
      }
    }
    if(view.buffer===0)view.byteOffset=offset;
    chunks.push(bytes,Buffer.alloc(pad(bytes.length)));
    offset+=bytes.length+pad(bytes.length);
  }
  if(!virtual)return input;
  json.buffers=[{byteLength:offset},{byteLength:virtual,extensions:{[ext]:{fallback:true}}}];
  (json.extensionsUsed??=[]).push(ext);
  (json.extensionsRequired??=[]).push(ext);
  const doc=Buffer.from(JSON.stringify(json));
  const length=doc.length+pad(doc.length);
  const head=Buffer.from(input.subarray(0,20));
  head.writeUInt32LE(28+length+offset,8);
  head.writeUInt32LE(length,12);
  const chunk=Buffer.from(input.subarray(end,end+8));
  chunk.writeUInt32LE(offset,0);
  const result=Buffer.concat([head,doc,Buffer.alloc(pad(doc.length),32),chunk,...chunks]);
  return result.length<input.length?result:input;
}
