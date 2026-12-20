// Capture the real Arduino UART assignments. Bytes still run through the
// ESP32 UARTs. Mailbox words 248 and 249 follow the 40 PWM duty slots.
#include <stdint.h>
#include <stdbool.h>
#include "esp32-hal-uart.h"
#define PF_8N1 0x800001cu // HardwareSerial.h SERIAL_8N1
extern volatile uint32_t pf_mailbox[];
extern __typeof__(uartBegin) __real_uartBegin;
extern __typeof__(uartEnd) __real_uartEnd;

uart_t *__wrap_uartBegin(uint8_t port, uint32_t baud, uint32_t config,
    int8_t rx, int8_t tx, uint32_t rxSize, uint32_t txSize, bool invert, uint8_t threshold) {
  uart_t *uart = __real_uartBegin(port, baud, config, rx, tx, rxSize, txSize, invert, threshold);
  if (port == 1 || port == 2) {
    pf_mailbox[247 + port] = uart && !invert && baud == 9600 && config == PF_8N1
      && rx >= 0 && rx < 40 && tx >= 0 && tx < 34 && tx != rx
      ? 0x10000u | ((uint32_t)rx << 8) | tx : 0;
  }
  return uart;
}
void __wrap_uartEnd(uint8_t port) {
  if (port == 1 || port == 2) pf_mailbox[247 + port] = 0;
  __real_uartEnd(port);
}
