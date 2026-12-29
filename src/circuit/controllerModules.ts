export const moduleSizes={lBridge:[21.5,21.5],tbBridge:[10.16,10.16],pcaPwm:[31.25,12.7],tft:[17.3,28],boost:[10.5,21.5]};
export const boostPins=['BOOST IN+','BOOST IN−','BOOST OUT+','BOOST OUT−'];
export const boostSpec={min:5,max:35,initial:12,maxInput:32};
export const boostDial=(v=boostSpec.initial)=>(v-boostSpec.min)*100/(boostSpec.max-boostSpec.min);
export const boostVoltage=(pct:number)=>Math.round((boostSpec.min+pct*(boostSpec.max-boostSpec.min)/100)*10)/10;
export type ControllerModule=keyof typeof moduleSizes;
export const isControllerModule=(name:string):name is ControllerModule=>Object.hasOwn(moduleSizes,name);
export const tbRows=[['VM','VCC','GND','AO1','AO2','BO2','BO1','GND2'],['PWMA','AIN2','AIN1','STBY','BIN1','BIN2','PWMB','GND3']];
export const tbPattern=tbRows.flatMap((row,side)=>row.map((_,i)=>[side*7,i]));
export const tftPins=['GND','VCC','SCK','SDA','RES','DC','CS','BL'];
export const pcaPort=['GND','OE','SCL','SDA','VCC','V+'];
export const channelX=(n:number)=>(n-7.5)*2.54+(Math.floor(n/4)-1.5)*4;
export const bridgeTerminals={
  tbBridge:tbRows.flat().map(name=>'TB '+name),
  lBridge:['VS','GND','5V','OUT1','OUT2','OUT3','OUT4','ENA','IN1','IN2','IN3','IN4','ENB'].map(name=>'L298N '+name)
};
type Contact={part:ControllerModule;id:string;x:number;y:number;z:number;entry?:'header'|'clamp'};
export const moduleContacts:Contact[]=[];
boostPins.forEach((id,i)=>moduleContacts.push({part:'boost',id,x:i%2?-8.45:8.45,y:1.65,z:i<2?-19.45:19.45}));
function pad(part:ControllerModule,id:string,x:number,y:number,z:number,entry:Contact['entry']='header'){
  moduleContacts.push({part,id,x,y,z,entry});
}
tbPattern.forEach(([x,z],i)=>pad('tbBridge',bridgeTerminals.tbBridge[i],(x-3.5)*2.54,4.5,(z-3.5)*2.54));
tftPins.forEach((name,i)=>pad('tft','TFT '+name,(i-3.5)*2.54,4.5,-26));
bridgeTerminals.lBridge.forEach((id,i)=>{
  if(i<3)pad('lBridge',id,-10+(i-1)*5.08,5.1,21.5,'clamp');
  else if(i<7)pad('lBridge',id,i<5?-21.5:21.5,5.1,4+(i%2?-2.54:2.54),'clamp');
  else pad('lBridge',id,3+(i-7)*2.54,10.2,18.7);
});
pcaPort.forEach((name,i)=>{
  pad('pcaPwm','PCA '+name,-37.2,3,(i-2.5)*2.54);
  moduleContacts.push({part:'pcaPwm',id:'PCA R-'+name,x:29.4,y:1.7,z:(i-2.5)*2.54});
});
pad('pcaPwm','PCA EXT+',-2.54,5.1,-12.7,'clamp');
pad('pcaPwm','PCA EXT-',2.54,5.1,-12.7,'clamp');
for(let n=0;n<16;n++){
  for(const [i,prefix] of ['PWM','V+','GND'].entries())pad('pcaPwm','PCA '+prefix+n,channelX(n),10.2,5.8+i*2.54);
}
