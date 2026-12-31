// Pass the Arduino CLI's compiled Uno-Line-Tracer.ino.hex as argument 1.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createUno} from '../src/boards/avr/uno.ts';
import {boardFrame} from '../src/simulation/simulationFrame.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {stepSeconds} from '../src/electronics/powerParts.ts';
import {trackFeedback} from '../src/robotics/lineTrack.ts';
import {carExample,driveSpeed} from '../src/robotics/car.ts';
import {vehicleMass,advanceVehicle,moveRobot,initialPose} from '../src/robotics/robotMotion.ts';

const sketch=readFileSync('examples/Uno-Line-Tracer/Uno-Line-Tracer.ino','utf8');
const {circuit}=carExample('lineCar',sketch);
const deck='chassisTwo',mass=vehicleMass(circuit,deck);
const pins={driven:0};
const io={wiring:solveDC(circuit).digital,serial:{incoming:[],outgoing:[],listening:false}};
const run=createUno(readFileSync(process.argv[2],'utf8'),pins,undefined,io);
let pose=initialPose(circuit,deck),velocity={linear:0,yaw:0},charge={};
const gates=[[-749,308],[-219,0],[-749,-308],[0,-142],[750,-220],[285,290],[-286,462]];
const laps=Number(process.argv[3]??2);
assert.ok(Number.isSafeInteger(laps)&&laps>0);
let passed=0,log='';
for(let step=1;step<=(70*laps)/stepSeconds;step++){
  trackFeedback(circuit,deck,pose,charge);
  const outputs=run(stepSeconds*1000);
  const {drives,lcd,pwm}=boardFrame([{key:'uno',state:{...pins,outputs}}]);
  const r=solveDC(circuit,0,0,undefined,lcd,undefined,{},charge,stepSeconds,undefined,undefined,drives,pwm);
  charge=r.charges;
  io.wiring=r.ports.get('uno').digital;
  const drive=driveSpeed(circuit,deck,key=>r.devices.find(d=>d.key===key)?.rpm??0);
  velocity=advanceVehicle(velocity,drive,mass,.7,stepSeconds);
  const move=moveRobot(circuit,deck,pose,velocity.linear,velocity.yaw,stepSeconds);
  pose=move.pose;
  const seconds=step*stepSeconds;
  assert.ok(!move.collision,'Collision at '+seconds);
  if(io.serial.outgoing.length){
    log=(log+String.fromCharCode(...io.serial.outgoing.splice(0))).slice(-160);
    assert.doesNotMatch(log,/Line lost|Searching/,'Off track at '+seconds+'s '+log);
  }
  const [x,z]=gates[passed%gates.length];
  if(Math.hypot(pose.x-x,pose.z-z)<65){
    console.log('Gate',++passed,'at',seconds.toFixed(2),'s');
    if(passed%gates.length===0&&global.gc){
      global.gc();
      console.log('Heap after lap',passed/gates.length,process.memoryUsage().heapUsed);
    }
    if(passed===laps*gates.length)break;
  }
}
assert.equal(passed,laps*gates.length,'Did not finish '+laps+' laps');
assert.match(log,/Left \d+  Right \d+/);
console.log('PASS '+laps+' laps with compiled AVR firmware, optical feedback and motor inertia');
