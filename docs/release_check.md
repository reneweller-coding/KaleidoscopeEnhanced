# Release check 2026-12-30 12:09

**GREEN** -- version 1.25.0, 0 red step(s) (the steps run one after the other, the snapshots left out)

| Step | State | Result | Time |
|---|---|---|---|
| selftest | green | 440 passed, 0 failed | 0 min |
| schedule | green | schedule: 22 plan(s), 0 with violations | 7 min |
| rules | green | temporal_budget ok; uniform types ok; audio inputs ok; strings ok; mood tags ok; ship stories ok; shake ok; next step ok; pass uniforms ok; photo slots ok; photo edges ok; phase wraps ok; clock times level ok; positions on fast audio ok; clock times music, traced ok; clock factors, scanner ok; sawtooth pulses ok; generator sources ok | 14 min |
| buildlists | green | build lists: in step (91 sources, 112 headers); settings path: one access point (SettingsFile::path()); scene names: every one has its shader (2665 scenes) | 0 min |
| content | green | the content list: 9 archives, every model of the presets, all published; all as wanted | 1 min |
| analyzer | green | chord changes seen  24 of 38, 4 false alarm(s) / drops seen          3 of 3, 0 false / tempo               127.9 BPM (128), 120.0 BPM (120) / analyzer: as the baseline | 1 min |
| transitions | green | profile: 227 measured, 0 differ from the table / transcheck: 227 checked, 0 failed | 1 min |
| shaders | green | shadercheck: 3552 file(s), 0 error(s), 0 warning(s) | 4 min |
| shaderdoc | green | would change 0 shader file(s) | 0 min |
| layout | green | files: 3986  same 3986 | 1 min |
| doxygen | green | C++: 0 warning(s); shaders: 0 warning(s) | 2 min |
| chain | green | 0 of 12 combinations differ | 2 min |
| perf | green | ChainLab2D 120 fps, GPU p90 1.28 ms; ChainLabTunnel 120 fps, GPU p90 1.63 ms; ChainLab3D 120 fps, GPU p90 2.96 ms; ChainSlice3D 120 fps, GPU p90 1.75 ms; Chain3DKifsTetra 120 fps, GPU p90 1.40 ms; Chain3DMandelbox 120 fps, GPU p90 1.85 ms; Chain3DOctaGyroid 120 fps, GPU p90 1.23 ms; Chain3DPolarTunnelBoxes 120 fps, GPU p90 1.27 ms; Chain3DTwistTorus 120 fps, GPU p90 1.35 ms; ChainP4mSpiralKaleidoWarp 120 fps, GPU p90 0.58 ms; ChainWaveDrosteHex 120 fps, GPU p90 0.67 ms | 6 min |
