// Run after compiling examples/OLED-{I2C,SPI} with Arduino CLI and Adafruit SSD1306.
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import assert from 'node:assert/strict';
import {createUno} from '../src/boards/avr/uno.ts';
import {LcdNetwork,type LcdFrame} from '../src/electronics/lcd.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {oledExample,parseBench} from '../src/circuit/bench.ts';
import {espFirmware} from '../src/boards/esp/espFirmware.ts';
function verify(frame?:LcdFrame){
  assert.ok(frame?.initialized&&frame.backlight&&frame.oled);
  const {pixels,lit}=frame.oled;
  assert.ok(lit>200);
  assert.ok(pixels.subarray(0,256).some(Boolean)&&pixels.subarray(256).some(Boolean));
  return pixels;
}
const [board,kind,firmware,runner,runtime]=process.argv.slice(2);
const spi=kind==='SPI',key=spi?'oledSpi':'oled';
const layout=oledExample(spi);
// Pass --stock as the fourth argument for Adafruit's unedited ssd1306_128x64 examples.
const stock=board==='uno'&&runner==='--stock';
if(stock){
  if(spi)layout.wires.forEach((w,i)=>w.a=['GND','5V','D10','D9','D13','D11','D12'][i]);
  else layout.parts.oled.lcdAddress=61;
}
if(board!=='uno'){
  delete layout.parts.uno;
  layout.parts[board]={x:-38,z:0};
  const map=board==='espDev'?['ESP GND2','ESP VIN','ESP D18','ESP D23','ESP TX2','ESP RX2','ESP D5']:
    board==='nano'?['NANO GND1','NANO 5V','NANO D13','NANO D11','NANO D8','NANO D9','NANO D10']:
    ['MEGA GND','MEGA 5V','MEGA D52','MEGA D51','MEGA D8','MEGA D9','MEGA D10'];
  layout.wires.forEach((w,i)=>w.a=spi?map[i]:[map[1],map[0],...(
    board==='espDev'?['ESP D22','ESP D21']:board==='nano'?['NANO A5','NANO A4']:['MEGA D21','MEGA D20'])][i]);
  layout.parts.uno={x:0,z:0,hidden:true};
}
parseBench(layout);
if(board==='espDev'){
  const cpu=espFirmware(board);
  const child=spawn(resolve(runner),['--pinflow-qemu',resolve(runtime),resolve(firmware)],{stdio:['pipe','pipe','inherit']});
  const timer=setTimeout(()=>child.kill(),35000);
  let first:Uint8Array|undefined,done=false;
  const interval=setInterval(()=>{const input=cpu.circuit(layout,new Set()).input;if(input)child.stdin.write(input);},16);
  try{
    for await(const line of createInterface({input:child.stdout})){
      const sample=cpu.receive([line]);
      if(line.startsWith('serial '))process.stdout.write(sample.text);
      const frame=sample.lcd[key];
      if(!frame?.oled||frame.writes<1030||frame.oled.lit<200)continue;
      const pixels=verify(frame);
      if(first&&frame.writes>2100&&!Buffer.from(first).equals(pixels)){done=true;break;}
      first??=pixels;
    }
    assert.ok(done,'No OLED animation from ESP32 firmware');
  }finally{clearTimeout(timer);clearInterval(interval);child.kill();}
}else{
  const bus=new LcdNetwork();
  const state=solveDC(layout,0,0,new Set(),{},new Set(),{}, {},undefined,undefined,undefined,[{key:board,outputs:0,driven:0}]);
  assert.equal(state.displays[0].issue,'');
  const port=state.ports.get(board)!;
  bus.update(port.bus);
  const run=createUno(readFileSync(firmware,'utf8'),{driven:0},bus,{mega:board==='mega',wiring:port.digital,spi:{send(){throw Error('SPI byte missed display');}}});
  if(stock){
    run(750);
    assert.ok(bus.frames()[key].oled!.lit>200,'Missing library splash screen');
    run(2000);
    const pixel=bus.frames()[key].oled!;
    assert.equal(pixel.lit,1);
    assert.equal(pixel.pixels[128+10],4,'Adafruit drawPixel(10, 10)');
  }else{
    run(360);
    const before=verify(bus.frames()[key]);
    if(process.env.PINFLOW_CAPTURE_OLED)writeFileSync('.verification/'+key+'.pixels',before);
    run(280);
    assert.notDeepEqual(verify(bus.frames()[key]),before);
  }
}
console.log(board,kind,stock?'Adafruit stock splash and pixel PASS':'SSD1306 moving pixels PASS');
