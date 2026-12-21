import {robotCircuit} from '../../robotics/robotArm.ts';
import {espBoards} from './espPins.ts';

const profiles={
  esp32:{key:'espDev',pins:[18,19,25,26],labels:['D18','D19','D25','D26'],supply:'VIN'},
  wroom32u:{key:'wroomU',pins:[18,19,25,26],labels:['IO18','IO19','IO25','IO26'],supply:'5V'},
  nodemcu:{key:'nodeMcu',pins:[18,19,25,26],labels:['P18','P19','P25','P26'],supply:'5V'},
  esp8266:{key:'nodeWifi',pins:[5,4,14,12],labels:['D1','D2','D5','D6'],supply:'VIN'}
} as const;

export function espRobot(board:keyof typeof profiles){
  const {key,pins,labels,supply}=profiles[board];
  const prefix=espBoards[key].prefix+' ';
  const circuit=robotCircuit(false);
  circuit.parts[key]=circuit.parts.uno;
  circuit.parts.uno={x:0,z:0,hidden:true};
  const remap=new Map([['5V',supply],['GND 1','GND2']]);
  labels.forEach((label,i)=>remap.set('D'+(6+i),label));
  for(const wire of circuit.wires){
    const replacement=remap.get(wire.a);
    if(replacement)wire.a=prefix+replacement;
  }
  const limits=',544,2400';
  const code=String.raw`#include <${board==='esp8266'?'Servo':'ESP32Servo'}.h>
// Simulation example. Use a separate suitable servo supply on hardware.
Servo base;
Servo shoulder;
Servo elbow;
Servo claw;
int a=90;
int b=90;
int c=90;
int d=90;
int field=0;
int value=0;
int first=0;
int second=0;
int third=0;
bool digits=false;
bool invalid=false;
int action=0;

void setup() {
  Serial.begin(115200);
  base.attach(${pins[0]}${limits});
  shoulder.attach(${pins[1]}${limits});
  elbow.attach(${pins[2]}${limits});
  claw.attach(${pins[3]}${limits});
  base.write(a);
  shoulder.write(b);
  elbow.write(c);
  claw.write(d);
}

void loop() {
  while (Serial.available()) {
    int ch=Serial.read();
    if (ch=='\n') {
      if (!invalid) {
        if (action=='r') {
          a=90; b=90; c=90; d=90;
        }
        if (field==3) {
          if (digits) {
            a=first; b=second; c=third; d=value;
            action=1;
          }
        }
        if (action) {
          base.write(a);
          shoulder.write(b);
          elbow.write(c);
          claw.write(d);
          Serial.print("ANGLES:");
          Serial.print(a); Serial.print(",");
          Serial.print(b); Serial.print(",");
          Serial.print(c); Serial.print(",");
          Serial.println(d);
        }
      }
      field=0; value=0; action=0; digits=false; invalid=false;
    } else if (ch!='\r') {
      if (action) invalid=true;
      if (!invalid) {
        if (ch==',') {
          if (!digits) invalid=true;
          if (field==0) first=value;
          if (field==1) second=value;
          if (field==2) third=value;
          field=field+1;
          if (field>3) invalid=true;
          value=0; digits=false;
        } else if (ch<'0') {
          invalid=true;
        } else if (ch<='9') {
          digits=true;
          value=value*10+ch-'0';
          if (value>180) invalid=true;
        } else if (ch=='?') action=ch;
        else if (ch=='r') action=ch;
        else if (ch=='x') action=ch;
        else invalid=true;
        if (action) {
          if (digits) invalid=true;
          if (field) invalid=true;
        }
      }
    }
  }
}`;
  return {code,circuit,key,pins};
}
