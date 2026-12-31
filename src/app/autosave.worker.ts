import {packSession,unpackSession} from './packSession.ts';

function design(json:string){
  const {dirty,view,metadata,...content}=JSON.parse(json);
  return JSON.stringify(content);
}
self.onmessage=({data:{seq,project,old}})=>{
  const json=JSON.stringify(project);
  const packed=packSession(json);
  let distinct=old!==packed;
  if(old&&distinct){
    try{distinct=design(unpackSession(old))!==design(json);}catch{/* replace corrupt record */}
  }
  self.postMessage({seq,packed,raw:packed===json?undefined:json,distinct});
};
