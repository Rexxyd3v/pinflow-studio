import test from 'node:test';
import assert from 'node:assert/strict';
import {colors,emptyBench,lcdExample,parseBench} from '../src/circuit/bench.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {espSketch} from '../src/boards/esp/espSketch.ts';
import {servoTarget} from '../src/electronics/servo.ts';
import {boardFixture} from './espBoardFixture.ts';

function circuit(keys:string[],wires:string[][]){
  const l=emptyBench();
  keys.forEach((k,i)=>l.parts[k]={x:i*80,z:0});
  l.wires=wires.map(([a,b])=>({a,b,color:colors.Red}));
  return l;
}
for(const board of ['espDev','nodeMcu','nodeWifi'] as const){
  const l=circuit([board],[]);
  test(board+' sizeof uses storage bytes without evaluating indexes',()=>{
    const p=espSketch(`int angles[]={10,20,30,40}; byte rows[2][8]; char text[32];
      void setup(){Serial.begin(9600);int i=0;Serial.println(sizeof(angles)/sizeof(angles[i++]));
        Serial.println(i);Serial.println(sizeof(rows));Serial.println(sizeof(rows[1]));
        Serial.println(sizeof(text));Serial.println(sizeof(double));} void loop(){}`,board);
    assert.equal(p.tick(0,l,new Set()).text,'4\n0\n16\n8\n32\n8\n');
  });
  test(board+' servo calibration preserves pulse width and full travel',()=>{
    const p=espSketch('Servo s;void setup(){s.attach(14);s.write(0);delay(50);s.write(180);}void loop(){}',board);
    const a=p.tick(0,l,new Set()),b=p.tick(55,l,new Set());
    assert.equal(a.servoPulseUs[14],board==='nodeWifi'?1000:544);
    assert.equal(servoTarget(a.servoPulseUs[14],a.esp.servoRanges?.[14]),0);
    assert.equal(servoTarget(b.servoPulseUs[14],b.esp.servoRanges?.[14]),180);
  });
  test(board+' manual PWM is distinguished from ordinary dimming',()=>{
    const freq=board==='nodeWifi'?'analogWriteFreq(50)':'analogWriteFrequency(14,50)';
    const p=espSketch('void setup(){'+freq+';analogWrite(14,19);analogWrite(12,128);}void loop(){}',board);
    const s=p.tick(0,l,new Set());
    assert.equal(Math.round(s.servoPulseUs[14]),1490);
    assert.equal(s.servoPulseUs[12],undefined);
  });
  test(board+' LCD address, blink, cursor and autoscroll',()=>{
    const layout=lcdExample(board);
    layout.parts.lcd.lcdAddress=63;
    const p=espSketch(`LiquidCrystal_I2C lcd(0x3f,16,2);
      void setup(){Wire.begin();Wire.setClock(400000);Serial.begin(9600);Serial.println(Wire.getClock());
        lcd.init();lcd.cursor();lcd.blink();lcd.print("AB");delay(50);
        lcd.noBlink();lcd.autoscroll();lcd.print("C");}void loop(){}`,board);
    const s=p.tick(0,layout,new Set());
    assert.equal(s.text,'400000\n');
    assert.equal(s.lcd.lcd.cursor,2);
    assert.equal(s.lcd.lcd.blink,true);
    const f=p.tick(60,layout,new Set()).lcd.lcd;
    assert.equal(f.blink,false);assert.equal(f.underline,true);
    assert.equal(f.rows[0].trim(),'BC');
    assert.equal(parseBench(layout).parts.lcd.lcdAddress,63);
  });
}
test('sonar interrupt captures both ECHO edges within one preview frame',()=>{
  const l=boardFixture('espDev');
  const s=solveDC(l,0,0,undefined,{},new Set(),{}, {},undefined,{key:'espDev',sda:21,scl:22}).digital.sonar[0];
  const p=espSketch(`unsigned long start=0;void echo(){if(digitalRead(${s.echo}))start=micros();else Serial.println(micros()-start);}
    void setup(){Serial.begin(9600);pinMode(${s.trig},OUTPUT);attachInterrupt(${s.echo},echo,CHANGE);
    digitalWrite(${s.trig},HIGH);delayMicroseconds(10);digitalWrite(${s.trig},LOW);}
    void loop(){}`,'espDev');
  p.tick(0,l,new Set());
  assert.equal(p.tick(25,l,new Set()).text,'2900\n');
});
test('DC state integrates load, depletion and heat once per step',()=>{
  const l=circuit(['battery','resistor'],[['BAT +','R1 A'],['BAT −','R1 B']]);
  // Keep the normal-load case below 1/4 W. With 10 Ω this cell trips it.
  l.parts.resistor.resistance=100;l.parts.battery.capacityMah=100;
  const step=(state:Record<string,number>)=>solveDC(l,0,0,undefined,{},new Set(),{},state,10);
  const a=step({}),b=step(a.charges);
  assert.ok(a.charges['battery:mah']<100&&b.devices[0].volts<a.devices[0].volts);
  assert.ok(b.resistors[0].temperature>a.resistors[0].temperature);
  assert.equal(step({'battery:mah':0}).devices[0].issue,'Battery depleted');
  l.parts.resistor.resistance=10;
  const hot=step({}),open=step(hot.charges);
  assert.ok(hot.resistors[0].temperature>=155);
  assert.equal(hot.charges['resistor:burned'],1);
  assert.equal(open.resistors.length,0);
  assert.ok(Math.abs(open.devices[0].ma)<.01);
  assert.equal(step(open.charges).charges['resistor:burned'],1);
});
test('mechanical load increases supply draw and can stall a powered SG90',()=>{
  const l=circuit(['uno','servo'],[['5V','SERVO VCC'],['GND','SERVO GND'],['D9','SERVO SIG']]);
  const sample=()=>solveDC(l,0,0,undefined,{},new Set(),{},{'servo:signal':1,'servo:moving':1}).servos[0];
  const free=sample();
  l.parts.servo.loadPercent=100;
  const stall=sample();
  assert.ok(stall.ma>free.ma&&stall.stalled&&stall.speed===0);
});

test('LEDC fades interpolate, callback completes once and A4 is 440 Hz',()=>{
  const l=circuit(['espDev'],[]);
  const p=espSketch(`void done(){Serial.println("done");}
    void setup(){Serial.begin(9600);ledcAttach(23,1000,8);ledcAttach(25,1000,8);
    ledcFadeWithInterrupt(23,0,255,100,done);ledcWriteNote(25,NOTE_A,4);}
    void loop(){}`,'espDev');
  assert.equal(p.tick(0,l,new Set()).tones[25].hz,440);
  assert.equal(p.tick(50,l,new Set()).pwm[23],.5);
  const end=p.tick(100,l,new Set());
  assert.equal(end.text,'done\n');
  assert.equal(end.pwm[23],1);
  assert.equal(p.tick(200,l,new Set()).text,'');
});
test('relay contacts lag the control input by one solver step',()=>{
  const l=circuit(['uno','relay','resistor'],[['5V','RELAY VCC'],['GND','RELAY GND'],['D3','RELAY IN'],
    ['5V','RELAY COM'],['RELAY NO','R1 A'],['R1 B','GND']]);
  const step=(state:Record<string,number>)=>solveDC(l,8,8,undefined,{},new Set(),{},state);
  const initial=step({'relay:contact':0});
  assert.ok(initial.resistors[0].watts<1e-12); // Solver reference conductance.
  assert.equal(initial.devices[0].issue,'Pulling in');
  assert.ok(step(initial.charges).resistors[0].watts>.1);
});
test('ESP32 ADC scaling and attenuation apply to the selected input',()=>{
  const l=circuit(['espDev','trimmer'],[['ESP 3V3','POT 1'],['POT 3','ESP GND1'],['POT W','ESP VP']]);
  const p=espSketch(`void setup(){Serial.begin(9600);Serial.println(analogRead(36));
   analogSetPinAttenuation(36,ADC_0db);Serial.println(analogRead(36));}void loop(){}`,'espDev');
  assert.equal(p.tick(0,l,new Set()).text,'2048\n4095\n');
});
test('timed digital pulses drive the SG90 and expire when stopped',()=>{
  const l=circuit(['nodeWifi'],[]);
  const p=espSketch(`void setup(){pinMode(D5,OUTPUT);for(int i=0;i<2;i++){
    digitalWrite(D5,HIGH);delayMicroseconds(1500);digitalWrite(D5,LOW);delayMicroseconds(18500);}}
    void loop(){}`,'nodeWifi');
  const tick=(ms:number)=>p.tick(ms,l,new Set()).servoPulseUs[14];
  tick(0);tick(1.5);tick(20);
  assert.equal(tick(21.5),1500);
  assert.equal(tick(100),undefined);
});
