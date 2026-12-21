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
  let storage=false, sensor=false;
  return source.replace(/^[ \t]*#[ \t]*include[ \t]*[<"](SD(?:_MMC)?|esp_camera)\.h[>"]/gm,(_,name:string)=>{
    if(name==='esp_camera'){
      if(sensor)return '';
      sensor=true;
      return camera+'\n';
    }
    if(storage)return '';
    storage=true;
    return sd+mmcAdapter+'\n';
  });
}
