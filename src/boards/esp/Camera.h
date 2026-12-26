// Simulation only. Use the installed SDK's camera types and public signatures.
#include <Arduino.h>
#include <esp_camera.h>
#include <esp_heap_caps.h>
extern "C" int pf_sd_exchange(const char *, size_t, uint8_t *, size_t, bool);

class PFCamera {
  camera_fb_t frame = {};
  bool ready = false;
  int quality = 12;
public:
  esp_err_t init(const camera_config_t *c) {
    if (!c) return ESP_ERR_INVALID_ARG;
    if (ready) return ESP_ERR_INVALID_STATE;
    if (c->pin_pwdn!=32 || c->pin_reset!=-1 || c->pin_xclk!=0 ||
        c->pin_sccb_sda!=26 || c->pin_sccb_scl!=27 ||
        c->pin_d0!=5 || c->pin_d1!=18 || c->pin_d2!=19 || c->pin_d3!=21 ||
        c->pin_d4!=36 || c->pin_d5!=39 || c->pin_d6!=34 || c->pin_d7!=35 ||
        c->pin_vsync!=25 || c->pin_href!=23 || c->pin_pclk!=22)
      return ESP_ERR_NOT_FOUND;
    if (c->pixel_format!=PIXFORMAT_JPEG) return ESP_ERR_NOT_SUPPORTED;
    if (c->xclk_freq_hz<=0 || c->fb_count<1 || c->jpeg_quality<0 || c->jpeg_quality>63)
      return ESP_ERR_INVALID_ARG;
    switch (c->frame_size) {
      case FRAMESIZE_QQVGA: frame.width=160; frame.height=120; break;
      case FRAMESIZE_QVGA: frame.width=320; frame.height=240; break;
      case FRAMESIZE_VGA: frame.width=640; frame.height=480; break;
      default: return ESP_ERR_NOT_SUPPORTED;
    }
    if (pf_sd_exchange("cam|open",8,nullptr,0,true)!=0) return ESP_ERR_NOT_FOUND;
    frame.format=PIXFORMAT_JPEG;
    quality=c->jpeg_quality;
    ready=true;
    return ESP_OK;
  }
  void release(camera_fb_t *f) {
    if (f==&frame) {
      free(frame.buf);
      frame.buf=nullptr;
      frame.len=0;
    }
  }
  esp_err_t end() {
    if (!ready) return ESP_ERR_INVALID_STATE;
    release(&frame);
    ready=false;
    return ESP_OK;
  }
  camera_fb_t *get() {
    if (!ready || frame.buf) return nullptr;
    // The mailbox transfers chunks. Only the contiguous frame needs to fit
    // in the simulated board's heap. Reserve space for the read commands.
    size_t available=heap_caps_get_largest_free_block(MALLOC_CAP_8BIT | MALLOC_CAP_INTERNAL);
    if (available<=4096) return nullptr;
    size_t budget=available-4096;
    if (budget>512*1024) budget=512*1024;
    String q="cam|frame|"+String(frame.width)+"|"+String(quality)+"|"+String(budget);
    uint32_t n=0;
    if (pf_sd_exchange(q.c_str(),q.length(),(uint8_t*)&n,4,false)!=4 || !n || n>budget)
      return nullptr;
    frame.buf=(uint8_t*)malloc(n);
    if (!frame.buf) return nullptr;
    gettimeofday(&frame.timestamp,nullptr);
    while (frame.len<n) {
      q="cam|read|"+String(frame.len);
      int got=pf_sd_exchange(q.c_str(),q.length(),frame.buf+frame.len,n-frame.len,false);
      if (got<=0) { release(&frame); return nullptr; }
      frame.len+=got;
    }
    return &frame;
  }
};
static PFCamera pfCamera;
#define esp_camera_init(c) pfCamera.init(c)
#define esp_camera_fb_get() pfCamera.get()
#define esp_camera_fb_return(f) pfCamera.release(f)
#define esp_camera_deinit() pfCamera.end()
