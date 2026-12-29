export type MotionFlag={key:string;label:string;collision:boolean;atEdge:boolean;tethered:boolean};
export type CircuitNotice={
  source:'Electrical'|'Component'|'Motion'|'Wiring';
  label:string;
  message:string;
  warning:boolean;
  hint?:string;
  vehicle?:string;
};

export function motionNotices(vehicles:MotionFlag[],arm?:string){
  const notes:CircuitNotice[]=[];
  for(const car of vehicles){
    const prefix=vehicles.length>1?car.label+' · ':'';
    if(car.tethered){
      notes.push({source:'Wiring',warning:true,label:'Tethered',message:prefix+'External wire prevents driving',
        hint:'Disconnect wires that run from the chassis to stationary parts.'});
    }else if(car.collision){
      notes.push({source:'Motion',warning:true,vehicle:car.key,
        label:car.atEdge?'Mat edge':'Obstacle',
        message:prefix+(car.atEdge?'Reached mat edge':'Path blocked by obstacle'),
        hint:car.atEdge?'Reverse, reset the vehicle position or choose a larger mat.':'Reverse or clear the path, then resume driving.'});
    }
  }
  if(arm)notes.push({source:'Motion',warning:true,label:'Arm blocked',message:'Arm blocked by '+arm,
    hint:'Move the obstacle or change the joint angle.'});
  return notes;
}

export function circuitNotices(fault:string,boardIssue:string,damage:string,plug:string|undefined,motion:CircuitNotice[]){
  const notes:CircuitNotice[]=[];
  if(fault)notes.push({source:'Electrical',label:'Circuit fault',message:fault,warning:false});
  if(damage)notes.push({source:'Component',label:'Failed parts',message:damage,warning:false,
    hint:'Stop the simulation, inspect the load and use Replace failed parts. A stalled motor can overload its driver.'});
  if(boardIssue&&boardIssue!==fault)notes.push({source:'Electrical',label:'Board issue',message:boardIssue,warning:false});
  if(plug)notes.push({source:'Wiring',label:'Plug clearance',message:plug,warning:true});
  return notes.concat(motion);
}
