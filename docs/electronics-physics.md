# Electronics simulation

GPIO outputs use finite 25 ohm source or sink resistance. Shorting a HIGH
output to ground now produces a calculated load current and overload warning.
Opposing outputs produce finite contention current. Recommended per-pin
current and an AVR aggregate budget are checked independently of the solver's
ideal supply-short fault. Warnings do not pretend to provide physical
current limiting or protection on a real MCU.

Uno USB power can be switched off in its inspector. External 5V or VIN then
supplies the circuit. VIN regulation includes load reflected back to its
supply. Uno reset is asserted below a nominal 2.7V brownout threshold. Its
16 MHz operation is also flagged as unreliable below 4.5V. Fuse-dependent
timing and tolerances are not emulated. Nano and ESP carrier readiness use
their existing supply checks. An ESP losing power after boot stops its
firmware session. Restore power and run it again.

Battery capacity and initial charge are separate settings. The default is
60% charge, corresponding to 3.7V open circuit per modeled Li-ion cell.
The interpolated curve reaches 4.2V at full charge and 3.0V at depletion.
Series-cell count scales voltage and resistance. Current reduces remaining
mAh. Ohmic resistance causes immediate voltage sag and a first-order
polarization term adds slower sag and recovery. Capacity and curve are
representative and are not a model of a particular cell manufacturer.
Charging and battery protection circuitry are not modeled.

The TT motor uses winding resistance and back EMF in the nodal solve.
Current produces signed torque, while inertia and opposing load determine
shaft acceleration. Temperature increases with winding loss, cools towards
25 C, and changes copper resistance. At modeled destructive temperature
the winding becomes open circuit for that simulation run. This represents
failure, not a built-in thermal cutout. Resetting the simulation clears this
state. Thermal mass, cooling and torque constants are representative.

A PWM net feeding an actual RC network uses the mean voltage for that
network. Other lamp and motor paths retain their existing pulse/current
and duty-based models. The AVR ADC now receives actual AVCC and a wired
external AREF. Ripple, electrical noise, low-frequency PWM transients and
arbitrary mixed-signal switching require a transient solver and are not
claimed here.

Reference material includes the [Arduino Uno electrical specification](https://store.arduino.cc/products/arduino-uno-rev3),
[official AVR board fuse settings](https://github.com/arduino/ArduinoCore-avr/blob/master/boards.txt),
[Microchip ATmega328P datasheet](https://www.microchip.com/bin/mchp/product-ds.ATmega328P.pdf),
and [Espressif ESP32 electrical characteristics](https://documentation.espressif.com/esp32_datasheet_en.pdf).
The 25 ohm driver and component thermal values are simulation assumptions,
not manufacturer guarantees.

