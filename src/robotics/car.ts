import {casterX,spacerSeats,colors,emptyBench,gearSeats,getSockets,kindOf,nextId,pin,place,worldPoint,type Layout,type Part,type Point} from '../circuit/bench.ts';
import {lineTrack} from './lineTrack.ts';

export type CarName='carTwo'|'carFour'|'cameraCar'|'lineCar';

// One H-bridge channel per motor. Rear gearboxes are physically reversed.
// Swap those outputs rather than reversing the sketch's sense of forward.
export function fitDrivetrain(original:Layout,deck:string){
  const base=original.parts[deck];
  const four=kindOf(deck)==='chassisFour';
  let layout=original;
  function seat(kind:Part,local:Point){
    const id=nextId(layout,kind);
    const next=place(layout,id,worldPoint(base,local),((base.turn??0)+(local.turn??0))%4);
    if(!next||next.parts[id].deck!==deck)throw new Error('Check clearance for '+kind);
    layout=next;
    return id;
  }
  const motors=gearSeats(kindOf(deck)).map(m=>{
    const motor=seat('ttMotor',m);
    const axle=m.x+(m.turn?22:-22);
    seat('wheel',{x:axle,z:m.z+m.side*24.5});
    seat('encoderDisc',{x:axle,z:m.z-m.side*15.2});
    for(const side of [-1,1])seat('motorBracket',{x:m.x,z:m.z+side*10.55});
    return motor;
  });
  if(four){
    for(const post of spacerSeats)seat('spacer',post);
  }else seat('caster',{x:casterX,z:0});
  return {layout,motors};
}

export function carExample(example:CarName,sketch?:string){
  const camera=example==='cameraCar';
  const four=example==='carFour';
  const deck=four?'chassisFour':'chassisTwo';
  const initial=emptyBench();
  if(example==='lineCar'){
    initial.matSize='180x120';
    initial.physics={lineTrack:true};
  }
  initial.parts[deck]={x:0,z:0};
  const kit=fitDrivetrain(initial,deck);
  const motors=kit.motors;
  let layout=kit.layout;
  function seat(kind:Part,at:Point){
    const id=nextId(layout,kind);
    const next=place(layout,id,at,at.turn??0);
    if(!next||next.parts[id].deck!==deck)throw new Error('Cannot mount '+id);
    layout=next;
  }
  if(camera){
    const nose={x:-68,z:-13,turn:1};
    seat('espCam',nose);
    layout.parts.espCam.upright=true;
    layout.parts.espCam.tilt=18;
    seat('ovLens',nose);
    seat('microSd',nose);
  }else seat('uno',{x:four?-62:-47,z:-17.8});
  // Keep the battery leads and rigid terminal plugs between the rear tyres.
  seat('breadboard',{x:four?-43:-23,z:28.6});
  seat('batteryPair',four?{x:67,z:-22,turn:1}:{x:59,z:-4});
  seat('buck',four?{x:31,z:23,turn:2}:{x:19.5,z:0,turn:1});
  layout.parts.buck.setpoint=5;
  seat('driver',{x:four?-86:-68,z:25});
  if(four)seat('driver',{x:96,z:23,turn:2});
  const wire=(a:string,b:string,color:string)=>layout.wires.push({a,b,color});
  wire('PAIR +','BUCK IN+',colors.Red);
  wire('PAIR −','BUCK IN−',colors.Black);
  wire('BUCK OUT+','BB A12',colors.Red);
  wire('BUCK OUT−','BB A7',colors.Black);
  if(camera){
    // One-bit SD_MMC uses GPIO2/14/15. Share GPIO4 between both reverse
    // inputs and the onboard light, leaving the UART and PSRAM untouched.
    wire('CAM D4','BB E9',colors.Violet);
    wire('CAM 5V','BB E12',colors.Red);
    wire('CAM GND1','BB E7',colors.Black);
  }else wire('GND 1','BB E7',colors.Black);
  const signals=[3,4,5,7,6,8,9,10];
  const shades=[colors.Yellow,colors.Orange,colors.Green,colors.Blue,colors.Mint,colors.Violet,colors.Sky,colors.Rose];
  for(const [i,id] of (four?['driver','driver2']:['driver']).entries()){
    const drv=(name:string)=>pin(id,'DRV '+name);
    wire(drv('VCC'),i?'BB D12':'BB B12',colors.Red);
    wire(drv('GND'),i?'BB D7':'BB B7',colors.Black);
    for(const [j,channel] of ['A','B'].entries()){
      const k=i*2+j;
      const motor=motors[k];
      if(camera){
        wire('CAM D'+(12+j),drv(channel+'-IA'),shades[j*2]);
        wire(drv(channel+'-IB'),j?'BB D9':'BB C9',colors.Violet);
      }else{
        wire('D'+signals[2*k],drv(channel+'-IA'),shades[2*k]);
        wire('D'+signals[2*k+1],drv(channel+'-IB'),shades[2*k+1]);
      }
      wire(drv(channel+'1'),pin(motor,i?'TT −':'TT +'),colors.Red);
      wire(drv(channel+'2'),pin(motor,i?'TT +':'TT −'),colors.Black);
    }
  }
  if(example==='lineCar'){
    if(!sketch)throw Error('Line tracer firmware missing');
    const {start,line}=lineTrack(layout.matSize);
    // Facing -X, the driver's left is +Z. The two optical spots straddle
    // the edges of the tape and the plugs exit out past the front bumper.
    for(const [i,id] of ['tcrt','tcrt2'].entries()){
      seat('tcrt',{x:-89,z:i?-line:line,turn:1});
      const pad=(label:string)=>pin(id,'TCRT5000 '+label);
      wire(pad('VCC'),i?'BB D12':'BB C12',colors.Red);
      wire(pad('GND'),i?'BB D7':'BB C7',colors.Black);
      wire(pad('AO'),i?'A1':'A0',i?colors.Sky:colors.Yellow);
      wire(pad('DO'),i?'D8':'D2',i?colors.Violet:colors.Mint);
    }
    const grid=place(layout,deck,start);
    if(!grid)throw Error('Cannot place car on the track');
    getSockets(grid);
    return {circuit:grid,name:'2WD Line Tracer',code:sketch};
  }
  getSockets(layout);
  if(camera){
    if(!sketch)throw Error('Camera firmware missing');
    return {circuit:layout,name:'ESP32-CAM 2WD',code:sketch};
  }
  const code=`// PinFlow ${four?'4WD':'2WD'} | Uno with L9110S motor drivers and a separate motor supply
const byte inputPins[][2] = { {3, 4}, {5, 7}${four?', {6, 8}, {9, 10}':''} };
const byte motors = sizeof(inputPins) / sizeof(inputPins[0]);

void drive(int left, int right, int durationMs) {
  for (byte i = 0; i < motors; ++i) {
    int direction = (i % 2 == 0) ? left : right;
    digitalWrite(inputPins[i][0], direction > 0 ? HIGH : LOW);
    digitalWrite(inputPins[i][1], direction < 0 ? HIGH : LOW);
  }
  delay(durationMs);
}

void setup() {
  for (byte i = 0; i < motors; ++i) {
    pinMode(inputPins[i][0], OUTPUT);
    pinMode(inputPins[i][1], OUTPUT);
  }
}

void loop() {
  drive(1, 1, 900);    // Forward
  drive(0, 0, 350);
  drive(1, -1, 500);   // Pivot
  drive(0, 0, 350);
  drive(-1, 1, 500);
  drive(0, 0, 350);
  drive(-1, -1, 900);  // Reverse
  drive(0, 0, 900);
}
`;
  return {circuit:layout,code,name:four?'4WD Robot Car':'2WD Robot Car'};
}

// Differential-drive approximation, 65 mm tyres. Positive local shaft
// rotation moves a forward-mounted gearbox towards the nose (negative X).
export function driveSpeed(layout:Layout,deck:string,rpm:(key:string)=>number){
  const base=layout.parts[deck];
  const sides=[0,0],count=[0,0],offset=[0,0];
  for(const [key,m] of Object.entries(layout.parts)){
    if(m.deck!==deck||kindOf(key)!=='ttMotor'||m.hidden)continue;
    const wheel=m.wheel??m.rearWheel;
    if(!wheel||!layout.parts[wheel]||layout.parts[wheel].hidden)continue;
    const at=worldPoint({x:0,z:0,turn:4-(base.turn??0)},{x:m.x-base.x,z:m.z-base.z});
    const i=at.z<0?0:1;
    sides[i]+=rpm(key)*Math.PI*65/60*(at.x>0?-1:1);
    const tyre=layout.parts[wheel];
    offset[i]+=Math.abs((base.turn??0)%2?tyre.x-base.x:tyre.z-base.z);
    count[i]++;
  }
  // Facing -X, the driver's right is -Z. Positive yaw turns toward -Z.
  const right=sides[0]/(count[0]||1),left=sides[1]/(count[1]||1);
  const track=2*(offset[0]+offset[1])/(count[0]+count[1]||1);
  return {linear:(left+right)/2,yaw:track?(left-right)/track:0};
}

