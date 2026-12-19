# Circuit workspace

Shift-click adds or removes components from the selection. A selected group
moves and rotates together. Arrow keys move the selection one 2.54 mm step.
Ctrl+D duplicates selected components and their internal jumpers. Terminals,
breadboard holes, wheel attachments and chassis membership use new IDs.
External wires are left connected to their original components. Ctrl+G
groups components. Ctrl+Shift+G ungroups them. Group membership is saved
in the project. Backspace and Delete remove the complete selection.
Selecting a breadboard or chassis includes the parts mounted on it.

Route wires switches jumpers to flat routing. Existing manual bends stay
in place. Automatic routing evaluates direct paths and rectangular detours,
then uses a bounded grid search for difficult paths. Clearance costs include
component bodies, unused plugs and earlier wires. Surface heights and ramp
smoothing remain in force.

The first visible robot chassis can move through the workspace using the
RPM values already supplied by the circuit simulation. Its motor placement
determines forward direction. The assembly and internal jumpers move together.
A swept two-dimensional rectangle test prevents tunnelling through fixed
components and checks rotated obstacles. The chassis stops when blocked.
Reset position returns it to its design position. Simulation motion does not
overwrite the saved circuit layout.

This is planar collision handling. It does not model pushing, tipping,
terrain, wheel traction, motor torque or changes to electrical load after a
collision. Those require the deferred physics work. A chassis tethered to an
external component stays in place. Additional visible chassis act as fixed
obstacles in the current motion model.

