# Foucault Pendulum Explorer

A browser simulation of the Foucault pendulum built around its **exact equations of motion** in the brief's lab axes (x south, y east, z away from the Earth's centre). Each force term can be switched on or off, and two runs go side by side so you can see exactly what one term does.

## What it shows

- **Three views:** the lab, a floor-turning view (the camera turns with Ω cos σ) and the globe from space.
- **A switch for every force term**, numbered as on the force-directions page: ② constant centrifugal, ④ friction, ⑤a Coriolis from the vertical part of Ω, ⑤b Coriolis from the horizontal part, ⑥ centrifugal about the pivot. Gravity ① and tension ③ are always on.
- **Three models** for either run: the exact equations, the brief's small-swing equation (5) and the brief's equation (4) as printed.
- **Force arrows** on the bob (log-scaled) and a table of their live sizes.
- **The swing trace** and the outermost point of every swing, which builds up the rosette.
- **Bravais conical starts** (clockwise and anticlockwise).
- **Four friction laws:** none, Stokes, isotropic quadratic, and the brief's per-component quadratic.
- **Charts:** swing direction against time with the Ω sin λ theory line, Jacobi-integral drift (the accuracy check), and the distance between the two bobs.

The page's "The model" section gives every equation and the reason for each modelling choice.

## Run it

It is a static site with no build step. Serve the folder and open `index.html`:

```
python3 -m http.server 8000
```

three.js and functor-js load from jsDelivr.

## Tests

```
npm test
```

The tests check that:

- with no spin, the exact equations reduce to the brief's equation (3);
- the acceleration equals E plus the tension;
- energy is conserved to round-off, while the printed (4) loses 1.0%;
- the Jacobi integral is conserved with every term on;
- the rest point is 11 cm south at Paris;
- the measured precession matches Ω cos σ to 0.5%;
- switching off any term keeps the bob on the sphere.

## Files

| File | Job |
|:--|:--|
| `js/physics.js` | equations, force terms, RK4, Jacobi integral, initial states |
| `js/sim.js` | one run: stepping, turning points, precession rate, period |
| `js/scene3d.js` | the lab scene |
| `js/globe.js` | the globe |
| `js/charts.js` | the charts |
| `js/main.js` | controls and the animation loop |
