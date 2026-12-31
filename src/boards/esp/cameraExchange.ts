import {cameraQuery} from './cameraBridge.ts';
import {radioReply} from '../../storage/sdBridge.ts';

// A firmware JPEG is a stop-and-wait sequence of 3 KB reads. Reply immediately
// and drain short bursts without waiting for another 32 ms circuit refresh.
// Other events retain their order and go through the ordinary firmware path.
export async function cameraExchange(
  lines:string[],exchange:(input:string)=>Promise<string[]>,
  respond:(query:string)=>Uint8Array|null,active:()=>boolean,controlQueued:()=>boolean=()=>false
){
  const events:string[]=[];
  const deadline=performance.now()+14;
  let more=false;
  for(let pass=0;active();pass++){
    // Hand the current messages back to the regular dispatcher. It will
    // combine the camera reply and the waiting drive command in one exchange.
    if(controlQueued()){events.push(...lines);break;}
    let reply='';
    for(const line of lines){
      const query=cameraQuery(line);
      if(query===undefined){events.push(line);continue;}
      const data=respond(query);
      reply+=radioReply(data);
      more=!!data&&(query.startsWith('frame|')||query.startsWith('read|')&&data.length===3000);
    }
    if(!reply&&(!more||performance.now()>=deadline||pass>=8))break;
    if(pass>=8||performance.now()>=deadline){
      if(reply)events.push(...await exchange(reply));
      break;
    }
    if(!reply)await new Promise(resolve=>setTimeout(resolve,2));
    if(!active()||(!reply&&controlQueued()))break;
    lines=await exchange(reply);
  }
  return events;
}
