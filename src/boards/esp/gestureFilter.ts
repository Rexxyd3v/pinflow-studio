// Require three confident detections in the last four frames. A weak frame
// may corroborate a pose, but cannot start one by itself.
export function gestureFilter(){
  const history:{name:string;score:number}[]=[];
  let stable='None';
  return (name:string,score:number)=>{
    if(!Number.isFinite(score)||score<.52)name='None';
    history.push({name,score});
    if(history.length>4)history.shift();
    const votes=history.filter(v=>v.name===name);
    if(votes.length>=3&&(name==='None'||votes.filter(v=>v.score>=.65).length>=2)){
      stable=name;
    }else if(history.length===4&&!history.some(v=>v.name===stable)){
      stable='None';
    }
    return stable;
  };
}
