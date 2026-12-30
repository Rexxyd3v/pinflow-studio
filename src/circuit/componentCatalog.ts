import {isLogic,logicChips,logicKinds,logicMap,partNumber} from '../electronics/logicIC.ts';
import {perfKinds,perfKind} from './perfboard.ts';
import type { Part } from './bench.ts';
import {isSensor,sensors,sensorKinds,sensorMap} from '../electronics/sensors.ts';
import {transistorKinds,transistorMap,isTransistor,transistorTypes} from '../electronics/transistors.ts';
export const diodePresets={rectifier:'1N4007',signalDiode:'1N4148',schottky:'1N5819'} as const;
export type DiodePreset=keyof typeof diodePresets;
export const isDiodePreset=(k:string):k is DiodePreset=>Object.hasOwn(diodePresets,k);
export type Item=Part|'wire'|'lineTrack'|DiodePreset;
export function catalogItem(kind:Part,diode?:string):Item {
  if(kind==='diode')for(const [key,value] of Object.entries(diodePresets)){
    if(value===diode&&isDiodePreset(key))return key;
  }
  return kind;
}
export function deviceLabel(kind:Part,key:string){
  if(kind==='armBase')return '4 × SG90 · 180°';
  if(kind==='conveyor')return 'CB-300 · 3–6 V DC'+(key===kind?'':' #'+key.slice(kind.length));
  if(kind==='scaleBase'||kind==='scalePan')return 'Clear acrylic · Ø120 mm';
  if(kind==='maleHeader'||kind==='femaleHeader')return '2.54 mm · single row';
  if(kind==='irRemote')return 'IR remote'+(key===kind?'':' #'+key.slice(kind.length));
  if(kind==='keypad')return '4×4 keypad'+(key===kind?'':' #'+key.slice(kind.length));
  if(kind==='waterPump'||kind==='waterTank'||kind==='waterHose')return names[kind]+(key===kind?'':' #'+key.slice(kind.length));
  if(kind==='waterBottle')return 'Water bottle'+(key===kind?'':' #'+key.slice(kind.length));
  if(kind==='router')return 'AX10 · Virtual Wi-Fi';
  if(isSensor(kind))return sensors[kind].id+(kind===key?'':' #'+key.slice(kind.length));
  if(!isTransistor(kind))return key;
  return transistorTypes[kind].name+(kind===key?'':' #'+key.slice(kind.length));
}
export const categories=[
  {name:'Microcontrollers', icon:'Cpu', items:['uno','unoWifi','nano','mega','espDev','nodeMcu','wroomU','espCam','camMb','ovLens']},
  {name:'Breadboards & wires', icon:'Cable', items:['breadboard','halfboard','fullboard','wire','maleHeader','femaleHeader']},
  {name:'Perfboards',icon:'CircuitBoard',items:perfKinds},
  {name:'Basic components', icon:'Component', items:['resistor','capacitor','diode','led','rgb']},
  {name:'Semiconductors',icon:'Component',items:['rectifier','signalDiode','schottky',...transistorKinds]},
  {name:'Logic gates',icon:'Cpu',items:logicKinds},
  {name:'Inputs & sensors', icon:'Radio', items:['button','keypad','irRemote','sonar','ldr','trimmer',...sensorKinds]},
  {name:'Motors & drivers', icon:'Gauge', items:['servo','ttMotor','waterPump','driver','lBridge','tbBridge','pcaPwm','stepStick']},
  {name:'Power & relays', icon:'Zap', items:['battery','batteryPair','batteryTriple','batteryQuad','buck','boost','relay']},
  {name:'Audio & displays', icon:'Volume2', items:['activeBuzzer','passiveBuzzer','lcd','oled','oledSpi','tft','speaker','dfPlayer']},
  {name:'Networking',icon:'Router',items:['router']},
  {name:'Storage', icon:'HardDrive', items:['microSd','sdModule']},
  {name:'Chassis & wheels', icon:'CarFront', items:['chassisTwo','chassisFour','armBase','wheel','caster','encoderDisc','motorBracket','spacer','scaleBase','scalePan']},
  {name:'Props',icon:'Box',items:['parcel','basil','waterBottle','waterTank','waterHose','lineTrack','conveyor']},
] as const;
export const names={
  armBase:'4-DOF robot arm',conveyor:'Conveyor belt',lineTrack:'Line tracer track',
  lBridge:'L298N',tbBridge:'TB6612FNG',pcaPwm:'PCA9685',tft:'1.8″ TFT · SPI',
  ...sensorMap(k=>sensors[k].name),
  rectifier:'1N4007 · Rectifier',signalDiode:'1N4148 · Signal',schottky:'1N5819 · Schottky',
  ...transistorMap(s=>s.name+' · '+s.type),
  ...logicMap(kind=>partNumber(kind)+' · '+logicChips[kind].description),
  perfGreenS:'Green · 3 × 7 cm',perfGreenM:'Green · 5 × 7 cm',perfGreenL:'Green · 7 × 9 cm',
  perfBrownS:'Brown · 3 × 7 cm',perfBrownM:'Brown · 5 × 7 cm',perfBrownL:'Brown · 7 × 9 cm',
  maleHeader:'Male header',femaleHeader:'Female header',
  irRemote:'IR remote',
  keypad:'4×4 keypad',
  router:'Wi-Fi router',
  waterPump:'Water pump · 5–12 V',waterTank:'Water tank',waterHose:'Water hose',
  waterBottle:'Water bottle',basil:'Potted basil',parcel:'Cargo box',
  uno:'Arduino Uno R3',
  unoWifi:'Arduino UNO R4 WiFi',
  mega:'Arduino Mega 2560 R3',
  nano:'Arduino Nano',
  espCam:'ESP32-CAM',camMb:'ESP32-CAM-MB',ovLens:'OV2640 camera',
  espDev:'ESP32 DevKit V1',
  wroomU:'ESP32-WROOM-32U',
  nodeMcu:'NodeMCU ESP-32S',
  breadboard:'Mini · 170',
  halfboard:'Half · 400',
  fullboard:'Full · 830',
  wire:'Jumper wire',
  resistor:'Resistor',
  capacitor:'Capacitor',
  diode:'Diode',
  led:'LED',
  rgb:'RGB LED',
  button:'Pushbutton',
  sonar:'HC-SR04',
  ldr:'Photoresistor',
  trimmer:'Trimmer',
  servo:'SG90 servo',
  ttMotor:'TT gearmotor',
  driver:'L9110S driver',
  stepStick:'A4988 stepper driver',
  battery:'1-cell holder',
  batteryPair:'2-cell holder',
  batteryTriple:'3-cell holder',
  batteryQuad:'4-cell holder',
  buck:'LM2596 buck',
  boost:'XL6009 boost',
  relay:'Relay module',
  activeBuzzer:'Active buzzer',
  passiveBuzzer:'Passive buzzer',
  lcd:'16×2 LCD',
  oled:'OLED · I²C',oledSpi:'OLED · SPI',
  speaker:'Speaker',
  dfPlayer:'DFPlayer Mini',
  microSd:'microSD card',
  sdModule:'microSD reader',
  chassisTwo:'2WD chassis',
  chassisFour:'4WD chassis',
  scaleBase:'Scale base',
  scalePan:'Weighing pan',
  wheel:'TT wheel',
  caster:'Caster',
  encoderDisc:'Encoder disc',
  motorBracket:'Motor bracket',
  spacer:'Spacer',
} satisfies Record<Item,string>;
export const partName=(item:Item)=>names[item];
export const categoryOf=(item:Item)=>categories.find(c=>(c.items as readonly Item[]).includes(item))!;
export const allParts=categories.flatMap<Item>(c=>[...c.items]);
export function catalogItems({filter,sort,query,recent,favorites}:{
  filter:'All'|'Recent'|'Favorites'; sort:'Category'|'Name · A to Z'; query:string;
  recent:readonly Item[]; favorites:readonly Item[];
}){
  const source=filter==='Recent'?recent:filter==='Favorites'?allParts.filter(p=>favorites.includes(p)):allParts;
  const items=source.filter(item=>!query.trim()||matches(item,query));
  if(filter!=='Recent'&&sort==='Name · A to Z'){
    items.sort((a,b)=>partName(a).localeCompare(partName(b),'en',{numeric:true}));
  }
  return items;
}
export const thumbnail=(item:Item)=>item==='lineTrack'?'/parts/lineTrack.svg':perfKind(item)?'/parts/'+item+'.svg':item==='parcel'?'/parts/parcel.svg':item==='wire'?new URL('../../PinFlow-3D/jumper-wires.png',import.meta.url).href:'/parts/'+item+'.png';

const aliases:Partial<Record<Item,string>>={unoWifi:'renesas ra4m1 r4 wifi led matrix wifis3',uno:'atmega328p',mega:'atmega2560 mega2560 rev3',sonar:'ultrasonic',ldr:'ldr gl5528',wheel:'65 mm',spacer:'brass standoff',speaker:'mini speaker',lcd:'16x2 i²c',relay:'5v 12v',trimmer:'potentiometer',sdModule:'microsd module'};
const keywords:Partial<Record<Item,string>>={
    armBase:'4dof 4 dof robotic arm robot arm chassis claw gripper pick and place manipulator SG90',
    conveyor:'belt conveyor transport conveyor belt sorting roller cargo factory automation assembly line',
    lineTrack:'line trace robot follow follower tracing TCRT5000 route custom draw path course race car',
    boost:'XL6009E1 step up step-up voltage regulator DC DC converter adjustable',
    lBridge:'dual H bridge DC motor driver',tbBridge:'dual H bridge DC motor driver',pcaPwm:'16 channel servo pwm driver i2c',tft:'ST7735S 128x160 LCD color display',
    maleHeader:'2.54 mm breakaway 40 pin strip connector dupont',
    femaleHeader:'2.54 mm 40 pin strip socket connector dupont',
    irRemote:'infrared remote control 21 key NEC 38 kHz VS1838B MP3 car',
    keypad:'4x4 4 x 4 membrane keypad keyboard switch matrix buttons 16 keys',
    router:'wifi wi-fi wireless network router virtual internet access point ssid tp link tp-link archer ax10',
    waterPump:'mini submersible dc 5v 6v 9v 12v 120 L/h irrigation pump',waterTank:'rectangular water container 400 ml aquarium irrigation',waterHose:'tube pipe tubing flexible silicone water irrigation',
  waterBottle:'water container refill squeeze wash bottle watering can pour irrigation 250 ml',basil:'basil pot plant herb garden terracotta rain',parcel:'package parcel cardboard carton robot arm gripper box',
    scaleBase:'scale chassis acrylic round plate feet screws HX711 load cell mounting kit',
    scalePan:'scale chassis top acrylic plate weight tray HX711 load cell',
    nano:'arduino nano atmega328p classic mini usb',
    espCam:'camera ai thinker esp32cam',camMb:'usb programmer ch340',ovLens:'camera sensor ribbon flex lens',
    espDev:'esp-32 doit esp32 devkit v1 30 pin',wroomU:'esp32 wroom 32u devkitc v4 38 pin u.fl external antenna',nodeMcu:'node mcu esp32 wroom esp32s 38 pin',
    ...sensorMap(k=>sensors[k].keywords+' '+sensors[k].id),
    ...transistorMap(s=>'transistor '+s.package+(s.type==='MOSFET'?' n channel fet switch':' bjt '+(s.type==='Darlington'?'npn driver':''))),
    rectifier:'diode silicon DO-41',signalDiode:'diode fast switching glass DO-35',schottky:'diode low drop DO-41',
    diode:'schottky rectifier 1n5820 1n5821 1n5817 1n5818 1n4001 1n4004 silicon',capacitor:'electrolytic 160v polarized 1uf',ldr:'photoresistor light sensor',
    dfPlayer:'amplifier mp3 decoder sd card audio DFR0299',speaker:'audio sound 8 ohm',microSd:'sd card 4 gb files storage mp3',sdModule:'sd card reader spi adapter',
    chassisTwo:'robot car clear acrylic 2 wheel',chassisFour:'robot car clear acrylic 4 wheel',caster:'ball wheel roller robot car',encoderDisc:'black wheel speed robot car',spacer:'rod hex pillar robot car',motorBracket:'motor mount holder robot car',
    stepStick:'stepstick stepper motor driver bipolar microstep step dir vref current limit',
    ttMotor:'dc gearbox gearmotor robot',driver:'h bridge dual dc motor',wheel:'tt tyre tire',buck:'step down voltage regulator dc dc converter',relay:'songle switch srd spdt hong wei jqc3f 12v'
  };

export function matches(item:Item,query:string){
  const fields=[partName(item),categoryOf(item).name,item,aliases[item],keywords[item]];
  if(isLogic(item)){
    const {gates,op,openDrain,cd,count,sequential,schmitt}=logicChips[item];
    const n=gates[0].inputs.length;
    fields.push('IC CMOS PDIP-'+count,cd?'CD4000 series':'74HC',schmitt?'schmitt trigger':'',
      sequential?(op==='D flip-flop'?'DFF flip flop flipflop':'decade divider johnson clock'):(n+'-input '+n+' input'),
      op==='NOT'?'inverter':'',openDrain?'open drain open-drain':'');
    const exact=query.trim().toUpperCase();
    if(['AND','NAND','OR','NOR','XOR','XNOR','NOT'].includes(exact))return op===exact;
  }
  if(perfKind(item))fields.push('pcb dot matrix prototype protoboard solder perf board through hole 2.54 mm',partName(item).replace(/\s/g,'').replace('×','x'));
  if(item.startsWith('battery'))fields.push('18650 slot battery holder li-ion');
  if(item==='trimmer')fields.push('trimmer 10 kΩ trimpot pot 10k 10 k ohm 103 variable resistor');
  if(item==='servo')fields.push('motor micro 9g 180 deg');
  if(item==='oled'||item==='oledSpi')fields.push('ssd1306 oled 0.96 128x64 display lcd '+(item==='oled'?'i2c 4 pin':'spi 7 pin'));
  if(item==='lcd')fields.push('i2c 1602 16x2 display');
  if(item.includes('board'))fields.push('breadboard');
  if(item==='halfboard'||item==='fullboard')fields.push('power rails');
  if(item==='fullboard')fields.push('long');
  const haystack=fields.join(' ').toLowerCase();
  return query.trim().toLowerCase().split(/\s+/).every(word=>haystack.includes(word));
}
