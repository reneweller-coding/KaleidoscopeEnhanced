# Release check 2026-12-24 21:10

**GREEN** -- version 1.23.0, 0 red step(s) (the steps run side by side, the snapshots left out)

| Step | State | Result | Time |
|---|---|---|---|
| selftest | green | 290 passed, 0 failed | 0 min |
| schedule | green | schedule: 20 plan(s), 0 with violations | 1 min |
| rules | green | temporal_budget ok; uniform types ok; enum tables ok; strings ok; mood tags ok; shake ok; next step ok; pass uniforms ok; photo slots ok; phase wraps ok; clock times level ok; positions on fast audio ok; clock times music, traced ok; clock factors, scanner ok; sawtooth pulses ok; generator sources ok | 3 min |
| buildlists | green | build lists: in step (58 sources, 69 headers); settings path: one access point (SettingsFile::path()) | 0 min |
| content | green | the content list: 5 archives, every model of the presets, all published; all as wanted | 0 min |
| analyzer | green | chord changes seen  24 of 38, 4 false alarm(s) / drops seen          3 of 3, 0 false / tempo               127.9 BPM (128), 120.0 BPM (120) / analyzer: as the baseline | 0 min |
| transitions | green | profile: 227 measured, 0 differ from the table / transcheck: 227 checked, 0 failed | 1 min |
| shaders | green | shadercheck: 3359 file(s), 0 error(s), 0 warning(s) | 1 min |
| shaderdoc | green | would change 0 shader file(s) | 0 min |
| layout | green | files: 3716  same 3716 | 0 min |
| doxygen | green | C++: 0 warning(s); shaders: 0 warning(s) | 1 min |
| chain | green | 0 of 12 combinations differ | 17 min |
| perf | green | ChainLab2D 120 fps, GPU p90 1.31 ms; ChainLabTunnel 120 fps, GPU p90 1.88 ms; ChainLab3D 120 fps, GPU p90 3.83 ms; ChainSlice3D 120 fps, GPU p90 1.86 ms; Chain3DKifsTetra 120 fps, GPU p90 1.33 ms; Chain3DMandelbox 120 fps, GPU p90 1.87 ms; Chain3DOctaGyroid 120 fps, GPU p90 1.32 ms; Chain3DPolarTunnelBoxes 120 fps, GPU p90 1.39 ms; Chain3DTwistTorus 120 fps, GPU p90 1.42 ms; ChainP4mSpiralKaleidoWarp 120 fps, GPU p90 0.63 ms; ChainWaveDrosteHex 120 fps, GPU p90 0.72 ms | 6 min |
