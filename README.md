# Slip Engine Builder

What happens if you keep the bore the same and give the pistons a longer stroke?

![Street turbo in cutaway view with simulated dyno curves](engine.jpg)

Start with one of nine engines. Change the layout, bore, stroke, compression or induction and watch the power and torque curves move. Drag to rotate the engine or switch to the exploded view to see how it fits together.

This is a standalone version of the engine builder I made for Slip. It runs locally in your browser.

## Run it

Use Node.js 22.12 or newer.

```sh
npm ci
npm start
```

Open the local address printed in the terminal. Run `npm test` for the engine checks and `npm run build` for a static build in `dist/`.

## How it works

- [physics.js](src/physics.js) calculates displacement, airflow, combustion and losses at each engine speed.
- [mechanism.js](src/mechanism.js) builds the moving parts from the same dimensions.
- [renderer.js](src/renderer.js) draws them with Three.js. Browsers without WebGL 2 get a 2D section.

The dyno is a simulation. Use it to compare builds. The results are estimates, especially at the extremes.
