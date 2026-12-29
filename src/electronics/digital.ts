export type SensorLine={key:string;kind:'dhtBlue'|'dhtWhite'|'dallas'|'infrared'|'rotary'|'hxAmp';pin:number;second?:number;values:number[];remote?:string;press:number};
export type ImuLink={key:string;address:number;values:number[]};
export type DigitalWiring={
  sensors?:SensorLine[];
  imu?:ImuLink[];
  encoders?:{key:string;pin:number;hz:number}[];
  switchPins?:number[];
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

// Hold the AVR in reset until supply recovery has remained stable. A manual
// RESET pulse alone doesn't start the simulated brownout oscillator delay.
export function brownoutGuard(){
  let recovering=false,stable=0;
  return (w:DigitalWiring,elapsedMs:number)=>{
    const v=w.avcc??5;
    if(v<2.7||v>5.5){recovering=true;stable=0;}
    if(recovering){
      if(v<2.8||v>5.5||w.reset)stable=0;
      else stable+=elapsedMs;
      if(stable<65)return true;
      recovering=false;
    }
    return !!w.reset;
  };
}
