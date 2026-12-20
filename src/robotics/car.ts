import {colors,emptyBench,gearSeats,getSockets,kindOf,nextId,pin,place,worldPoint,type Layout,type Part,type Point} from '../circuit/bench.ts';

export type CarName='carTwo'|'carFour';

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
    seat('wheel',{x:axle,z:m.side*78.5});
    seat('encoderDisc',{x:axle,z:m.side*38.8});
    for(const side of [-1,1])seat('motorBracket',{x:m.x,z:m.z+side*10.55});
    return motor;
  });
  if(four){
    for(const s of [-1,1])for(const t of [-1,1]){
      // Use the end posts outside the wheel wells and the central outriggers.
      seat('spacer',{x:s*101,z:t*58});
      seat('spacer',{x:s*17,z:t*84});
    }
  }else seat('caster',{x:80,z:0});
  return {layout,motors};
}

export function carExample(example:CarName){
  const four=example==='carFour';
  const deck=four?'chassisFour':'chassisTwo';
  const initial=emptyBench();
  initial.parts[deck]={x:0,z:0};
  const kit=fitDrivetrain(initial,deck);
  const motors=kit.motors;
  let layout=kit.layout;
  function seat(kind:Part,at:Point){
    const id=nextId(layout,kind);
    const next=place(layout,id,at,at.turn??0);
    if(!next)throw new Error('Cannot mount '+id);
    layout=next;
  }
  seat('uno',{x:-36,z:-26});
  seat('breadboard',{x:-21,z:35});
  seat('batteryPair',{x:67,z:0});
  seat('buck',{x:25,z:8,turn:1});
  layout.parts.buck.setpoint=5;
  seat('driver',{x:-70,z:33});
  if(four)seat('driver',{x:104,z:26,turn:2});
  const wire=(a:string,b:string,color:string)=>layout.wires.push({a,b,color});
  wire('PAIR +','BUCK IN+',colors.Red);
  wire('PAIR −','BUCK IN−',colors.Black);
  wire('BUCK OUT+','BB A12',colors.Red);
  wire('BUCK OUT−','BB A7',colors.Black);
  wire('GND 1','BB E7',colors.Black);
  const signals=[3,4,5,7,6,8,9,10];
  const shades=[colors.Yellow,colors.Orange,colors.Green,colors.Blue,colors.Mint,colors.Violet,colors.Sky,colors.Rose];
  for(const [i,id] of (four?['driver','driver2']:['driver']).entries()){
    const drv=(name:string)=>pin(id,'DRV '+name);
    wire(drv('VCC'),i?'BB D12':'BB B12',colors.Red);
    wire(drv('GND'),i?'BB D7':'BB B7',colors.Black);
    for(const [j,channel] of ['A','B'].entries()){
      const k=i*2+j;
      const motor=motors[k];
      wire('D'+signals[2*k],drv(channel+'-IA'),shades[2*k]);
      wire('D'+signals[2*k+1],drv(channel+'-IB'),shades[2*k+1]);
      wire(drv(channel+'1'),pin(motor,i?'TT −':'TT +'),colors.Red);
      wire(drv(channel+'2'),pin(motor,i?'TT +':'TT −'),colors.Black);
    }
  }
  getSockets(layout);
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
  const sides=[0,0],count=[0,0];
  for(const [key,m] of Object.entries(layout.parts)){
    if(m.deck!==deck||kindOf(key)!=='ttMotor'||m.hidden)continue;
    const wheel=m.wheel??m.rearWheel;
    if(!wheel||!layout.parts[wheel]||layout.parts[wheel].hidden)continue;
    const at=worldPoint({x:0,z:0,turn:4-(base.turn??0)},{x:m.x-base.x,z:m.z-base.z});
    const i=at.z<0?0:1;
    sides[i]+=rpm(key)*Math.PI*65/60*(at.x>0?-1:1);
    count[i]++;
  }
  const left=sides[0]/(count[0]||1),right=sides[1]/(count[1]||1);
  return {linear:(left+right)/2,yaw:(right-left)/157};
}

