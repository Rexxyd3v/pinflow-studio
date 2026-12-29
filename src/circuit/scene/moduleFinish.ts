import * as T from 'three';
import {moduleSizes,channelX,pcaPort,tftPins,type ControllerModule} from '../controllerModules.ts';

type Ctx=CanvasRenderingContext2D;
export function lettering(c:Ctx,s:string,x:number,z:number,size:number,max=30,ink='#f7f6e9',angle=0){
  c.save();c.translate(x,z);c.rotate(angle);
  c.fillStyle=ink;c.font='600 '+size+'px Arial';c.fillText(s,0,0,max);c.restore();
}

export function artwork(width:number,depth:number,draw:(c:Ctx)=>void,scale=24){
  const canvas=document.createElement('canvas');
  canvas.width=Math.ceil(width*scale);canvas.height=Math.ceil(depth*scale);
  const c=canvas.getContext('2d')!;
  c.scale(canvas.width/width,canvas.height/depth);c.translate(width/2,depth/2);
  c.textAlign='center';c.textBaseline='middle';draw(c);
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=8;
  return map;
}

// Three repeatable, fine-scale surfaces shared by every copy on the bench.
export function finishes(){
  let seed=48273;
  function random(){seed=Math.imul(1664525,seed)+1013904223|0;return (seed>>>0)/4294967296;}
  function grain(brushed=false){
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=256;
    const c=canvas.getContext('2d')!,pixels=c.createImageData(256,256);
    const data=pixels.data;
    for(let y=0;y<256;y++){
      const line=brushed?(random()-.5)*32:0;
      for(let x=0;x<256;x++){
        const i=(y*256+x)*4;
        const v=Math.min(255,227+line+(random()-.5)*(brushed?33:57));
        data[i]=data[i+1]=data[i+2]=v;data[i+3]=255;
      }
    }
    c.putImageData(pixels,0,0);
    const t=new T.CanvasTexture(canvas);
    t.wrapS=t.wrapT=T.RepeatWrapping;t.generateMipmaps=true;
    t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;
    t.needsUpdate=true;
    return t;
  }
  const satin=grain(),brush=grain(true);
  function mat(color:number,metalness=0,roughness=.52,brushed=false){
    const texture=brushed?brush:satin;
    const m=new T.MeshStandardMaterial({color,metalness,roughness,
      map:texture,roughnessMap:texture,bumpMap:texture,bumpScale:brushed?.29:.19,
      envMapIntensity:metalness>.5?1.65:.86,vertexColors:true});
    return m;
  }
  return {
    tin:mat(0xf2f3f6,.81,.195,true),steel:mat(0xafb2b3,.86,.35,true),
    solder:mat(0xe3e4e7,.88,.225),black:mat(0x252428,.03,.54),ink:mat(0x09090b,0,.66),
    white:mat(0xece7d9),enamel:mat(0x37363a,.73,.37,true),
    gold:mat(0xc69b4a,.72,.38,true),ochre:mat(0xb98a5a,.07),
    yellow:mat(0xf9b817,.04,.39),red:mat(0xd0201a,.04,.46),
    terminal:mat(0x1d61bd,.03,.31),green:mat(0x508643,.03,.39),
    core:mat(0xb9a383,.12,.63,true),wrap:mat(0x222634,.28,.36),brush,satin
  };
}

// Map grain in millimetres. Darken contact edges, pin roots and recessed
// surfaces even when shadows are reduced while moving the camera.
export function shade(g:T.BufferGeometry,top:number,albedo=1){
  const {position,normal,uv}=g.attributes;
  const colors=new Float32Array(position.count*3);
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),y=position.getY(i),z=position.getZ(i);
    const nx=Math.abs(normal.getX(i)),ny=Math.abs(normal.getY(i)),nz=Math.abs(normal.getZ(i));
    uv.setXY(i,(nx>nz&&nx>ny?z:x)/13,(ny>Math.max(nx,nz)?z:y)/9);
    const a=albedo*(.52+.48*Math.min(1,Math.abs(y-top)/1.7));
    colors.fill(a,i*3,i*3+3);
  }
  g.setAttribute('color',new T.BufferAttribute(colors,3));
  return g;
}

export function maskArt(kind:ControllerModule,back=false){
  const [w,d]=moduleSizes[kind],tb=kind==='tbBridge',pca=kind==='pcaPwm',tft=kind==='tft',boost=kind==='boost';
  return artwork(w*2,d*2,c=>{
    const base=boost?'#034988':tft?'#064986':pca?'#075986':tb?'#d10d08':'#bb100e';
    const ground=c.createLinearGradient(-w,-d,w,d);
    ground.addColorStop(0,base);ground.addColorStop(.43,boost?'#0869b6':pca?'#146c92':tft?'#125a9e':'#df2115');ground.addColorStop(1,base);
    c.fillStyle=ground;c.fillRect(-w,-d,2*w,2*d);
    // Fine variation in the cured solder mask, below the copper and legend.
    const grain=document.createElement('canvas');
    grain.width=grain.height=128;
    const gc=grain.getContext('2d')!,pixels=gc.createImageData(128,128);
    let seed=27183;
    for(let i=0;i<pixels.data.length;i+=4){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const v=seed>>>24;
      pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=v;
      pixels.data[i+3]=255;
    }
    gc.putImageData(pixels,0,0);
    c.save();c.globalCompositeOperation='soft-light';c.globalAlpha=.16;
    c.fillStyle=c.createPattern(grain,'repeat')!;c.fillRect(-w,-d,2*w,2*d);c.restore();
    c.lineJoin='round';c.lineCap='round';
    function line(points:number[],width:number,color:string){
      c.beginPath();c.moveTo(points[0],points[1]);
      for(let i=2;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);
      c.lineWidth=width;c.strokeStyle=color;c.stroke();
    }
    function trace(points:number[],width=.17){
      line(points,width+.14,'rgba(21,5,12,.2)');
      line(points,width,'rgba(255,200,152,.15)');
    }
    function outline(x:number,z:number,a:number,b:number){
      c.strokeStyle='#f3eddb';c.lineWidth=.115;c.strokeRect(x-a/2,z-b/2,a,b);
    }
    function via(x:number,z:number,r=.22){
      for(const [radius,color] of [[r+.1,'#9f8881'],[r,'#342d30'],[r*.55,'#151012']] as const){
        c.fillStyle=color;c.beginPath();c.arc(x,z,radius,0,2*Math.PI);c.fill();
      }
    }
    // Two-scale penumbra at the feet of tall components.
    function foot(x:number,z:number,a:number,b:number,blur=.65,round=false){
      for(let i=12;i>0;i--){
        const m=blur*i/12;
        c.fillStyle='rgba(7,2,9,'+(.012+.077*(1-i/12))+')';
        c.beginPath();c.roundRect(x-a/2-m,z-b/2-m,a+2*m,b+2*m,round?a/2+m:m+.1);c.fill();
      }
    }
    if(boost){
      // Broad current paths and a separate, fine feedback route.
      trace([-8.45,-19.45,-8.45,10,-4.9,13.55,-4.9,16,-8.45,19.45],1.64);
      trace([8.45,-19.45,5.7,-19.45,2.5,-16.25,2.5,-13.4,-.3,-10.6],1.86);
      trace([8.45,19.45,8.45,14.6,7.8,13.95,7.8,10.6],1.87);
      trace([7.8,15.4,6.95,16.25,3.4,16.25],1.26);
      for(const [x,z] of [[-7.18,-16.2],[-5.1,-14.5],[-6.9,11.1],[5,13.3],[5.55,9.9],[4.69,-11.9],[1.8,-10.1],[1.8,-7.4]])via(x,z,.16);
      if(back){
        trace([5,13.3,5,9.1,3,7.1,3,.5,1.8,-.7,1.8,-7.4],.28);
        trace([5.55,9.9,6.58,8.87,6.58,2.5,4.69,.61,4.69,-11.9],.23);
        for(const side of [-1,1]){
          c.save();c.scale(-1,1);
          lettering(c,side<0?'IN':'OUT',0,side*19.2,1.35);
          for(const sign of [-1,1])lettering(c,sign<0?'+':'−',sign*5.63,side*19.4,1.65);
          c.restore();
        }
        return;
      }
      trace([3.7,6.7,5.1,6.7,6.4,5.4,7.8,5.4,7.8,7.03],1.42);
      trace([3.82,5,4.65,5,5.5,4.15,5.5,.01],.26);
      trace([3.82,3.3,4.22,3.3,4.85,2.67,4.85,1.1,4.23,.48,4.23,-1.74],.22);
      trace([3.82,10.1,5.55,10.1,6.5,11.05,6.5,12.45,7.48,13.43],.31);
      trace([8.4,1.4,9.48,2.48,9.48,4.1,8,5.58],.25);
      for(const side of [-1,1]){
        const z=side*16.39;
        outline(0,z,8.71,8.74);foot(0,z,8.22,8.22,.68);
        for(const sign of [-1,1]){
          const label=(side<0?'IN':'OUT')+(sign<0?'−':'+');
          lettering(c,label,sign*5.72,side*18.97,1.25,4.46,'#fffdf1',Math.PI/2);
        }
      }
      for(const [x,z,a,b] of [[-3.4,-5.58,12.86,12.61],[6.54,-4.62,5.32,10.15],
        [-4.3,6.66,11.45,10.74],[7.86,8.44,3.42,6.36],[5.39,1.88,1.6,2.43],
        [7.75,1.88,1.65,2.43],[6.51,12.96,2.69,1.5]]){
        outline(x,z,a,b);foot(x,z,a-.6,b-.46,.61);
      }
      line([6.18,10.39,9.55,10.39],.35,'#f1ecdb');
      return;
    }
    if(back&&!tft){
      for(const side of [-1,1]){
        const count=pca?16:tb?8:6;
        for(let i=0;i<count;i++){
          const u=i-(count-1)/2;
          const z=side*(d-2.3);
          if(tb)trace([side*8.89,u*2.54,side*6.1,u*2.54,side*2.5,u*1.46],side<0?.6:.19);
          else{
            trace([u*2.54,z,u*2.54,z*.76,u*1.6,z*.37,u*1.6,z*.12],.32);
            via(u*1.6,z*.12,.14);
          }
        }
      }
      return;
    }
    if(tft){
      if(back){
        for(let i=0;i<8;i++){
          const x=(i-3.5)*2.54;
          trace([x,-26,x,-21+i*.53,x-3.2,-17.8+i*.53,x-3.2,14,x-1,16.2,x-1,22],i<2?.65:.19);
          via(x-1,22,.16);
        }
        outline(0,-15,7.5,7.8);
        for(let i=0;i<4;i++)outline(5,-18+i*2,3,1.45);
        c.save();c.scale(-1,1);
        lettering(c,'DRIVER: ST7735',0,17,1.36,22);
        lettering(c,'1.8 TFT   V2.0',0,19,1.26,18);c.restore();
      }else{
        tftPins.forEach((name,i)=>lettering(c,name,(i-3.5)*2.54,-24.23,1,2.35));
        lettering(c,'1.8″ 128×160  RGB TFT_LCD',0,26.03,1.67,27);
        foot(0,0,33.5,46.5);
      }
    }else if(tb){
      for(const side of [-1,1]){
        for(let i=0;i<8;i++){
          const z=(i-3.5)*2.54,end=(i-3.5)*.75+.56;
          trace([8.89*side,z,7.75*side,z,4.55*side,end,2.4*side,end],side<0?.43:.16);
        }
        for(let i=0;i<12;i++)foot(side*2.98,.48+(i-5.5)*.65,1.17,.35,.22);
      }
      outline(-2.04,-6.65,4.78,2.79);outline(2.12,-6.65,2.92,1.52);
      outline(1.86,-4.68,2.66,1.42);
      foot(0,.48,5.8,8.28,1);foot(-2.04,-6.65,4.28,2.46);
      lettering(c,'TB6612FNG',0,6.81,1.36);
      lettering(c,'Motor Driver',0,8.3,1.13);
      for(const x of [-5.43,5.43])for(const z of [-3.77,4.49])via(x,z,.145);
      if(back)for(const x of [-8.89,8.89])foot(x,0,2.54,20.32);
    }else if(pca){
      for(let n=0;n<16;n++){
        const x=channelX(n),s=Math.sign(x),xx=x+s*1.35,i=n<8?n:15-n;
        const y=-4.1+i*.6;
        trace([s*3.1,y,s*(7-i*.32),y,xx,-1.5,xx,1.95,x,3.3,x,5.8]);
        outline(xx,.5,2,3.5);foot(xx,.5,1.65,3,.44);
        lettering(c,String(n),x,3.76,.97,2.22);
        via(xx,2.75,.13);
      }
      for(let i=0;i<4;i++)foot(channelX(i*4)+3.81,8.34,10.05,7.44,1.05);
      for(const z of [8.34,10.88])trace([-25.05,z,25.05,z],.91);
      for(const s of [-1,1])pcaPort.forEach((n,i)=>lettering(c,n,s*26.81,(i-2.5)*2.54,1.06,2.89));
      for(let i=0;i<6;i++){
        const x=8.5+i*2.7;
        lettering(c,'A'+i,x,-11.55,1,2.22);outline(x,-9.35,2.33,2.53);outline(x,-6.12,2.32,3.02);
        foot(x,-6.12,1.59,2.5,.38);
      }
      lettering(c,'Open=0 / Closed=1',15.3,-3.56,1.06);
      outline(-11,-8,3.28,1.64);outline(-11,-10.5,3.25,1.61);
      lettering(c,'POWER',-6.86,-10.6,1.01,4.88);
      lettering(c,'PCA9685',-12.9,-4.67,1.96);
      lettering(c,'16 × 12-bit PWM',-13.1,-2.78,1.33);
      lettering(c,'+ V       GND',0,-3.88,1.03,8.6);
      ['PWM','V+','GND'].forEach((n,i)=>lettering(c,n,0,5.8+i*2.54,1.24,4));
      foot(-20,-7.3,8.2,8.2,1.65,true);foot(0,.98,6.02,8.99,.93);foot(0,-8.7,10.1,7.74,1.07);
      foot(-29.4,0,2.54,15.2);
    }else{
      for(const s of [-1,1]){
        for(let i=0;i<4;i++){
          const z=-13.92+i*2.91;
          outline(16.75*s,z,6.12,2.65);foot(16.75*s,z,5.23,2,.46);
          trace([19.55*s,z,20.44*s,z,20.44*s,1.44,17.5*s,1.44],.47);
          via(13.1*s,z,.23);
        }
        foot(17.5*s,4,7.8,10.02,1.23);foot(8.91*s,7,7.7,7.7,1.58,true);
      }
      for(let i=0;i<6;i++){
        const x=3+i*2.54;
        trace([x,18.7,x,15.8-i*.4,2.19+i*1.26,4.35,2.19+i*1.26,1.72]);
      }
      for(let i=0;i<15;i++)foot((i-7)*1.27,i%2?1.72:-1.24,1.38,1.38,.46,true);
      outline(0,8.64,7.3,8.3);outline(16,13,3.45,2);
      foot(0,8.65,6.6,7.2,1.19);foot(-10,17.5,15.24,7.94,1.12);foot(9.35,18.7,15.2,2.51,1);
      foot(0,-10.72,22.6,13.92,3.13);
      ['+12V','GND','+5V'].forEach((n,i)=>lettering(c,n,-15.08+i*5.08,12.53,1.17));
      ['ENA','IN1','IN2','IN3','IN4','ENB'].forEach((n,i)=>lettering(c,n,3+i*2.54,20.7,.89,2.41));
      for(let i=0;i<4;i++)lettering(c,'OUT'+(i+1),i<2?-17.47:17.47,i%2?10.26:-2.18,1.32);
      lettering(c,'L298N',0,-18.61,1.85);lettering(c,'5V-EN',-15,-16.21,1.05);
    }
  },boost?42:24);
}
