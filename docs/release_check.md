# Release check 2026-12-26 12:59

**GREEN** -- version 1.24.0, 0 red step(s) (the steps run side by side, the snapshots left out)

| Step | State | Result | Time |
|---|---|---|---|
| selftest | green | 443 passed, 0 failed | 0 min |
| schedule | green | schedule: 22 plan(s), 0 with violations | 2 min |
| rules | green | temporal_budget ok; uniform types ok; audio inputs ok; strings ok; mood tags ok; ship stories ok; shake ok; next step ok; pass uniforms ok; photo slots ok; photo edges ok; phase wraps ok; clock times level ok; positions on fast audio ok; clock times music, traced ok; clock factors, scanner ok; sawtooth pulses ok; generator sources ok | 5 min |
| buildlists | green | build lists: in step (91 sources, 113 headers); settings path: one access point (SettingsFile::path()); scene names: every one has its shader (2445 scenes) | 0 min |
| content | green | the content list: 7 archives, every model of the presets, all published; all as wanted | 0 min |
| analyzer | green | chord changes seen  24 of 38, 4 false alarm(s) / drops seen          3 of 3, 0 false / tempo               127.9 BPM (128), 120.0 BPM (120) / analyzer: as the baseline | 0 min |
| transitions | green | profile: 227 measured, 0 differ from the table / transcheck: 227 checked, 0 failed | 1 min |
| shaders | green | shadercheck: 3214 file(s), 0 error(s), 0 warning(s) | 2 min |
| shaderdoc | green | would change 0 shader file(s) | 0 min |
| layout | green | files: 3649  same 3649 | 0 min |
| doxygen | green | C++: 0 warning(s); shaders: 0 warning(s) | 2 min |
| chain | green | 0 of 12 combinations differ | 7 min |
| perf | green | ChainLab2D 120 fps, GPU p90 1.04 ms; ChainLabTunnel 120 fps, GPU p90 1.70 ms; ChainLab3D 120 fps, GPU p90 3.41 ms; ChainSlice3D 120 fps, GPU p90 1.79 ms; Chain3DKifsTetra 120 fps, GPU p90 1.26 ms; Chain3DMandelbox 120 fps, GPU p90 1.85 ms; Chain3DOctaGyroid 120 fps, GPU p90 1.22 ms; Chain3DPolarTunnelBoxes 120 fps, GPU p90 1.28 ms; Chain3DTwistTorus 120 fps, GPU p90 1.32 ms; ChainP4mSpiralKaleidoWarp 120 fps, GPU p90 0.58 ms; ChainWaveDrosteHex 120 fps, GPU p90 0.64 ms | 7 min |
