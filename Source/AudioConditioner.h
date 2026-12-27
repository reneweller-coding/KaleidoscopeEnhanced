//---------------------------------------------------------------------------
//                              AudioConditioner
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  Turns one frame's raw AudioFeatures into the anti-flicker, slew-limited copy every shader/uniform/camera term
 *  downstream actually reads, plus the handful of "virtual director" signals (camera drift, rewind, letterbox,
 *  shockwave) that aren't part of AudioFeatures itself.
 *
 *  @author René Weller
 */

#ifndef AUDIOCONDITIONER_H
#define AUDIOCONDITIONER_H

// Audio conditioning, split out of RenderPipeline::paint() (refactor,
// 2026-08-19).  A pure state machine: reads raw AudioFeatures + a time delta,
// writes an integrated/slewed copy plus a few direction signals that have no
// place in AudioFeatures (camera drift, rewind, letterbox, shockwave).  It
// touches no GL state itself -- the only GL touch nearby (the title-reveal
// upload) deliberately stayed in RenderPipeline::paint(), because it is
// really interlocked with the wall-time part there.
//
// Deliberately Qt-free (a RendererCore building block, like GpuSims/
// PresentPass/SceneScheduler).

#include "AudioFeatures.h"
#include "ScoreHarmony.h"

#include <cmath>

/** @class AudioConditioner
 *
 * Owns every per-frame audio-conditioning state variable (envelopes, slews, integrated phases, the beat PLL, the
 * virtual camera, and the "Zeit-Regie" dramaturgy signals) and produces the anti-flicker AudioFeatures copy the
 * rest of the pipeline consumes.
 *
 * update() must be called exactly once per rendered frame, in frame order --
 * every signal here is an integrator or a slew limiter, so skipping or
 * reordering calls changes the accumulated state, not just this frame's
 * output. dt should already reflect freeze/pin/break-hold time scaling (the
 * caller's job); this class only ever integrates the dt it's given.
 *
 * update() hands the frame from stage to stage (the private structs Bands .. Direction, each with its own state and one
 * step()); what a stage leaves for a later one is in Step.  A value the analyser newly publishes gets its slew in the
 * stage it belongs to, or a stage of its own: a struct, a member, a line in update().
 *
 * While an instrument says its notes (Context::notes), the harmony and the tune are its word and not the analyser's
 * guess: ScoreHarmony lays them over the snapshot before the stages read it, and the stages treat them alike.
 **/
class AudioConditioner
{
public:
    /** One slow feature's own range in the playing piece.
     *
     * A drone moves its loudness, its timbre and its mood through a tenth to a third of what a dance track does, and a
     * scene built for the full range hardly shows it.  The range is the mean and the spread of about the last
     * forty seconds: smooth by itself, and a single loud moment does not flatten the minute after it, as the largest
     * and the smallest value would.
     **/
    struct OwnRange
    {
        float mean = 0.f;     ///< The average.
        float variance = 0.f; ///< The mean square of the distance from it.
        float secs = 0.f;     ///< Seconds heard, 0 before the first value.
        /**  How far the range reaches to either side of the mean.
         *
         * @return
         *   1.7 standard deviations: a sine stays within it, music leaves it a few per cent of the time.
         **/
        float half() const { return 1.7f * std::sqrt( variance ); }
        /**  One step.
         *
         * @param x   The feature now. (in)
         * @param dt  Seconds since the last step. (in)
         **/
        void follow( float x, float dt );
        /**  The feature with its deviation from the piece's own mean widened.
         *
         * @param x     The feature now. (in)
         * @param span  The range it should use. (in)
         * @param most  The largest widening. (in)
         *
         * @return
         *   The widened value, within 0..1; a side with no room left is widened as far as it goes, never clipped.
         **/
        float widened( float x, float span, float most ) const;
        /**  Where the feature stands between the bounds.
         *
         * @param x      The feature now. (in)
         * @param least  The narrowest range taken for one: a feature that hardly moves stays near the middle. (in)
         *
         * @return
         *   0 at the lower bound, 1 at the upper one.
         **/
        float place( float x, float least ) const;
    };

    /** Per-frame inputs this class needs but does not own the source of.
     *
     * Everything here is read-only from AudioConditioner's point of view --
     * globalTime and trailDepth3D are RenderPipeline members, reactivity/
     * latencyLead are its live-tunable hotkey statics, and the four sim-head
     * values come from GpuSims's ring-buffer accessors. Passed as plain
     * values (not references to those owning classes) to keep this class
     * decoupled from them.
     **/
    struct Context
    {
        double globalTime = 0.0; ///< Wall-clock seconds since start (day/night cycle, camera drift/gate-weave,
                                 ///< KALEIDO_REGIE_TEST timing); a double: a show runs for days.
        float meshUp = 0.f;      ///< Slewed "a loaded-model scene is up" (see RenderPipeline::m_meshUp): damps the
                                 ///< beat-driven camera punch/shake/sway, whose full-frame pump reads as the MODEL
                                 ///< twitching.
        bool calm = true; ///< Settings key calmMotion (default on): NO beat-driven motion of the whole frame -- virtual
                          ///< camera still, no drop rewind / break scrub, no bass shockwave (gaming sickness;
                          ///< see rule V7d).
        bool calmPreset = false; ///< The drawing preset is a calm one (its scenes fade at least timeSceneFadeMin:
                                 ///< Ambient, SpaceAmbient, Downtempo, Cinematic): the spectrum rises like the drum
                                 ///< envelopes, over ~0.14 s instead of ~0.045 s.
        float drumLight = 1.f;   ///< The drums' light as the shaders get it: the preset's attribute drumLight times
                                 ///< the user's ini key of the same name.  Scales kickVis .. downbeatVis (the result
                               ///< stays within 0..1); the raw envelopes -- triggers, the scheduler -- are not touched.
        float dropFlash = 1.f;             ///< The same for the drop (dropVis; preset attribute dropFlash).
        float trailDepth3D = 0.f; ///< Previous frame's "a 3D scene is up" blend (RenderPipeline::m_trailDepth3D) --
                                  ///< widens the virtual camera's safety zoom.
        float reactivity = 1.f;            ///< Global audio-motion master gain (RenderPipeline::M_Reactivity).
        float latencyLead = 0.f; ///< Display-phase lead in seconds, for loopback/analysis/render latency compensation
                                 ///< (RenderPipeline::M_LatencyLead).
        float ssmHead = 0.f;               ///< GpuSims::ssmHeadNorm() -- self-similarity-matrix ring write head.
        float ssmFill = 0.f;               ///< GpuSims::ssmFillNorm() -- self-similarity-matrix ring fill.
        float spectroHead = 0.f;           ///< GpuSims::spectroHeadNorm() -- spectrogram ring write head.
        float spectroFill = 0.f;           ///< GpuSims::spectroFillNorm() -- spectrogram ring fill.
        bool  cueBar = false; ///< A score cue's bar line landed this frame (CueReceiver.h): the bar position and
                              ///< the phrase grid snap to it.
        const ScoreNotes *notes = nullptr; ///< The notes and layers the instruments say, moved on already, or none.
    };

    /**  Advances every envelope/slew/integrator by @p rawDt and returns the processed AudioFeatures copy.
     *
     * @param audio  Raw per-frame audio-analysis snapshot (unmodified; a working copy is returned). (in)
     * @param rawDt  Frame time in seconds, already scaled by the caller for freeze/pin/break-hold; internally
     *               clamped to [0, 0.1] to ignore stalls. (in)
     * @param ctx    The frame's non-audio inputs (see Context). (in)
     *
     * @return
     *   A copy of @p audio with motion integrated into continuous phases, brightness/onset signals slew-limited,
     *   and every field the master music gate should mute already gated.
     **/
    AudioFeatures update( const AudioFeatures &audio, float rawDt, const Context &ctx );
    /**  The first of the conditioned values a shader or the host integrates that is not finite.
     *
     * @param f  A result of update(). (in)
     *
     * @return
     *   Its name, or null if all are finite.
     *
     * Every value here is an integrator or a slew: one NaN stays in it for good, and the picture with it.
     **/
    static const char *firstNonFinite( const AudioFeatures &f );
    /**  One step of a musical clock the shaders see: it runs at its rate and steers toward a target by its pace alone.
     *
     * @param show        The clock's phase, 0..1. (in)
     * @param target      Where it should be, 0..1 (read only if hasTarget). (in)
     * @param hasTarget   False: the clock runs at its rate and steers nowhere. (in)
     * @param rate        Phases per second at the target's own pace (0: the clock stands). (in)
     * @param gain        How hard it steers: the wanted pace is 1 + gain x the phase error, clamped to 0.5 .. 2. (in)
     * @param dt          Seconds since the last step. (in)
     * @param pace        The clock's pace against its rate: eases to the wanted one over GlidePaceSecs. (in/out)
     *
     * @return
     *   The new phase, 0..1: continuous, never backwards, its pace continuous too; a wrap only after a whole turn.
     **/
    static float glideClock( float show, float target, bool hasTarget, float rate, float gain, float dt, float &pace );
    static constexpr float GlidePaceSecs = 0.25f; ///< Over this long a glided clock's pace follows the wanted one.
    /** Back to the state of a freshly made conditioner (after a non-finite result: better a reset than NaN forever). */
    void reset();

    /**  True for the one frame a downbeat just landed (beat-quantised scene/image cuts).
     *
     * @return
     *   True for the one frame a downbeat just landed (beat-quantised scene/image cuts).
     **/
    bool downbeatTick() const
    {
        return m_clock.m_downbeatTick;
    }
    /**  The slewed music-presence gate (0 = speech/silence, 1 = full music) that scales every audio-reactive signal.
     *
     * @return
     *   The slewed music-presence gate (0 = speech/silence, 1 = full music) that scales every audio-reactive
     *   signal.
     **/
    float gate() const
    {
        return m_musicGate.m_gateSmooth;
    }
    /**  The corner-cone colour-chase phase.
     *
     * @return
     *   0..1, gliding a quarter turn per onset (about 200 ms each); continuous across the wrap at 1.
     **/
    float chasePhase() const
    {
        return m_chase.m_chasePhase;
    }
    /**  Synthetic drops injected so far by the KALEIDO_FORCE_DROP dev hook; added to audio.dropCount by every
     * consumer so a forced drop feeds the same drop-count-rising-edge logic as a real one.
     *
     * @return
     *   Synthetic drops injected so far by the KALEIDO_FORCE_DROP dev hook; added to audio.dropCount by every
     *   consumer so a forced drop feeds the same drop-count-rising-edge logic as a real one.
     **/
    int fakeDropCount() const
    {
        return m_drop.m_fakeDrops;
    }
    /**  The slew-limited beat strength BEFORE the music gate (unlike AudioFeatures::beatDecay, which is `this *
     * gate`) -- the trail echo-warp reads this ungated value.
     *
     * @return
     *   The slew-limited beat strength BEFORE the music gate (unlike AudioFeatures::beatDecay, which is `this *
     *   gate`) -- the trail echo-warp reads this ungated value.
     **/
    float beatSmooth() const
    {
        return m_pulses.m_audioBeatSmooth;
    }

    /**  Current virtual-camera zoom factor, for PresentPass.
     *
     * @return
     *   Current virtual-camera zoom factor, for PresentPass.
     **/
    float camZoom() const { return m_camera.m_camZoom; }
    /**  Current virtual-camera roll (per-bar sway), for PresentPass.
     *
     * @return
     *   Current virtual-camera roll (per-bar sway), for PresentPass.
     **/
    float camRot() const { return m_camera.m_camRot; }
    /**  Current virtual-camera horizontal offset in UV units, i.e. a fraction of the frame (drift + shake +
     * gate-weave), for PresentPass's `camOff` uniform.
     *
     * @return
     *   Current virtual-camera horizontal offset in UV units, i.e. a fraction of the frame (drift + shake +
     *   gate-weave), for PresentPass's `camOff` uniform.
     **/
    float camOffX() const
    {
        return m_camera.m_camOffX;
    }
    /**  Current virtual-camera vertical offset in UV units, i.e. a fraction of the frame (drift + shake +
     * gate-weave), for PresentPass's `camOff` uniform.
     *
     * @return
     *   Current virtual-camera vertical offset in UV units, i.e. a fraction of the frame (drift + shake +
     *   gate-weave), for PresentPass's `camOff` uniform.
     **/
    float camOffY() const
    {
        return m_camera.m_camOffY;
    }

    /**  Seconds behind live the display should read from the PresentPass history ring (0 = live).
     *
     * @return
     *   Seconds behind live the display should read from the PresentPass history ring (0 = live).
     **/
    float rewindBack() const
    {
        return m_direction.m_rewindBack;
    }
    /**  Slewed visibility (0..1) of the rewind effect.
     *
     * @return
     *   Slewed visibility (0..1) of the rewind effect.
     **/
    float rewindMix() const { return m_direction.m_rewindMixSm; }
    /**  KALEIDO_REGIE_TEST forced time-echo amount, or -1 for "no override".
     *
     * @return
     *   KALEIDO_REGIE_TEST forced time-echo amount, or -1 for "no override".
     **/
    float echoOverride() const
    {
        return m_direction.m_echoOverride;
    }
    /**  Slewed "breath-hold" amount (0..1), driven by the upper half of build-up and let go at a drop.
     *
     * @return
     *   Slewed "breath-hold" amount (0..1), driven by the upper half of build-up; a drop releases it with the depth
     *   effects' tension-arc envelope (0.25-0.5 s after the hit).
     **/
    float breath() const
    {
        return m_direction.m_breathSm;
    }
    /**  Slewed letterbox-bar amount (0..1).
     *
     * @return
     *   Slewed letterbox-bar amount (0..1).
     **/
    float letterbox() const { return m_direction.m_letterSm; }
    /**  Current radius of the expanding bass-shockwave distortion ring.
     *
     * @return
     *   Current radius of the expanding bass-shockwave distortion ring.
     **/
    float shockR() const
    {
        return m_direction.m_shockR;
    }
    /**  Current amplitude of the bass-shockwave distortion ring.
     *
     * @return
     *   Current amplitude of the bass-shockwave distortion ring.
     **/
    float shockAmp() const { return m_direction.m_shockAmp; }
    /**  Seconds until the next 8-bar boundary; 0 when the tempo is unknown.
     *
     * @return
     *   Seconds until the next 8-bar boundary; 0 when the tempo is unknown.
     **/
    float phraseSecsLeft() const
    {
        return m_clock.m_phraseSecsLeft;
    }

private:
    /** One frame on its way through the stages of update(): what they read, and what each leaves for the later ones.
     *
     * A stage is a struct below with its own state and one step().  It reads the raw snapshot, writes its fields of the
     * working copy, and leaves here what a later stage needs and the copy does not carry.  The order in update() is
     * part of the result: camera and direction read the published drop, the light on calm music its slow pulses.
     **/
    struct Step
    {
        const AudioFeatures &audio;                ///< The raw snapshot, with what the notes say laid over it.
        const AudioFeatures &heard;                ///< The raw snapshot as the analyser made it.
        const ScoreHarmony  &score;                ///< What the notes say of the harmony and of the notes that begin.
        const Context       &ctx;                  ///< The frame's inputs that are not audio.
        AudioFeatures       &out;                  ///< The working copy: what update() returns.
        float                dt = 0.f;             ///< Seconds since the last frame, 0 .. 0.1.
        float                gate = 0.f;           ///< The music gate (MusicGate): 0 speech or silence .. 1 music.
        float                beatPhase = 0.f;      ///< The continuous beat phase, 0..1, no lead (Clock).
        float                phaseLead = 0.f;      ///< The same with the lead: beatPhase as published (Clock).
        bool                 downbeatTick = false; ///< A downbeat landed this frame (Clock).
        float                accent = 0.f;         ///< The bar's first beat, as a pulse (Clock).
        float                calm = 0.f;           ///< 0 a beat .. 1 a drone (CalmMusic).
        float                calmSwell = 0.f;      ///< The loudness in the piece's own range, 0..1 (CalmMusic).
        float                chordNow = 0.f;       ///< The harmonic change against its own peak (CalmMusic).
        float                levelWide = 0.f;      ///< The level widened to its own range (CalmMusic).
        float                centroidWide = 0.f;   ///< The spectrum's centre, likewise (CalmMusic).
        float                swell = 0.f;          ///< The plain swell: fast loudness minus slow, 0..1 (Swell).
        float                kick = 0.f;           ///< The kick's visible envelope before the gate (Pulses).
        float                downbeat = 0.f;       ///< The downbeat's visible envelope before the gate (Pulses).
        int                  drops = 0;            ///< Drops so far, the forced ones among them (Drop).
    };

    /** The spectrum and the band levels with a meter's ballistics, and the slow bands for shapes. */
    struct Bands
    {
        /**  One frame: spectrum, spectrumSlow, the nine band levels, bassSlow, midSlow, highSlow.
         *
         * @param s  The frame's step. (in/out)
         **/
        void step( Step &s );
        /**  The spectrum, fast (for light) and slow (for shapes).
         *
         * @param s       The frame's step. (in/out)
         * @param attack  How fast a band rises, 1/s. (in)
         **/
        void spectrum( Step &s, float attack );
        /**  The band levels, and the three slow bands made of them.
         *
         * @param s       The frame's step. (in/out)
         * @param attack  How fast a level rises, 1/s. (in)
         **/
        void levels( Step &s, float attack );

        float m_specVis[32] = {};  ///< Meter-ballistics-smoothed copy of the audio spectrum (fast attack, slow
                                   ///< release), used to drive geometry so towers/surfaces don't tremble on raw
                                   ///< detector jitter.
        float m_specSlow[32] = {}; ///< m_specVis over half a second (AudioFeatures::spectrumSlow before its slew).
        float m_specSlowShown[32] = {};                    ///< m_specSlow, at most 1.2 a second.
        float m_specSlowRound[32] = {};                    ///< m_specSlowShown with its corners rounded (CornerSecs):
                                                           ///< AudioFeatures::spectrumSlow.
        bool m_specSlowSet = false; ///< The three above hold values (the first update starts them at
                                    ///< the spectrum).
        static constexpr int BandVisCount = 9;             ///< The six band levels and the three relative ones.
        float m_bandVis[BandVisCount] = {};         ///< The band levels as the shaders get them: with the spectrum's
                                                    ///< ballistics (attack 7 or 12 a second, release 3.2).
        float m_bandSlow[3] = { -1.f, -1.f, -1.f }; ///< ~1 s averages of the low, middle and high band (-1: not yet
                                                    ///< seeded).
        float m_bandSlowShown[3] = {};                     ///< The same, rising and falling at most 0.6 a second.
        float m_bandSlowRound[3] = {}; ///< m_bandSlowShown with its corners rounded: bassSlow, midSlow, highSlow.
    };

    /** Is this music?  The gate every audio-driven signal is multiplied with. */
    struct MusicGate
    {
        /**  One frame: leaves the gate in the step.
         *
         * @param s  The frame's step. (in/out)
         **/
        void step( Step &s );

        float m_gateSmooth = 0.f; ///< Slewed music gate (no global reactivity pumping) -- multiplies every
                                  ///< audio-reactive signal so classifier wobble near its threshold doesn't pump the
                                  ///< show.
    };

    /** The musical clocks: the continuous beat phase (PLL), the bar, the 8-bar phrase, and what the shaders see. */
    struct Clock
    {
        /**  One frame: beatPhase, barPhase, phrasePos, phraseSecsLeft; leaves beat phase and downbeat in the step.
         *
         * @param s  The frame's step. (in/out)
         **/
        void step( Step &s );
        /**  The beat phase runs at the tempo and is pulled toward the analyser's.
         *
         * @param s  The frame's step. (in)
         **/
        void followBeat( const Step &s );
        /**  The bar and the phrase are counted: these positions may jump, the shown ones glide after them.
         *
         * @param s  The frame's step. (in)
         **/
        void count( const Step &s );

        float m_beatPhasePLL = 0.f;    ///< Continuous beat phase (no per-beat resync snap) -- pulled gently toward
                                       ///< audio.beatPhase instead of resyncing/snapping on every detection.
        float m_prevPllPhase = 0.f;    ///< Previous frame's m_beatPhasePLL, for wrap detection.
        int   m_barBeatHost = 0; ///< Current beat-within-bar count (0..3), advanced on each m_beatPhasePLL wrap and
                                 ///< re-synced on a downbeat tick.
        float m_prevRawDownbeat = 0.f; ///< Previous frame's raw audio.downbeat, for downbeat rising-edge detection.
        bool  m_downbeatTick = false;  ///< True for THIS frame when a downbeat lands.
        // ---- 8-bar phrase (where the next drop can land) ----
        double m_phraseBeats = 0.0; ///< Beats integrated from the tempo since the last drop (the phrase anchor).  A
                                    ///< double: a float ran 5 to 12 % wrong after 4.6 h without a drop.
        int   m_phraseDrop = 0;     ///< audio.dropCount at the last phrase reset.
        float m_barBeats = 0.f;     ///< Where the bar is, in beats: counted, or found.
        // ---- what the phrase finder has found ----
        bool  m_found = false;        ///< It is sure of the phrase's count.
        bool  m_barFound = false;     ///< It is sure of the bar's first beat.
        float m_foundBeats = 0.f;     ///< Where the bar is by it, 0..4 beats.
        float m_sinceOne = 1e3f;      ///< Seconds since that bar began: a bar begins once.
        float m_sinceCue = 1e3f;      ///< Seconds since a score named a bar line.
        float m_foundConf[2] = {};    ///< phraseConf and barConf as the shaders get them, over a second.
        float m_phrasePos = 0.f;      ///< 0..1 inside the current 8-bar phrase.
        float m_barShow = 0.f;        ///< The bar phase the shaders see: glides toward the counted bar (glideClock()).
        float m_barPace = 1.f;        ///< The shown bar's pace against the tempo's (glideClock()).
        float m_phrasePace = 1.f;     ///< The shown phrase's pace against the tempo's (glideClock()).
        float m_phraseShow = 0.f;     ///< The phrase phase the shaders see: glides toward m_phrasePos, runs on without
                                      ///< tempo.
        float m_phraseSecsLeft = 0.f; ///< Seconds to the next 8-bar boundary (0 = tempo unknown).
    };

    /** Calm music: the piece's own range and its slow pulses (24.12.2026). */
    struct CalmMusic
    {
        /**  One frame: calm, chordPulse, strikePulse, timbrePulse, melodyLean, centroidLean.
         *
         * @param s  The frame's step; the values in their own range are left in it. (in/out)
         **/
        void step( Step &s );

        float    m_calm = 0.f;                     ///< 0 a beat .. 1 a drone, at most 0.2 a second; published as calm.
        OwnRange m_rangeLevel;                     ///< The level's own range.
        OwnRange m_rangeCentroid;                  ///< The spectrum's centre.
        OwnRange m_rangeMelody;                    ///< The notes of the tune.
        float    m_melodyLean = 0.f;               ///< melodyLean before the gate, over 0.6 s.
        float    m_levelSlow = -1.f;               ///< ~1 s average of audio.overallLevel (-1: not yet seeded).
        float    m_centroidSlow = -1.f;            ///< ~1.8 s average of audio.spectralCentroid (-1: not yet seeded).
        float    m_timbreFast[2] = { -1.f, -1.f }; ///< Spread and centroid over 0.8 s ...
        float    m_timbreSlow[2] = { -1.f, -1.f }; ///< ... and over 6 s: their distance is the change of the timbre.
        float    m_pulsePeak[3] = {};              ///< The strongest harmonic change, note and change of timbre of
                                                   ///< late.
        float m_pulseEnv[3] = {};                  ///< Their peak-hold envelopes (release 2, 1 and 1.6 s).
        float m_pulseSlew[3] = {};                 ///< The envelopes, rising at most 2 a second.
        float m_pulseShown[3] = {}; ///< m_pulseSlew with its corners rounded: chordPulse, strikePulse, timbrePulse.
        float m_chordNow = 0.f;     ///< The harmonic change now against its own peak, before the envelope.
        float m_calmSwell = 0.f;    ///< The calm swell -- the loudness in its own range -- at most 0.35 a second.
    };

    /** The layers of the sound, smoothed for the picture. */
    struct Layers
    {
        /**  One frame: soundLayerLevel, soundLayerBright, soundLayerTonal.
         *
         * @param s  The frame's step. (in/out)
         **/
        void step( Step &s );

        float m_level[AudioFeatures::SoundLayerPlaces] = {};  ///< The levels: at most three a second, over 0.15 s.
        float m_bright[AudioFeatures::SoundLayerPlaces] = {}; ///< Where the layers lie, over a second.
        float m_tonal[AudioFeatures::SoundLayerPlaces] = {};  ///< What they are made of, over a second.
    };

    /** The bass's note, on the keyboard and in the piece's own range. */
    struct Bass
    {
        /**  One frame: bassPitch, bassConf, bassLean.
         *
         * @param s  The frame's step. (in/out)
         **/
        void step( Step &s );

        OwnRange m_range;       ///< Where the bass usually is.
        float    m_pitch = 0.f; ///< bassPitch over a quarter of a second.
        float    m_conf = 0.f;  ///< bassConf over half a second.
        float    m_lean = 0.f;  ///< bassLean over 0.6 s.
    };

    /** The groove: the ways to the hits that are due, the bar's clock, the pattern as a shape. */
    struct Groove
    {
        /**  One frame: groove, grooveBar, grooveNext, grooveSince, grooveRamp, grooveSure, grooveConf .. grooveSwing.
         *
         * @param s  The frame's step. (in/out)
         **/
        void step( Step &s );
        /**  The way to a register's next hit, and down again after it.
         *
         * @param d  The register. (in)
         *
         * @return
         *   0..1, 1 at the hit.
         **/
        float way( int d ) const;

        float m_shown = 0.f; ///< How much of it may show: the confidence and the gate, over 0.6 s.
        float m_next[3] = { AudioFeatures::GrooveNever, AudioFeatures::GrooveNever,
                            AudioFeatures::GrooveNever }; ///< Seconds until the next hits as the show sees them, i.e.
                                                          ///< with the lead: clocks of their own.
        float m_since[3] = { AudioFeatures::GrooveNever, AudioFeatures::GrooveNever,
                             AudioFeatures::GrooveNever };    ///< Seconds since the last ones, likewise.
        float m_sure[3] = {};                                 ///< How sure the hits are, over a tenth of a second.
        float m_ramp[3] = {};                                 ///< grooveRamp: way(), at most 11.5 a second.
        float m_bar = 0.f; ///< grooveBar: glides after the analyser's (glideClock()).
        float m_barPace = 1.f;                                ///< Its pace against the tempo's.
        float m_pattern[AudioFeatures::GroovePlaces][3] = {}; ///< groove over a quarter of a second.
        float m_kind[4] = {};                                 ///< Departure, density, syncopation, swing, smoothed.
    };

    /** The slow loudness: the swell the frame may follow, and the fade-out at a song's end. */
    struct Swell
    {
        /**  One frame: swell, fadeOut; leaves the plain swell in the step.
         *
         * @param s  The frame's step. (in/out)
         **/
        void step( Step &s );

        float m_swellFast = 0.f;  ///< Fast (~1.5 s) exponential average of overallLevel, for the swell envelope.
        float m_swellSlow = 0.f;  ///< Slow (~8 s) exponential average of overallLevel, for the swell envelope.
        float m_swellShown = 0.f; ///< The swell, rising and falling at most 0.6 a second.
        float m_swellRound = 0.f; ///< m_swellShown with its corners rounded (CornerSecs): the published swell.
        float m_fadeSlow6 = 0.f;  ///< 6 s loudness average, for song-end fade-out detection.
        float m_fadeSlow20 = 0.f; ///< 20 s loudness average, for song-end fade-out detection.
        float m_fadeOutEnv = 0.f; ///< Slewed fade-out envelope (0..1) -- derived from m_fadeSlow6 sinking below
                                  ///< m_fadeSlow20.
    };

    /** The melody ring: the tune of the last ~7.7 s, the harmony where there is none. */
    struct MelodyRing
    {
        /**  One frame: melody, melodyHead, melodyPhase.
         *
         * @param s  The frame's step. (in/out)
         **/
        void step( Step &s );

        float m_melody[96] = {};    ///< dominantPitch ring (~7.7 s), sampled every 80 ms.
        int   m_melodyHead = 0;     ///< Current write position in m_melody.
        float m_melodyAccum = 0.f;  ///< Seconds accumulated since the last m_melody sample.
        float m_noMelodySecs = 0.f; ///< Seconds since the analyzer last heard a melody (the harmony fills in after
                                    ///< 2 s).
        int m_harmClass = -1;       ///< The pitch class the harmony fallback holds (-1 = none yet).
    };

    /** The kaleidoscope symmetry the beat chose, cross-faded from one count to the next. */
    struct Symmetry
    {
        /**  One frame: sidesFrom, sidesTo, sidesMix.
         *
         * @param s  The frame's step. (in/out)
         **/
        void step( Step &s );

        int   m_sidesFrom = 6;   ///< The kaleidoscope symmetry shown (AudioFeatures::sidesFrom).
        int   m_sidesTo = 6;     ///< The symmetry fading in (AudioFeatures::sidesTo).
        float m_sidesFade = 0.f; ///< Progress of the fade from #m_sidesFrom to #m_sidesTo, 0 (none running) .. 1.
        /** Seconds a change of the kaleidoscope symmetry takes: the two counts' pictures cross-fade over it. */
        static constexpr float SidesFadeSecs = 2.5f;
    };

    /** The motion the scenes ride on: the rotation and the advance, each integrated from its speed. */
    struct Motion
    {
        /**  One frame: audioRotPhase, audioAdvance and their double-precision twins.
         *
         * @param s  The frame's step. (in/out)
         **/
        void step( Step &s );

        float m_audioDir = 1.f;  ///< Eased rotation direction (-1..+1), smoothly follows audio.audioFlip's sign.
        float m_motionS = 0.f;   ///< The motion term of the rotation's and the advance's speed, smoothed (0.35 s).
        float m_rotEnergy = 0.f; ///< Slowly-slewed rotation-speed envelope (no per-beat jerk).
        float m_rotRateR = 0.f;  ///< The rotation's speed with its corners rounded (CornerSecs): audioRotPhase's pace.
        float m_advRateS = 0.f;  ///< audioAdvance's speed, smoothed (0.35 s): a surge, not a jerk.
        float m_advRateR = 0.f;  ///< m_advRateS with its corners rounded (CornerSecs): the speed audioAdvance runs at.
        // double (17.10.2026): as floats they grew too coarse to take a frame's step in a long show -- the advance at
        // 16000 (some days) stood still in quiet music.
        double m_audioRotPhase = 0.0;    ///< Accumulated rotation phase (radians), integrated from a rate each frame.
        double m_audioAdvance = 0.0;     ///< Accumulated tunnel forward offset, integrated from a rate each frame.
        bool   m_advanceStarted = false; ///< KALEIDO_ADVANCE_START has been added to the two accumulators above.
    };

    /** The harmony: its changes held and integrated, the slow pitch classes, the key's colour. */
    struct Harmony
    {
        /**  One frame: harmonicChange, harmAdvance, chromaSlow, chromaVis, chromaHue.
         *
         * @param s  The frame's step. (in/out)
         **/
        void step( Step &s );

        /// Integral of the harmonic envelope over a typical chord change (the unit of harmAdvance): 0.83 for the old
        /// chroma, 1.38 since its peak chroma (a slow chord change of make_chord_wav.py advances it by about 1).
        static constexpr float HarmPerChord = 1.38f;
        float m_harmEnv = 0.f;      ///< Peak-hold envelope of the harmonic change above its noise floor (release
                                    ///< ~1.2 s).
        float m_harmSmooth = 0.f;   ///< m_harmEnv with a limited rise (~0.4 s to full); published as harmonicChange *
                                    ///< gate.
        double m_harmAdvance = 0.0; ///< m_harmSmooth integrated (~1 per chord change); published as harmAdvance.
        float  m_chromaSlow[12] = {};           ///< ~1.2 s average of audio.chroma, published as chromaSlow.
        float  m_chromaVis[12] = {};  ///< The pitch classes through the shaders' stage (AudioFeatures::chromaVis).
        float  m_chromaHueSlew = 0.f; ///< Slewed chroma hue in turns, UNWRAPPED (continuous, not kept in 0..1), eased
                                      ///< toward audio.chromaHue the shortest way round at up to ~20 deg/s so key
                                      ///< changes glide.
    };

    /** The music as the scenes' clock (27.12.2026, docs/engine-internals.md (144)). */
    struct Drive
    {
        /**  One frame: AudioFeatures::drive.
         *
         * @param s  The frame's step. (in/out)
         **/
        void step( Step &s );

        float m_hit[3] = {}; ///< Kick, snare, hi-hat: held at their peak, released within a fifth of a second.
        float m_push = 0.f;  ///< What the hits add to the pace, its corners rounded (30 ms).
        float m_mean = 1.f;  ///< The average of the pace before it is levelled (some seconds): what makes it 1 on
                             ///< average.
        float m_loud = 0.5f; ///< The loudness over seconds: a loud passage runs faster as a whole.
    };

    /** The hits: beat, onset, downbeat, kick, snare, hi-hat as envelopes a picture may show.
     *
     * The analyzer's raw pulses decay at audio-block rate (gone in ~60 ms), too fast for a rise-limited slew to ever
     * reach the peak; each *Env holds the peak and releases exponentially so the slew has a stable target, and each
     * *Smooth is the slew-limited value (rise to full >= ~150 ms, never a single frame -- photosensitivity safety)
     * that actually reaches the show.
     **/
    struct Pulses
    {
        /**  One frame: beatDecay, onsetStrength, downbeat, onsetKick/Snare/Hat, kickVis .. downbeatVis.
         *
         * @param s  The frame's step; kick and downbeat before the gate are left in it. (in/out)
         **/
        void step( Step &s );
        /**  The peaks held, the pulse on the tempo grid, the limited rise.
         *
         * @param s  The frame's step. (in)
         **/
        void follow( const Step &s );
        /**  Gate, drum gate, the shaders' stage of 50 ms, and in calm music the slow pulses in the drums' place.
         *
         * @param s  The frame's step. (in/out)
         **/
        void publish( Step &s );

        float m_beatEnv = 0.f;         ///< Peak-hold envelope of audio.beatDecay (0..1, exponential release, 0.30 s).
        float m_audioBeatSmooth = 0.f; ///< Slew-limited (6/s) beat strength BEFORE the music gate; target is
                                       ///< max(m_beatEnv, tempo-locked PLL phase pulse).  Published as beatDecay *
                                       ///< gate, read ungated via beatSmooth().
        float m_onsetEnv = 0.f;        ///< Peak-hold envelope of audio.onsetStrength (release 0.22 s).
        float m_onsetSmooth = 0.f;     ///< Slew-limited (7/s) onset strength; published as onsetStrength * gate.
        float m_downbeatEnv = 0.f;     ///< Peak-hold envelope of audio.downbeat (release 0.45 s).
        float m_downbeatSmooth = 0.f;  ///< Slew-limited (5/s) downbeat pulse; published as downbeat * gate and scales
                                       ///< the virtual-camera punch-in.
        float m_kickEnv = 0.f;         ///< Peak-hold envelope of audio.onsetKick (release 0.24 s -- kicks boom).
        float m_kickSmooth = 0.f;      ///< Slew-limited (7/s) kick onset; published as onsetKick * gate, drives camera
                                       ///< shake and the bass-shockwave kick edge.
        float m_snareEnv = 0.f;        ///< Peak-hold envelope of audio.onsetSnare (release 0.20 s).
        float m_snareSmooth = 0.f;     ///< Slew-limited (7/s) snare onset; published as onsetSnare * gate.
        float m_hatEnv = 0.f;          ///< Peak-hold envelope of audio.onsetHat (release 0.14 s -- hats snap).
        float m_hatSmooth = 0.f;       ///< Slew-limited (8/s) hat onset; published as onsetHat * gate.
        float m_drumVis[6] = {};       ///< The six envelopes through the shaders' stage (AudioFeatures::kickVis).
        float m_drumGate = 1.f;        ///< Share of the drum onsets (kick, snare, hat) published: 0.35 without a steady
                                       ///< rhythm, 1 with one (slewed 1/s).
    };

    /** The corner lamps' colour chase, a quarter turn per onset. */
    struct Chase
    {
        /**  One frame: the phase alone (chasePhase()); no field of the copy.
         *
         * @param s  The frame's step. (in)
         **/
        void step( const Step &s );

        float m_chasePhase = 0.f;     ///< 0..1, the lamps' chase phase, gliding after m_chaseTarget.
        float m_chaseTarget = 0.f;    ///< Where the chase is heading: +1/4 per onset, unwrapped (m_chasePhase + 0.5 at
                                      ///< most).
        float m_prevChaseOnset = 0.f; ///< Previous onset value (rising-edge detect for the chase).
    };

    /** The descriptors that need only their own average: level, flux, spread, mood, flatness, centre, roughness. */
    struct Descriptors
    {
        /**  One frame: overallLevel, spectralFlux, stereoWidth, buildUp, spectralSpread, valence, arousal,
         * spectralFlatness, spectralCentroid, roughness, sharpness, deltaPitch.
         *
         * @param s  The frame's step. (in/out)
         **/
        void step( Step &s );

        float m_audioLevelSmooth = 0.f; ///< Slew-limited (3/s) copy of audio.overallLevel (0..1); published as
                                        ///< overallLevel * gate.
        float m_audioFluxSmooth = 0.f;  ///< Slew-limited (3/s) copy of audio.spectralFlux (0..1); published as
                                        ///< spectralFlux * gate.
        float m_arousalSmooth = -1.f;   ///< ~1.5 s average of audio.arousal, published as arousal (-1: not yet
                                        ///< started).
        float m_spreadSmooth = -1.f;    ///< ~1.5 s average of audio.spectralSpread, published as spectralSpread (-1:
                                        ///< not yet seeded).
        float m_roughSmooth = -1.f;     ///< ~1.5 s average of audio.roughness, published as roughness (-1: not yet
                                        ///< seeded).
        float m_valenceSmooth = -1.f;   ///< ~1.5 s average of audio.valence, published as valence (-1: not yet
                                        ///< seeded).
        float m_flatSmooth = -1.f;      ///< ~0.4 s average of audio.spectralFlatness, published as spectralFlatness
                                        ///< (-1: not yet seeded).
        OwnRange m_rangeSpread;         ///< The spread's own range in the playing piece (calm music).
        OwnRange m_rangeValence;        ///< The valence's.
        OwnRange m_rangeRough;          ///< The roughness's.
    };

    /** The drop: its pulse with a limited rise, for light and for shapes, and the forced one of the dev hook. */
    struct Drop
    {
        /**  One frame: dropPulse, dropVis, dropSlow; leaves the count with the forced drops in the step.
         *
         * @param s  The frame's step. (in/out)
         **/
        void step( Step &s );

        float m_dropSmooth = 0.f;   ///< The drop pulse as the shaders see it: rises over ~150 ms (slewToward, 7/s).
        float m_dropVis = 0.f;      ///< The same through the shaders' stage of 50 ms (AudioFeatures::dropVis).
        float m_dropSlowA = 0.f;    ///< dropVis over 0.15 s: the first of the two stages of AudioFeatures::dropSlow.
        float m_dropSlowB = 0.f;    ///< m_dropSlowA over 0.15 s: AudioFeatures::dropSlow.
        int   m_fakeDrops = 0;      ///< Synthetic drop count injected by KALEIDO_FORCE_DROP.
        float m_fakePulse = 0.f;    ///< Decaying synthetic drop pulse.
        float m_forceDropAt = -2.f; ///< Global time to inject the next forced drop; < -1 = not yet read from the
                                    ///< environment.
    };

    /** The virtual camera: punch, sway, shake, drift and film weave, applied in the present pass. */
    struct Camera
    {
        /**  One frame: zoom, roll and offset; no field of the copy.
         *
         * @param s  The frame's step; reads the published buildUp, dropPulse and barPhase. (in)
         **/
        void step( const Step &s );

        float m_camPunch = 0.f; ///< Decaying punch-in envelope (downbeat/drop "punch-in") for the virtual camera.
        float m_camZoom = 1.f;  ///< Current virtual-camera zoom factor.
        float m_camRot = 0.f;   ///< Current virtual-camera roll (per-bar sway).
        float m_camOffX = 0.f;  ///< Current virtual-camera horizontal offset as a fraction of the frame (slow drift +
                                ///< kick/drop shake + film gate-weave; forced to 0 under calmMotion), for PresentPass.
        float m_camOffY = 0.f;  ///< Its vertical offset, same composition and units.
    };

    /** The direction in time: rewind, held breath, letterbox, shockwave ("Zeit-Regie"). */
    struct Direction
    {
        /**  One frame: the signals of the accessors; no field of the copy.
         *
         * @param s  The frame's step; reads the published dropPulse. (in)
         **/
        void step( const Step &s );
        /**  The race out of the past on a drop, the scrub into it while the music holds its breath.
         *
         * @param s  The frame's step. (in)
         **/
        void rewind( const Step &s );
        /**  The held breath and the letterbox bars: the build-up closes them, the drop opens them.
         *
         * @param s  The frame's step. (in)
         **/
        void breathe( const Step &s );
        /**  The ring of a strong kick or a drop.
         *
         * @param s  The frame's step. (in)
         **/
        void shockwave( const Step &s );
        /**  The fixed pattern of the dev hook KALEIDO_REGIE_TEST, over all of the above.
         *
         * @param globalTime  Seconds since the start. (in)
         **/
        void testPattern( float globalTime );

        float m_rewindBack = 0.f;    ///< Seconds behind live (0 = live).
        float m_rewindMixSm = 0.f;   ///< Slewed visibility (0..1) of the rewind effect.
        bool  m_rewindRace = false;  ///< True = drop-triggered rewind race in progress (slower catch-up than a DJ-stop
                                     ///< release).
        int   m_lastDropSeen = -1;   ///< Last-seen audio.dropCount (+ forced drops); -1 = never yet.
        float m_breathSm = 0.f;      ///< Slewed breath-hold amount (0..1).
        float m_echoOverride = -1.f; ///< KALEIDO_REGIE_TEST forced time-echo amount; -1 = no override.
        float m_letterSm = 0.f;      ///< Slewed letterbox-bar amount (0..1).
        float m_shockR = 9.f;        ///< Current radius of the expanding bass-shockwave distortion ring.
        float m_shockAmp = 0.f;      ///< Current amplitude of the bass-shockwave distortion ring.
        float m_prevShockKick = 0.f; ///< Previous frame's Pulses::m_kickSmooth, for kick rising-edge detection.
        float m_prevShockDrop = 0.f; ///< Previous frame's dropPulse, for drop rising-edge detection.
    };

    /** The notes that sound, for the scenes that give each a place of its own. */
    struct Notes
    {
        /**  One frame: notes, noteCount.
         *
         * @param s  The frame's step. (in/out)
         **/
        static void step( Step &s );
    };

    /** The layers of the sound: what the instruments say, over what is there. */
    struct ToldLayers
    {
        /**  One frame: soundLayerLevel, soundLayerBright, soundLayerTonal, crossfaded by ScoreNotes::layerPresence().
         *
         * @param s  The frame's step. (in/out)
         *
         * It is the last stage, so that it finds whatever the analyser and another stage have put there.
         **/
        static void step( Step &s );
    };

    ScoreHarmony m_score; ///< The harmony and the tune as the notes say them.

    Bands       m_bands;       ///< Spectrum and band levels.
    MusicGate   m_musicGate;   ///< Is this music?
    Clock       m_clock;       ///< Beat, bar and phrase.
    Groove      m_groove;      ///< The pattern of the bar and its next hits.
    Layers      m_layers;      ///< The layers of the sound.
    Bass        m_bass;        ///< The bass's note.
    CalmMusic   m_calmMusic;   ///< The piece's own range and its slow pulses.
    Swell       m_swell;       ///< The slow loudness, the fade-out.
    MelodyRing  m_melody;      ///< The tune of the last seconds.
    Symmetry    m_symmetry;    ///< The symmetry's cross-fade.
    Motion      m_motion;      ///< Rotation and advance.
    Harmony     m_harmony;     ///< Chord changes, slow pitch classes, key colour.
    Pulses      m_pulses;      ///< The hits.
    Drive       m_drive;       ///< The music as the scenes' clock.
    Chase       m_chase;       ///< The corner lamps.
    Descriptors m_descriptors; ///< Level, mood, timbre.
    Drop        m_drop;        ///< The drop.
    Camera      m_camera;      ///< The virtual camera.
    Direction   m_direction;   ///< Rewind, breath, letterbox, shockwave.

public:
    /** Default construction, which the declared copy operations would otherwise suppress. */
    AudioConditioner() = default;

private:
    /** Not copyable (CGVR template: copy constructor and assignment are always declared). */
    AudioConditioner( const AudioConditioner & ) = delete;
    /**  Not assignable; see the copy constructor.
     *
     * @return
     *   Nothing: the operator is deleted, so no call compiles.
     **/
    AudioConditioner &operator=( const AudioConditioner & ) = delete;
};

#endif // AUDIOCONDITIONER_H
