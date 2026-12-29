import * as T from 'three';
import {assembly,molding,transistorModel} from './semiconductors.ts';
import {isBareSensor,sensors,sensorValues,sideHeader,type SensorKind,type SensorOptions} from '../../electronics/sensors.ts';

import {probeKit,thumbstick,trimPot} from './sensorDetails.ts';
import {addMqCan} from './mqCan.ts';
import {dhtModule,pirModule} from './climateModules.ts';
import {hxModel,loadCellModel} from './scaleModels.ts';
import {cutPlate,grille,joint,laminate,paint,screenMetal,silk} from './sensorHardware.ts';
import {tcrt5000Model} from './tcrt5000Model.ts';
const pi=Math.PI;

export function sensorModel(kind:SensorKind){
  if(kind==='hxAmp')return hxModel();
  if(kind==='loadCell')return loadCellModel();
  if(kind==='dhtBlue')return dhtModule();
  if(kind==='pir')return pirModule();
  if(kind==='tcrt')return tcrt5000Model();
  if(kind==='dallas')return transistorModel(kind);
  const s=sensors[kind],p=assembly(),{add,disk,box,tube,finishModel}=p;
  const tin=paint(0xd4d5d6,.52,.31),steel=paint(0x989c9f,.53,.34),black=molding(),jet=paint(0x0c0f16,.1,.4);
  const white=paint(0xeeeee6),tan=paint(0xbb905e),dark=paint(0x06080c);
  const w=s.width,l=s.length;
  const prints=new Map<string,T.Material>();
  const topLabel=(text:string,x:number,y:number,z:number,width:number,height:number,color='#f7f6ec')=>{
    const key=text+color;
    if(!prints.has(key))prints.set(key,silk(text,color));
    add(new T.PlaneGeometry(width,height*.62).rotateX(-pi/2),prints.get(key)!,x,y,z);
  };
  if(isBareSensor(kind)){
    for(const [i] of s.pins.entries()){
      const x=(i-(s.pins.length-1)/2)*2.54;
      box(tin,x,-.28,0,.43,8.24,.33);
      box(tin,x,2.92,0,.82,1.8,.42);
    }
    if(kind==='infrared'){
      box(black,0,7,0,6.92,7.75,3.64,.42);
      const lens=paint(0x25202c,.22,.16);
      add(new T.SphereGeometry(2.32,40,24).scale(1,1,.7),lens,0,7.12,1.54);
      box(steel,0,7.01,-1.84,6.85,7.38,.25,.13);
      box(steel,0,10.85,-.1,5.8,.25,3.49,.09);
      for(const sign of [-1,1]){
        box(tin,sign*3.19,7.12,1.85,.42,5.52,.24);
        box(tin,sign*2.49,9.98,1.85,1.76,.59,.23,.11);
        box(tin,sign*2.79,4.56,1.85,1.27,.69,.24);
        box(dark,sign*3.52,7.16,-.4,.04,2.08,.86);
        for(const y of [4.44,9.62])box(dark,sign*2.01,y,-1.972,.65,.91,.03);
      }
      add(new T.TorusGeometry(2.36,.105,9,40),jet,0,7.12,1.86);
      for(const sign of [-1,1])box(steel,3.43*sign,7,-.58,.16,5.17,2.58,.068);
      add(new T.PlaneGeometry(4.26,.99),silk('VS1838B','#dededb'),0,4.24,1.84);
    }else{
      const ivory=paint(0xf1f1e9,0,.47);
      add(cutPlate(w,5,[[0,-.35,1.47]],1.93),ivory,0,24.4,-3.77);
      box(white,0,23.15,0,w,1.21,7.5,.21);
      box(ivory,0,4.54,0,w,3.02,7.54,.21);
      box(ivory,0,22.24,0,w,1.54,7.54,.18);
      const vents:number[][]=[];
      for(let n=-2;n<=2;n++)for(let j=-3;j<=3;j++)vents.push([n*2.88,j*2.12,2.19,1.51]);
      box(steel,0,13.72,0,14.78,15.41,1.2);
      for(const side of [1,-1]){
        box(ivory,side*7.21,13.74,0,.8,16.8,6.95,.13);
        box(jet,0,13.74,side*.71,w-1.03,15.82,.34);
        for(let i=-7;i<=7;i++)box(steel,i*.91,13.74,side*.91,.14,15.42,.16,.01);
        add(grille(15.1,15.81,vents,.96).rotateY(side===1?0:pi),ivory,0,13.74,side*2.81);
        box(white,side*5.9,4.51,3.8,1.34,1.54,.23,.11);
      }
      add(new T.PlaneGeometry(8.82,1.93),silk('AM2302','#656661'),0,4.44,3.81);
    }
    return finishModel(s.id);
  }

  const gas=kind==='gasSmoke'||kind==='gasAir',wet=kind==='soilProbe'||kind==='rainPlate';
  const compare=wet||kind==='flame'||kind==='soundMic'||kind==='obstacle';
  const red=kind==='soundMic'||kind==='flame';
  const color=gas?0x062e5b:red?0x991d17:['hallSwitch','joystick','rotary'].includes(kind)?0x181d25:0x063986;
  const edge=sideHeader(kind),overhang=edge?.reach??0;
  const width=wet?15:w,length=wet?31:compare?34:l-overhang,center=(l-length)/2-overhang,zH=l/2-overhang-1.8,back=l/2-overhang-length;
  const holes:number[][]=kind==='motionImu'?[[-8,-5.6,1.23],[8,-5.6,1.23]]:
    kind==='joystick'?[[-11,-14,1.4],[11,-14,1.4],[-11,10,1.4],[11,10,1.4]]:
    kind==='rotary'?[[-6.9,-11,1.3],[6.9,-11,1.3]]:
    gas?[[-8.2,-14.8,1.32],[8.2,-14.8,1.32]]:kind==='hallSwitch'?[[0,-1,1.6]]:[[0,wet?8.3:-10.3,1.45]];
  const {face,rear}=laminate(p,width,length,holes,color,0,2.5,center);
  const solder=(x:number,z:number,r=.79)=>joint(p,tin,x,1.024,z,true,r);
  rear.rect(0,zH,s.pins.length*2.54,2.47);
  const headings:{x:number;text:string}[]=[];
  const header=(x:number,z:number,label:string)=>{
    face.shade(x,z,3.65,3.52);
    if(edge){
      box(black,x,edge.y,z+.57,2.51,2.51,2.51,.13);
      box(tin,x,2.29,z-.51,.63,3.55,.63,.06);
      box(tin,x,edge.y,(edge.z+z-.51)/2,.63,.63,edge.z-z+.51,.058);
    }else{
      box(black,x,3.77,z,2.51,2.51,2.51,.19);
      box(steel,x,5.05,z,.96,.07,.96);
      box(tin,x,6.07,z,.63,10.65,.63,.05);
    }
    solder(x,edge?z-.51:z,.96);
    headings.push({x,text:label});
  };
  for(const [i,label] of s.pins.entries()){
    const x=(i-(s.pins.length-1)/2)*2.54;
    header(x,zH,label);
    const dx=x*.57;
    face.route([[x,zH-1.27],[x,zH-1.69],[dx,zH-3.86],[dx,zH-6-i*.32]]);
    const tx=x*1.07;
    rear.route([[x,zH],[x,zH-2.06],[tx,zH-3.33],[tx,zH-8.31-i*.41],[tx+1,zH-9.31-i*.41]]);
    rear.via(tx+1,zH-9.31-i*.41);
  }
  function smd(x:number,z:number,cap=false){
    face.shade(x,z,3.5,2.2);
    face.rect(x,z,2.64,1.51);
    box(tin,x,2.71,z,2.18,.39,1.03);
    box(cap?tan:jet,x,2.87,z,1.34,.74,.96,.063);
    if(!cap)topLabel('103',x,3.25,z,1.25,1.04);
    face.route([[x-1.04,z],[x-1.42,z],[x-2.13,z+.71]]);
  }
  let rotor:T.Group|undefined;
  function trimmer(x:number,z:number){
    face.shade(x,z,9.69,9.31);
    face.rect(x,z,7.01,7.2);
    for(const dx of [-2.54,0,2.54]){
      const zz=z+(dx?2.54:-2.54);
      rear.route([[x+dx,zz],[x+dx,zz+1.12],[x+dx+1.42,zz+2.54]]);
    }
    for(const dx of [-2.54,0,2.54])solder(x+dx,z+(dx?2.54:-2.54));
    rotor=trimPot(p,x,z,kind==='soundMic'?'104':'103');
  }
  function chip(x:number,z:number){
    face.shade(x,z,6.3,7.8);
    face.rect(x,z,3.9,5.34);
    box(black,x,3.38,z,3.93,1.65,4.94,.17);
    disk(dark,x-1.29,4.22,z+1.79,.29,.035);
    topLabel('LM393',x,4.22,z-.73,3.1,1.52,'#b4b6be');
    topLabel('TI 4A',x,4.22,z+.49,2.34,1.07,'#92959a');
    for(const i of [-1,1])for(let n=0;n<4;n++){
      const tz=z+(n-1.5)*1.27;
      face.route([[x+2.63*i,tz],[x+3.51*i,tz],[x+4.14*i,tz-.63]]);
      box(tin,x+2.57*i,2.72,tz,1.52,.28,.47);
      box(tin,x+2.09*i,3.14,tz,.38,.94,.47);
    }
  }
  function indicator(x:number,z:number,power:boolean){
    face.rect(x,z,2.58,1.48);
    box(tin,x,2.78,z,2.25,.49,1.19);
    const material=paint(power?0xffd6b4:0xc5d7af);
    material.name=power?'SensorPower':'SensorSignal';
    box(material,x,3.11,z,1.48,.57,1.15,.09);
  }
  const moving=new T.Group();
  if(wet){
    trimmer(3.49,back+14.73);
    chip(-3.61,back+14.76);
    for(const i of [-1,1]){
      const x=5.32*i;
      face.route([[i*1.27,back+2.32],[x,back+6.31],[x,back+11.82]]);
      rear.route([[i*1.27,back+1.9],[x,back+6.01],[x,back+20.41],[3.81*i,zH-3.96]],.47);
      smd(3.54*i,back+7.91);smd(3.54*i,back+9.98,true);
      smd(3.89*i,back+19.82);
      indicator(x,back+23.79,i<0);
      face.print(i<0?'PWR':'D0',x,back+22.12,2.21,.77);
    }
    smd(0,back+7.91);smd(0,back+5.69,true);
    face.print('R1',-6.12,back+7.91,1.3,.77);
    face.print('C1',6.12,back+9.98,1.3,.77);
    face.print('−',-3.9,back+1.8,1.1,.74);face.print('+',3.9,back+1.8,1.1,.74);
    rear.print('LM393',0,back+7.32,6.44,1.26);
  }else if(compare){
    const middle=back+15.6;
    rear.print('LM393',0,back+9.36,5.78,1.08);
    for(const i of [-1,1]){
      const xx=i*5.8;
      rear.route([[i*2,back+3.8],[xx,back+7.61],[xx,zH-10.27],[i*3,zH-7.47]],.37);
      rear.via(i*3,zH-7.47);
      face.route([[xx,back+4.36],[xx,back+7.34],[i*3.8,back+9.34],[i*3.8,middle-3.66]]);
      face.print(i<0?'PWR':'DO',i*5.6,zH-3.64,1.94,.66);
    }
    trimmer(-1.49,middle);
    chip(-1.2,middle+7.35);
    indicator(-5.8,zH-5.4,true);indicator(5.45,zH-5.4,false);
    for(const [i,offset] of [-5,-2.5,0,3,6,8.7].entries())smd(5.3,middle+offset,i%3===0);
    smd(-5.64,middle+4,true);
    face.print(s.id.replace('KY','KY-'),0,back+9.35,5.42,.99);
    face.print('U1',-5.62,middle+7.09,1.55,.68);
    face.print('R1',3.11,middle-2.5,1.54,.68);
    face.print('C1',3.31,middle-5,1.19,.68);
    if(kind==='obstacle'||kind==='flame'){
      for(const x of kind==='flame'?[0]:[-4,4]){
        const mat=kind==='obstacle'&&x<0?paint(0xa6d6df,.13,.17):paint(0x16101e,.29,.18);
        if(x<0){
          mat.transparent=true;mat.opacity=.52;mat.depthWrite=false;
          for(const sign of [-1,1])box(steel,x+sign*.91,5.4,back-5.97,sign===1?1.95:1.12,.44,3.86);
          box(tin,x+.88,5.4,back-8,2.08,1.61,.83,.3);
        }
        for(const i of [-1,1]){
          solder(x+i*1.27,back+3.8);
          tube(tin,.235,[[x+i*1.27,1.46,back+3.8],[x+i*1.27,4.75,back+3.8],[x+i*1.27,5.4,back+3.08],[x+i*1.27,5.4,back-3.81]]);
        }
        add(new T.CylinderGeometry(2.5,2.5,5.7,40).rotateX(pi/2),mat,x,5.4,back-6);
        add(new T.SphereGeometry(2.5,40,18,0,pi*2,0,pi/2).rotateX(-pi/2),mat,x,5.4,back-8.8);
        add(new T.CylinderGeometry(2.93,2.93,.87,40).rotateX(pi/2),mat,x,5.4,back-3.21);
      }
    }else if(kind==='soundMic'){
      const z=back-3.01;
      add(new T.CylinderGeometry(4.81,4.81,6.4,48).rotateX(pi/2),tin,0,7.42,z);
      add(new T.TorusGeometry(4.46,.34,12,56),steel,0,7.42,z-3.06);
      add(new T.CircleGeometry(4.25,56).rotateY(pi),screenMetal(28,28,true),0,7.42,z-3.24);
      add(new T.CircleGeometry(4.17,56),paint(0x164630),0,7.42,z+3.21);
      for(const i of [-1,1]){
        solder(2*i,back+2);
        tube(tin,.34,[[2*i,1.38,back+2],[2*i,6.43,back+2],[2*i,7.4,back+1.37],[2*i,7.4,z]]);
        add(new T.CylinderGeometry(.85,.85,.45,18).rotateX(pi/2),tin,2*i,7.4,z+3.31);
      }
    }
  }else if(gas){
    const z=back+12.7;
    face.shade(0,z,21.65,21.65);
    face.shade(0,z,18.84,19.04);
    for(const sign of [-1,1]){
      for(let j=0;j<3;j++){
        const x=sign*(9.63+j*.48),dz=j*.52;
        face.route([[sign*6,z-4+dz],[x,z-.3+dz],[x,z+5.2+dz],[sign*(5.6+j*.46),z+9.23+dz]],.2);
        face.via(sign*(5.6+j*.46),z+9.23+dz,.23);
      }
    }
    for(let i=0;i<6;i++){
      const x=Math.cos(i*pi/3)*6.46,y=z+Math.sin(i*pi/3)*6.46;
      solder(x,y,1.28);
      rear.route([[x,y],[x+(x>0?.94:-.94),y+1.08],[x+(x>0?.94:-.94),z+8.4],[x*.65,z+10.33]],.42);
      rear.print(['H','A','B','H','B','A'][i],x,y-1.83,.84,.88);
    }
    rear.print(kind==='gasAir'?'MQ-135':'MQ-2',0,z,6.99,1.52);
    addMqCan(p,z,kind==='gasSmoke'?'MQ-2':'MQ-135');
    trimmer(-5.5,back+25.7);chip(2.24,back+25.94);
    smd(7.67,back+24,true);smd(7.67,back+26);
    indicator(-8.07,zH-2.64,true);indicator(8.07,zH-2.64,false);
    face.print('PWR',-8.07,zH-1.13,2.66,.81);face.print('DOUT',8.07,zH-1.13,2.93,.81);
    face.print('R1',9.88,back+26,1.28,.69);face.print('C1',9.88,back+24,1.28,.69);
  }else if(kind==='motionImu'){
    box(black,0,3.1,-1.38,4.1,1.16,4.08,.12);
    topLabel('MPU',0,3.71,-1.95,3.3,1.96,'#bcbabc');
    topLabel('6050',0,3.71,-.78,3.35,1.85,'#bcbabc');
    face.print('GY-521',-1.81,-6.22,6.42,1.4);
    face.line([[2.59,-5.17],[2.59,-7.47],[2.29,-7.07]],.12);
    face.line([[2.59,-5.17],[4.88,-5.17],[4.51,-5.41]],.12);
    face.print('X',5.54,-5.21,.57,.67);face.print('Y',3.35,-7.19,.5,.63);
    face.rect(0,-1.38,4.89,4.91);face.shade(0,-1.38,6.66,6.41);
    disk(jet,-1.59,3.691,.12,.219,.04);
    for(let j=0;j<6;j++){
      const v=-1.25+j*.5;
      for(const i of [-1,1]){
        box(tin,v,2.65,-1.38+i*2.08,.19,.14,.4);
        box(tin,i*2.08,2.65,v-1.38,.4,.14,.19);
        face.route([[v,-1.38+i*2.14],[v,-1.38+i*2.62],[v*2.1,-1.38+i*3.37]],.139);
        rear.route([[v,-1.38+i*1.72],[v,-1.38+i*2.73],[v*3.13,-1.38+i*4.87]],.188);
      }
    }
    for(const i of [-1,1])for(let j=0;j<3;j++)smd(i*4.26,j*2.24-3.68,j===1);
    box(black,-7.63,3.1,-.98,1.83,1.23,3.06);
    for(const j of [-1,1])box(tin,-8.93,2.8,-.98+j,.95,.57,.38);
    smd(8,-1.98);indicator(7.96,.34,true);
    box(tin,-6.52,2.83,-.98,.98,.57,.49);
    for(const x of [-6.36,6.36]){
      for(const z of [-3.32,.9,1.81]){face.via(x,z,.21);rear.via(x,z,.21);}
    }
    face.print('PWR',8.03,1.94,2.66,.7);
  }else if(kind==='hallSwitch'){
    box(black,0,4,back+3.47,4.38,2.68,4.46,.45);
    topLabel('A3144',0,5.35,back+3.45,4.16,2.3,'#c7c8c0');
    for(let i=-1;i<=1;i++)tube(tin,.21,[[i*1.27,4,back+5.3],[i*2.54,3.98,back+7],[i*2.54,2.1,back+8.71]]);
    for(const i of [-1,0,1]){
      solder(i*2.54,back+8.71);
      const x=i===0?-.6:i*2.54,dx=i===0?-3.58:i*4.98;
      rear.route([[x,back+8.71],[dx,back+10.77],[dx,2.83],[x,6.03],[x,zH-1.37]],.47);
      face.route([[x,back+8.71],[dx,back+10.77],[dx,2.42]],.32);
    }
    smd(-4.32,3);indicator(4.24,3,false);
    topLabel('KY-003',0,2.53,5,8.32,3.1);
  }else if(kind==='rotary'){
    box(black,0,4.4,-2.78,12.2,3.6,12.9,.33);
    box(tin,0,6.34,-2.78,12.05,1.26,12.52,.27);
    for(const i of [-1,1])for(const j of [-1,1])
      box(steel,5.94*i,5.06,-2.78+j*4.3,.53,4.65,2.11);
    for(const i of [-1,1]){
      for(const z of [-6.61,1.1]){
        solder(i*5.77,z);
        disk(steel,i*5.11,6.98,z,.47,.12);
      }
      for(const x of [-2.54,0,2.54]){
        if(i<0&&x===0)continue;
        solder(x,-2.78+i*5.61,.87);
        rear.route([[x,-2.78+i*5.61],[x*2.04,-.6+i*5.61],[x*2.04,4.51]],.31);
      }
    }
    disk(steel,0,9.51,-2.78,3.65,5.5);
    disk(steel,0,7.22,-2.78,5.53,.52);
    for(let i=0;i<9;i++)disk(tin,0,7.76+i*.51,-2.78,3.8,.22);
    add(new T.CylinderGeometry(4.97,4.97,2.21,6),steel,0,8.58,-2.78);
    const shaft=assembly();
    shaft.disk(steel,0,2.87,0,2.68,5.74);
    // Two serrated halves separated by an actual open slot.
    for(const sign of [-1,1]){
      const half=new T.Shape();
      for(let j=0;j<=36;j++){
        const a=.122+(pi-.244)*j/36,r=j%2?2.96:2.62;
        const x=sign*Math.sin(a)*r,z=Math.cos(a)*r;
        if(!j)half.moveTo(x,z);else half.lineTo(x,z);
      }
      half.closePath();
      shaft.add(new T.ExtrudeGeometry(half,{depth:10.35,bevelThickness:.12,bevelSize:.047,bevelSegments:2}).rotateX(-pi/2),tin,0,5.65,0);
    }
    moving.add(shaft.finishModel('Knurl'));moving.position.set(0,12.1,-2.78);
    for(let j=-1;j<=1;j++)smd(3.4*j,5.33);
    topLabel('KY-040',0,2.53,-11.22,8.4,2.65);
  }else if(kind==='joystick'){
    const green=paint(0x235741,.06,.36),z=center-1.5;
    box(black,0,5.19,z,16.95,5.29,16.41,.73);
    box(tin,0,8.16,z,16.42,3.41,16.54,.63);
    box(green,-9.14,6.03,z,3.38,7.25,10.52,.68);
    box(green,0,6.03,z-9.2,10.52,7.25,3.38,.68);
    disk(black,0,10.06,z,7.24,1.56);
    for(const a of [-1,1]){
      box(steel,6.72*a,8.63,z,2.1,3.43,8.61,.25);
      box(tin,4.95*a,8.42,z,1.62,3.96,8.67,.3);
      box(black,4.9*a,9.81,z,1.59,1.56,6.98,.08);
    }
    smd(8.12,z+10.14);
    face.print('R5',8.12,z+8.72,1.56,.74);
    face.rect(9.56,z,5.41,7.77);
    for(const i of [-1,0,1]){
      solder(-11.06,z+i*2.54,.93);solder(i*2.54,z-11.09,.93);
      rear.route([[-11.06,z+i*2.54],[-8.83+i*.85,z+i*2.54],[-7.66+i*.85,z+2.08+i*2.54],[-7.66+i*.85,7.47],[-4.75+i,10.52]],.41);
      rear.route([[i*2.54,z-11.09],[1.55+i*2.54,z-9.54],[4.86+i*.85,-7.35],[4.86+i*.85,6.78],[1.76+i*.85,10.29]],.37);
      box(tin,-11.06,3.72,z+i*2.54,.6,2.3,.57);
      box(tin,i*2.54,3.72,z-11.09,.57,2.3,.6);
    }
    box(black,9.4,5.18,z,4.3,5.2,6.47);
    box(tin,9.42,7.93,z,4.36,.5,6.04);
    disk(jet,9.42,8.76,z,1.51,1.4);
    box(steel,6.64,10.24,z,6.41,1.31,2.67,.36);
    for(const i of [-1,1])for(const j of [-1,1]){
      solder(i*6.99,z+j*6.97,1.24);
      box(steel,i*7.92,6.19,z+j*6.97,1.11,6.91,1.27,.17);
      disk(steel,i*7.41,9.91,z+j*7.05,.47,.19);
    }
    for(const j of [-1,1]){
      solder(10.32,z+j*2.18);
      box(steel,9.2,5.46,z+j*2.88,2.59,3.98,.72);
    }
    const stick=assembly();
    thumbstick(stick);
    moving.add(stick.finishModel('Cap'));moving.position.set(0,10.45,z);
    face.rect(0,z,17.66,17.64);
  }
  rear.print(s.id,0,zH-5.16,Math.min(width*.61,s.id.length*1.25),1.26);
  for(const {x,text} of headings){
    if(edge){
      const str=kind==='joystick'&&text==='VCC'?'+5V':text.replace('VCC','V').replace('GND','G');
      add(new T.PlaneGeometry(str.length*.92,1.29).rotateX(-pi/2).rotateY(pi/2),silk(str),x,2.546,zH-(wet?2.91:3.56));
    }else face.print(text,x,zH-2.48,Math.min(2.13,text.length*.78),.78);
    rear.print(text,x,zH-2.39,Math.min(2.1,text.length*.79),.79);
  }
  const group=finishModel(s.id);
  if(rotor)group.add(rotor);
  if(wet){
    group.position.x=edge!.x;
    const kit=probeKit(kind);kit.add(group);
    return kit;
  }
  if(moving.children.length){moving.name='Sensor control';group.add(moving);}
  return group;
}

export function poseSensor(model:T.Object3D,kind:SensorKind,p:SensorOptions){
  if(kind==='loadCell'){
    const label='Rating '+sensorValues(kind,p)[1];
    model.traverse(node=>{if(node.name.startsWith('Rating '))node.visible=node.name===label;});
    return;
  }
  if(kind!=='joystick'&&kind!=='rotary'){
    const rotor=model.getObjectByName('Trip adjuster');
    if(rotor){
      const {min,max}=sensors[kind].fields[1]!;
      rotor.rotation.y=(.5-(sensorValues(kind,p)[1]-min)/(max-min))*pi*1.5;
    }
    return;
  }
  const control=model.getObjectByName('Sensor control')!;
  const [x,y,down]=sensorValues(kind,p);
  if(kind==='joystick'){
    control.rotation.set(y*.0039,0,-x*.0039);
    control.position.y=down?9.77:10.45;
  }else{
    control.rotation.y=-x*pi/10;
    control.position.y=y?11.46:12.1;
  }
}
