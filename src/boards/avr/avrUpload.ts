// Some CLI wrappers return success even when avrdude reports a terminal
// failure. Individual retry messages are not a final upload result.
export async function checkAvrUpload(run:(log:(text:string)=>void)=>Promise<void>,log:(text:string)=>void){
  let failure='';
  await run(text=>{
    log(text);
    const lines=text.replace(/\x1b\[[0-9;]*m/g,'').split(/[\r\n]+/);
    for(const line of lines){
      if(/^\s*(?:failed uploading\b|upload failed\b|error during upload\b|avrdude(?:\.exe)?:\s*(?:error:|fatal|initialization failed|verification error|ser_open\(\):|programmer is not responding|can't open device|device signature\s*=\s*0x000000))/i.test(line))
        failure=line.trim();
    }
  });
  if(failure)throw Error('Arduino upload failed. '+failure);
}
