import type {RadioNetwork,ResponseData} from './radio.ts';

export function hasPageScript(response:ResponseData) {
  return /^text\/html\b/i.test(response.type) && /<script\b|\son[a-z]+\s*=|javascript:/i.test(response.body);
}

// Bind a document to one port on one running board. An old controller must
// never drive a replacement session that happens to receive the same IP.
export function wifiPage(air:RadioNetwork,url:string,page?:ResponseData,file?:string) {
  const base=new URL(url);
  const device=[...air.devices.values()].find(d=>d.addresses.includes(base.hostname));
  if(!device||!air.joined(base.hostname)||base.protocol!=='http:')throw new Error('Select a running virtual server.');
  const active=()=>air.joined(base.hostname)&&air.devices.get(device.key)===device && device.addresses.includes(base.hostname)
    && device.ports.has(Number(base.port||80));
  const path=file?'/index.html':base.pathname+base.search;
  let first=true;
  async function request(method:string,target:string,body:string,previous?:number):Promise<ResponseData>{
    const fail=(status:number,message:string)=>({status,type:'text/plain',body:message});
    if(!active())return fail(410,'Board disconnected');
    if(!['GET','POST'].includes(method)||!target.startsWith('/')||target.startsWith('//')||target.includes('\\'))
      return fail(403,'Only local virtual requests are allowed');
    if(page&&method==='GET'&&target===path&&(first||file)){
      first=false;
      return page;
    }
    // Only the unmodified rover firmware registers this live sensor route.
    // Requests from another board, SD snapshots and controls still execute on the MCU.
    if(device?.previewJpeg&&!base.port&&method==='GET'&&/^\/frame(?:\?n=\d+)?$/.test(target)){
      const jpeg=await device.previewJpeg();
      if(!active())return fail(410,'Board disconnected');
      return jpeg?{status:200,type:'text/plain',body:jpeg}:fail(503,'Choose a camera');
    }
    if(target==='/favicon.ico')return fail(404,'');
    return air.request(base.origin+target,method,body,undefined,{},undefined,previous);
  }
  function openStream(response:ResponseData){
    if(!active()||!response.multipart||response.type!=='image/jpeg'||response.status!==200)return;
    const read=device?.openStream?.(response.body);
    if(read)return ()=>active()?read():undefined;
  }
  return {path,active,request,openStream,title:file||base.host,origin:base.origin};
}
export type WifiPage=ReturnType<typeof wifiPage>;
