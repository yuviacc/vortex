**Live Simulator:** [vortex-simulator.vercel.app)](https://vortex-simulator.vercel.app/)

---

# VORTEX · Fluid, smoke and wind tunnel

Serve the contents of `dist/` with a static HTTP server. No packages, API credentials or build step are necessary.

Drag to paint momentum and dye. A tap creates a small jet. The panel controls the vorticity confinement strength, dye decay, velocity drag, brush size, input strength, pressure iterations and velocity resolution. The dye view maps pigment concentration to a palette. The vorticity view shows signed rotation perpendicular to the screen. The camera option uses local changes between successive low-resolution frames to drive the jets. Switching tabs stops the camera.

## V2 experiments

- Paint a wall across a stream with **Wall**. Choose **Ink** to direct a second stream at the wall. **Erase** opens holes and removes force points. Undo reverses the most recent object edit and leaves the current flow running.
- Pick two colours in turn and cross their paths. Try blue and yellow for green. **Ink** shows the transported pigments. **Spectrum** and **Mono** map concentration to false colour and greyscale.
- Place **Vortex** and **Drain** points. Brush sets the tool radius. Force sets the strength. Gravity pulls on dense pigment, while buoyancy lifts freshly heated ink as it cools.
- **3D smoke** opens with the orbit tool selected. Select **Smoke** or a colour to paint, then switch back to **Orbit**. Switching scenes keeps the other field in memory. Reset restores both. Solid walls and point forces belong to the 2D scene.
- Click the speed control to cycle through normal, half and quarter speed. The red button records the canvas and obstacles without the controls, webcam images or audio. Stop to download a WebM or MP4, depending on browser support. The recording stops after two minutes or when the tab is hidden.

## Clean captures

Choose the camera button or press **S** to save the fluid and solid walls. PNGs and recordings exclude cursors, vortex spirals, drain handles and controls. Use the eye button or **M** to hide the markers in the editor. Their forces stay active.

## Wind tunnel

Open **Tunnel** or use the #wind link. Try the track car with different rear wing angles, the road coupe, an airfoil or a sphere. Set wind from 0 to 350 km/h. At zero wind the streams disappear. Choose smoke, lines or tracers and adjust their colour, density and turbulence. Drag to orbit or use the named views.

Use **Compare** and select **Edit A** or **Edit B** to change each model or wing angle independently under shared conditions. Both views share the camera and clock. Scrub the timeline to pause and explore the pattern at a particular time. The previous and next controls move by 1/30 of a simulation second. The timeline evaluates the current settings at the selected time.

**Import** accepts local OBJ and binary or ASCII STL geometry up to 16 MB and 60,000 triangles. Rotate axes to reorient a model. Imported meshes and settings live in tab memory. Textures and external materials are ignored.

The wind tunnel projects each mesh into two cross-sectional maps. It bends stream paths around the occupied regions, smooths upstream and downstream displacement, and adds a time-varying wake. This qualitative model is intended for visual comparison. It does not predict drag, downforce or pressure, and can simplify gaps and concave surfaces.

## Smoke and camera

The #smoke link opens the 3D scene. Choose **Plume**, **Twin jets** or **Rings** to seed a fresh flow in the selected colour and enable continuous emission. Adjust density even while paused. Tap **Clear** to stop emission and draw by hand.

Drag to orbit. Use **Pan**, Shift-drag, a right or middle drag or a two-finger drag to pan. The wheel and pinch gestures zoom around the pointer or pinch centre. Click the zoom percentage to return to 100%. Double-click in Orbit or Pan, or choose **Home**, to restore framing without resetting the flow. Click the coloured axes for front, back, top, bottom, left or right views. **Iso** gives an angled perspective. **Spin** starts automatic orbit at the chosen rate. Dragging in Orbit or Pan stops it. Pause freezes the field while leaving the camera and capture controls available.

| Key | Action |
| --- | --- |
| 1–5 in Fluid | Select Ink, Wall, Vortex, Drain or Erase |
| 1–3 in 3D smoke | Select Smoke, Orbit or Pan |
| Arrows / Shift + arrows | Orbit / pan in 3D |
| + / − | Zoom in / out |
| O / 0 | Toggle spin / restore the camera |
| Space | Pause or resume |
| A | Toggle automatic injectors |
| B | Burst |
| C | Clear and turn off the injectors |
| R | Reset the field and settings |
| H | Toggle panel |
| M | Toggle force markers in the fluid editor |
| S | Save a clean PNG of the current scene |
| F | Toggle fullscreen |

## Models

The fluid mode is a qualitative 2D model. The WebGL 2 pipeline transports velocity using semi-Lagrangian midpoint backtracing, applies vorticity confinement, adds external momentum, solves the pressure Poisson equation with Jacobi iteration and projects the velocity before transporting density and red and yellow pigment masses. A nonlinear mixing table approximates red, yellow and blue ink. Solid cells enforce zero normal flow and block backtraces. Velocity and scalar textures have separate resolutions. The fallback uses typed arrays with a bilinear dye transport pass and lowers its resolution on slow machines. Controls are in simulation units.

The 3D smoke experiment advects closed tracer rings with lift, drag, gravity and time-dependent transverse shears. Connecting successive sections gives a set of material surfaces. The camera projects those surfaces in perspective. Sampling adapts to their projected size and integrates pigment and optical density. WebGL 2 uses instanced splats in a floating point buffer, with a software rasterizer as fallback. Pausing and PNG export increase the resolution budget. This is a visual model for interactive experiments. It does not solve a three-dimensional pressure field.

Run the CPU regression tests with `node tools/check.mjs`, `node tools/check-smoke.mjs`, `node tools/check-capture.mjs` and `node tools/check-tunnel.mjs`. With Mesa EGL and OpenGL ES 3 installed, run `EGL_PLATFORM=surfaceless python3 tools/check-shaders.py` to compile the shaders and test dye transport with and without a solid barrier.

The initial scalar density texture is numerical data generated by backtracing dye through a time-dependent flow with multiple vortices. It is used at initialization and reset. Subsequent frames are integrated by the browser. To regenerate the initial field on Linux, run these commands from the project root.

```sh
g++ -ffast-math -march=native -fopenmp -O3 tools/initial-field.cpp -o /tmp/vortex-init
/tmp/vortex-init 29 1.90 1280 | convert pgm:- -strip -depth 8 -define png:color-type=0 dist/initial-density.png
```
