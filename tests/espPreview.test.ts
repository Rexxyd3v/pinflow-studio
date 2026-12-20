import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {parseProject} from '../src/app/projects.ts';
import {emptyBench,colors,lcdExample} from '../src/circuit/bench.ts';
import {espSketch,withDrive} from '../src/boards/esp/espSketch.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {boardFixture} from './espBoardFixture.ts';

for(const key of ['espDev','nodeMcu','nodeWifi'] as const){
  const wifi=key==='nodeWifi';
  const pin=wifi?'D5':'23';
  const gpio=wifi?14:23;
  const prefix=wifi?'WIFI ':key==='nodeMcu'?'MCU ':'ESP ';
  const make=()=>{const l=emptyBench();l.parts[key]={x:0,z:0};return l;};
  test(key+' shared sketch uses the correct board macros and PWM settings',()=>{
    const p=espSketch(`
      #if defined(ESP8266)
        #define LED_PIN D5
      #elif defined(ESP32)
        #define LED_PIN 23
      #else
        #error Unknown board
      #endif
      void setup(){
        #ifdef ESP32
          analogWriteResolution(LED_PIN,10);
          analogWriteFrequency(LED_PIN,800);
        #else
          analogWriteRange(1023);
          analogWriteFreq(800);
        #endif
        analogWrite(LED_PIN,512);
        analogWrite(12,127);
      }
      void loop(){}`,key);
    const s=p.tick(0,make(),new Set());
    assert.deepEqual(s.tones[gpio],{hz:800,duty:512/1023});
    assert.deepEqual(s.tones[12],{hz:wifi?800:1000,duty:127/(wifi?1023:255)});
  });
  test(key+' partial serial lines, String methods, arrays and helper functions',()=>{
    const l=make();
    const p=espSketch(`int rgb[]={0,1,2};int value(int i){return constrain(i,0,255);}
      void setup(){Serial.begin(115200);}
      void loop(){if(Serial.available()){String command=Serial.readStringUntil('\\n');command.trim();
      command.toUpperCase();if(command.startsWith("SET:") && command.length()>4){
      rgb[1]=value(command.substring(4).toInt());analogWrite(${pin},rgb[1]);Serial.println("OK:"+String(rgb[1]));}}}`,key);
    p.tick(0,l,new Set());
    p.send(' set:1');
    assert.equal(p.tick(25,l,new Set()).text,'');
    p.send('28 \n');
    const s=p.tick(50,l,new Set());
    assert.equal(s.text,'OK:128\n');
    assert.equal(s.pwm[gpio],128/255);
  });
  test(key+' GPIO button interrupt, timed buzzer and delayed loop',()=>{
    const l=make();
    l.parts.button={x:50,z:0};
    const button=prefix+(wifi?'D7':key==='nodeMcu'?'P13':'D13');
    l.wires=[[button,'SW A1'],[prefix+'GND1','SW B1']].map(([a,b])=>({a,b,color:colors.Red}));
    const p=espSketch('volatile int count=0;void IRAM_ATTR pressed(){count++;} void setup(){Serial.begin(9600);pinMode(13,INPUT_PULLUP);attachInterrupt(digitalPinToInterrupt(13),pressed,FALLING);tone('+pin+',440,40);}void loop(){Serial.println(count);delay(100);}',key);
    assert.equal(p.tick(0,l,new Set()).tones[gpio].hz,440);
    const down=new Set(['button']);
    assert.equal(p.tick(50,l,down).tones[gpio],undefined);
    assert.equal(p.tick(100,l,down).text,'1\n');
    assert.equal(p.tick(200,l,new Set()).text,'1\n');
  });
  test(key+' PWM range, switch, continue, arrays of Servo objects and calibrated pulses',()=>{
    const l=make();
    const p=espSketch('#include <Servo.h>\nServo motors[2];int pins[]={'+pin+',12};void setup(){Serial.begin(9600);for(byte i=0;i<2;i++){motors[i].attach(pins[i],544,2400);motors[i].write(180-i*90);} int total=0;for(int j=5;j>0;j--){if(j==3)continue;total+=j;} switch(total){case 12:Serial.println(motors[1].read());break;default:Serial.println("fail");}analogWriteRange(1023);analogWrite(13,512);}void loop(){}',key);
    const s=p.tick(0,l,new Set());
    assert.equal(s.servoPulseUs[gpio],2400);
    assert.equal(s.servoPulseUs[12],1472);
    assert.equal(s.text,'90\n');
    assert.equal(s.pwm[13],512/1023);
  });
  test(key+' Wire device scan honors the circuit',()=>{
    const l=lcdExample(key);
    const p=espSketch('#include <Wire.h>\nvoid setup(){Wire.begin();Serial.begin(115200);}void loop(){Wire.beginTransmission(0x27);Serial.println(Wire.endTransmission());}',key);
    assert.equal(p.tick(0,l,new Set()).text,'0\n');
    assert.equal(p.tick(25,{...l,wires:l.wires.slice(1)},new Set()).text,'2\n');
  });
  test(key+' ultrasonic trigger and divided ECHO return live target distance',()=>{
    const l=make();
    for(const k of ['sonar','resistor','resistor2'])l.parts[k]={x:80,z:0};
    l.parts.resistor.resistance=1000;l.parts.resistor2.resistance=2000;
    l.wires=[[prefix+(key==='nodeMcu'?'5V':'VIN'),'SONAR VCC'],[prefix+'GND1','SONAR GND'],
      [prefix+(wifi?'D5':key==='nodeMcu'?'P14':'D14'),'SONAR TRIG'],['SONAR ECHO','R1 A'],
      ['R1 B',prefix+(wifi?'D6':key==='nodeMcu'?'P12':'D12')],['R1 B','R2 A'],['R2 B',prefix+'GND1']]
      .map(([a,b])=>({a,b,color:colors.Red}));
    const p=espSketch('void setup(){Serial.begin(115200);pinMode(14,OUTPUT);pinMode(12,INPUT);}void loop(){digitalWrite(14,HIGH);delayMicroseconds(10);digitalWrite(14,LOW);Serial.println(pulseIn(12,HIGH,30000));}',key);
    const state={failed:new Set<string>(),distances:{sonar:75},charge:{}};
    assert.equal(p.tick(0,l,new Set(),state).text,'4350\n');
    assert.equal(p.tick(25,l,new Set(),{...state,distances:{sonar:100}}).text,'5800\n');
    assert.equal(p.tick(50,l,new Set(),{...state,distances:{sonar:null}}).text,'');
    assert.equal(p.tick(80,l,new Set(),{...state,distances:{sonar:null}}).text,'0\n');
  });
  test(key+' stalled sketch yields, rejects unsupported hardware and refuses invalid pins',()=>{
    const l=make();
    assert.equal(espSketch('void setup(){}void loop(){while(true){}}',key).tick(0,l,new Set()).text,'');
    assert.throws(()=>espSketch('void setup(){pinMode(9,OUTPUT);}void loop(){}',key).tick(0,l,new Set()),/reserved/);
    assert.throws(()=>espSketch('#include <Unknown.h>\nvoid setup(){}void loop(){}',key),/Unsupported/);
  });
}
for(const key of ['espDev','nodeMcu'] as const){
  test(key+' preview runs the same combined sketch used by QEMU',()=>{
    const l=boardFixture(key);
    const code=readFileSync('examples/ESP32Peripherals/ESP32Peripherals.ino','utf8');
    const p=espSketch(code,key);
    const s=p.tick(0,l,new Set());
    assert.equal(s.lcd.lcd.rows[0].trim(),'PinFlow');
    assert.equal(s.tones[26].hz,440);
    assert.match(s.text,/BUTTON=1 US=2900/);
    const next=p.tick(500,l,new Set(['button']));
    assert.equal(next.servoPulseUs[23],544);
    assert.equal(next.tones[26],undefined);
    assert.equal(next.esp.gpio[27],'low');
    assert.match(next.text,/BUTTON=0 US=2900/);
  });
  test(key+' LEDC pin and legacy channel methods',()=>{
    const l=boardFixture(key);
    const p=espSketch('void setup(){ledcAttach(23,50,16);ledcWrite(23,4915);ledcSetup(5,5000,8);ledcAttachPin(25,5);ledcWrite(5,128);}void loop(){}',key);
    const s=p.tick(0,l,new Set());
    assert.equal(s.pwm[25],.5);
    assert.ok(Math.abs(s.servoPulseUs[23]-1500)<1);
  });
}
for(const id of ['esp32','esp8266']){
  test(id+' servo control example, button override and knob',()=>{
    const p=parseProject(readFileSync('examples/'+id+'-servo-control.pinflow.json','utf8'));
    const key=id==='esp32'?'espDev':'nodeWifi';
    const cpu=espSketch(p.code!,key);
    const l=p.circuit!;
    const start=cpu.tick(0,l,new Set());
    const r=solveDC(withDrive(l,start.esp),0,0,undefined,start.lcd,new Set(),{}, {},undefined,start.esp);
    const pin=r.servos[0].pin!;
    assert.ok(start.servoPulseUs[pin]>1400&&start.servoPulseUs[pin]<1600);
    assert.equal(cpu.tick(50,l,new Set(['button'])).servoPulseUs[pin],544);
    l.parts.trimmer.wiper=100;
    assert.equal(cpu.tick(100,l,new Set()).lcd.lcd.rows[1].trim(),'Angle: 180 deg');
  });
}
