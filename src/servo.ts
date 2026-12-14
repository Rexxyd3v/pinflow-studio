// Capture pulse widths at the GPIO edges. UI samples are too slow to measure them.
export class ServoPulses {
  private rise=new Float64Array(14).fill(-Infinity);
  private validPeriod=new Uint8Array(14);
  private last=new Float64Array(14).fill(-Infinity);
  private width=new Float64Array(14);

  edge(pin:number,high:boolean,us:number) {
    if(high) {
      const period=us-this.rise[pin];
      this.validPeriod[pin]=Number(period>=15000 && period<=30000);
      this.rise[pin]=us;
      return;
    }
    const width=us-this.rise[pin];
    if(!this.validPeriod[pin] || width<480 || width>2520) {
      this.last[pin]=-Infinity;
      return;
    }
    this.width[pin]=width;
    this.last[pin]=us;
  }

  sample(us:number,driven:number) {
    const pulses:Record<number,number>={};
    for(let i=0;i<14;i++) if((driven&(1<<i)) && us-this.last[i]<65000) pulses[i]=this.width[i];
    return pulses;
  }
}

// The simulated servo uses the default endpoints of Arduino's Servo library.
export function servoTarget(pulseUs:number) {
  return Math.round(Math.max(0, Math.min(180, (pulseUs-544)*180/(2400-544))));
}

export function stepServo(angle:number,target:number,ms:number) {
  // Approximate unloaded travel of 60 degrees per 120 ms.
  const step=ms*.5;
  return angle+Math.max(-step,Math.min(step,target-angle));
}
