import * as T from 'three';
import type { LcdFrame } from '../../electronics/lcd.ts';

// Printable ASCII, five columns per character, low bit at the top of a column.
const alphabet=[
  '0000000000','00005f0000','0007000700','147f147f14','242a7f2a12','2313086462','3649552250','0005030000',
  '001c224100','0041221c00','14083e0814','08083e0808','0050300000','0808080808','0060600000','2010080402',
  '3e5149453e','00427f4000','6251494946','2241494936','1814127f10','2745454539','3c4a494930','0171090503',
  '3649494936','064949291e','0036360000','0056360000','0814224100','1414141414','0041221408','0201590906',
  '3e415d551e','7e1111117e','7f49494936','3e41414122','7f4141221c','7f49494941','7f09090901','3e41495172',
  '7f0808087f','00417f4100','2040413f01','7f08142241','7f40404040','7f020c027f','7f0408107f','3e4141413e',
  '7f09090906','3e4151215e','7f09192946','2649494932','01017f0101','3f4040403f','1f2040201f','3f4038403f',
  '6314081463','0304780403','6151494543','007f414100','0204081020','0041417f00','0402010204','4040404040',
  '0001020400','2054545478','7f48444438','3844444420','384444487f','3854545418','087e090102','0c5252523e',
  '7f08040478','00447d4000','2040443d00','7f10284400','00417f4000','7c04180478','7c08040478','3844444438',
  '7c14141408','081414187c','7c08040408','4854545420','043f444020','3c4040207c','1c2040201c','3c4030403c',
  '4428102844','0c5050503c','4464544c44','0008364100','00007f0000','0041360800','0804081008'
].map(g=>g.match(/../g)!.map(n=>parseInt(n,16)));

export function lcdSurface(group:T.Group) {
  const canvas=document.createElement('canvas');
  canvas.width=1300;canvas.height=308;
  const ctx=canvas.getContext('2d')!;
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=8;
  // A cloned module gets its own matrix texture.
  const old=group.getObjectByName('LCD pixels');
  if(old) group.remove(old);
  const pixels=new T.Mesh(new T.PlaneGeometry(64.86,15.36),
    new T.MeshBasicMaterial({map,toneMapped:false}));
  pixels.name='LCD pixels';
  pixels.rotation.x=-Math.PI/2;
  pixels.position.set(0,18.846,1);
  group.add(pixels);
  let last='';
  return (power:boolean,frame?:LcdFrame)=>{
    const backlight=power && (frame?.backlight??true);
    const rows=power && frame?.initialized ? frame.rows : ['',''];
    const customGlyphs=power && frame?.initialized?frame.glyphs:[];
    const cursor=power?frame?.cursor:undefined;
    const block=!!frame?.blink&&Math.floor(performance.now()/400)%2===0;
    const signature=JSON.stringify([power,backlight,rows,customGlyphs,cursor,block,frame?.underline]);
    if(last===signature) return false;
    last=signature;
    const glass=ctx.createLinearGradient(0,0,0,308);
    glass.addColorStop(0,backlight?'#072b99':'#060e2d');
    glass.addColorStop(.5,backlight?'#0a43d0':'#0a2056');
    glass.addColorStop(1,backlight?'#092a91':'#071538');
    ctx.fillStyle=glass;ctx.fillRect(0,0,1300,308);
    if(power) rows.forEach((line,row)=>{
      for(let i=0;i<16;i++) {
        const charCode=line.charCodeAt(i);
        const code=Number.isNaN(charCode)?32:charCode;
        const custom=code<16?customGlyphs[code&7]:undefined;
        const glyph=alphabet[code-32]??alphabet[31];
        const selected=cursor===16*row+i;
        const step=custom||selected?15:16;
        for(let col=0;col<5;col++) for(let y=0;y<(custom||selected?8:7);y++) {
          const on=(selected&&(block||(y===7&&frame?.underline)))||(custom?custom[y]&(0x10>>col):glyph[col]&(1<<y));
          ctx.fillStyle=on?(backlight?'#f5ffff':'#425481'):'rgba(0,9,48,.12)';
          ctx.fillRect(18+80*i+col*13,27+row*143+y*step,12,step-1);
        }
      }
    });
    map.needsUpdate=true;
    return true;
  };
}
