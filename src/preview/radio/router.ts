/** Only simulation credentials belong in a circuit file. */
export type RouterSettings={
  ssid:string;
  password:string;
  power:boolean;
  wifi:boolean;
  uplink:boolean;
};
export type RouterList=Record<string,{hidden?:boolean;router?:RouterSettings}>;
export type RouterButton='Power'|'WPS'|'Reset';
export const routerKey=(id:string)=>/^router\d*$/.test(id);
export function routerDefaults(key='router'):RouterSettings{
  return {ssid:key==='router'?'PinFlow':'PinFlow-'+key.slice(6),password:'',power:true,wifi:true,uplink:true};
}
const bytes=(s:string)=>new TextEncoder().encode(s).length;
const controls=/[\x00-\x1f\x7f]/;
export function credentialError(ssid:string,password:string){
  if(!ssid.trim()||bytes(ssid)>32||controls.test(ssid))return 'Use a network name of 1–32 bytes.';
  if(password&&(bytes(password)<8||bytes(password)>63||controls.test(password)))return 'Use 8–63 bytes for the password, or leave it blank.';
  return '';
}
export function validRouter(r:RouterSettings){
  return !!r&&Object.keys(r).length===5&&typeof r.ssid==='string'&&typeof r.password==='string'&&
    typeof r.power==='boolean'&&typeof r.wifi==='boolean'&&typeof r.uplink==='boolean'&&
    !credentialError(r.ssid,r.password);
}
export function routerList(parts:RouterList){
  return Object.keys(parts).filter(id=>routerKey(id)&&!parts[id].hidden)
    .map(key=>({...parts[key].router??routerDefaults(key),key}));
}
export function routerPress(button:RouterButton,ms:number){
  if(button==='Power')return 'power';
  if(button==='Reset')return ms>=10000?'reset':'prompt';
  return ms>=2000?'wifi':'wps';
}
