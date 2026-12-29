import {speakerLoad,silence} from '../electronics/speaker.ts';
import {cardDirectory,readCardFile} from '../storage/cardStorage.ts';
import type {PlayerEvent} from './dfSerial.ts';
import type {solveDC} from '../electronics/dc.ts';

type Module=ReturnType<typeof solveDC>['players'][number];
export class PlayerAudio{
  private audio?:HTMLAudioElement;
  private rate=1;
  setRate(rate:number){
    if(rate===this.rate)return;
    const wasHeld=!this.rate;
    this.rate=rate;
    const audio=this.audio;
    if(!audio)return;
    if(!rate){audio.pause();return;}
    audio.playbackRate=rate;
    if(wasHeld&&!this.paused&&!audio.ended)void audio.play().catch(()=>{});
  }
  private volume=15;
  private started=false;
  get playing(){return this.started&&!!this.audio&&!this.audio.paused&&!this.audio.ended;}
  private context?:AudioContext;
  private meter?:AnalyserNode;
  private stereo?:AnalyserNode[];
  private channel=new Float32Array(256);
  private device=2;
  private dacEnabled=true;
  get dacDisabled(){return !this.dacEnabled;}
  private get medium(){return this.device===1?this.connected?.usbDrive:this.connected?.card;}
  dac(){
    if(!this.dacEnabled||!this.stereo||!this.playing)return;
    const [L,R]=this.stereo.map(analyzer=>{
      analyzer.getFloatTimeDomainData(this.channel);
      // Average the last four PCM samples before sampling the line voltage.
      const x=this.channel;
      const v=(x[252]+x[253]+x[254]+x[255])*.25;
      return Math.max(-1,Math.min(1,v))*this.volume/30*Math.min(1,(this.connected?.volts??0)/3.3);
    });
    return {L,R};
  }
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
    return speakerLoad(this.gain*rms,this.spectrum,this.context.sampleRate/n,temperature,this.connected?.nominalOhms);
  }
  private index=0;
  private repeat:'none'|'one'|'all'|'folder'='none';
  private eq=0;
  private paused=false;
  private queue=Promise.resolve();
  private keys=new Map<string,number>();
  control(module:Module,now:number){
    if(!module.powered||!this.medium){this.keys.clear();return;}
    const active=new Set(module.keys);
    const send=(cmd:number,arg=0)=>void this.receive({key:module.key,cmd,arg});
    for(const key of new Set([...active,...this.keys.keys()])){
      const start=this.keys.get(key);
      if(start===undefined){this.keys.set(key,now);continue;}
      if(active.has(key)){
        if(now-Math.abs(start)>= (start<0?180:700)&&['prev','next','prevUp','nextDown','toggle'].includes(key)){
          send(key==='prevUp'||key==='next'?4:5);
          this.keys.set(key,-now);
        }
        continue;
      }
      this.keys.delete(key);
      if(start<0)continue;
      if(key==='prev'||key==='prevUp')send(2);
      else if(key==='next'||key==='nextDown')send(1);
      else if(key==='toggle')send(this.playing?14:13);
      else if(key==='all')send(17,1);
      else if(key==='mode')send(25,this.repeat==='one'?1:0);
      else if(key.startsWith('track'))send(3,Number(key.slice(5)));
    }
  }
  private epoch=0;
  private muted=false;
  private connected?:Module;
  private name='';
  private ended:(key:string,index:number,cmd?:number)=>void;
  private report:(msg:string)=>void;
  constructor(ended:(key:string,index:number,cmd?:number)=>void,report:(msg:string)=>void){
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
    const previous=this.connected;
    const next=this.device===1?module?.usbDrive:module?.card;
    if(!module?.powered||!previous?.powered||!this.medium||next!==this.medium){
      if(!previous?.powered||!module?.powered){this.volume=15;this.eq=0;this.dacEnabled=true;}
      this.device=module?.card?2:1;
      this.stop();this.index=0;this.repeat='none';this.keys.clear();
    }
    this.connected=module;
    this.apply();
  }
  stop(){
    this.paused=false;this.started=false;
    this.epoch++;
    if(this.context)void this.context.close();
    this.stereo=undefined;
    this.context=this.meter=this.monitor=undefined;
    if(this.audio){
      const audio=this.audio;
      this.audio=undefined;
      audio.onwaiting=audio.onplaying=audio.onpause=audio.onended=null;audio.pause();URL.revokeObjectURL(audio.src);
    }
  }
  receive(event:PlayerEvent){
    const {card,usbDrive}=this.connected??{};
    this.queue=this.queue.then(()=>card===this.connected?.card&&usbDrive===this.connected?.usbDrive?this.command(event):undefined);
    return this.queue;
  }
  private async command({key,cmd,arg}:PlayerEvent){
    const module=this.connected;
    if(!module?.powered)return;
    if(cmd===9){
      if(!(arg===1?module.usbDrive:arg===2?module.card:undefined)){
        this.ended(key,5,0x40);return;
      }
      if(this.device!==arg){this.stop();this.index=0;this.repeat='none';this.device=arg;}
      return;
    }
    if(cmd===0x1a){this.dacEnabled=arg===0;return;}
    const card=cmd===0x47?module.usbDrive:cmd===0x48?module.card:this.medium;
    if(!card){this.ended(key,5,0x40);return;}
    try{
      const reply=(value:number)=>this.ended(key,value,cmd);
      if(cmd===12||cmd===22){
        this.stop();this.repeat='none';
        if(cmd===12){this.device=module.card?2:1;this.dacEnabled=true;this.index=0;this.volume=15;this.eq=0;}
        return;
      }
      if(cmd===0x42)return reply(this.device*256+(this.playing?1:this.paused?2:0));
      if(cmd===0x43)return reply(this.volume);
      if(cmd===0x44)return reply(this.eq);
      if(cmd===0x4b||cmd===0x4c)return reply(this.device===cmd-0x4a?this.index:0);
      if(cmd===7){this.eq=arg;return;}
      if(cmd===25){this.repeat=arg?'none':'one';return;}
      if(cmd===17){
        this.repeat=arg?'all':'none';
        if(!arg||this.audio)return;
        cmd=1;
      }
      if(cmd===4||cmd===5||cmd===6){
        this.volume=Math.max(0,Math.min(30,cmd===6?arg:this.volume+(cmd===4?1:-1)));
        this.apply();return;
      }
      if(cmd===14){if(this.audio){this.paused=true;this.audio.pause();}return;}
      if(cmd===13){
        if(this.audio){this.paused=false;if(this.rate)await this.audio.play();return;}
        cmd=3;arg=this.index||1;
      }
      if(![1,2,3,8,15,18,20,23,0x47,0x48,0x4e,0x4f].includes(cmd))return;
      const request=this.epoch;
      const files=(await cardDirectory(card)).filter(f=>!f.directory&&/\.(mp3|wav)$/i.test(f.name));
      if(request!==this.epoch)return;
      const folder=(n:number)=>String(n).padStart(2,'0')+'/';
      if(cmd===0x47||cmd===0x48)return reply(files.length);
      if(cmd===0x4e)return reply(files.filter(f=>f.name.startsWith(folder(arg))).length);
      if(cmd===0x4f)return reply(new Set(files.filter(f=>f.name.includes('/')).map(f=>f.name.split('/')[0])).size);
      let n=cmd===1?this.index%files.length+1:cmd===2?(this.index>1?this.index-1:files.length):arg;
      let file:typeof files[number]|undefined=files[n-1];
      if(cmd===18){
        const prefix=String(n).padStart(4,'0');
        file=files.find(f=>f.name.toUpperCase().startsWith('MP3/'+prefix))??files.find(f=>f.name.startsWith(prefix));
      }
      if(cmd===15||cmd===20){
        const prefix=folder(arg>>(cmd===15?8:12))+String(arg&(cmd===15?255:4095)).padStart(cmd===15?3:4,'0');
        file=files.find(f=>f.name.startsWith(prefix));
      }
      if(cmd===23)file=files.find(f=>f.name.startsWith(folder(arg)));
      if(!file){
        this.ended(key,6,0x40);
        this.report('DFPlayer · Track '+arg+' unavailable');return;
      }
      if(cmd===8)this.repeat='one';
      else if(cmd===23)this.repeat='folder';
      else if(this.repeat!=='all'&&cmd!==1&&cmd!==2)this.repeat='none';
      this.stop();
      const ticket=this.epoch;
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
        const source=ctx.createMediaElementSource(audio);
        source.connect(meter).connect(this.monitor).connect(ctx.destination);
        const splitter=ctx.createChannelSplitter(2);
        // Upmix mono tracks onto both line outputs before splitting L/R.
        const stereo=ctx.createGain();
        stereo.channelCountMode='explicit';stereo.channelCount=2;
        source.connect(stereo).connect(splitter);
        this.stereo=[0,1].map(i=>{
          const analyzer=ctx.createAnalyser();analyzer.fftSize=this.channel.length;
          splitter.connect(analyzer,i);return analyzer;
        });
        if(ctx.state==='suspended')void ctx.resume();
      }
      audio.onplaying=()=>{if(this.audio===audio)this.started=true;};
      audio.onpause=audio.onwaiting=()=>{if(this.audio===audio)this.started=false;};
      audio.onended=()=>{
        if(this.audio!==audio)return;
        const index=this.index,mode=this.repeat;
        this.stop();this.ended(key,index,this.device===1?0x3c:undefined);
        if(mode==='one')void this.receive({key,cmd:8,arg:index});
        if(mode==='all')void this.receive({key,cmd:1,arg:0});
        if(mode==='folder'){
          const dir=file.name.split('/')[0]+'/';
          const next=files.findIndex((f,i)=>i>=index&&f.name.startsWith(dir));
          void this.receive({key,cmd:3,arg:1+(next<0?files.findIndex(f=>f.name.startsWith(dir)):next)})
            .then(()=>{if(this.audio)this.repeat='folder';});
        }
      };
      this.apply();
      if(this.rate){audio.playbackRate=this.rate;await audio.play();}
    }catch(e){
      if(e instanceof DOMException&&e.name==='AbortError')return;
      this.stop();this.ended(key,6,0x40);this.report('DFPlayer · '+String(e));
    }
  }
}
