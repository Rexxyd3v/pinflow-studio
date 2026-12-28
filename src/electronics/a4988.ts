// Red StepStick, component side up, VREF adjuster nearest the bottom edge.
export const a4988Rows=[
  ['EN','MS1','MS2','MS3','RESET','SLEEP','STEP','DIR'],
  ['VMOT','GND2','2B','2A','1A','1B','VDD','GND']
] as const;
export const a4988Id=(name:string)=>'A4988 '+name;
export const defaultVref=.8;
// R100 sense resistors on the pictured carrier. Each full step spans 16 ticks.
export function microsteps(ms1:boolean,ms2:boolean,ms3:boolean){
  return ms3?(ms1&&ms2?16:1):ms2?(ms1?8:4):ms1?2:1;
}
export function phaseCurrents(phase:number){
  const angle=phase*Math.PI/32;
  return [Math.cos(angle),Math.sin(angle)] as const;
}
