import {armController} from './armController.ts';
import {emptyBench,colors,pin} from './bench.ts';

const loosePins=[6,7,8,9] as const;
const armPins=[3,5,6,9] as const;

// Simulation fixture. The shared rails model an ideal supply.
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

export const armKeys=['servo','servo2','servo3','servo4'];
export const jointNames=['Base','Shoulder','Elbow','Gripper'];
export const pedestal={x:47,z:-38};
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

export function armCircuit(){
  const layout=robotCircuit(false,armPins);
  layout.arm=true;
  layout.flat=true;
  layout.parts.uno={x:-68,z:116};
  layout.parts.halfboard={x:27,z:116};

  armKeys.forEach((key,i)=>{
    layout.parts[key]={x:62.67-17.78*i,z:52};
    layout.wires[3+i*3].a='BBH T+'+(22-i*6);
    layout.wires[4+i*3].a='BBH T-'+(21-i*6);
  });
  return layout;
}
