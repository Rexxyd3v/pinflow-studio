import {emptyBench,colors,pin} from './bench.ts';

// Simulation fixture. The shared rails model an ideal supply.
export function robotCircuit(nano:boolean){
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
      {a:(nano?'NANO ':'')+'D'+(6+i),b:pin(key,'SERVO SIG'),color:colors.Orange},
      {a:'BBH T+'+(4+i*5),b:pin(key,'SERVO VCC'),color:colors.Red},
      {a:'BBH T-'+(4+i*5),b:pin(key,'SERVO GND'),color:colors.Black});
  }
  return layout;
}

export const robotSketch=String.raw`#include <Servo.h>
// Simulation example. Use a separate suitable servo supply on hardware.
Servo joint[4];
int angle[4] = {90,90,90,90};
char line[32];
byte count = 0;
bool invalid = false;

void reportAngles() {
  Serial.print("ANGLES:");
  for (byte i=0;i<4;i++) {
    if (i) Serial.print(',');
    Serial.print(angle[i]);
  }
  Serial.println();
}

void command() {
  if (!strcmp(line,"?")) {
    reportAngles();
    return;
  }
  int next[4] = {};
  if (!strcmp(line,"r")) {
    for (byte i=0;i<4;i++) next[i]=90;
  } else if (!strcmp(line,"x")) {
    reportAngles();
    return;
  } else {
    byte i=0;
    bool digits=false;
    for (char *p=line;*p;p++) {
      if (*p==',' && digits && i<3) { i++; digits=false; }
      else if (*p>='0' && *p<='9') {
        digits=true;
        next[i]=next[i]*10+(*p-'0');
        if (next[i]>180) return;
      } else return;
    }
    if (i!=3 || !digits) return;
  }
  for (byte i=0;i<4;i++) {
    angle[i]=next[i];
    joint[i].write(angle[i]);
  }
  reportAngles();
}

void setup() {
  Serial.begin(115200);
  for (byte i=0;i<4;i++) {
    joint[i].attach(6+i);
    joint[i].write(90);
  }
}

void loop() {
  while (Serial.available()) {
    char c=Serial.read();
    if (c=='\n') {
      line[count]=0;
      if (!invalid) command();
      count=0;
      invalid=false;
    } else if (c!='\r') {
      if (count<sizeof(line)-1 && c) line[count++]=c;
      else invalid=true;
    }
  }
}`;
