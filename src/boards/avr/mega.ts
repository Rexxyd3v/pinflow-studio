import {AVRIOPort,portAConfig,portBConfig,portCConfig,portDConfig,portEConfig,portFConfig,
  portGConfig,portHConfig,portJConfig,portKConfig,portLConfig,timer0Config,timer1Config,
  timer2Config,adcConfig,usart0Config,ADCReference,ADCMuxInputType,type CPU,type ADCConfig} from 'avr8js';

// ArduinoCore-avr variants/mega/pins_arduino.h. Vectors below are word
// addresses (two words per ATmega2560 vector, avr-libc iomxx0_1.h).
const pinMap=('E0 E1 E4 E5 G5 E3 H3 H4 H5 H6 B4 B5 B6 B7 J1 J0 H1 H0 D3 D2 D1 D0 '+
  'A0 A1 A2 A3 A4 A5 A6 A7 C7 C6 C5 C4 C3 C2 C1 C0 D7 G2 G1 G0 '+
  'L7 L6 L5 L4 L3 L2 L1 L0 B3 B2 B1 B0 F0 F1 F2 F3 F4 F5 F6 F7 K0 K1 K2 K3 K4 K5 K6 K7').split(' ');
const interrupt=(index:number)=>({EICR:index<4?105:106,EIMSK:61,EIFR:60,index,iscOffset:2*(index%4),interrupt:2*(index+1)});
const change=(index:number,mask=255,offset=0)=>({PCIE:index,PCICR:104,PCIFR:59,PCMSK:107+index,
  pinChangeInterrupt:18+2*index,mask,offset});
export function megaPorts(cpu:CPU){
  const configs={
    A:portAConfig,B:{...portBConfig,pinChange:change(0)},C:{...portCConfig,pinChange:undefined},
    D:{...portDConfig,pinChange:undefined,externalInterrupts:[0,1,2,3].map(interrupt)},
    E:{...portEConfig,externalInterrupts:[null,null,null,null,...[4,5,6,7].map(interrupt)]},
    F:portFConfig,G:portGConfig,H:portHConfig,J:{...portJConfig,pinChange:change(1,0x7f,1)},
    K:{...portKConfig,pinChange:change(2)},L:portLConfig
  };
  const ports=Object.fromEntries(Object.entries(configs).map(([letter,config])=>[letter,new AVRIOPort(cpu,config)]));
  return pinMap.map(([letter,n])=>({port:ports[letter],bit:Number(n)}));
}
function timer(n:number,base:number,vector:number,port:number,bit:number,clock:number,clockBit:number){
  return {...timer1Config,TCCRA:base,TCCRB:base+1,TCCRC:base+2,TCNT:base+4,ICR:base+6,
    OCRA:base+8,OCRB:base+10,OCRC:base+12,TIMSK:110+n,TIFR:53+n,OCFC:8,OCIEC:8,
    captureInterrupt:vector*2,compAInterrupt:vector*2+2,compBInterrupt:vector*2+4,
    compCInterrupt:vector*2+6,ovfInterrupt:vector*2+8,compPortA:port,compPortB:port,compPortC:port,
    compPinA:bit,compPinB:bit+1,compPinC:bit+2,externalClockPort:clock,externalClockPin:clockBit};
}
export const megaTimers=[
  {...timer0Config,compAInterrupt:42,compBInterrupt:44,ovfInterrupt:46,compPortA:portBConfig.PORT,
    compPinA:7,compPortB:portGConfig.PORT,compPinB:5,externalClockPin:7},
  timer(1,128,16,portBConfig.PORT,5,portDConfig.PORT,6),
  {...timer2Config,compAInterrupt:26,compBInterrupt:28,ovfInterrupt:30,compPinA:4,compPortB:portHConfig.PORT,compPinB:6},
  timer(3,144,31,portEConfig.PORT,3,portEConfig.PORT,6),
  timer(4,160,41,portHConfig.PORT,3,portHConfig.PORT,7),
  timer(5,288,46,portLConfig.PORT,3,portLConfig.PORT,2)
];
export const megaAdc:ADCConfig={...adcConfig,adcInterrupt:58,numChannels:16,muxInputMask:63,
  adcReferences:[ADCReference.AREF,ADCReference.AVCC,ADCReference.Internal1V1,ADCReference.Internal2V56],
  muxChannels:{30:{type:ADCMuxInputType.Constant,voltage:1.1},31:{type:ADCMuxInputType.Constant,voltage:0}}};
for(let i=0;i<16;i++)megaAdc.muxChannels[i<8?i:i+24]={type:ADCMuxInputType.SingleEnded,channel:i};
export const megaSerial=[[192,25],[200,36],[208,51],[304,54]].map(([base,v])=>({
  ...usart0Config,UCSRA:base,UCSRB:base+1,UCSRC:base+2,UBRRL:base+4,UBRRH:base+5,UDR:base+6,
  rxCompleteInterrupt:v*2,dataRegisterEmptyInterrupt:v*2+2,txCompleteInterrupt:v*2+4
}));
