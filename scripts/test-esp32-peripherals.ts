import {resolve} from 'node:path';
// Usage: node scripts/test-esp32-peripherals.ts <merged.bin> <PICSimLab folder>
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {setTimeout as sleep} from 'node:timers/promises';
import assert from 'node:assert/strict';
import {espFirmware} from '../src/boards/esp/espFirmware.ts';
import {withDrive} from '../src/boards/esp/espSketch.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {boardFixture} from '../tests/espBoardFixture.ts';
import {buzzerStates} from '../src/electronics/buzzer.ts';

const [, ,image,runtime]=process.argv;
for(const key of ['espDev','nodeMcu'] as const){
  const layout=boardFixture(key);
  if(process.argv[4]==='0x3F')layout.parts.lcd.lcdAddress=0x3f;
  const cpu=espFirmware(key);
  const runner=process.env.PINFLOW_QEMU_TEST;
  const child=spawn(runner??(process.env.PINFLOW_PYTHON??process.env.LOCALAPPDATA+'/Programs/Python/Python311/python.exe'),
      runner?['--pinflow-qemu',resolve(runtime),resolve(image)]:['-I','-u','scripts/picsimlab-esp32.py',runtime,image],{stdio:['pipe','pipe','inherit']});
  const lines:string[]=[];
  createInterface({input:child.stdout}).on('line',line=>lines.push(line));
  const buttons=new Set<string>();
  const feedback={failed:new Set<string>(),charge:{},distances:{sonar:50}};
  let text='',changed=false,done=false;
  try{
    const started=Date.now();
    while(Date.now()-started<90000 && child.exitCode===null){
      const {input}=cpu.circuit(layout,buttons,false,feedback);
      if(input)child.stdin.write(input);
      await sleep(40);
      const s=cpu.receive(lines.splice(0));
      text+=s.text;
      assert.ok(!s.panic,text);
      if(!changed && text.includes('ADC=2048 BUTTON=1 US=2900 LIGHT=41')){
        const drive=withDrive(layout,s.esp);
        const result=solveDC(drive,0,0,undefined,s.lcd,buttons,{}, {},undefined,s.esp);
        console.log(key,s.lcd.lcd.rows,s.servoPulseUs,s.pwm,text.slice(-55));
        assert.deepEqual(s.lcd.lcd.rows.map(r=>r.trim()),['PinFlow','QEMU']);
        assert.ok(s.lcd.lcd.backlight);
        assert.deepEqual(s.lcd.lcd.glyphs[0],Array(8).fill(30));
        assert.equal(result.devices.find(d=>d.kind==='buck')?.output,5);
        assert.ok(result.devices.find(d=>d.kind==='diode')?.enabled);
        assert.ok(result.charges.capacitor>4.5);
        assert.ok(result.devices.find(d=>d.kind==='batteryQuad')!.volts<14.8);
        assert.equal(result.servos[0].pin,23);
        assert.ok(Math.abs(s.servoPulseUs[23]-1472)<12);
        assert.deepEqual([s.pwm[25],s.pwm[32],s.pwm[33]],[.5,.25,.75]);
        assert.equal(result.readings.filter(l=>l.state==='On').length,4);
        assert.ok(result.devices.find(d=>d.kind==='relay')?.enabled);
        const audio=buzzerStates(result,true,s.tones,(pin,high)=>solveDC(withDrive(layout,
          {...s.esp,gpio:{...s.esp.gpio,[pin]:high?'high':'low'}}),0,0,undefined,s.lcd,buttons,{}, {},undefined,s.esp));
        assert.deepEqual(audio.map(a=>a.hz),[440,2300]);
        buttons.add('button');layout.parts.ldr.lux=1000;layout.parts.trimmer.wiper=25;feedback.distances.sonar=100;
        changed=true;
      }
      if(changed && /ADC=1024 BUTTON=0 US=5800 LIGHT=3\d{3}/.test(text)
          && !s.tones[26] && s.esp.gpio[27]==='low' && s.servoPulseUs[23]<560
          && s.lcd.lcd.rows[1].charCodeAt(4)===0){
        const result=solveDC(withDrive(layout,s.esp),0,0,undefined,s.lcd,buttons,{}, {},undefined,s.esp);
        assert.equal(result.devices.find(d=>d.kind==='relay')?.enabled,false);
        assert.equal(result.readings.find(l=>l.key==='led')?.state,'Off');
        done=true;
        break;
      }
    }
    assert.ok(done,text.slice(-500));
    console.log(key,'live input change passed');
  }finally{child.kill();}
}
