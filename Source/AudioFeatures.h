//---------------------------------------------------------------------------
//                              AudioFeatures
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  Plain-old-data snapshot of every real-time audio-analysis feature, shared between AudioAnalyzer and the
 *  render-side shaders.
 *
 *  @author René Weller
 */

#pragma once

/** Snapshot of all real-time audio-analysis results, produced by AudioAnalyzer and consumed by RenderPipeline /
 * EffectShader.
 *
 * All float fields normalised to [0, 1] (unless the field's comment says
 * otherwise). Access is protected by AudioAnalyzer's QMutex — always obtain a
 * copy via AudioAnalyzer::getFeatures() rather than reaching into a live
 * instance. Most fields are filled once per ~10 ms capture block by
 * AudioAnalyzer::processBlock(); a smaller group explicitly marked
 * "host-filled" below is instead written once per render frame by
 * RenderPipeline::paint() from information AudioAnalyzer alone cannot know
 * (wall-clock day/night cycle, integrated motion phases, history-ring
 * bookkeeping for the SSM/spectrogram/melody textures, etc).
 *
 * 6-Band frequency decomposition (IIR one-pole filter cascade):
 *   subBass   20 –   60 Hz   physical rumble, sub-bass drones
 *   bass      60 –  150 Hz   kick body, drone fundamentals
 *   lowMid   150 –  500 Hz   harmonic warmth, pad body
 *   mid      500 – 2000 Hz   melody, vocals, texture
 *   upperMid 2k  –   6k Hz   metallic edge, industrial scrape
 *   high      6k – 20k  Hz   air, shimmer, hiss
 **/
struct AudioFeatures
{
    // ---- 6-Band energies (dB-normalised, smoothed) ----
    float subBassLevel = 0.f;  ///< 20-60 Hz   - physical weight / darkness
    float bassLevel = 0.f;     ///< 60-150 Hz  - drone body / beat energy
    float lowMidLevel = 0.f;   ///< 150-500 Hz - harmonic warmth
    float midLevel = 0.f;      ///< 500-2k Hz  - texture / melody
    float upperMidLevel = 0.f; ///< 2k-6k Hz   - metallic / industrial
    float highLevel = 0.f;     ///< 6k+ Hz     - air / shimmer

    // ---- Overall amplitude ----
    float overallLevel = 0.f; ///< Weighted mix of all 6 bands (bass-heavy weighting).
    /// The same mix before the automatic gain: 0 = every band at -60 dB or below (digital silence), 1 = 0 dB.
    /// Volume-dependent -- for telling silence from quiet music (the rest mode), not for the picture.
    float rawLevel = 0.f;

    // ---- Fine-grained spectrum (for the analyzer effects) ----
    /** Number of log-spaced bands in #spectrum. */
    static const int SpectrumBands = 32;
    /** 32 log-spaced magnitude bands (~40 Hz .. 16 kHz) for the analyzer effects.
     *
     * Self-normalised 0..1 and lightly smoothed, so a shader can draw a proper
     * many-bar spectrum analyzer instead of only the 6 coarse bands above.
     * Uploaded as `audioSpectrum[32]`.
     **/
    float spectrum[SpectrumBands] = {};
    /** #spectrum slowed by the conditioner -- a one-pole of half a second, then at most 1.2 a second: what a shape
     * may follow where a scene builds its geometry from the bands (columns, ridges, a terrain), as the swell and the
     * three slow bands are for single values (rule V7d).  The light keeps #spectrum.  Uploaded as
     * `audioSpectrumSlow[32]`.
     **/
    float spectrumSlow[SpectrumBands] = {};

    // ---- Time-domain waveform (for oscilloscope-style effects) ----
    /** Number of points in #wave. */
    static const int WavePoints = 64;
    /** Time-domain waveform for oscilloscope-style effects.
     *
     * 64 points of the last ~43 ms of the MONO signal (band-limited by the
     * downsample averaging), normalised to roughly -1..1 with a decaying-peak
     * reference so quiet passages still draw a visible wave.  Uploaded as
     * `audioWave[64]` — the missing MilkDrop ingredient.
     **/
    float wave[WavePoints] = {};

    /** Relative band levels (MilkDrop bass/bass_att idiom).
     *
     * Instant / slow-average ratio per register, ~1.0 = as loud as usual,
     * clamped 0..2.5.  Uploaded as audioBassRel / audioMidRel / audioTrebRel.
     **/
    float bassRel = 1.f; ///< Bass register instant/slow-average ratio.
    float midRel = 1.f;  ///< Mid register instant/slow-average ratio.
    float trebRel = 1.f; ///< Treble register instant/slow-average ratio.

    /** Day/night cycle phase (host wall-clock, NOT audio-derived).
     *
     * A slow 0..1 sawtooth (~4.7 min period) a handful of outdoor 3D scenes
     * use for sun elevation / sky colour; also exposed to the formula layer.
     * Always continuous through the wrap (consumers derive sin/cos of it).
     **/
    float dayPhase = 0.f;

    // ---- Beat / onset detection ----
    bool  isBeat = false;     ///< True for one update cycle on each detected kick.
    float beatStrength = 0.f; ///< 0..1 onset magnitude vs. background.
    /** Smooth 0..1 decay after a beat (use in shaders for a sustained pop).
     *
     * Also boosted by full-spectrum onsets, so it pulses on snares/claps/melodic
     * hits, not only kicks.
     **/
    float beatDecay = 0.f;

    /** Full-spectrum onset detector (spectral-flux peak picking).
     *
     * Decaying 0..1 that fires on ANY percussive/melodic onset — makes the
     * rhythm reaction work for genres without a strong kick drum.
     **/
    float onsetStrength = 0.f;

    /** Decaying accent on the bar's "1" (≈ every 4th detected beat).
     *
     * For bigger, musically-placed accents / scene changes.
     **/
    float downbeat = 0.f;

    /** One-shot flag, true for a single update cycle when a new track begins.
     *
     * Fires on a sustained near-silence followed by the first onset/energy.
     * The host uses it to trigger a clean, fresh scene transition.
     **/
    bool trackChange = false;

    /** Event counters: one more per detected kick (#isBeat), per onset (#onsetStrength) and per new track
     * (#trackChange).
     *
     * The analyzer publishes every 10-ms block, but the blocks arrive in bursts and the render thread reads once a
     * frame: a flag that holds for one block was overwritten by the next block before anyone saw it -- about half of
     * the onsets never reached the picture, and a missed track change meant no cut. A counter cannot be missed;
     * AudioEventLatch turns the difference since the last read back into the one-frame flags.
     **/
    int   beatCount = 0;
    int   onsetCount = 0;       ///< See #beatCount.
    float onsetPeak = 0.f;      ///< Strength of the latest onset, held until the next one (what the latch hands out).
    int   trackChangeCount = 0; ///< See #beatCount.

    /** Music-mode classifier: 0 = clearly beat-driven, 1 = pure ambient/drone.
     *
     * Transitions slowly (~10 s) so visuals blend smoothly.
     **/
    float ambientFactor = 0.f;

    /** Rate of spectral change, frame-to-frame (timbral feature, ambient-mode core).
     *
     * High when a new drone layer enters / existing layer fades. Near zero for
     * a perfectly static held drone. Primary motion driver in ambient mode.
     **/
    float spectralFlux = 0.f;

    /** Tonal brightness 0..1 on a log frequency axis.
     *
     * 0 = dark sub-bass rumble (Lustmord, Thomas Köner deep drones).
     * 1 = bright high-frequency shimmer (airy ambient pads).
     * Drives colour-temperature mapping in shaders.
     **/
    float spectralCentroid = 0.5f;

    // ---- Beat-triggered discrete changes ----
    int beatSidesHint = 6; ///< Target kaleidoscope symmetry (changes on beats).
    /** The kaleidoscope symmetry as the shaders get it (AudioConditioner::update()): the count shown (`sides`), the
     * count fading in while the beat-chosen target differs (`sidesNext`), and how far that fade has come, eased, 0..1
     * (`sidesMix`; back at 0 with #sidesFrom = #sidesTo when it is done).  Until 04.12.2026 one count, eased and
     * rounded on upload: it stepped through every integer between the old and the new target within a third of a
     * second, and each step changed the whole frame's symmetry in one frame (FxKaleidoscope: 17 to 36 jumps in 77 s on
     * the bench with the event piece; the eight scenes with a `sides` uniform the same, below the bench's factor).
     **/
    int   sidesFrom = 6;
    int   sidesTo = 6;     ///< See #sidesFrom.
    float sidesMix = 0.f;  ///< See #sidesFrom.
    float audioFlip = 1.f; ///< Rotation direction ±1 (flips on strong beats).

    // ---- Derived motion helpers ----
    // NOTE: there used to be a speedScale here too (a multiplier meant for
    // speed/speedTunnel uniforms), removed 2026-08-20 as dead AND hazardous:
    // those uniforms are multiplied by the absolute 'time' uniform inside
    // the shaders, so scaling them per-frame remaps the whole accumulated
    // phase on every audio change -- the "wild flicker" bug EffectShader::
    // applyAudioFeatures()'s comment already documents. The safe, correct
    // way to make motion audio-reactive is the pre-integrated, continuous
    // audioPhase/audioAdvance uniforms computed once per frame in
    // RenderPipeline::paint() -- see [[audio-reactive-phase-constraint]].
    float powerScale = 1.f; ///< Multiplier for a scene's own "power" (superellipse/distortion exponent) uniform -- safe
                            ///< to scale live since it's a plain per-frame shape parameter, not time-integrated.
                            ///< Applied via EffectShader::applyAudioFeatures()'s Uniform::setGLValueScaled().

    // ---- Timbral texture features (from paper: spectrum + temporal groups) ----

    /** Signal noisiness from raw samples (zero-crossing rate).
     *
     * 0 = pure tone / sine drone (Thomas Köner, Lustmord).
     * 1 = broadband noise / textural wall (harsh noise, industrial).
     * Maps to grain/roughness in shaders; high ZCR = more visual texture.
     **/
    float zeroCrossingRate = 0.f;

    /** How noise-like vs. tonal the spectrum is (spectral flatness measure).
     *
     * 0 = single dominant frequency band (held drone, pure pad).
     * 1 = energy evenly spread across all bands (white noise).
     * Useful to morph between sharp, structured geometry (tonal) and diffuse,
     * organic forms (noise).
     **/
    float spectralFlatness = 0.f;

    /** Onset sharpness, 0..1 (log attack time).
     *
     * 0 = very slow onset (swelling pad, evolving drone).
     * 1 = instant attack (kick, snare, metallic transient).
     * Drives cut / dissolve sharpness: percussive → hard cut, slow → cross-fade.
     **/
    float logAttackTime = 0.f;

    /** Beat tempo, normalised to [0..1] over range 40..200 BPM.
     *
     * 0 = very slow (40 BPM, dirge), 0.5 = 120 BPM, 1 = 200 BPM.
     * 0 when no beat is detected (pure ambient / drone).
     **/
    float estimatedBPM = 0.f;

    /** How strongly a single musical key is implied (Krumhansl-Kessler best-vs-mean correlation).
     *
     * 0 = ambiguous/atonal/noise, 1 = one clear key.
     * Clear tonality reads as pleasant → contributes to valence.
     **/
    float keyClarity = 0.f;

    /** Zwicker-style high-frequency weighting of loudness.
     *
     * 0 = dull / dark (sub-bass drone), 1 = sharp / bright-harsh (cymbals, noise).
     * Bright, incisive sound reads as energetic → contributes to arousal.
     **/
    float sharpness = 0.f;

    /** Harmonic Change Detection Function (Harte 2006).
     *
     * How far the 6-D tonal centroid moved in the last 400 ms. Spikes on
     * chord/key changes (a typical chord change ~0.6, a strong one 1), near
     * zero on a sustained harmony. A natural trigger for visual change. The
     * shaders and the chain walk get it as a soft envelope (AudioConditioner:
     * the noise floor cut, ~0.4 s rise, ~1.2 s fall).
     **/
    float harmonicChange = 0.f;

    /** Sensory dissonance (Plomp-Levelt / Sethares) from beating between nearby spectral partials.
     *
     * 0 = consonant / smooth (pure chords, sine drone).
     * 1 = rough / dissonant (clusters, distortion, noise). Lowers valence.
     **/
    float roughness = 0.f;

    // ---- Rhythm / dynamics ----

    /** How steady/periodic the beat is (inter-beat consistency × recency).
     *
     * ~1 for a driving, regular beat; ~0 for arrhythmic audio, speech, or
     * silence. Key ingredient of the music/speech classifier.
     **/
    float rhythmStrength = 0.f;

    /** Continuous 0..1 position within the current beat, derived from the estimated tempo (wraps every beat).
     *
     * Lets shaders pulse *in time* even between transients, not only decay
     * after each onset.
     **/
    float beatPhase = 0.f;

    /** Variance of spectral flux over ~1 s — a "restlessness" measure (paper's top music/speech discriminator).
     *
     * Low = static texture, high = busy, changing sound.
     **/
    float fluxVariance = 0.f;

    // ---- Stereo & melodic motion ----

    /** Side/mid energy ratio.
     *
     * 0 = mono / dead-centre, 1 = very wide stereo image. Drives left/right
     * asymmetry & spatial spread in visuals.
     **/
    float stereoWidth = 0.f;

    /** Stereo-separated spectrum: per-channel low/mid/high band energies (AGC-normalised 0..1).
     *
     * Lets a shader draw the left channel's spectrum on one side and the
     * right on the other, so the stereo image becomes visible. (Mono audio
     * mirrors L=R.)
     **/
    float stereoLowL = 0.f, stereoMidL = 0.f, stereoHighL = 0.f; ///< Left-channel  low/mid/high band energies.
    /** Right-channel low band energy (AGC-normalised 0..1); the counterpart of stereoLowL. */
    float stereoLowR = 0.f, stereoMidR = 0.f, stereoHighR = 0.f; ///< Right-channel low/mid/high band energies.
    /** @var AudioFeatures::stereoMidL
     *  @brief Left-channel mid band energy (AGC-normalised 0..1); the counterpart of stereoMidR. */
    /** @var AudioFeatures::stereoMidR
     *  @brief Right-channel mid band energy (AGC-normalised 0..1); the counterpart of stereoMidL. */
    /** Where the weight of the sound sits: -1 all left .. 0 centre (and mono) .. +1 all right (uniform
     * audioStereoBal).  The channels' energy difference over their sum, both averaged over about a second, the
     * ratio smoothed once more over ~0.6 s, so it leans slowly; the band levels above follow every hit.
     **/
    float stereoBalance = 0.f;

    /** Rate of change of the dominant pitch (melodic activity).
     *
     * ~0 for a held note / drone, higher for fast melodic movement.
     **/
    float deltaPitch = 0.f;

    // ---- Music vs. speech / silence ----

    /** 1 = clearly music, 0 = speech / video dialogue / silence.
     *
     * Smoothed with hysteresis. Used as a MASTER GATE on audio reactivity:
     * when it falls (e.g. a talking video in the background) the visuals fade
     * back to their calm, timer-driven non-reactive behaviour; when music
     * returns they smoothly become reactive again.
     **/
    float musicPresence = 1.f;

    /** Thayer's model arousal proxy (derived, 0..1).
     *
     * arousal ≈ energy × rhythm × brightness/sharpness (fast/bright = high).
     **/
    float arousal = 0.5f;
    /** Thayer's model valence proxy (derived, 0..1).
     *
     * valence ≈ mode × key clarity × tonality × brightness (pleasant = high).
     **/
    float valence = 0.5f;

    // ---- FFT-derived features ----

    /** Frequency (normalised 0..Nyquist → 0..1) below which 85% of the spectral energy lies.
     *
     * Low  → energy concentrated in bass (dark drone, sub-bass).
     * High → energy extends into highs (cymbals, bright pads, harsh noise).
     **/
    float spectralRolloff = 0.5f;

    /** Standard deviation of the spectrum around the centroid, normalised by a reference value (~5 kHz).
     *
     * Low  → narrow spectrum (single sine wave, pure drone tone).
     * High → wide spectrum (rich harmonics, full-band noise).
     **/
    float spectralSpread = 0.f;

    /** Krumhansl-Kessler key-profile correlation.
     *
     * 0 = most minor-like (ominous, dark, tense — perfect for dark ambient).
     * 1 = most major-like (bright, resolved, joyful).
     * Transitions slowly (~3 s) so it reflects musical atmosphere, not noise.
     **/
    float musicalMode = 0.5f;

    /** Harmonic "colour" of the music — the circular mean of the 12-bin chroma vector mapped onto the colour wheel
     * (0..1).
     *
     * A song's key/harmony therefore drives a consistent global hue shift →
     * "see the harmony as colour".  The analyzer's raw value is 0..1; the
     * conditioned value the shaders get (uniform audioChromaHue) is slewed
     * and UNWRAPPED -- continuous, not bounded to 0..1 -- so consumers must
     * treat it as periodic (angle, fract(), sin/cos), never as a 0..1 level.
     **/
    float chromaHue = 0.f;

    /** Full 12-bin chroma vector (pitch-class energies C..B, smoothed and L1-normalised).
     *
     * Uploaded as `audioChroma[12]` so a scene can show the harmony
     * STRUCTURALLY (which notes sound), not only as one mean hue.
     **/
    float chroma[12] = {};

    /** #chroma slowed to ~1.2 s by the conditioner (a one-pole); uploaded as `audioChromaSlow[12]` to Scene3D
     * generators.
     *
     * For shapes that take their FORM from the harmony: #chroma follows a chord change within a few frames, and a
     * shape weighing its forms by it changes as fast (Harmonograph's figure did, in one frame).
     **/
    float chromaSlow[12] = {};

    /** Fundamental frequency estimated via Harmonic Product Spectrum, log-normalised over 60..1200 Hz → 0..1.
     *
     * 0 = low bass drone (~60 Hz), 1 = high treble tone (~1200 Hz).
     * Where no clear pitch sounds (drums, noise, silence) it holds its last value -- it is a uniform that moves
     * pictures and must not jump (until 16.10.2026 it sank toward 0 instead, and drums gave it a pitch).
     **/
    float dominantPitch = 0.f;
    /** MELODY pitch: the HPS search restricted to 150..1200 Hz, same 0..1 scale as #dominantPitch.
     *
     * On a full mix the strongest harmonic series is usually the bass line, and
     * #dominantPitch follows it (measured on a synthetic track with bass + lead:
     * 34 % of frames under 0.15, 1 % in the lead's range). The melody ring and
     * every scene that wants the TUNE rather than the root read this one.  Held while no melody sounds
     * (#melodyConf), like #dominantPitch.
     **/
    float melodyPitch = 0.f;
    /** How sure the analysis is that a melody sounds, 0..1 (uniform audioMelodyConf): the harmonic product
     * spectrum's peak against its median, smoothed over ~0.2 s.  0 for drums, noise and silence, 1 for a clear
     * tone; measured on synthetic tracks: drums alone 0 %, tonal passages 100 %, a dense mix (bass, chords,
     * lead, drums) 71 % of the time.
     **/
    float melodyConf = 0.f;
    /** The melody's note for the melody ring: the median of the last five raw pitches while a melody sounds (a
     * note is a step, not a glissando), 0 while none does (a pen-up for the trace).  Not a uniform: it jumps.
     **/
    float melodyNote = 0.f;

    /** Scalar passed to RenderPipeline for adaptive shader-switch / cross-fade timing.
     *
     * < 1.0 → longer times (ambient: e.g. 0.15 = 6.7× slower than default).
     * > 1.0 → shorter times (energetic beat music: e.g. 1.4 = 30% faster).
     * Derived from arousal and ambientFactor (MoodModel).
     **/
    float timingScale = 1.f;

    /** Section-change counter (Strophe -> Refrain -> Bridge).
     *
     * Increments once whenever the music moves into a new SECTION: the
     * short-term (~2.5 s) 32-band spectral SHAPE + band energy drift far
     * enough from the long-term (~18 s) average (a real-time simplification
     * of Foote-style self-similarity novelty — a chorus brings new
     * instrumentation/energy, so the fast average pulls away from the slow
     * one). A COUNTER (not a one-frame flag) so the 60 Hz host can never miss
     * a 100 Hz event: it compares against its last-seen value and forces an
     * early, SHORT cross-fade to the next shader. Rate-limited in the
     * analyzer (at least ~12 s between triggers).
     **/
    int   sectionCount = 0;
    float sectionNovelty = 0.f;    ///< The novelty behind #sectionCount, over its own median of the last minute (~1
                                   ///< ordinary, a section change needs #sectionThreshold).
    float sectionThreshold = 2.5f; ///< The relative novelty a section change must exceed.
    // The tempo's two sources before they are combined, for Tools/tempo_vs_cues.py (not sent to any shader).
    float tempoAc = 0.f;            ///< The autocorrelation's tempo in BPM (0 = none).
    float tempoAcConf = 0.f;        ///< Its confidence, 0..1.
    float tempoKick = 0.f;          ///< The tempo the kick intervals give in BPM (0 = none).
    float tempoKickExplained = 0.f; ///< The share of the kick intervals that tempo explains, 0..1.
    /** Song-structure memory: id of the CURRENT section.
     *
     * Index into the analyzer's fingerprint store, assigned at each section
     * trigger. A RETURNING section (chorus #2) gets the SAME id as its first
     * occurrence, so the host can replay the exact same shader + parameters.
     * -1 until the first section trigger.
     *
     * IMPORTANT for consumers: the id is a SLOT INDEX into a small (8-entry)
     * LRU fingerprint store, so a brand-new section of a later song is
     * handed a RECYCLED id that an earlier, unrelated section once carried.
     * The id alone therefore cannot tell "returning" from "new" -- use
     * #sectionKnown for that.
     **/
    int sectionId = -1;
    /** True if the current section was RECOGNISED (fingerprint matched a stored print), false if it was stored as a
     * new section -- including the case where it landed in a recycled #sectionId slot.
     *
     * Valid from the same trigger that bumps #sectionCount.
     **/
    bool sectionKnown = false;

    /** What a piece heard before will do (SongMemory.h): 0 an unknown piece, 0.5 a known one whose place is not sure
     * (it repeats itself), 1 known, and where we are in it. */
    float pieceKnown = 0.f;
    float turnIn = -1.f;  ///< Seconds to its next turning point (a part, a drop); -1: nothing known.
    float turnRise = 0.f; ///< How much louder it goes on from there, dB.
    float dropIn = -1.f;  ///< Seconds to its next drop; -1: none known.

    /** Instrument-separated onsets: full-spectrum onset split into three band groups of the 32-band flux.
     *
     * LOW = kick/bass drum (~40..180 Hz), MID = snare/claps/vocal hits,
     * HIGH = hi-hats/cymbals. Each has its own spike test against its own
     * running average + peak-hold reference. Decaying envelopes; the host
     * peak-holds + slew-limits them before upload (audioKick/Snare/Hat), so
     * shaders can pulse per INSTRUMENT: kick -> zoom, snare -> flash, hats ->
     * shimmer (crossmodal-correspondence mapping).
     **/
    float onsetKick = 0.f;  ///< Kick/bass-drum onset envelope (~40..180 Hz group).
    float onsetSnare = 0.f; ///< Snare/claps/vocal-hit onset envelope (mid group).
    float onsetHat = 0.f;   ///< Hi-hat/cymbal onset envelope (high group).

    /** The drum envelopes as the shaders get them (audioKick, audioSnare, audioHat, audioBeat, audioOnset,
     * audioDownbeat): onsetKick, onsetSnare, onsetHat, beatDecay, onsetStrength and downbeat through one more
     * smoothing stage of 50 ms (AudioConditioner::update(), 03.12.2026).
     *
     * The envelopes rise and fall at 6 to 8 a second, a short hit is a triangle two to four frames wide, and its tip
     * -- or the dip where a new hit catches a falling one -- stood out against both neighbouring frames: the review
     * bench counted such frames as flicker wherever a scene hangs a large area's light on a drum.  Through the stage
     * the tip is round (a single frame's excess over its neighbours a quarter of what it was at 120 BPM, a fortieth
     * for a lone hit), two frames later and a fifth lower.  The simulations' continuous inputs (GpuSims' smoke,
     * reaction-diffusion, fluid and Physarum, ComputeFX's kick and drop uniforms) take these too since 03.12.2026 --
     * the smoke's turbulence on the raw kick churned a whole fire for four frames a hit; their triggers (a bolt, a
     * burst, a re-seed past a threshold) and the scheduler keep the envelopes as they were.
     **/
    float kickVis = 0.f;     ///< onsetKick through the stage (audioKick).
    float snareVis = 0.f;    ///< onsetSnare through the stage (audioSnare).
    float hatVis = 0.f;      ///< onsetHat through the stage (audioHat).
    float beatVis = 0.f;     ///< beatDecay through the stage (audioBeat).
    float onsetVis = 0.f;    ///< onsetStrength through the stage (audioOnset).
    float downbeatVis = 0.f; ///< downbeat through the stage (audioDownbeat).
    float dropVis = 0.f;     ///< dropPulse through the same stage (audioDrop).
    /** #dropVis through two more stages of 0.15 s each: it rises over half a second in an S and falls with the
     * pulse -- what a shape may follow where a scene stages the drop (an orbit that closes, a swarm that scatters,
     * a photo that shatters).  On #dropVis, which stands at full within five frames, those shapes jumped.  Uploaded
     * as `audioDropSlow` (03.12.2026).
     **/
    float dropSlow = 0.f;
    /** The twelve pitch classes as the shaders get them (audioChroma[12]): chroma through a stage of 0.2 s
     * (AudioConditioner::update(), 03.12.2026).  The analyser's chroma follows in about 0.12 s, and scenes that light
     * a segment per class by its share of the strongest ( chroma[k] / max ) flickered as the shares changed places
     * (ChromaKaleidoscope: 20 frames in 21 s on the catalogue bench). */
    float chromaVis[12] = {};

    /** Build-up tension, 0..1 (EDM dramaturgy).
     *
     * Rises when the music is BUILDING toward a climax — climbing onset
     * density, rising spectral centroid (filter sweeps), swelling level and
     * snare rolls all add evidence. Smoothed (~0.5 s rise, ~1.5 s fall).
     * Visuals use it as TENSION: shorter trails, slow camera punch-in,
     * tightening geometry. Uploaded as `audioBuildUp`.
     **/
    float buildUp = 0.f;
    /** 1.0 at the moment of a detected DROP, then decays over ~1.5 s.
     *
     * Fires when the bass comes back to its groove level after a breakdown or
     * after the vacuum at a build-up's end — the RELEASE that follows the
     * tension. Uploaded as `audioDrop`.
     **/
    float dropPulse = 0.f;
    /** Increments once per detected drop.
     *
     * A counter (not a one-frame flag) so the host can never miss one
     * between polls — same pattern as #sectionCount. The host reacts with an
     * immediate quantised scene cut + camera hit.
     **/
    int dropCount = 0;

    /** 1 while the music "holds its breath" (DJ-STOP dramaturgy).
     *
     * A sudden FULL-spectrum collapse in running beat music (the classic DJ
     * stop, 0.1..3 s). The host freezes the motion and dims slightly. (The
     * drop detector watches only the BASS during a build-up; this one wants
     * total silence without any build-up requirement.)
     **/
    float breakHold = 0.f;
    /** 1.0 the moment the music slams back after a stop, then decays over ~1 s.
     *
     * The host releases the freeze with a camera hit (folded into the
     * audioDrop uniform for the shaders).
     **/
    float breakSlam = 0.f;

    /** Slow loudness-swell envelope (host-filled).
     *
     * The difference between a fast (~1.5 s) and a slow (~8 s) loudness
     * average: rises when the music builds/swells, falls in fade-outs. The
     * one signal that captures AMBIENT dynamics — level is too fast, arousal
     * too slow. Drives bloom breathing / gentle brightness; uploaded as
     * `audioSwell`.
     **/
    float swell = 0.f;

    /** The low, the middle and the high band over about a second (`audioBassSlow`, `audioMidSlow`, `audioHighSlow`;
     * the formulas' bassSlow, midSlow, highSlow): what a scene's geometry may follow beside the swell (rule V7d).
     * As slow as the swell -- they rise and fall at most 0.6 a second -- but three signals that do not move together:
     * with the swell alone every scene breathed the same way (03.12.2026).  Each is the mean of its two band levels
     * (sub-bass and bass, low-mid and mid, upper-mid and high).
     **/
    float bassSlow = 0.f; ///< The low band over about a second (audioBassSlow).
    float midSlow = 0.f;  ///< The middle band over about a second (audioMidSlow).
    float highSlow = 0.f; ///< The high band over about a second (audioHighSlow).

    /** Continuous 0..1 position within the BAR (4 beats), from the host's beat-phase PLL + downbeat sync
     * (host-filled).
     *
     * For slow, in-tempo movement (per-bar sweeps) between the fast beat
     * pulse and minute-scale drift. Uploaded as `audioBarPhase`.
     **/
    float barPhase = 0.f;

    /** Position inside the current 8-bar PHRASE, 0..1 (host-filled).
     *
     * Bars are counted from the last section change or drop, both of which
     * sit on phrase boundaries in practice. Drops in dance music land on the
     * next 8-bar boundary, so a build-up that starts inside a phrase has a
     * predictable end: #phraseSecsLeft. That is what lets a staged scene time
     * its climax to the drop instead of to its own clock.
     **/
    float phrasePos = 0.f;
    /** Seconds until the next 8-bar boundary at the current tempo (host-filled); 0 when the tempo is unknown. */
    float phraseSecsLeft = 0.f;
    /** Which of the phrase's 32 beats the music is at, 0..32 with its fraction, as PhraseFinder hears it from what
     * changes in the music.  Jumps where another count becomes the likelier one; the conditioner leads #phrasePos
     * there without a jump once #phraseConf says that it is sure.
     **/
    float phraseBeat = 0.f;
    float phraseConf = 0.f; ///< How likely #phraseBeat is, 0..1; 0.03 by chance.
    float barConf = 0.f;    ///< How likely #groove's place 0 is the bar's first beat, 0..1; 0.25 by chance.

    // ---- The groove: the pattern of the bar, and what is due next (GrooveTracker) ----
    static const int       GroovePlaces = 16; ///< Places of the bar in #groove: sixteenths.
    static const int       GrooveValues = 48; ///< Numbers in #groove: three registers for each place.
    static constexpr float GrooveNever = 9.f; ///< #grooveNext and #grooveSince where no hit is due or was.
    /** The pattern learnt from the last bars: how strong a hit is at each sixteenth of the bar, for the low, the middle
     * and the high register (kick, snare, hats).
     *
     * 1: in every bar, as loud as the register's loud hits; 0: never.  Place 0 is on a beat.  The conditioner eases it
     * over a quarter of a second and takes it down to 0 where no pattern is recognised (#grooveConf), so that a shape
     * may be built from it.
     **/
    float groove[GroovePlaces][3] = {};
    /** Where the music is in #groove: 0..1 over the bar, place = 16 times this.  The conditioner's is a clock of its
     * own (AudioConditioner::glideClock(): never a jump, never backwards) with the latency lead; it stands where no
     * pattern is recognised.
     **/
    float grooveBar = 0.f;
    float grooveBpm = 0.f; ///< Beats a minute of the pattern's grid (not #estimatedBPM, which is found otherwise); 0:
                           ///< there is no grid.
    float grooveNext[3] = { GrooveNever, GrooveNever, GrooveNever };  ///< Seconds until the next hit that is due in the
                                                                      ///< low, middle and high register.
    float grooveSince[3] = { GrooveNever, GrooveNever, GrooveNever }; ///< Seconds since the last one that was due.
    float grooveSure[3] = {}; ///< How often there has been a hit at the place of the next one: its probability.
    /** The way to the next hit of the low, the middle and the high register (host-filled from #grooveNext).
     *
     * Rises softly over up to three quarters of a second, stands at its highest exactly when the hit comes and falls
     * within 0.14 s: for what is to ARRIVE with the beat.  The height is how sure the hit is, 0 without a pattern.
     **/
    float grooveRamp[3] = {};
    float grooveConf = 0.f; ///< How well the pattern foretells what comes: 0 there is none .. 1 every bar the same.
                            ///< Falls within 2.5 s when the rhythm changes, and comes back when the new one is learnt.
    float grooveDepart = 0.f;      ///< How far the last beat was from the pattern, against the piece's own habit: 0 as
                                   ///< always, 1 a fill, a break.
    float grooveDensity = 0.f;     ///< How many of the bar's sixteen places have a hit, 0..1.
    float grooveSyncopation = 0.f; ///< Which share of the kicks and snares lies off the beat with the next beat left
                                   ///< empty, 0..1.
    float grooveSwing = 0.f;       ///< How far the hits between the beats come late: 0 straight, 1 triplets.

    // ---- The layers of the sound, learnt from its last forty seconds (SoundLayers) ----
    static const int SoundLayerPlaces = 8; ///< Places for layers.  SoundLayers fills the first five; the others are for
                                           ///< a sender that names its own.
    /** How loud each layer is: 0 as quiet as it gets, or there is none at this place, 1 as loud as it gets.
     *
     * A layer keeps its place as long as it lives; one that ends fades out before another begins there.
     **/
    float soundLayerLevel[SoundLayerPlaces] = {};
    float soundLayerBright[SoundLayerPlaces] = {}; ///< Where it lies: 0 at 55 Hz .. 1 seven octaves above (7 kHz).
    float soundLayerTonal[SoundLayerPlaces] = {};  ///< What it is made of: 0 noise, breath, cymbals .. 1 held tones.

    // ---- The bass (BassLine) ----
    float bassPitch = 0.f; ///< The bass's note, gliding: 0 at 31 Hz .. 1 three octaves above; held while none sounds.
    float bassConf = 0.f;  ///< How much of the last second and a half had a clear bass note, 0..1.
    float bassLean = 0.f;  ///< Where the bass stands in its own range: -1 low .. +1 high, 0 while none sounds
                           ///< (host-filled).

    /** 0..1 envelope that rises while the track is FADING OUT (host-filled, song-end dramaturgy).
     *
     * The 6 s loudness average sinking well below the 20 s one while music is
     * still present. The host answers with a cinematic outro: trails bloom
     * long, the picture dims gently — then the track-change detector starts
     * the next song on a fresh scene.
     **/
    float fadeOut = 0.f;

    // ---- Melody history (host-filled ring) ----
    /** Number of entries in #melody. */
    static const int MelodyLen = 96;
    /** dominantPitch sampled every ~80 ms; 96 entries ≈ 7.7 s of melody (host-filled ring).
     *
     * 0 = no clear pitch. Uploaded as audioMelody[96].
     **/
    float melody[MelodyLen] = {};
    float melodyHead = 0.f;  ///< #melody ring head as a 0..1 position (newest just behind it); uploaded as
                             ///< audioMelodyHead.
    float melodyPhase = 0.f; ///< 0..1 progress toward the next #melody sample (80 ms), so a scrolling trace can move
                             ///< smoothly between samples; uploaded as audioMelodyPhase.

    // ---- The notes that sound (as an instrument says them, ScoreNotes.h, or as the analysis guesses them) ----
    /** Number of places for notes (ScoreNotes::MaxNotes). */
    static const int Notes = 24;
    /** Four numbers for each. */
    static const int NoteNumbers = 96;
    float            notes[NoteNumbers] = {}; ///< The notes as the shaders get them (ScoreNotes::shaderNotes()): the
                                              ///< pitch over seven octaves (0 C1 .. 1 C8), the level, the age in
                                              ///< seconds, the kind of voice plus how far it has faded since its end.
    int noteCount = 0;                        ///< So many places have to be looked at; the rest is dark.

    /** Self-similarity matrix bookkeeping (host-filled).
     *
     * The host keeps a ring of feature-vector history and a byte similarity
     * matrix ("texSSM", unit 10).
     **/
    float ssmHead = 0.f; ///< Ring head as a 0..1 texture coordinate (shaders unwrap the ring with it).
    float ssmFill = 0.f; ///< How much of the window is populated yet (0..1).

    /** Scrolling spectrogram history bookkeeping (host-filled).
     *
     * A scrolling spectrogram ("texSpectro", unit 28): 32 log-spaced bands
     * across, ~20 s of history down, written as a ring in the T axis.
     **/
    float spectroHead = 0.f; ///< Ring head as a 0..1 texture coordinate (the newest row sits just BELOW it).
    float spectroFill = 0.f; ///< How much of the window is populated.

    /** Host-integrated motion phases.
     *
     * NOT produced by AudioAnalyzer; filled in once per frame by
     * RenderPipeline::paint(). Audio-driven motion must never be expressed as a
     * factor multiplied by the absolute 'time' uniform: changing such a
     * factor (or flipping its sign) remaps the whole accumulated phase in a
     * single frame, which is exactly what caused the violent flicker. Instead
     * the host integrates the audio-driven *rate* over each frame's dt into
     * these continuous accumulators, which the shaders simply add to their
     * phase.
     **/
    float audioRotPhase = 0.f; ///< Accumulated rotation angle (radians).
    /** @name What calm music does (AudioConditioner::update(), 24.12.2026)
     *
     * A drone uses a tenth to a third of a feature's range and has no drums: its loudness, timbre and mood are shown
     * in the piece's OWN range (docs/engine-internals.md (114)), and three slow pulses -- each against its own peak of
     * the last minute -- take the place of the drums in the shaders' light.
     * @{ */
    float calm = 0.f; ///< How calm the piece is: 0 a beat, 1 a drone (#ambientFactor, eased over seconds).
    /** How fast the 2D scenes' clocks run (AudioConditioner::Drive): about 1 on average, a surge on every hit -- on a
     * chord or a note in calm music -- and slower between them; never below 0, so a motion only ever goes forward. */
    float drive = 1.f;
    float chordPulse = 0.f;   ///< A change of the harmony: rises over half a second, falls over two (0..1).
    float strikePulse = 0.f;  ///< A note that begins: the spectral flux against its own peak, falls over a second.
    float timbrePulse = 0.f;  ///< A change of the timbre: spread and centroid against their last seconds.
    float melodyLean = 0.f;   ///< Where the tune stands in its own range: -1 low .. +1 high, 0 while none sounds (also
                              ///< with a beat).
    float centroidLean = 0.f; ///< Where the timbre stands in the piece's own range: -1 its darkest .. +1 its brightest.
    /** @} */
    float audioAdvance = 0.f; ///< Accumulated tunnel forward offset (uv units).
    float harmAdvance = 0.f;  ///< The harmony's advance: the harmonic-change envelope integrated, ~1 per chord change
                              ///< (never jumps, never runs backwards) -- what a phase may add (audioHarmAdvance).
    /// The three accumulators above, exact.  As floats they grow coarse in a long show (audioAdvance at 16000 no
    /// longer moves in quiet music); every effect takes them relative to its own activation from these
    /// (EffectShader::applyAudioFeatures()), so what a shader sees stays small and exact however long the show runs.
    double audioRotPhaseD = 0.0;
    double audioAdvanceD = 0.0; ///< audioAdvance, exact (see audioRotPhaseD).
    double harmAdvanceD = 0.0;  ///< harmAdvance, exact (see audioRotPhaseD).
};

/** @class AudioEventLatch
 *
 * Turns the analyzer's event counters into one-frame events for a reader that looks less often than the analyzer
 * publishes (the render thread, the video export).
 *
 * apply() sets #AudioFeatures::isBeat, #AudioFeatures::onsetStrength and #AudioFeatures::trackChange to what
 * happened since the previous call: true (or the latest onset's strength) if the counter moved, false otherwise.
 * The first call only takes the counters over -- whatever happened before nobody was looking is not an event now.
 **/
class AudioEventLatch
{
public:
    AudioEventLatch() = default;
    /**  Replaces the one-block flags of @p f by the events since the previous call.
     *
     * @param f  A snapshot just read from the analyzer. (in,out)
     **/
    void apply( AudioFeatures &f )
    {
        const bool primed = m_primed;
        f.isBeat = primed && f.beatCount != m_beats;
        f.onsetStrength = ( primed && f.onsetCount != m_onsets ) ? f.onsetPeak : 0.f;
        f.trackChange = primed && f.trackChangeCount != m_tracks;
        m_beats = f.beatCount;
        m_onsets = f.onsetCount;
        m_tracks = f.trackChangeCount;
        m_primed = true;
    }
    /** Copyable: a latch is three counters. */
    AudioEventLatch( const AudioEventLatch & ) = default;
    /**  Copyable: a latch is three counters.
     *
     * @return
     *   This latch.
     **/
    AudioEventLatch &operator=( const AudioEventLatch & ) = default;

private:
    int  m_beats = 0;      ///< #AudioFeatures::beatCount at the previous call.
    int  m_onsets = 0;     ///< #AudioFeatures::onsetCount at the previous call.
    int  m_tracks = 0;     ///< #AudioFeatures::trackChangeCount at the previous call.
    bool m_primed = false; ///< A previous call happened.
};
