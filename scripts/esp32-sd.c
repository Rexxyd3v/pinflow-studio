// Appended to the simulator's peripheral adapter. Share radio transport
// with Wi-Fi only when the sketch actually links the radio dispatcher.
int pf_sd_exchange(const char *request, size_t length, uint8_t *data, size_t capacity, bool mounting) {
  // 1024 mailbox words before the reply buffer, including hex-encoded writes.
  if (!length || length > 4096) return -1;
  uint32_t start = pf_mailbox[1470];
  while (pf_mailbox[1468]) {
    if (pf_mailbox[1470] - start >= 2000) return -1;
    vTaskDelay(1);
  }
  volatile uint8_t *tx = (volatile uint8_t *)&pf_mailbox[1472];
  for (size_t i = 0; i < length; i++) tx[i] = request[i];
  pf_mailbox[1468] = length;
  // Cold mount can wait behind the initial GPIO sync and IndexedDB open.
  // Time out against the host clock only after checking for queued data.
  const uint32_t timeout = mounting ? 20000 : 8000;
  start = pf_mailbox[1470];
  volatile uint8_t *rx = (volatile uint8_t *)&pf_mailbox[2496];
  for (;;) {
    size_t n = pf_mailbox[1469];
    if (n >= 4 && rx[0] == 'S' && rx[1] == 'D' && rx[2] == '!') {
      int len = rx[3] && n - 4 <= capacity ? (int)n - 4 : -1;
      for (int i = 0; i < len; i++) data[i] = rx[i+4];
      pf_mailbox[1469] = 0;
      return len;
    }
    if (pf_mailbox[1470] - start >= timeout) return -1;
    if (n && pf_air_poll) pf_air_poll();
    vTaskDelay(1);
  }
}
