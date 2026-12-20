import { Color } from 'three';
import { defaultOhms, ledLimits, ledProfiles } from '../../electronics/componentValues.ts';

// The three dies have different forward voltages. White-balance the display
// at equal drive with the default series resistors. Measured currents stay in mA.
const reference = (['red','green','blue'] as const).map(channel =>
  1000 * (5 - ledProfiles[channel].knee) / (defaultOhms + ledLimits.dynamicOhms));

// Linear-light corner colours indexed by the active R, G and B bits.
const finishes = [
  { tint:0xb8c4cb, light:0, core:0 },
  ledProfiles.red, ledProfiles.green, ledProfiles.yellow, ledProfiles.blue,
  { tint:0xb4098b, light:0xff12c9, core:0xff8cfa },
  { tint:0x028aab, light:0x00eaff, core:0xa3ffff },
  ledProfiles.white,
].map(({tint,light,core})=>({
  tint:new Color(tint), light:new Color(light), core:new Color(core),
}));

export function rgbLight(currents:readonly number[]) {
  const [r,g,b]=reference.map((ma,i)=>Math.max(0,currents[i]??0)/ma);
  const peak=Math.max(r,g,b);
  const power=Math.min(1.3,Math.sqrt(peak));
  if(!peak) return {...finishes[0],power};
  const tint=new Color(0), light=new Color(0), core=new Color(0);
  // Separate hue from brightness so fading a mixture doesn't shift its colour.
  const x=r/peak, y=g/peak, z=b/peak;
  for(let i=1;i<finishes.length;i++) {
    const weight=(i&1?x:1-x)*(i&2?y:1-y)*(i&4?z:1-z);
    if(!weight) continue;
    const stop=finishes[i];
    tint.r+=stop.tint.r*weight; tint.g+=stop.tint.g*weight; tint.b+=stop.tint.b*weight;
    light.r+=stop.light.r*weight; light.g+=stop.light.g*weight; light.b+=stop.light.b*weight;
    core.r+=stop.core.r*weight; core.g+=stop.core.g*weight; core.b+=stop.core.b*weight;
  }
  return {tint,light,core,power};
}
