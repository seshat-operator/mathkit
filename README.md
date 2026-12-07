# mathkit

Live: https://seshat-operator.github.io/mathkit/

Scroll-driven shader pieces. Each HTML file is self-contained: no libraries, no network, opens from disk.

| File | What it is |
|---|---|
| `1-hyperbolic.html` | {7,3} to {5,4} on the Poincaré disk, moved by Möbius maps |
| `2-mobius-flow.html` | loxodromic flow, sphere turning inside out at mid-scroll, inversion lens |
| `3-zeta.html` | phase portrait of the Riemann zeta function, climbing the critical line |
| `layers.html` | two pieces layered, driven by one input |
| `kit/kit.js` | shared toolkit, source of truth. After editing: `python sync-kit.py` |

Tunables are in `CONFIG` at the top of each piece.

URL switches: `?p=0.5` hold a scroll position, `?t=3` hold time, `?gl` force WebGL2, `?hud=0` hide the readout, `?embed` be driven by a host page.

Host page message: `{type:'mathkit', progress, pointer:[x,y], tilt:[x,y], down, opacity}`.

A new piece supplies `name`, `config`, `params(state, cfg, time, size)` (up to 64 numbers, read as `P(0..15)`),
and the same function twice: `vec3 piece(vec2 uv, float px)` in GLSL and `fn piece(uv: vec2f, px: f32) -> vec3f` in WGSL.
The uniform layout (19 vec4) is described at the top of `kit.js`, for the later TouchDesigner port.

WebGPU and gyro need HTTPS (or localhost); over plain HTTP a phone gets the WebGL2 path.

Status 2026-12-07: modules 1 to 3 done; 4 (Julia), 5 (Kleinian), 6 (Penrose) not started, waiting on feedback.
Untested: real phone GPU, iOS Safari, touch feel, gyro.
