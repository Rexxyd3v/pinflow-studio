import * as T from 'three';
import {daylight,type Lighting} from '../room.ts';

// Workbench white point is 5500 K. These linear RGB tints are artistic
// approximations for the key light, independent of sensor temperature.
export function lightBalance(l:Lighting){
  const white=new T.Color(0xfff9ee);
  const temp=white.lerp(new T.Color(l.kelvin<5500?0xffad66:0xb5d7ff),
    Math.abs(l.kelvin-5500)/(l.kelvin<5500?3000:3500));
  const tint=new T.Color(l.tint).lerp(new T.Color(1,1,1),.27);
  const power=l.intensity/100,sky=l.ambient/100*power,key=power*l.direct/100;
  return {sky,key,tint,beam:temp.multiply(tint),shade:Math.min(1,.09+.55*sky+.36*key)};
}

// Azimuth is measured on the mat. The evening sun sits lower and casts longer shadows.
export function lightOffset(l:Lighting=daylight){
  if(l.direction===undefined&&!l.window)return new T.Vector3(-70,180,60);
  const a=(l.direction??41)*Math.PI/180;
  const r=l.window==='sunset'?225:l.window==='sunlight'?169:Math.hypot(70,60);
  return new T.Vector3(-Math.cos(a)*r,l.window==='sunset'?108:180,Math.sin(a)*r);
}

export function roomLight(scene:T.Scene,key:T.DirectionalLight){
  const sky=new T.HemisphereLight(0xffffff,0xb5bcc7,1.1);
  const rim=new T.DirectionalLight(0x8dffed,0);
  rim.position.set(125,84,-184);
  scene.add(sky,rim);
  let last='';
  const floor=new T.Color();
  return (settings=daylight)=>{
    const id=JSON.stringify(settings);
    if(id!==last){
      const b=lightBalance(settings);
      const offset=lightOffset(settings);
      key.position.copy(key.target.position).add(offset);
      key.color.copy(b.beam);key.intensity=b.key*(settings.window==='sunset'?3.8:settings.window?3.05:2);
      const night=1-Math.min(1,b.sky);
      sky.color.set(0xffffff).lerp(new T.Color(0x90cfea),night*.66);
      if(settings.window)sky.color.lerp(new T.Color(0xa2c3ff),.54);
      else sky.color.multiply(b.tint);
      sky.intensity=.19+.91*b.sky;
      scene.environmentIntensity=.11+.35*b.sky;
      rim.color.set(0x75eaff).lerp(b.tint,.48);
      rim.intensity=night*b.key*(settings.window?1.2:3.15);
      rim.position.copy(offset).multiplyScalar(-1);rim.position.y=95;
      floor.setScalar(b.shade**2.18).multiply(b.tint).multiply(
        new T.Color(1,1,1).lerp(new T.Color(.46,.84,1.47),night));
      scene.background=night>.02?new T.Color(0x061519):null;
      last=id;
    }
    return floor;
  };
}
