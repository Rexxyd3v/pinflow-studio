// Child WebView2 windows are outside the DOM. Match the phone's visual scale
// so the page still lays out at the full width of the simulated display.
export function viewFrame(host:HTMLElement){
  const r=host.getBoundingClientRect();
  const bounds=[r.left,r.top,r.width,r.height].map(n=>Math.max(0,Math.round(n*devicePixelRatio)));
  const logical=host.offsetWidth;
  const zoom=logical&&r.width<logical-.5?r.width/logical:1;
  return {bounds,zoom};
}
export type ViewFrame=ReturnType<typeof viewFrame>;
