// Light gains are independent of air temperature. The lux estimate represents
// a sensor on the work surface, not a calibrated physical photometer.
export interface Lighting {
  intensity:number; ambient:number; direct:number; kelvin:number; tint:string;
  window?:'sunlight'|'sunset'; direction?:number;
}
export interface Room {
  temperature?:number; rain?:number; lighting?:Lighting;
}
export const daylight:Lighting={intensity:100,ambient:100,direct:100,kelvin:5500,tint:'#ffffff'};
export const night:Lighting={intensity:60,ambient:53,direct:95,kelvin:7200,tint:'#afffeb'};
export const sunlight:Lighting={intensity:116,ambient:80,direct:135,kelvin:4900,tint:'#fff1d1',window:'sunlight',direction:322};
export const sunset:Lighting={intensity:91,ambient:56,direct:142,kelvin:3100,tint:'#ffccaa',window:'sunset',direction:215};
export const lightPresets={Day:daylight,Sunlight:sunlight,Sunset:sunset,Night:night};

export function validRoom(room:Room){
  if(!room||typeof room!=='object'||Array.isArray(room)||Object.keys(room).some(k=>!['temperature','rain','lighting'].includes(k)))return false;
  const {temperature:t,rain,lighting:l}=room;
  const within=(n:number,a:number,b:number)=>Number.isInteger(n)&&n>=a&&n<=b;
  if(t!==undefined&&!within(t,0,50)||rain!==undefined&&!within(rain,0,100))return false;
  return l===undefined || !!l&&typeof l==='object'&&Object.keys(l).every(k=>['intensity','ambient','direct','kelvin','tint','window','direction'].includes(k))&&
    (l.window===undefined||l.window==='sunlight'||l.window==='sunset')&&
    (l.direction===undefined||within(l.direction,0,360))&&
    typeof l.tint==='string'&&/^#[\da-f]{6}$/i.test(l.tint)&&within(l.kelvin,2500,9000)&&
    within(l.ambient,0,150)&&within(l.direct,0,150)&&within(l.intensity,10,150);
}
export function illuminance(l:Lighting){
  const rgb=parseInt(l.tint.slice(1),16);
  const luminance=((rgb>>16)*.213+((rgb>>8)&255)*.715+(rgb&255)*.072)/255;
  return Math.round(l.intensity*(l.ambient*.02+l.direct*.03)*(.4+.6*luminance));
}
export function roomLux(env?:{room?:Room;light?:number}){
  return env?.room?.lighting?illuminance(env.room.lighting):env?.light;
}
export function roomInput(kind:string,index:number,room?:Room){
  if(index===0&&kind==='rainPlate')return room?.rain;
  if(index===0&&(kind==='dhtBlue'||kind==='dhtWhite'||kind==='dallas'))return room?.temperature;
  if(index===5&&kind==='motionImu')return room?.temperature;
}
