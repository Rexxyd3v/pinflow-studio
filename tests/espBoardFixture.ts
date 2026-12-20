import {emptyBench,colors} from '../src/circuit/bench.ts';
import {espPins} from '../src/boards/esp/espPins.ts';

// Netlist fixture, with shared rail connections represented directly.
export function boardFixture(key:'espDev'|'nodeMcu') {
  const board=emptyBench();
  const pins=espPins(key);
  const gpio=(n:number)=>pins.find(p=>p.gpio===n)!.id;
  const prefix=key==='espDev'?'ESP ':'MCU ';
  const ground=prefix+'GND1';
  const power=prefix+(key==='espDev'?'VIN':'5V');
  const rail=prefix+'3V3';
  const parts=[key,'batteryQuad','buck','ldr','capacitor','diode','resistor8','lcd','servo','sonar','trimmer','button','rgb','passiveBuzzer','relay','activeBuzzer','led',
    'resistor','resistor2','resistor3','resistor4','resistor5','resistor6','resistor7'];
  parts.forEach((k,i)=>board.parts[k]={x:i*55,z:0});
  board.parts.resistor.resistance=1000;
  board.parts.resistor2.resistance=2000;
  board.parts.resistor6.resistance=47;
  board.parts.resistor8.resistance=10000;
  board.parts.ldr.lux=0;
  board.parts.capacitor.uf=100;
  board.wires=[
    ['QUAD +','BUCK IN+'],['QUAD −','BUCK IN−'],['BUCK OUT−',ground],
    ['BUCK OUT+','DIO A'],['DIO K','CAP +'],['CAP −',ground],
    [rail,'LDR 1'],['LDR 2',gpio(35)],[gpio(35),'R8 A'],['R8 B',ground],
    [power,'LCD VCC'],[ground,'LCD GND'],[gpio(21),'LCD SDA'],[gpio(22),'LCD SCL'],
    [power,'SERVO VCC'],[ground,'SERVO GND'],[gpio(23),'SERVO SIG'],
    [power,'SONAR VCC'],[ground,'SONAR GND'],[gpio(18),'SONAR TRIG'],
    ['SONAR ECHO','R1 A'],['R1 B',gpio(19)],['R1 B','R2 A'],['R2 B',ground],
    [ground,'POT 1'],[rail,'POT 3'],[gpio(34),'POT W'],
    [ground,'SW B1'],[gpio(13),'SW A1'],[ground,'RGB GND'],
    [gpio(25),'R3 A'],['R3 B','RGB R'],[gpio(32),'R4 A'],['R4 B','RGB G'],[gpio(33),'R5 A'],['R5 B','RGB B'],
    [gpio(26),'R6 A'],['R6 B','PBZ +'],['PBZ −',ground],
    [gpio(27),'RELAY IN'],[ground,'RELAY GND'],[power,'RELAY VCC'],['DIO K','RELAY COM'],
    ['RELAY NO','ABZ +'],[ground,'ABZ −'],['RELAY NO','R7 A'],['R7 B','LED +'],[ground,'LED −']
  ].map(([a,b])=>({a,b,color:colors.Red}));
  return board;
}
