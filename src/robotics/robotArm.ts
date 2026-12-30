import {armKeys,pedestal,armConnector} from './armMount.ts';
export {armKeys,pedestal} from './armMount.ts';
import {armController} from './armController.ts';
import {emptyBench,colors,pin,place,type Layout} from '../circuit/bench.ts';

const loosePins=[6,7,8,9] as const;
const armPins=[3,5,6,9] as const;

// Basic header fixture. The articulated preset adds its own regulated supply.
export function robotCircuit(nano:boolean,pins:readonly number[]=loosePins){
  const layout=emptyBench();
  layout.parts[nano?'nano':'uno']={x:-62,z:0};
  layout.parts.halfboard={x:35,z:0};
  layout.wires=[
    {a:nano?'NANO 5V':'5V',b:'BBH T+1',color:colors.Red},
    {a:nano?'NANO GND1':'GND 1',b:'BBH T-1',color:colors.Black}
  ];
  for(let i=0;i<4;i++){
    const key=i?'servo'+(i+1):'servo';
    layout.parts[key]={x:-54+36*i,z:-50};
    layout.wires.push(
      {a:(nano?'NANO ':'')+'D'+pins[i],b:pin(key,'SERVO SIG'),color:colors.Orange},
      {a:'BBH T+'+(4+i*5),b:pin(key,'SERVO VCC'),color:colors.Red},
      {a:'BBH T-'+(4+i*5),b:pin(key,'SERVO GND'),color:colors.Black});
  }
  return layout;
}

export const robotSketch=armController(loosePins);
export const armSketch=armController(armPins);

export const jointNames=['Base','Shoulder','Elbow','Gripper'];
export function armPose(angles:number[]){
  const [a,b,c,d]=angles.map(v=>Math.max(-90,Math.min(90,v-90))*Math.PI/180);
  // Linkage reductions and stops keep the wrist above the work surface.
  const yaw=a, lift=1.33+.42*b, grip=Math.max(-.27,-.23-.32*d);
  const bx=84*Math.cos(lift),by=66+84*Math.sin(lift);
  // Map the lower half of the servo travel onto the available clearance.
  // Clipping the final pitch used to freeze several consecutive commands.
  const neutral=-.22;
  const lowest=Math.max(neutral-.32*Math.PI/2,Math.asin((77-by)/104));
  const pitch=neutral+c*(c<0?(neutral-lowest)/(Math.PI/2):.32);
  return {yaw,lift,pitch,grip,bx,by,cx:bx-104*Math.cos(pitch),cy:by+104*Math.sin(pitch)};
}

function usbArmLayout(){
  const layout=robotCircuit(false,armPins);
  layout.arm=true;
  layout.parts.armBase={...pedestal};
  for(const [i,angle] of [66,90,114].entries()){
    const {yaw,cx}=armPose([angle,90,0,0]);
    const radius=72-cx;
    layout.parts[i?'parcel'+(i+1):'parcel']={
      x:pedestal.x-radius*Math.cos(yaw),z:pedestal.z+radius*Math.sin(yaw)
    };
  }
  layout.flat=true;
  layout.parts.uno={x:-68,z:116};
  layout.parts.halfboard={x:27,z:116};

  armKeys.forEach((key,i)=>{
    const plug=armConnector(i);
    layout.parts[key]={x:pedestal.x+plug.x,z:pedestal.z+plug.z,armJoint:i};
    layout.wires[3+i*3].a='BBH T+'+(22-i*6);
    layout.wires[4+i*3].a='BBH T-'+(21-i*6);
  });
  return layout;
}

export function armCircuit(){
  const layout=addArmSupply(usbArmLayout());
  if(!layout)throw new Error('The arm supply needs free space beside the breadboard.');
  return layout;
}

// Upgrade the original USB-fed preset without changing the user's sketch,
// signal connections or ground jumper. Never join the two positive rails.
export function addArmSupply(layout:Layout):Layout|undefined {
  if(!layout.arm||layout.parts.batteryPair||layout.parts.buck||!layout.parts.halfboard)return;
  const rail='BBH T+1';
  const feed=layout.wires.find(w=>w.a==='5V'&&w.b===rail);
  if(!feed||!layout.wires.some(w=>w.a==='GND 1'&&w.b==='BBH T-1'))return;
  const original=usbArmLayout();
  // Only offer the upgrade for the known pinout, never rewire custom nets.
  if(layout.wires.length!==original.wires.length||!original.wires.every(({a,b})=>
    layout.wires.some(w=>w.a===a&&w.b===b)))return;
  const battery=place(layout,'batteryPair',{x:165,z:34},0,true);
  if(!battery)return;
  const powered=place(battery,'buck',{x:119,z:113},0,true);
  if(!powered)return;
  powered.parts.buck={...powered.parts.buck,setpoint:5};
  powered.wires=[
    ...layout.wires.map(w=>w===feed?{a:'BUCK OUT+',b:'BBH T+25',color:colors.Red}:w),
    {a:'BUCK OUT−',b:'BBH T-25',color:colors.Black},
    {a:'PAIR +',b:'BUCK IN+',color:colors.Red},
    {a:'PAIR −',b:'BUCK IN−',color:colors.Black}
  ];
  return powered;
}
