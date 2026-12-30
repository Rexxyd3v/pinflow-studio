import {roomInput,type Room} from '../circuit/room.ts';
// Module geometry in mm. Pin order is left to right at the connector edge.
type Dial={name:string;min:number;max:number;value:number;unit:string;step:number};
const dial=(name:string,value:number,min=0,max=100,unit='%',step=1):Dial=>({name,min,max,value,unit,step});
const toggle=(name:string)=>dial(name,0,0,1,'');
const sensitivity=dial('Trip point',50);
const temp=(min:number,max:number)=>dial('Temperature',23,min,max,' °C',.1);
const humidity=dial('Humidity',52);
const angle=(name:string)=>dial(name,0,-180,180,'°');
const axis=(name:string)=>dial(name,0,-100);
const rate=(name:string)=>dial(name+' rate',0,-250,250,' °/s');
export const scaleRatings=[1,5,10,20];
export const hxHeader=(i:number)=>({x:i<6?-10.16:10.16,z:(i-(i<6?2.5:7.5))*2.54});
export const cellLead=(i:number)=>({x:(i-1.5)*3.81,y:2.25,z:25.5});
export const cellAxis=-16.6;
// TCRT5000 module, mm. +Z points along the right-angle header.
export const tcrtSpec={width:14,pcb:31,reach:6.7,top:8.5,height:13.8,eyeZ:-14.95,holeZ:5.25,gap:2.5};
function moduleSpec(name:string,id:string,pins:string,width:number,length:number,height:number,min:number,ma:number,
  fields:Dial[],keywords:string){
  return {name,id,pins:pins.split(' '),width,length,height,min,ma,fields,keywords};
}
export const sensors={
  hxAmp:moduleSpec('HX711 · Amplifier','HX711','E+ E- A- A+ B- B+ GND DT SCK VCC',24.6,16.2,11.6,2.6,1.5,
    [],'weighing scale load cell 24 bit ADC bridge data dout clock pd_sck'),
  loadCell:moduleSpec('Load cell · Bar','CELL','E+ E- S- S+',80,51,13.3,1,0,
    [dial('Weight',0,0,24000,' g'),dial('Capacity',5,1,20,' kg')],'weight strain gauge Wheatstone HX711 scale 1kg 5kg 10kg 20kg'),
  obstacle:moduleSpec('IR obstacle · FC-51','FC51','OUT GND VCC',15,46,12,3.2,18,
    [dial('Object distance',20,0,60,' cm'),dial('Detection range',12,2,30,' cm')],'infrared proximity avoidance'),
  tcrt:moduleSpec('TCRT5000 · Reflective sensor','TCRT5000','AO DO GND VCC',tcrtSpec.width,tcrtSpec.pcb+tcrtSpec.reach,tcrtSpec.height,3.3,18,
    [dial('Surface reflectance',20,0,100,'%'),dial('Trip point',50,0,100,'%',1)],
    'infrared reflective line tracking sensor tcrt5000 obstacle follower analog digital comparator'),
  infrared:moduleSpec('IR receiver · VS1838B','VS1838B','OUT GND VCC',7,5.4,11,2.7,.5,
    [dial('NEC address',0,0,255,''),dial('Command',69,0,255,'')],'remote control 38 khz infrared NEC'),
  dhtBlue:moduleSpec('DHT11 · Module','DHT11','DOUT GND VCC',36.7,18.5,9,3.3,1,[dial('Temperature',23,0,50,' °C'),dial('Humidity',52,20,90)],'temperature humidity blue'),
  dhtWhite:moduleSpec('DHT22 · AM2302','DHT22','VCC DATA NC GND',15.2,7.9,27,3.3,1,[temp(-40,80),{...humidity,step:.1}],'temperature humidity white'),
  dallas:moduleSpec('DS18B20','DS18B20','GND DQ VCC',4.9,4.45,9.1,3,1.5,[temp(-55,125)],'Dallas thermometer one wire 1-wire temperature TO-92'),
  pir:moduleSpec('PIR · HC-SR501','PIR','VCC OUT GND',32,24,27,4.5,.065,[toggle('Motion'),dial('Hold time',3,3,300,' s')],'motion infrared fresnel'),
  gasSmoke:moduleSpec('MQ-2 · Smoke','MQ2','VCC GND DO AO',22,35,24,4.8,160,[dial('Smoke / gas',10),sensitivity],'mq2 combustible gas LPG'),
  gasAir:moduleSpec('MQ-135 · Air quality','MQ135','VCC GND DO AO',22,35,24,4.8,160,[dial('Gas response',15),sensitivity],'mq135 pollution air gas'),
  soundMic:moduleSpec('KY-038 · Sound','KY038','AO GND VCC DO',15,43,14,3,5,[dial('Sound level',15),sensitivity],'microphone clap sound sensor'),
  soilProbe:moduleSpec('Soil moisture · FC-28','FC28','AO DO GND VCC',48,100,12,3,8,[dial('Moisture',35),sensitivity],'YL-69 humidity fork probe soil water'),
  rainPlate:moduleSpec('Rain sensor · FC-37','FC37','AO DO GND VCC',81,81,12,3,8,[dial('Wet surface',0),sensitivity],'YL-83 rain water drops'),
  flame:moduleSpec('Flame sensor · KY-026','KY026','AO GND VCC DO',15,43,13,3,5,[dial('Infrared intensity',5),sensitivity],'fire flame infrared'),
  motionImu:moduleSpec('MPU6050 · GY-521','MPU6050','VCC GND SCL SDA XDA XCL AD0 INT',21.3,16.4,12,3,4,
    [angle('Roll'),angle('Pitch'),rate('X'),rate('Y'),rate('Z'),temp(-40,85)],'MPU-6050 accelerometer gyroscope motion orientation I2C'),
  hallSwitch:moduleSpec('Hall sensor · KY-003','KY003','GND VCC S',15,26,12,4.5,5,[toggle('Magnet detected')],'a3144 magnetic hall effect switch'),
  rotary:moduleSpec('Rotary encoder · KY-040','KY040','CLK DT SW VCC GND',19,27,32,3,.4,[dial('Position',0,-999,999,' steps'),toggle('Push switch')],'rotation quadrature knob'),
  joystick:moduleSpec('Joystick · KY-023','KY023','GND VCC VRx VRy SW',27,40.7,33,2.7,1,[axis('X axis'),axis('Y axis'),toggle('Push switch')],'joystick module analog directional input PS2'),
} as const;
export type SensorKind=keyof typeof sensors;
export type ProbeKind='soilProbe'|'rainPlate';
export const isProbeKit=(kind:string):kind is ProbeKind=>kind==='soilProbe'||kind==='rainPlate';
type XZ={x:number;z:number};
// Probe displacement and cable bends are relative to the kit, never the camera.
export type SoilSeat=XZ & {pot:string};
export type SensorOptions={sense?:number[];remotePress?:number;probeOffset?:XZ;probeBends?:XZ[];soilSeat?:SoilSeat;soilMoisture?:number;waterFilm?:number};
export const soilHeight=81;
export const soilMoisture=(pot:SensorOptions)=>pot.soilMoisture??sensors.soilProbe.fields[0].value;

// The pot provides the moisture input, while the FC-28 keeps its own comparator setting.
export function soilInput(p:SensorOptions,parts:Record<string,SensorOptions>){
  const pot=p.soilSeat&&parts[p.soilSeat.pot];
  return pot?{...p,sense:[soilMoisture(pot),sensorValues('soilProbe',p)[1]]}:p;
}
export const maxProbeBends=32;
export const bareSensors=['dhtWhite','dallas','infrared'] as const;
export type BareSensor=typeof bareSensors[number];
export const isBareSensor=(k:string):k is BareSensor=>bareSensors.some(v=>v===k);
// On the wired probe kits the control PCB sits to the right of the probe.
export function sideHeader(k:SensorKind){
  if(k==='tcrt')return {x:0,z:sensors.tcrt.length/2,y:tcrtSpec.top+1.27,reach:tcrtSpec.reach};
  if(k!=='soilProbe'&&k!=='rainPlate'&&k!=='joystick')return;
  return {x:k==='joystick'?0:sensors[k].width/2-7.5,z:sensors[k].length/2,y:3.79,reach:6.7};
}
export function probeParts(kind:ProbeKind,p:SensorOptions){
  const header=sideHeader(kind)!,soil=kind==='soilProbe';
  const x=-12+(p.probeOffset?.x??0),z=header.z-(soil?64:40)+(p.probeOffset?.z??0);
  const bx=header.x,bz=header.z-header.reach-31;
  const w=soil?10.5:27;
  // Separate board and plug footprints leave the open area under the leads free.
  const boxes:[number,number,number,number][]=[
    [bx-7.5,bx+7.5,bz,header.z],[bx-2.54,bx+2.54,bz-12.25,bz],
    [x-w,x+w,z,z+(soil?64:40)],[x-2.54,x+2.54,z-12.25,z]
  ];
  const auto={x:(x+bx)/2,z:Math.min(-header.z+3.5,z-22,bz-22)};
  // An inserted fork occupies the soil, not a second rectangle on the mat.
  if(soil&&p.soilSeat)boxes.length=2;
  return {x,z,bx,bz,boxes,auto};
}
export const sensorKinds=Object.keys(sensors) as SensorKind[];
export const isSensor=(k:string):k is SensorKind=>Object.hasOwn(sensors,k);
export function sensorMap<T>(fn:(k:SensorKind)=>T){
  return Object.fromEntries(sensorKinds.map(k=>[k,fn(k)])) as Record<SensorKind,T>;
}
export function sensorValues(k:SensorKind,p:SensorOptions,room?:Room){
  const values=sensors[k].fields.map((s,i)=>roomInput(k,i,room)??p.sense?.[i]??s.value);
  // Water poured onto a single plate does not make it rain over the whole bench.
  if(k==='rainPlate'&&p.waterFilm!==undefined)values[0]=Math.max(values[0],p.waterFilm);
  return values;
}
export function validSensor(kind:string,p:SensorOptions){
  if(p.waterFilm!==undefined&&(kind!=='rainPlate'||!Number.isInteger(p.waterFilm)||p.waterFilm<0||p.waterFilm>100))return false;
  if(p.soilMoisture!==undefined&&(kind!=='basil'||!Number.isInteger(p.soilMoisture)||p.soilMoisture<0||p.soilMoisture>100))return false;
  if(p.soilSeat!==undefined){
    const s=p.soilSeat;
    if(kind!=='soilProbe'||!s||typeof s.pot!=='string'||!Number.isFinite(s.x)||!Number.isFinite(s.z))return false;
    const radius=Math.hypot(s.x,s.z);
    if(radius<15.99||radius>31.01)return false;
  }
  if(p.probeOffset!==undefined||p.probeBends!==undefined){
    const valid=(v:XZ)=>!!v&&Number.isFinite(v.x)&&Number.isFinite(v.z)&&Math.max(Math.abs(v.x),Math.abs(v.z))<=1e5;
    if(!isProbeKit(kind)||p.probeOffset!==undefined&&!valid(p.probeOffset))return false;
    if(p.probeBends!==undefined&&(!Array.isArray(p.probeBends)||!p.probeBends.length||
      p.probeBends.length>maxProbeBends||!p.probeBends.every(valid)))return false;
  }
  if(p.remotePress!==undefined&&(kind!=='infrared'||!Number.isSafeInteger(p.remotePress)||p.remotePress<0))return false;
  if(p.sense===undefined)return true;
  if(!isSensor(kind)||!Array.isArray(p.sense))return false;
  if(kind==='loadCell'&&(!scaleRatings.includes(p.sense[1])||p.sense[0]>1200*p.sense[1]))return false;
  const fields=sensors[kind].fields;
  return p.sense.length===fields.length&&fields.every(({min,max,step},i)=>{
    const v=p.sense![i],steps=(v-min)/step;
    return Number.isFinite(v)&&v>=min&&v<=max&&Math.abs(steps-Math.round(steps))<1e-6;
  });
}

export function sensorOutput(k:SensorKind,p:SensorOptions,supply:number,held=false,room?:Room){
  const [a,b,c]=sensorValues(k,p,room),signals:Record<string,number>={};
  let detected=false;
  switch(k){
    case 'joystick':
      signals.VRx=supply*(a+100)/200;signals.VRy=supply*(b+100)/200;
      if(c)signals.SW=0;
      detected=!!c;break;
    case 'rotary':
      signals.CLK=signals.DT=supply;
      if(b)signals.SW=0;
      detected=!!b;break;
    case 'hallSwitch':detected=!!a;signals.S=detected?0:supply;break;
    case 'obstacle':detected=a<=b;signals.OUT=detected?0:supply;break;
    case 'tcrt':detected=a>=b;signals.AO=supply*(100-a)/100;signals.DO=detected?0:supply;break;
    case 'dhtBlue':signals.DOUT=supply;break;
    case 'infrared':signals.OUT=supply;break;
    case 'pir':detected=!!a||held;signals.OUT=detected?3.3:0;break;
    case 'motionImu':signals.AD0=0;break;
    case 'soilProbe':case 'rainPlate':case 'flame':
    case 'gasAir':case 'gasSmoke':case 'soundMic':{
      const down=k==='soilProbe'||k==='rainPlate'||k==='flame';
      detected=a>=b;
      signals.AO=supply*(down?100-a:a)/100;
      signals.DO=(k==='soundMic'||k==='flame')===detected?supply:0;
      break;
    }
  }
  return {signals,detected};
}
export function outputOhms(name:string,value:number){
  if(name==='AD0')return 10000;
  if(name==='VRx'||name==='VRy')return 2500;
  if(name==='AO')return 1000;
  if(name==='SW')return 1;
  return value>0&&['CLK','DT','S','DO','DOUT'].includes(name)?10000:55;
}
