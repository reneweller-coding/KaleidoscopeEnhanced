# Release check 2026-12-23 02:33

**green** (the snapshots left out)

| Step | State | Result | Time |
|---|---|---|---|
| selftest | green | 250 passed, 0 failed | 0 min |
| schedule | green | schedule: 20 plan(s), 0 with violations | 1 min |
| rules | green | temporal_budget ok; uniform types ok; enum tables ok; strings ok; mood tags ok; shake ok; next step ok; pass uniforms ok; photo slots ok; phase wraps ok; clock times level ok; positions on fast audio ok; clock times music, traced ok; clock factors, scanner ok; sawtooth pulses ok; generator sources ok | 6 min |
| buildlists | green | build lists: in step (56 sources, 63 headers); settings path: one access point (SettingsFile::path()) | 0 min |
| analyzer | green | chord changes seen  24 of 38, 4 false alarm(s) / drops seen          3 of 3, 0 false / tempo               127.9 BPM (128), 120.0 BPM (120) / analyzer: as the baseline | 1 min |
| transitions | green | profile: 217 measured, 0 differ from the table / transcheck: 217 checked, 0 failed | 1 min |
| shaders | green | shadercheck: 3344 file(s), 0 error(s), 0 warning(s) | 6 min |
| shaderdoc | green | would change 0 shader file(s) | 0 min |
| layout | green | files: 3641  same 3641 (second run: 56 files laid out in between) | 2 min |
| doxygen | green | C++: 0 warning(s); shaders: 0 warning(s) (second run: two comments in glwidget.h completed) | 2 min |
| chain | green | 0 of 12 combinations differ | 20 min |
| perf | green | ChainLab2D 120 fps, GPU p90 0.92 ms; ChainLabTunnel 120 fps, GPU p90 1.18 ms; ChainLab3D 120 fps, GPU p90 4.47 ms; ChainSlice3D 120 fps, GPU p90 2.59 ms; Chain3DKifsTetra 120 fps, GPU p90 1.21 ms; Chain3DMandelbox 120 fps, GPU p90 1.86 ms; Chain3DOctaGyroid 120 fps, GPU p90 1.20 ms; Chain3DPolarTunnelBoxes 120 fps, GPU p90 1.30 ms; Chain3DTwistTorus 120 fps, GPU p90 1.27 ms; ChainP4mSpiralKaleidoWarp 120 fps, GPU p90 0.56 ms; ChainWaveDrosteHex 120 fps, GPU p90 0.64 ms | 6 min |
