# Sensor modules

Open **Inputs & sensors**, place a part and select it to edit its simulated environment. Power the module and connect a common ground. Saved projects retain sensor settings. Check the pin names on the model, since breakout boards differ.

## Quick checks

- Connect the three-pin DHT11 module's VCC to 5V, GND to GND and DOUT to D4 on a simulated Uno. Use the DHT library with type DHT11. Expect 23 °C and 52% RH before adjusting the readings. The module includes a data pull-up.
- The four-pin DHT22 has DATA and a separate NC. Leave NC open and add a pull-up to VCC.
- Connect the HC-SR501 OUT to D2 and supply the module from 5V and GND. Toggle Motion. OUT goes high and stays high for the configured hold time after motion ends. Jumper connectors seat underneath.
- Timed digital signals and MPU6050 register reads target the Uno, Nano and Mega simulation. The MPU6050 supplies synthetic accelerometer, gyro and temperature data. Gas, wetness, flame and microphone controls represent relative stimulus levels, not calibrated measurements.

## Visual references

The DHT11 and PIR follow the supplied photos. Additional views and dimensions informed the package geometry. These are modelled variants, with approximate trace routing and component markings.

| Group | References |
| --- | --- |
| Temperature and motion | [Waveshare DHT11](https://botland.store/digital-temperature-sensors/17383-digital-temperature-and-humidity-sensor-dht11-waveshare-9535-5904422345808.html), [HC-SR501 underside](https://wiki.hshl.de/wiki/index.php/Bewegungsmelder%2C_PIR-Sensor_-_HC-SR501), [DS18B20](https://cdn.promelec.ru/upload/items/2020/02/25/ds18b20.pdf), [DHT22](https://m.media-amazon.com/images/I/D1Z25gUvJSS.pdf) |
| Optical sensors | [FC-51](https://www.neven7.eu/p/fc-51-infrared-obstacle-avoidance-sensor-module), [VS1838B](https://crossic.com/wp-content/uploads/2025/04/VS1838B.pdf), [KY-026](https://www.espboards.dev/sensors/ky-026/) |
| Gas, moisture and sound | [MQ-2](https://www.linhkientot.vn/products/module-cam-bien-khi-ga-gas-sensor), [MQ-135](https://adiy.in/wp-content/uploads/2022/04/MQ135-GAS-SENSOR-MODULE_Datasheet.pdf), [YL-69](https://www.pishop.us/product/yl-69-soil-hygrometer-humidity-detection-module-soil-moisture-water-sensor-for-arduino/), [FC-37](https://www.mantech.co.za/Datasheets/Products/170689_BG.pdf), [KY-038](https://novarobotix.com/products/modulo-ky-038-sensor-microfono-1) |
| Orientation and controls | [GY-521](https://m.media-amazon.com/images/I/D1oC-c3G5TS.pdf#page=112), [KY-003](https://elkim.no/wp-content/uploads/2024/06/DATASHEET-KY-003.pdf), [KY-040](https://funduinoshop.com/en/electronic-modules/keypads-and-buttons/rotary-encoder/ky-040-rotary-encoder), [KY-023](https://zaitronics.com.au/products/ky-023-dual-axis-joystick) |
