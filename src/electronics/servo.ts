// Capture pulse widths at the GPIO edges. UI samples are too slow to measure them.
export class ServoPulses {
  private rise=new Float64Array(70).fill(-Infinity);
  private validPeriod=new Uint8Array(70);
  private last=new Float64Array(70).fill(-Infinity);
  private width=new Float64Array(70);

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

  sample(us:number,driven:number,extended?:number[]) {
    const pulses:Record<number,number>={};
    for(let i=0;i<(extended?70:20);i++) if((i<32?driven&(1<<i):[1,2].includes(extended![i-32])) && us-this.last[i]<65000) pulses[i]=this.width[i];
    return pulses;
  }
}

// The simulated servo uses the default endpoints of Arduino's Servo library.
export function servoTarget(pulseUs:number,[lo,hi]:[number,number]=[544,2400]) {
  return Math.round(Math.max(0, Math.min(180, (pulseUs-lo)*180/(hi-lo))));
}

export function stepServo(angle:number,target:number,ms:number) {
  // Approximate unloaded travel of 60 degrees per 120 ms.
  const step=ms*.5;
  return angle+Math.max(-step,Math.min(step,target-angle));
}
