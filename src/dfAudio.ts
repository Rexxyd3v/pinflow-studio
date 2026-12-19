import {speakerLoad,silence} from './speaker.ts';
import {cardDirectory,readCardFile} from './cardStorage.ts';
import type {PlayerEvent} from './dfSerial.ts';
import type {solveDC} from './dc.ts';

type Module=ReturnType<typeof solveDC>['players'][number];
export class PlayerAudio{
  private audio?:HTMLAudioElement;
  private volume=15;
  private context?:AudioContext;
  private meter?:AnalyserNode;
  private monitor?:GainNode;
  private waveform=new Float32Array(2048);
  private spectrum=new Float32Array(1024);
  sample(temperature?:number){
    if(!this.gain||!this.meter||this.context?.state!=='running')return silence;
    this.meter.getFloatTimeDomainData(this.waveform);
    this.meter.getFloatFrequencyData(this.spectrum);
    let sum=0,squares=0;
    for(const x of this.waveform){sum+=x;squares+=x*x;}
    const n=this.waveform.length;
    const rms=Math.sqrt(Math.max(0,squares/n-(sum/n)**2));
    return speakerLoad(this.gain*rms,this.spectrum,this.context.sampleRate/n,temperature);
  }
  private index=0;
  private epoch=0;
  private muted=false;
  private connected?:Module;
  private name='';
  private ended:(key:string,index:number)=>void;
  private report:(msg:string)=>void;
  constructor(ended:(key:string,index:number)=>void,report:(msg:string)=>void){
    this.ended=ended;this.report=report;
  }
  get output(){return this.connected?.speaker;}
  get track(){return this.audio?(this.audio.paused?'Paused · ':'')+this.name:'';}
  get gain(){return this.audio&&!this.audio.paused&&this.output?this.volume/30:0;}
  private apply(){
    if(!this.audio)return;
    // Monitor volume follows the meter, so muting the PC never unloads the circuit.
    const volume=this.muted||!this.output?0:.32*(this.volume/30)*Math.min(1,(this.connected?.volts??0)/5);
    if(this.monitor)this.monitor.gain.value=volume;
    else this.audio.volume=volume;
  }
  mute(muted:boolean){this.muted=muted;this.apply();}
  check(module?:Module){
    if(!module||module.issue||module.card!==this.connected?.card)this.stop();
    this.connected=module;
    this.apply();
  }
  stop(){
    this.epoch++;
    if(this.context)void this.context.close();
    this.context=this.meter=this.monitor=undefined;
    if(this.audio){
      const audio=this.audio;
      this.audio=undefined;
      audio.onended=null;audio.pause();URL.revokeObjectURL(audio.src);
    }
  }
  async receive({key,cmd,arg}:PlayerEvent){
    const card=this.connected?.card;
    if(!card||this.connected?.issue)return;
    try{
      if(cmd===12||cmd===22){this.stop();this.index=0;return;}
      if(cmd===4||cmd===5||cmd===6){
        this.volume=Math.max(0,Math.min(30,cmd===6?arg:this.volume+(cmd===4?1:-1)));
        this.apply();return;
      }
      if(cmd===14){this.audio?.pause();return;}
      if(cmd===13){await this.audio?.play();return;}
      if(![1,2,3,18].includes(cmd))return;
      this.stop();
      const ticket=this.epoch;
      const files=(await cardDirectory(card)).filter(f=>/\.(mp3|wav)$/i.test(f.name));
      if(ticket!==this.epoch)return;
      const n=cmd===1?this.index%files.length+1:cmd===2?(this.index>1?this.index-1:files.length):arg;
      const file=cmd===18?files.find(f=>f.name.startsWith(String(n).padStart(4,'0'))):files[n-1];
      if(!file){this.report('DFPlayer · Track '+n+' unavailable');return;}
      const blob=await readCardFile(file);
      if(ticket!==this.epoch)return;
      this.index=files.indexOf(file)+1;
      this.name=file.name;
      const audio=this.audio=new Audio(URL.createObjectURL(blob.slice(0,blob.size,/\.wav$/i.test(file.name)?'audio/wav':'audio/mpeg')));
      if(typeof AudioContext!=='undefined'){
        const ctx=this.context=new AudioContext();
        const meter=this.meter=ctx.createAnalyser();
        meter.fftSize=this.waveform.length;
        meter.smoothingTimeConstant=0;
        this.monitor=ctx.createGain();
        ctx.createMediaElementSource(audio).connect(meter).connect(this.monitor).connect(ctx.destination);
        if(ctx.state==='suspended')void ctx.resume();
      }
      audio.onended=()=>{if(this.audio===audio){this.stop();this.ended(key,this.index);}};
      this.apply();
      await audio.play();
    }catch(e){
      if(e instanceof DOMException&&e.name==='AbortError')return;
      this.stop();this.report('DFPlayer · '+String(e));
    }
  }
}
