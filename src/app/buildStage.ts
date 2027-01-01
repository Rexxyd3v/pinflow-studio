export const buildLabels = {
  preparing:'Preparing build…',
  waiting:'Waiting for compiler…',
  checking:'Checking board core…',
  compiling:'Compiling…',
  linking:'Linking firmware…',
  packing:'Packing firmware…',
  finishing:'Finishing build…',
  cancelling:'Cancelling…',
  starting:'Starting simulation…',
  esp:'Booting ESP32…',
  r4:'Starting R4 compatibility simulation…',
  power:'Waiting for power or EN',
  restarting:'Restarting after power recovery',
};
export type BuildPhase = keyof typeof buildLabels;
export const preparingBuild = {phase:'preparing',percent:5} as const;

// These estimates are only shown in Build output. The circuit uses the phase.
export type BuildStage = {phase:BuildPhase;percent:number};
export function buildStage(line:string):BuildStage|undefined{
  if(line.startsWith('Waiting for the compiler'))return {phase:'waiting',percent:5};
  if(line.startsWith('Checking '))return {phase:'checking',percent:10};
  if(line.startsWith('Compiling '))return {phase:'compiling',percent:25};
  if(line.startsWith('Linking simulation firmware'))return {phase:'linking',percent:75};
  if(line.startsWith('Packing simulation image'))return {phase:'packing',percent:90};
  if(line.startsWith('Sketch uses ')||line.startsWith('Firmware compiled in '))return {phase:'finishing',percent:90};
}
