export const sdInclude=/^[ \t]*#[ \t]*include[ \t]*[<"]SD(?:_MMC)?\.h[>"]/m;
const mmcAdapter=`
class PFMMC : public PFStorage {
public:
  bool begin(const char *path="/sdcard",bool oneBit=false,bool format=false,int frequency=20000,uint8_t maxFiles=5) {
    if (!path || frequency<=0 || !maxFiles) return false;
    return PFStorage::begin(oneBit?254:253);
  }
};
static PFMMC SD_MMC;
`;

export function peripheralHeaders(source:string,sd:string,camera:string){
  // Only the C++ preprocessor knows which conditional branches are live.
  // Guard each expansion just as an installed header would guard itself.
  return source.replace(/^[ \t]*#[ \t]*include[ \t]*[<"](SD(?:_MMC)?|esp_camera)\.h[>"]/gm,(_,name:string)=>{
    const sensor=name==='esp_camera';
    const guard=sensor?'PINFLOW_SIM_CAMERA_INCLUDED':'PINFLOW_SIM_STORAGE_INCLUDED';
    return '#ifndef '+guard+'\n#define '+guard+'\n'+(sensor?camera:sd+mmcAdapter)+'\n#endif\n';
  });
}
