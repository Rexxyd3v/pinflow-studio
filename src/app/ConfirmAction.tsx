import {useLayoutEffect,useRef,useState} from 'react';

export type ConfirmAction=(title:string,details:string,action:string)=>Promise<boolean>;
type Decision={title:string;details:string;action:string;finish:(accepted:boolean)=>void};

// WebView confirmation may return a Promise. Always wait for an explicit
// decision and put initial focus on the non-destructive action.
export function useConfirmation(){
  const [decision,setDecision]=useState<Decision>();
  const confirmAction:ConfirmAction=(title,details,action)=>new Promise(resolve=>{
    setDecision({title,details,action,finish:accepted=>{setDecision(undefined);resolve(accepted);}});
  });
  return {confirmAction,confirmation:decision&&<ConfirmDialog decision={decision}/>};
}

function ConfirmDialog({decision}:{decision:Decision}){
  const ref=useRef<HTMLDialogElement>(null);
  useLayoutEffect(()=>{
    const dialog=ref.current!;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  return <dialog ref={ref} className="pair-dialog confirm-action"
    aria-labelledby="confirm-title" aria-describedby="confirm-details"
    onCancel={e=>{e.preventDefault();decision.finish(false);}}>
    <h2 id="confirm-title">{decision.title}</h2>
    <p id="confirm-details">{decision.details}</p>
    <div className="pair-options">
      <button autoFocus onClick={()=>decision.finish(false)}>Cancel</button>
      <button className="confirm-destructive" onClick={()=>decision.finish(true)}>{decision.action}</button>
    </div>
  </dialog>;
}
