export type DigitalWiring={
  analog?:number[];
  avcc?:number;
  aref?:number;
  reset?:boolean;
  nets:{pins:number[];level?:boolean}[];
  sonar:{key:string;trig:number;echo:number;distance:number|null}[];
};

export const emptyDigitalWiring:DigitalWiring={nets:[],sonar:[]};
export const sonarRange={min:2,max:400};

export function echoDuration(distance:number|null) {
  if(distance===null || distance<sonarRange.min || distance>sonarRange.max) return 0;
  return Math.round(distance*58*16);
}
