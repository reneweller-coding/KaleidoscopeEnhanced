/*****************************************************************************\
 *                              AudioConditioner
\*****************************************************************************/
/*! @file
 *
 *
 *  @brief
 *  Implements AudioConditioner — see AudioConditioner.h: update() hands the frame from stage to stage.
 *
 *  @author René Weller
 */

#include "AudioConditioner.h"

#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <algorithm>
#include <iterator>
#include <new>
#include <numeric>

// Local copies of two tiny helpers also used elsewhere in RenderPipeline.cpp
// (both file-scope `static` there too) -- duplicated rather than shared so
// this class stays fully decoupled from RenderPipeline/Qt, matching the same
// call this codebase already made for GpuSims/PresentPass/SceneScheduler.
/**  Rate-limited step of @p cur toward @p target: moves by at most @p rate * @p dt per call and lands exactly on the
 * target when within reach.
 *
 * @param cur     Current value. (in)
 * @param target  Value to approach. (in)
 * @param rate    Maximum change per second (units of the value per second). (in)
 * @param dt      Elapsed time in seconds. (in)
 *
 * @return
 *   The new value, never overshooting @p target.
 **/
static float slewToward( float cur, float target, float rate, float dt )
{
    float max_step = rate * dt;
    if ( target > cur )
        return ( target - cur < max_step ) ? target : cur + max_step;
    else
        return ( cur - target < max_step ) ? target : cur - max_step;
}
/** The time of the stage that rounds the corners of the slow values' slews (the swell, the slow bands, the slowed
 * spectrum).  A slew runs at its full rate and stops where it meets its target -- in one frame: what follows the value
 * stopped as abruptly (ChainLab2D's distortion on the swell went from 14 levels a frame to 2, a jump of 7.7 on the
 * bench with the event piece, 04.12.2026).  A one-pole of this time after the slew starts and stops it over a few
 * frames. */
static constexpr float CornerSecs = 0.15f;
/**  Clamps @p v into [@p lo, @p hi].
 *
 * @param v   Value to clamp. (in)
 * @param lo  Lower bound (inclusive). (in)
 * @param hi  Upper bound (inclusive). (in)
 *
 * @return
 *   @p v limited to the range.
 **/
static float clampParam( float v, float lo, float hi )
{
    return v < lo ? lo : ( v > hi ? hi : v );
}

/**  The show's clock as a float that stays exact for what repeats with it.
 *
 * @param secs  Seconds since the start. (in)
 *
 * @return
 *   The same within thirty of the 280-s day cycles, i.e. 2 h 20 min (which are 700 of the test pattern's 12 s, too).
 **/
static float cycledTime( double secs )
{
    return static_cast<float>( std::fmod( secs, 280.0 * 30.0 ) );
}
/**  An oscillation that swings with the show's clock: where it is within its turn.
 *
 * @param secs  Seconds since the start. (in)
 * @param rate  Its angular velocity in rad/s. (in)
 *
 * @return
 *   The phase, 0 .. 2 pi.
 *
 * A show runs for days: the camera's shake, 39.7 rad/s times seconds in a float, moved in steps of a thousandth of a
 * turn after half an hour and of a tenth after a day and a half.
 **/
static float turning( double secs, double rate )
{
    return static_cast<float>( std::fmod( secs * rate, 6.283185307179586 ) );
}

void AudioConditioner::OwnRange::follow( float x, float dt )
{
    if ( secs <= 0.f )
        mean = x;
    secs += dt;
    // Quicker at the start of a piece, or its first bar would weigh for a minute.
    const float k = 1.f - expf( -dt / fminf( 40.f, 4.f + secs ) );
    const float d = x - mean;
    mean += d * k;
    variance += ( d * d - variance ) * k;
}

float AudioConditioner::OwnRange::widened( float x, float span, float most ) const
{
    if ( secs <= 0.f ) // no music yet
        return x;
    const float reach = fmaxf( half(), 1e-4f );
    const float gain = clampParam( span / ( 2.f * reach ), 1.f, most );
    const float room = ( x > mean ? 1.f - mean : mean ) / reach;
    return clampParam( mean + ( x - mean ) * fminf( gain, fmaxf( room, 1.f ) ), 0.f, 1.f );
}

float AudioConditioner::OwnRange::place( float x, float least ) const
{
    return clampParam( 0.5f + 0.5f * ( x - mean ) / fmaxf( half(), 0.5f * least ), 0.f, 1.f );
}

const char *AudioConditioner::firstNonFinite( const AudioFeatures &f )
{
    const struct
    {
        const char *name;
        float       v;
    } vals[] = {
        { "audioRotPhase", f.audioRotPhase },
        { "audioAdvance", f.audioAdvance },
        { "drive", f.drive },
        { "harmAdvance", f.harmAdvance },
        { "beatPhase", f.beatPhase },
        { "barPhase", f.barPhase },
        { "phrasePos", f.phrasePos },
        { "grooveBar", f.grooveBar },
        { "grooveConf", f.grooveConf },
        { "grooveRamp low", f.grooveRamp[0] },
        { "grooveRamp middle", f.grooveRamp[1] },
        { "grooveRamp high", f.grooveRamp[2] },
        { "grooveDepart", f.grooveDepart },
        { "soundLayerLevel", std::accumulate( f.soundLayerLevel, std::end( f.soundLayerLevel ), 0.f ) },
        { "soundLayerBright", std::accumulate( f.soundLayerBright, std::end( f.soundLayerBright ), 0.f ) },
        { "soundLayerTonal", std::accumulate( f.soundLayerTonal, std::end( f.soundLayerTonal ), 0.f ) },
        { "bassPitch", f.bassPitch },
        { "bassLean", f.bassLean },
        { "chromaHue", f.chromaHue },
        { "overallLevel", f.overallLevel },
        { "swell", f.swell },
        { "spectralFlux", f.spectralFlux },
        { "beatDecay", f.beatDecay },
        { "onsetStrength", f.onsetStrength },
        { "dropPulse", f.dropPulse },
        { "harmonicChange", f.harmonicChange },
        { "bassLevel", f.bassLevel },
        { "midLevel", f.midLevel },
        { "highLevel", f.highLevel },
        { "calm", f.calm },
        { "chordPulse", f.chordPulse },
        { "strikePulse", f.strikePulse },
        { "timbrePulse", f.timbrePulse },
        { "centroidLean", f.centroidLean },
        { "melodyLean", f.melodyLean },
    };
    for ( const auto &v : vals )
        if ( !std::isfinite( v.v ) )
            return v.name;
    return nullptr;
}

float AudioConditioner::glideClock( float show, float target, bool hasTarget, float rate, float gain, float dt,
                                    float &pace )
{
    float want = 1.f;
    if ( hasTarget )
    {
        float e = target - show;
        e -= floorf( e + 0.5f ); // the shorter way round: -0.5 .. 0.5
        want = std::clamp( 1.f + gain * e, 0.5f, 2.f );
    }
    // The pace eases to the wanted one over GlidePaceSecs.  Taken at once, a count that jumped -- a drop that
    // re-anchors the bar -- set the clock off at up to twice its pace from one frame to the next: no jump of the
    // phase, but everything that rides on it (LaserArena's beams sweep with the bar) changed its speed in a frame
    // (the bench with the event piece, 04.12.2026: the bar's step from 0.0186 to 0.0319 a frame).  With the bar's
    // gain of 3 and a rate of a third of a bar a second the pair is critically damped at a quarter of a second.
    pace += ( want - pace ) * ( 1.f - expf( -dt / GlidePaceSecs ) );
    pace = std::clamp( pace, 0.5f, 2.f );
    show += dt * rate * pace;
    return show - floorf( show );
}

void AudioConditioner::reset()
{
    // The members are many and all have their defaults in the class: a fresh object in this place is the reset.
    this->~AudioConditioner();
    new ( this ) AudioConditioner();
}

AudioFeatures AudioConditioner::update( const AudioFeatures &audio, float rawDt, const Context &ctx )
{
    const float dt = clampParam( rawDt, 0.f, 0.1f ); // ignore long stalls (first frame, load hitches)

    // What an instrument says about its notes goes over what the analyser guesses, before anything reads it.
    AudioFeatures        told;
    const AudioFeatures *in = &audio;
    if ( ctx.notes )
    {
        m_score.step( *ctx.notes, audio, dt );
        if ( m_score.share() > 0.f )
        {
            told = audio;
            m_score.lay( told );
            in = &told;
        }
    }
    AudioFeatures audio_fx = *in;
    Step          s{ *in, audio, m_score, ctx, audio_fx };
    s.dt = dt;

    // The stages: each reads the raw snapshot and what the ones before it have left in the step.
    m_bands.step( s );
    m_musicGate.step( s );
    m_clock.step( s );
    m_groove.step( s );
    m_layers.step( s );
    m_bass.step( s );
    m_calmMusic.step( s );
    m_swell.step( s );
    m_melody.step( s );
    m_symmetry.step( s );
    m_motion.step( s );
    m_harmony.step( s );
    m_pulses.step( s );
    m_drive.step( s );
    m_chase.step( s );
    m_descriptors.step( s );
    m_drop.step( s );
    m_camera.step( s );
    m_direction.step( s );
    Notes::step( s );
    ToldLayers::step( s );

    // Day/night cycle: a slow wall-clock sawtooth, independent of the
    // music gate (the sky keeps turning even through silence/speech).
    audio_fx.dayPhase = fmodf( cycledTime( ctx.globalTime ) / 280.f, 1.f );
    // Self-similarity ring bookkeeping for the SelfSimilarity effect.
    audio_fx.ssmHead = ctx.ssmHead;
    audio_fx.ssmFill = ctx.ssmFill;
    // Scrolling-spectrogram ring bookkeeping (a continuous head with the
    // sub-row fraction - details in GpuSims::spectroHeadNorm).
    audio_fx.spectroHead = ctx.spectroHead;
    audio_fx.spectroFill = ctx.spectroFill;

    return audio_fx;
}

void AudioConditioner::Bands::step( Step &s )
{
    // VISUAL spectrum smoothing (anti-jitter): the analyzer's spectrum is
    // tuned for DETECTION and still flutters frame-to-frame — driving
    // GEOMETRY with it makes towers/surfaces tremble nervously (the
    // "zittern" feedback).  Meter ballistics fix it: near-instant attack
    // keeps the punch, a slow release lets bars fall gracefully.
    //
    // In a calm preset the attack is the drum envelopes' (~0.14 s): at ~0.045 s every note lit whatever a scene hangs
    // on its band within two or three frames -- BaryonAcousticRipples' shells, an ocean's water -- the jump
    // screening of 02.12.2026 counted those as jumps in the SpaceAmbient preset.
    //
    // In the other presets 12 a second (~0.08 s, two or three frames), not 22 (~0.045 s): the catalogue bench over
    // the whole catalogue with a lively preset's audio (03.12.2026) found the same in a dozen scenes that light a
    // large area or shape a body by a band -- CathedralGlass' panes, BaryonAcousticRipples' rings, DiscoFloorTiles'
    // rows, PowersOfTenZoom's bodies, RainOnWindowCity's discs, SpectralOrb's and SpectralTorus' modes: the frame's
    // light up by a sixth to a half within one or two frames.  A note still lands within the frames it sounds; it no
    // longer arrives as a step.  The band levels below share the attack.
    const float spec_attack = s.ctx.calmPreset ? 7.f : 12.f;
    spectrum( s, spec_attack );
    levels( s, spec_attack );
}

void AudioConditioner::Bands::spectrum( Step &s, float attack )
{
    const AudioFeatures &audio = s.audio;
    AudioFeatures       &audio_fx = s.out;
    const float          dt = s.dt;

    for ( int i = 0; i < AudioFeatures::SpectrumBands; ++i )
    {
        float v = audio.spectrum[i];
        if ( v >= m_specVis[i] )
            m_specVis[i] += ( v - m_specVis[i] ) * std::min( 1.f, dt * attack );
        else
            m_specVis[i] += ( v - m_specVis[i] ) * std::min( 1.f, dt * 3.2f );
        audio_fx.spectrum[i] = m_specVis[i];
    }
    // The slow spectrum (AudioFeatures::spectrumSlow, 03.12.2026): what a shape built from the bands may follow.
    // Even at the attack above a column whose height is its band stood up within three frames of a hit and fell
    // again -- CubeWave's blocks at fifteen times their height: 78 frames with a tile that blinked in place on the
    // jump bench with the event piece.  The light keeps the fast spectrum.
    {
        const float k = 1.f - expf( -dt / 0.5f ), kc = 1.f - expf( -dt / CornerSecs );
        for ( int i = 0; i < AudioFeatures::SpectrumBands; ++i )
        {
            if ( !m_specSlowSet )
                m_specSlow[i] = m_specSlowShown[i] = m_specSlowRound[i] = m_specVis[i];
            m_specSlow[i] += ( m_specVis[i] - m_specSlow[i] ) * k;
            m_specSlowShown[i] = slewToward( m_specSlowShown[i], m_specSlow[i], 1.2f, dt );
            m_specSlowRound[i] += ( m_specSlowShown[i] - m_specSlowRound[i] ) * kc;
            audio_fx.spectrumSlow[i] = m_specSlowRound[i];
        }
        m_specSlowSet = true;
    }
}

void AudioConditioner::Bands::levels( Step &s, float attack )
{
    AudioFeatures &audio_fx = s.out;
    const float    dt = s.dt;

    // The six band levels and the three relative ones get the spectrum's ballistics: its attack (7 a second in a calm
    // preset, 12 in the others since 03.12.2026, 22 before) and its release (3.2).  They came through as the analyser
    // makes them: its attack is 14 ms for the highs to 45 ms for the sub-bass, so a band stood at a third to two thirds
    // of a new note within one frame, and its release in beat mode is 80 ms, so between two hi-hats the highs fell away
    // and came back -- a frame lit and dark again, and 827 shaders hang their light on audioHigh, 768 on audioBass, 510
    // on audioMid. The spectrum had got these ballistics long ago, the levels had been overlooked: on the calm bench
    // over the SpaceAmbient preset (03.12.2026) CochleaTonotopicSpiral's rings stood lit for single frames, and
    // TimeReflectionPond's glints dipped for two frames between the hats (26 flickering frames in 78 s).  With the
    // fast attack a hit still lands in the frame it sounds; it no longer drops out in the next.
    {
        float *const band[BandVisCount] = { &audio_fx.subBassLevel, &audio_fx.bassLevel, &audio_fx.lowMidLevel,
                                            &audio_fx.midLevel, &audio_fx.upperMidLevel, &audio_fx.highLevel,
                                            &audio_fx.bassRel, &audio_fx.midRel, &audio_fx.trebRel };
        const float  k_up = std::min( 1.f, dt * attack ), k_down = std::min( 1.f, dt * 3.2f );
        for ( int i = 0; i < BandVisCount; ++i )
        {
            const float v = *band[i];
            m_bandVis[i] += ( v - m_bandVis[i] ) * ( v > m_bandVis[i] ? k_up : k_down );
            *band[i] = m_bandVis[i];
        }
    }
    // The three slow bands (AudioFeatures::bassSlow, midSlow, highSlow): each pair of band levels over about a
    // second, and never faster than the swell (0.6 a second).  For what the frame may follow (rule V7d) there was the
    // swell alone, and the rounds of 02. and 03.12.2026 put some hundreds of scenes on it -- they all breathe alike
    // now.  These three are as slow and tell the scenes apart again: one swells with the bass, one with the highs.
    {
        const float  src[3] = { 0.5f * ( audio_fx.subBassLevel + audio_fx.bassLevel ),
                                0.5f * ( audio_fx.lowMidLevel + audio_fx.midLevel ),
                                0.5f * ( audio_fx.upperMidLevel + audio_fx.highLevel ) };
        float *const dst[3] = { &audio_fx.bassSlow, &audio_fx.midSlow, &audio_fx.highSlow };
        const float  k = 1.f - expf( -dt / 1.0f ), kc = 1.f - expf( -dt / CornerSecs );
        for ( int i = 0; i < 3; ++i )
        {
            if ( m_bandSlow[i] < 0.f )
                m_bandSlow[i] = m_bandSlowShown[i] = m_bandSlowRound[i] = src[i];
            m_bandSlow[i] += ( src[i] - m_bandSlow[i] ) * k;
            m_bandSlowShown[i] = slewToward( m_bandSlowShown[i], m_bandSlow[i], 0.6f, dt );
            m_bandSlowRound[i] += ( m_bandSlowShown[i] - m_bandSlowRound[i] ) * kc;
            *dst[i] = m_bandSlowRound[i];
        }
    }
}

void AudioConditioner::MusicGate::step( Step &s )
{
    const AudioFeatures &audio = s.audio;
    const float          dt = s.dt;

    // MASTER GATE: when the audio is not music (speech / video / silence) this
    // fades to 0, so all the audio-driven motion, pulses and mood shifts below
    // smoothly collapse to neutral and the visuals run in their calm,
    // timer-driven "non-audio" mode.  Music returning fades it back to 1.
    // Music gate: clear speech (~0.3 musicPresence) collapses to 0 reaction,
    // while real music (>=~0.6) gets FULL reaction.  Tuned to give genuine
    // music plenty of headroom (so beats/cones stay strong) yet still cut pure
    // speech.  smoothstep over [0.32 .. 0.60].
    float gate_raw = ( audio.musicPresence - 0.32f ) / 0.28f;
    gate_raw = ( gate_raw < 0.f ) ? 0.f : ( gate_raw > 1.f ? 1.f : gate_raw );
    gate_raw = gate_raw * gate_raw * ( 3.f - 2.f * gate_raw ); // smoothstep
    // The gate multiplies EVERY audio signal below, so even slow wobbles of
    // the music/speech classifier around its threshold used to pump the whole
    // show up and down.  Slew it so global reactivity fades over >~0.8 s.
    m_gateSmooth = slewToward( m_gateSmooth, gate_raw, 1.2f, dt );
    s.gate = m_gateSmooth;
}

void AudioConditioner::Clock::followBeat( const Step &s )
{
    const AudioFeatures &audio = s.audio;
    const float          dt = s.dt, gate = s.gate;

    // Continuous beat phase (PLL).  The analyzer's beatPhase RESYNCS (snaps)
    // on every detected beat — early/late detections jumped the phase, and
    // several shaders animate with sin(2*pi*beatPhase) (lava bob, oil zoom,
    // cube pulse, the rotation's beat-breath), so each resync was a visible
    // jerk.  Run our own phase at the estimated tempo and PULL it gently
    // toward the analyzer's phase (wrap-aware): continuous by construction,
    // and in silence (gate 0) it glides to a halt instead of pulsing on.
    {
        float bpm = 40.f + 160.f * audio.estimatedBPM;
        float rate = ( audio.estimatedBPM > 0.004f ) ? ( bpm / 60.f ) : 0.f;
        float err = audio.beatPhase - m_beatPhasePLL;
        err -= floorf( err + 0.5f ); // wrap to [-0.5, 0.5)
        float corr = 2.0f * dt;
        if ( corr > 0.3f )
            corr = 0.3f;
        m_beatPhasePLL += ( dt * rate + err * corr ) * gate;
        m_beatPhasePLL -= floorf( m_beatPhasePLL ); // keep in [0, 1)
    }
}

void AudioConditioner::Clock::count( const Step &s )
{
    const AudioFeatures &audio = s.audio;
    const Context       &ctx = s.ctx;
    const float          dt = s.dt, gate = s.gate;

    // Bar tracking: the bar position advances on each PLL wrap and re-syncs
    // to the analyzer's accent-detected downbeat.  downbeatTick marks the
    // exact frame a downbeat lands, so scene changes can be quantised onto
    // the musical "1"; barPhase (0..1 over 4 beats) goes to the shaders for
    // slow, in-tempo per-bar movement.
    if ( m_beatPhasePLL < m_prevPllPhase - 0.5f ) // phase wrapped
        m_barBeatHost = ( m_barBeatHost + 1 ) & 3;
    m_prevPllPhase = m_beatPhasePLL;
    m_downbeatTick = ( audio.downbeat > 0.9f && m_prevRawDownbeat <= 0.9f );
    if ( m_downbeatTick || ctx.cueBar )
        m_barBeatHost = 0;
    m_prevRawDownbeat = audio.downbeat;
    m_barBeats = static_cast<float>( m_barBeatHost ) + m_beatPhasePLL;

    // ---- What the phrase finder has found (25.12.2026) ----
    // The accents name the wrong beat of the bar as often as the right one (the bar's line was right in 31 % of 15
    // scored demos and 24 % of 18 songs, 25 % is chance), the finder is right in 70 %.  So where it is sure, bar and
    // phrase are its own; to stay it has to be less sure than to begin.  A score that is played along knows better.
    m_sinceCue = ctx.cueBar ? 0.f : std::min( m_sinceCue + dt, 1e3f );
    const bool alone = m_sinceCue > 12.f && audio.grooveBpm > 0.f;
    m_barFound = alone && audio.barConf > ( m_barFound ? 0.5f : 0.65f );
    m_found = alone && audio.phraseConf > ( m_found ? 0.35f : 0.5f );
    // Its counts get the beat of this clock, so that beat, bar and phrase keep together -- unless it counts at half or
    // double the tempo.
    const bool same_tempo =
        audio.estimatedBPM > 0.004f && alone
        && fabsf( ( 40.f + 160.f * audio.estimatedBPM ) / audio.grooveBpm - 1.f ) < 0.08f;
    const auto with_beat = [this, same_tempo]( float beats )
    { return same_tempo ? roundf( beats - m_beatPhasePLL ) + m_beatPhasePLL : beats; };
    if ( m_barFound )
    {
        const int before = static_cast<int>( m_foundBeats );
        m_foundBeats = with_beat( 4.f * audio.grooveBar );
        m_foundBeats = std::min( m_foundBeats - 4.f * floorf( 0.25f * m_foundBeats ), 3.99999f );
        m_barBeats = m_foundBeats;
        m_barBeatHost = static_cast<int>( m_foundBeats );
        m_sinceOne = std::min( m_sinceOne + dt, 1e3f );
        m_downbeatTick = before == 3 && m_barBeatHost == 0 && m_sinceOne > 120.f / audio.grooveBpm;
        if ( m_downbeatTick )
            m_sinceOne = 0.f;
    }

    // ---- 8-bar PHRASE: where the next drop can land ----
    // Beats are INTEGRATED from the tempo since the last drop, not counted
    // from the host's bar bookkeeping.  Counting arrivals at beat one lost
    // about one bar in four (16 counted against 23 real in 44 s) whenever a
    // downbeat resync and a PLL wrap disagreed; integration cannot lose a
    // bar, it only drifts with the tempo error (0.5 % at 128 BPM is 0.16
    // beats per phrase), and every detected drop re-anchors it -- drops in
    // dance music land ON phrase boundaries, and the detector fires 0.3-1 s
    // ahead of the slam.  Section changes are NOT anchors: measured mid-phrase
    // as often as not (16.6, 34.3, 47.1, 91.0 s on phrases at 15, 30, 45).
    {
        const float bpm = 40.f + 160.f * audio.estimatedBPM;
        const bool  tempo_known = audio.estimatedBPM > 0.004f;
        if ( audio.dropCount != m_phraseDrop )
        {
            m_phraseBeats = 0.0;
            m_phraseDrop = audio.dropCount;
        }
        else if ( tempo_known )
            m_phraseBeats += static_cast<double>( dt * bpm / 60.f * gate );
        // Where the finder is sure of its count, that is it; once it is not sure any more, the count goes on from
        // there.
        if ( m_found )
            m_phraseBeats = with_beat( audio.phraseBeat );
        // A score cue's bar line is exact: the integrated beats snap to it, so the grid cannot drift a beat off.
        if ( ctx.cueBar )
            m_phraseBeats = 4.0 * std::round( m_phraseBeats / 4.0 );
        double beats = std::fmod( m_phraseBeats, 32.0 );
        beats += beats < 0.0 ? 32.0 : 0.0;
        const float beats_in = std::min( static_cast<float>( beats ), 31.99999f );
        m_phrasePos = beats_in / 32.f;
        m_phraseSecsLeft = m_found       ? ( 32.f - beats_in ) * 60.f / audio.grooveBpm
                           : tempo_known ? ( 32.f - beats_in ) * 60.f / bpm
                                         : 0.f;
    }
}

void AudioConditioner::Clock::step( Step &s )
{
    const AudioFeatures &audio = s.audio;
    AudioFeatures       &audio_fx = s.out;
    const Context       &ctx = s.ctx;
    const float          dt = s.dt, gate = s.gate;

    followBeat( s );
    count( s );

    // Latency compensation: lead the DISPLAY phase by M_LatencyLead seconds
    // (loopback capture + analysis + render + scanout lag behind the heard
    // audio) so the tempo pulse and all phase-driven movement land ON the
    // beat the listener hears, not slightly after it.
    float bpm_lead = 40.f + 160.f * audio.estimatedBPM;
    float rate_lead = ( audio.estimatedBPM > 0.004f ) ? ( bpm_lead / 60.f ) : 0.f;
    float phase_lead = m_beatPhasePLL + ctx.latencyLead * rate_lead;
    phase_lead -= floorf( phase_lead );
    audio_fx.beatPhase = phase_lead; // continuous (PLL + latency lead)

    // The bar and the phrase as the shaders see them (02.12.2026): clocks that steer toward the counted position by
    // running faster or slower, never by a jump and never backwards (glideClock()).  The counts themselves jump: a
    // downbeat resyncs the bar count (the bar ran back by up to half a bar 8 times in 90 s of a pop song), a drop
    // re-anchors the phrase, a score cue rounds it -- and 164 shaders move geometry with the bar, 243 with the
    // phrase (FlatTorusUnfold turns the whole torus once a phrase).  Bar target with the same lead as the beat.
    // Where the tempo is not known the bar stands (as the beat does) and the phrase runs on at 120 BPM, the
    // sixteen-second clock the shaders used to switch to; the scheduler keeps the counted grid (phraseSecsLeft).
    {
        const float bar_rate = m_barFound ? audio.grooveBpm / 60.f : rate_lead;
        float       bar_pos = m_barBeats + ctx.latencyLead * bar_rate;
        const float bar_target = ( bar_pos - floorf( bar_pos * 0.25f ) * 4.f ) * 0.25f;
        m_barShow = glideClock( m_barShow, bar_target, true, 0.25f * bar_rate * gate, 3.f, dt, m_barPace );
        const bool  tempo_known = audio.estimatedBPM > 0.004f || m_found;
        const float phrase_rate = m_found ? audio.grooveBpm / 60.f : tempo_known ? bpm_lead / 60.f
                                                                                 : 2.f;
        m_phraseShow = glideClock( m_phraseShow, m_phrasePos, tempo_known, phrase_rate / 32.f * gate, 4.f, dt,
                                   m_phrasePace );
        audio_fx.phraseConf = m_foundConf[0] += ( audio.phraseConf * gate - m_foundConf[0] ) * ( 1.f - expf( -dt ) );
        audio_fx.barConf = m_foundConf[1] += ( audio.barConf * gate - m_foundConf[1] ) * ( 1.f - expf( -dt ) );
        audio_fx.barPhase = m_barShow;
        audio_fx.phrasePos = m_phraseShow;
        audio_fx.phraseSecsLeft = m_phraseSecsLeft;
    }

    s.beatPhase = m_beatPhasePLL;
    s.phaseLead = phase_lead;
    s.downbeatTick = m_downbeatTick;
    s.accent = !m_barFound ? audio.downbeat : m_downbeatTick ? 1.f
                                                             : 0.f;
}

float AudioConditioner::Groove::way( int d ) const
{
    // Up over at most Rise, but not before the last hit has rung out; down within Fall.  A hit that is over on the
    // screen and not yet for the analyser -- the lead -- has a time below zero.
    static constexpr float Rise = 0.75f, Fall = 0.14f;
    const float            next = m_next[d], since = next < 0.f ? -next : m_since[d];
    const auto             soft = []( float x )
    {
        x = clampParam( x, 0.f, 1.f );
        return x * x * ( 3.f - 2.f * x );
    };
    const float down = 1.f - soft( since / Fall );
    if ( next < 0.f || next > 0.9f * AudioFeatures::GrooveNever )
        return down;
    return fmaxf( down, soft( 1.f - next / clampParam( next + since - 0.6f * Fall, 0.05f, Rise ) ) );
}

void AudioConditioner::Groove::step( Step &s )
{
    const AudioFeatures &audio = s.audio;
    AudioFeatures       &audio_fx = s.out;
    const float          dt = s.dt;
    const auto           ease = [dt]( float &x, float to, float secs )
    {
        x += ( to - x ) * ( 1.f - expf( -dt / secs ) );
        return x;
    };

    // A drone's confidence lies at a tenth and reaches 0.45 for moments, a rhythm's lies at 0.6 to 0.98.
    const float c = clampParam( ( audio.grooveConf - 0.35f ) / 0.25f, 0.f, 1.f );
    ease( m_shown, c * c * ( 3.f - 2.f * c ) * s.gate, 0.6f );

    for ( int d = 0; d < 3; ++d )
    {
        // The hits' times run on by themselves between two looks at the analyser, whose blocks come in bursts, and are
        // set right softly.  What is further off is another hit.
        const auto run = [dt]( float &own, float heard, float by )
        {
            own += by;
            const float off = heard - own;
            own = fabsf( off ) > 0.06f ? heard : own + off * ( 1.f - expf( -dt / 0.1f ) );
        };
        run( m_next[d], audio.grooveNext[d] - s.ctx.latencyLead, -dt );
        run( m_since[d], audio.grooveSince[d] + s.ctx.latencyLead, dt );
        ease( m_sure[d], audio.grooveSure[d], 0.1f );
        m_ramp[d] = slewToward( m_ramp[d], way( d ) * m_sure[d] * m_shown, 11.5f, dt );
        audio_fx.grooveNext[d] = m_next[d];
        audio_fx.grooveSince[d] = m_since[d];
        audio_fx.grooveSure[d] = m_sure[d] * m_shown;
        audio_fx.grooveRamp[d] = m_ramp[d];
        for ( int j = 0; j < AudioFeatures::GroovePlaces; ++j )
            audio_fx.groove[j][d] = ease( m_pattern[j][d], audio.groove[j][d], 0.25f ) * m_shown;
    }

    // Where the music is in the pattern: like the bar (Clock), and at rest without a pattern.
    const float rate = audio.grooveBpm / 240.f;
    float       at = audio.grooveBar + s.ctx.latencyLead * rate;
    at -= floorf( at );
    m_bar = glideClock( m_bar, at, rate > 0.f, rate * fminf( 1.f, 2.f * m_shown ), 3.f, dt, m_barPace );
    audio_fx.grooveBar = m_bar;

    audio_fx.grooveConf = audio.grooveConf * s.gate;
    audio_fx.grooveDepart = ease( m_kind[0], audio.grooveDepart * m_shown, 0.12f );
    audio_fx.grooveDensity = ease( m_kind[1], audio.grooveDensity * m_shown, 1.f );
    audio_fx.grooveSyncopation = ease( m_kind[2], audio.grooveSyncopation * m_shown, 1.f );
    audio_fx.grooveSwing = ease( m_kind[3], audio.grooveSwing * m_shown, 1.f );
}

void AudioConditioner::Layers::step( Step &s )
{
    const auto ease = [&s]( float &x, float to, float secs )
    {
        x += ( to - x ) * ( 1.f - expf( -s.dt / secs ) );
        return x;
    };
    for ( int i = 0; i < AudioFeatures::SoundLayerPlaces; ++i )
    {
        const float before = m_level[i];
        const float eased = ease( m_level[i], s.audio.soundLayerLevel[i], 0.15f );
        m_level[i] = slewToward( before, eased, 3.f, s.dt );
        s.out.soundLayerLevel[i] = m_level[i] * s.gate;
        s.out.soundLayerBright[i] = ease( m_bright[i], s.audio.soundLayerBright[i], 1.f );
        s.out.soundLayerTonal[i] = ease( m_tonal[i], s.audio.soundLayerTonal[i], 1.f );
    }
}

void AudioConditioner::Bass::step( Step &s )
{
    const AudioFeatures &audio = s.audio;
    const auto           ease = [&s]( float &x, float to, float secs )
    {
        x += ( to - x ) * ( 1.f - expf( -s.dt / secs ) );
        return x;
    };
    // A bass that rests keeps its place on the keyboard, and in its own range it goes back to the middle.
    const bool sounds = audio.bassConf > 0.3f && s.gate > 0.3f;
    if ( sounds )
    {
        m_range.follow( audio.bassPitch, s.dt );
        ease( m_pitch, audio.bassPitch, 0.25f );
    }
    static constexpr float Least = 5.f / 36.f; // a fourth: a bass that stays on one note is in the middle of its range
    const float            to = sounds ? ( 2.f * m_range.place( audio.bassPitch, Least ) - 1.f ) * audio.bassConf : 0.f;
    s.out.bassPitch = m_pitch;
    s.out.bassConf = ease( m_conf, audio.bassConf * s.gate, 0.5f );
    s.out.bassLean = ease( m_lean, to, 0.6f ) * s.gate;
}

void AudioConditioner::CalmMusic::step( Step &s )
{
    const AudioFeatures &audio = s.audio;
    AudioFeatures       &audio_fx = s.out;
    const float          dt = s.dt, gate = s.gate;

    // ---- Calm music in its own range, and its slow pulses (24.12.2026, docs/engine-internals.md (114)) ----
    // Measured on three drones: the plain swell (Swell) stood at 0 more than half the time (a difference of two
    // averages, clipped below), the timbre used 4 to 18 % of its range, and the only "drums" were false kicks on a
    // swelling bass.  With a beat (m_calm = 0) nothing here reaches the picture.
    const float a = clampParam( ( audio.ambientFactor - 0.35f ) / 0.40f, 0.f, 1.f );
    // KALEIDO_OWN_RANGE=0: calm music as before, for a comparison of the same show.
    static const bool OwnRangeOn = !getenv( "KALEIDO_OWN_RANGE" ) || atoi( getenv( "KALEIDO_OWN_RANGE" ) ) != 0;
    m_calm = slewToward( m_calm, OwnRangeOn ? a * a * ( 3.f - 2.f * a ) : 0.f, 0.2f, dt );
    const auto average = [dt]( float &s, float x, float secs )
    {
        s = s < 0.f ? x : s + ( x - s ) * ( 1.f - expf( -dt / secs ) );
        return s;
    };
    average( m_levelSlow, audio.overallLevel, 1.f );
    average( m_centroidSlow, audio.spectralCentroid, 1.8f );
    const float timbre = fabsf( average( m_timbreFast[0], audio.spectralSpread, 0.8f )
                                - average( m_timbreSlow[0], audio.spectralSpread, 6.f ) )
                         + fabsf( average( m_timbreFast[1], audio.spectralCentroid, 0.8f )
                                  - average( m_timbreSlow[1], audio.spectralCentroid, 6.f ) );
    // The tune's height, for the light: a high note against the tune's own range, not against the keyboard.
    const bool tune = audio.melodyNote > 0.f && gate > 0.3f;
    if ( tune )
        m_rangeMelody.follow( audio.melodyNote, dt );
    const float height = tune ? ( 2.f * m_rangeMelody.place( audio.melodyNote, 0.12f ) - 1.f ) * audio.melodyConf
                              : 0.f;
    m_melodyLean += ( height - m_melodyLean ) * ( 1.f - expf( -dt / 0.6f ) );
    if ( gate > 0.3f ) // a pause is not part of the piece's range
    {
        m_rangeLevel.follow( m_levelSlow, dt );
        m_rangeCentroid.follow( m_centroidSlow, dt );
    }
    // Each pulse against its own peak of late: the strongest changes of THIS piece light up, not what a dance
    // track would call one.  The floors keep a held chord's noise from counting.
    static constexpr float Least[3] = { 0.20f, 0.03f, 0.02f };
    static constexpr float Forget[3] = { 45.f, 45.f, 25.f };
    static constexpr float Release[3] = { 2.f, 1.f, 1.6f };
    const float            now[3] = { s.heard.harmonicChange, audio.spectralFlux, timbre };
    // The first two an instrument knows: the change of its harmony and the notes it begins, without any noise.
    const float told[3] = { s.score.change(), s.score.stroke(), 0.f };
    const float share[3] = { s.score.share(), s.score.share(), 0.f };
    for ( int i = 0; i < 3; ++i )
    {
        m_pulsePeak[i] = fmaxf( fmaxf( m_pulsePeak[i] * expf( -dt / Forget[i] ), now[i] ), Least[i] );
        float v = clampParam( ( now[i] / m_pulsePeak[i] - 0.40f ) / 0.55f, 0.f, 1.f );
        v = v * v * ( 3.f - 2.f * v );
        if ( share[i] > 0.f )
            v += share[i] * ( told[i] - v );
        if ( i == 0 )
            m_chordNow = v;
        m_pulseEnv[i] = fmaxf( m_pulseEnv[i] * expf( -dt / Release[i] ), v );
        m_pulseSlew[i] = slewToward( m_pulseSlew[i], m_pulseEnv[i], 2.f, dt );
        m_pulseShown[i] += ( m_pulseSlew[i] - m_pulseShown[i] ) * ( 1.f - expf( -dt / CornerSecs ) );
    }
    const float p = m_rangeLevel.place( m_levelSlow, 0.06f );
    m_calmSwell = slewToward( m_calmSwell, p * p * ( 3.f - 2.f * p ), 0.35f, dt );
    audio_fx.calm = m_calm;
    audio_fx.chordPulse = m_pulseShown[0] * gate;
    audio_fx.strikePulse = m_pulseShown[1] * gate;
    audio_fx.timbrePulse = m_pulseShown[2] * gate;
    audio_fx.melodyLean = m_melodyLean * gate;
    audio_fx.centroidLean = ( 2.f * m_rangeCentroid.place( m_centroidSlow, 0.05f ) - 1.f ) * gate;

    s.calm = m_calm;
    s.calmSwell = m_calmSwell;
    s.chordNow = m_chordNow;
    s.levelWide = m_rangeLevel.widened( m_levelSlow, 0.70f, 2.2f );
    s.centroidWide = m_rangeCentroid.widened( m_centroidSlow, 0.36f, 3.f );
}

void AudioConditioner::Swell::step( Step &s )
{
    const AudioFeatures &audio = s.audio;
    AudioFeatures       &audio_fx = s.out;
    const float          dt = s.dt, gate = s.gate;

    // Swell: a slow loudness-build envelope (fast average minus slow average)
    // — rises while the music builds, falls in fade-outs.  THE ambient-motion
    // signal: level is too fast and arousal too sluggish to show a drone
    // swelling.  Drives bloom/brightness breathing + a gentle forward surge.
    {
        float a_f = 1.f - expf( -dt / 1.5f );
        float a_s = 1.f - expf( -dt / 8.0f );
        m_swellFast += a_f * ( audio.overallLevel - m_swellFast );
        m_swellSlow += a_s * ( audio.overallLevel - m_swellSlow );
    }
    float swell = ( m_swellFast - m_swellSlow ) * 4.f;
    swell = ( swell < 0.f ) ? 0.f : ( swell > 1.f ? 1.f : swell );
    s.swell = swell;

    // The swell as the shaders get it rises and falls at most 0.6 a second.  It is the slow signal the picture's
    // frame may follow (V7d) -- hundreds of scenes put a lens, a zoom, a layer's scale on it -- but as fast minus slow
    // average it rose at up to 2.7 a second where the music came in loud, and fine stripes scaled about the middle ran
    // past the frame's edges in a wagon-wheel flicker (VarveYearBands; 03.12.2026).
    // In calm music it is the loudness in the piece's own range, slower (CalmMusic::m_calmSwell, 24.12.2026): it
    // answers both ways, where the difference above stood at 0 for more than half of a drone.
    m_swellShown = slewToward( m_swellShown, ( swell + s.calm * ( s.calmSwell - swell ) ) * gate, 0.6f, dt );
    m_swellRound += ( m_swellShown - m_swellRound ) * ( 1.f - expf( -dt / CornerSecs ) ); // (corners rounded,
                                                                                          // 04.12.2026)
    audio_fx.swell = m_swellRound;

    // SONG-END dramaturgy: a fade-out is the 6 s loudness average sinking
    // well below the 20 s one while music is still (barely) present.  The
    // envelope rises slowly (never fires on a mere break) and releases
    // fast when the level comes back.
    {
        float a6 = 1.f - expf( -dt / 6.f );
        float a20 = 1.f - expf( -dt / 20.f );
        m_fadeSlow6 += a6 * ( audio.overallLevel - m_fadeSlow6 );
        m_fadeSlow20 += a20 * ( audio.overallLevel - m_fadeSlow20 );
        float ev = 0.f;
        if ( m_fadeSlow20 > 0.08f && audio.musicPresence > 0.25f )
            ev = clampParam( ( m_fadeSlow20 * 0.70f - m_fadeSlow6 )
                                 / ( m_fadeSlow20 * 0.45f + 1e-4f ),
                             0.f, 1.f );
        float rate = ( ev > m_fadeOutEnv ) ? 0.35f : 1.8f;
        m_fadeOutEnv = slewToward( m_fadeOutEnv, ev, rate, dt );
    }
    audio_fx.fadeOut = m_fadeOutEnv;
}

void AudioConditioner::MelodyRing::step( Step &s )
{
    const AudioFeatures &audio = s.audio;
    AudioFeatures       &audio_fx = s.out;
    const float          dt = s.dt;

    // MELODY ring: dominantPitch sampled every 80 ms (~7.7 s window).
    m_melodyAccum += dt;
    if ( m_melodyAccum >= 0.08f )
    {
        m_melodyAccum = fmodf( m_melodyAccum, 0.08f );
        // The TUNE, not the root: the melody's note (above the bass line), 0 while none sounds -- a step per note
        // and a pen-up between phrases, where the smoothed melodyPitch drew a glissando through the drums.
        // After 2 s without a melody the ring carries the harmony instead: the strongest pitch class, in the octave
        // above middle C, while the chroma has a clear peak (over twice its mean of 1/12).  The detector finds a tune
        // in 2 % (a rock song) to 55 % (a pop song) of a track, and the six melody scenes drew an empty page through
        // the rest (17.10.2026).  Gaps between phrases (under 2 s) stay pen-up.
        float note = audio.melodyNote;
        m_noMelodySecs = ( note > 0.f ) ? 0.f : m_noMelodySecs + 0.08f;
        if ( note <= 0.f && m_noMelodySecs > 2.f )
        {
            int   best = 0;
            float best_v = audio.chroma[0];
            for ( int c = 1; c < 12; ++c )
                if ( audio.chroma[c] > best_v )
                {
                    best_v = audio.chroma[c];
                    best = c;
                }
            // Hysteresis: the held class gives way only to one a quarter stronger -- two near-equal classes swapped
            // every 80 ms and drew needles into the ridge lines.
            if ( m_harmClass >= 0 && audio.chroma[m_harmClass] * 1.25f > best_v )
                best = m_harmClass;
            if ( best_v > 2.f / 12.f )
            {
                m_harmClass = best;
                note = tones::melodyScale( 261.63f * std::exp2( static_cast<float>( best ) / 12.f ) );
            }
        }
        m_melody[m_melodyHead] = note;
        m_melodyHead = ( m_melodyHead + 1 ) % 96;
    }
    for ( int i = 0; i < 96; ++i )
        audio_fx.melody[i] = m_melody[i];
    audio_fx.melodyHead = static_cast<float>( m_melodyHead ) / 96.f;
    audio_fx.melodyPhase = clampParam( m_melodyAccum / 0.08f, 0.f, 1.f );
}

void AudioConditioner::Symmetry::step( Step &s )
{
    const AudioFeatures &audio = s.audio;
    AudioFeatures       &audio_fx = s.out;
    const float          dt = s.dt;

    // The kaleidoscope symmetry: the count shown and, when the beat-chosen target differs, the target fading in over
    // SidesFadeSecs -- the shaders draw both counts and cross-fade them (sides, sidesNext, sidesMix).  A target that
    // changes during a fade waits for its end.  (Until 04.12.2026 one eased count, rounded on upload: it stepped
    // through the integers in a third of a second, the whole frame's symmetry another one each step.)
    if ( m_sidesFade <= 0.f && audio.beatSidesHint != m_sidesFrom )
    {
        m_sidesTo = audio.beatSidesHint;
        m_sidesFade = 1e-6f;
    }
    if ( m_sidesFade > 0.f )
    {
        m_sidesFade += dt / SidesFadeSecs;
        if ( m_sidesFade >= 1.f ) // done: the new count is the one shown, nothing fades
        {
            m_sidesFrom = m_sidesTo;
            m_sidesFade = 0.f;
        }
    }
    audio_fx.sidesFrom = m_sidesFrom;
    audio_fx.sidesTo = m_sidesTo;
    audio_fx.sidesMix = m_sidesFade * m_sidesFade * ( 3.f - 2.f * m_sidesFade );
}

void AudioConditioner::Motion::step( Step &s )
{
    const AudioFeatures &audio = s.audio;
    AudioFeatures       &audio_fx = s.out;
    const float          dt = s.dt, gate = s.gate;

    // Global reactivity strength.  All audio-driven MOTION is scaled by this
    // single knob — raise it for a wilder show, lower it for calm.  (Motion is
    // integrated into phases, so larger values stay smooth and never flicker.)
    const float Reactivity = s.ctx.reactivity; // live-tunable (hotkeys)

    // Ease rotation direction between +1/-1 so reversals never snap.  Even
    // an instant flip would now only change the *rate*, not the phase, but
    // easing keeps the velocity change graceful too.
    float dir_target = ( audio.audioFlip >= 0.f ) ? 1.f : -1.f;
    float dir_step = dt * 1.5f;
    if ( dir_step > 1.f )
        dir_step = 1.f;
    m_audioDir += ( dir_target - m_audioDir ) * dir_step;

    // "motion" weights INSTANTANEOUS loudness over the slow arousal mood, so the
    // speed visibly rises and falls WITH the music rather than holding a constant
    // fast spin.  (Earlier this was arousal-dominated → a steady ~0.8 rad/s spin
    // that looked fast but unreactive.)  The loudness term is scaled by the
    // arousal, though: the level is AGC-normalised, so a drone read as loud as
    // a dance track and spun the picture at 60 % of its speed (0.24 against
    // 0.40 rad/s, 16.10.2026).  Within a track the level still drives it; a
    // calm track as a whole turns about 40 % slower, an energetic one ~5 %.
    float motion = 0.25f * audio.arousal + 0.75f * audio.overallLevel * ( 0.55f + 0.45f * audio.arousal );
    // The SPEEDS below follow the music within a third of a second, not from frame to frame (02.12.2026): the level
    // and the flux are per 10-ms block, and the speed of audioAdvance changed by a median 17 % of itself every 50 ms
    // (p99 148 %, a pop song), the rotation's by 16 % (p99 47 %).  The positions never jumped, but the motion jerked --
    // 2,210 shaders slide, scroll and fly with audioAdvance, and on a finely drawn photo it read as trembling.
    m_motionS += ( motion - m_motionS ) * ( 1.f - expf( -dt / 0.35f ) );
    motion = m_motionS;

    // A gentle in-tempo "breathing" from the continuous (PLL) beat phase.
    float beat_breath = 0.5f - 0.5f * cosf( s.beatPhase * 6.2831853f );

    // Rotation angular velocity (rad/s).  The rotation SPEED must change only
    // gradually with the music's overall energy — never jerk on individual
    // beats (the rhythmic accent lives in the corner spotlights now).  So the
    // audio term is a SLOWLY slewed energy envelope (no per-beat spikes) with a
    // small gain, plus a tiny steady drift and a gentle in-tempo breathing.
    float rot_energy_target = 0.50f * motion + 0.35f * audio.spectralFlux;
    m_rotEnergy = slewToward( m_rotEnergy, rot_energy_target, 0.7f, dt ); // ~1.4 s to change
    float rot_rate = m_audioDir * Reactivity * gate
                     * ( 0.06f * motion                    // tiny steady drift
                         + 1.20f * m_rotEnergy             // smooth, clearly-varying audio speed
                         + 0.10f * motion * beat_breath ); // gentle in-tempo breathing
    // Its corners rounded (04.12.2026): the energy envelope is slewed and the gate multiplies it, so the speed began
    // and ended every change at its full pace in one frame -- what turns with audioPhase started and stopped turning
    // as abruptly (the swell and the slow bands lost the same corners this evening).
    m_rotRateR += ( rot_rate - m_rotRateR ) * ( 1.f - expf( -dt / CornerSecs ) );
    m_audioRotPhase += dt * m_rotRateR;

    // Tunnel forward advance: also transient-dominated (flux), with only a
    // whisper of steady loudness, so busy passages surge briefly.  (The
    // harmonic change left it on 16.10.2026: since it measures chord changes
    // at all, it would have pushed the 3D labs' flight -- 1187 shaders ride
    // audioAdvance -- forward on every chord; harmAdvance below carries it.)
    float adv_rate = Reactivity * gate
                     * ( 0.015f + 0.08f * audio.spectralFlux + 0.02f * motion
                         + 0.03f * s.swell );                                // ambient builds surge gently
    m_advRateS += ( adv_rate - m_advRateS ) * ( 1.f - expf( -dt / 0.35f ) ); // a surge, not a jerk (see m_motionS)
    // and its corners rounded (04.12.2026): a one-pole's pace starts at its full rate when its target steps -- at a
    // stop of the music and at its slam-back the 2,210 shaders that fly and scroll with audioAdvance began to slow or
    // to speed in one frame
    m_advRateR += ( m_advRateS - m_advRateR ) * ( 1.f - expf( -dt / CornerSecs ) );
    m_audioAdvance += dt * m_advRateR;
    // KALEIDO_ADVANCE_START (a test): what a long show has gathered by now.  With KALEIDO_TIME_START a late run shows
    // a scene after a day or more -- `time`, `audioAdvance` and `audioRotPhase` all far from zero, where a camera
    // flying on them and a sine hash lose their precision.  The scene clocks (sceneTime, sceneAdvance) stay small.
    static const float AdvanceStart = []
    {
        const char *e = getenv( "KALEIDO_ADVANCE_START" );
        return e ? static_cast<float>( atof( e ) ) : 0.f;
    }();
    if ( !m_advanceStarted )
    {
        m_advanceStarted = true;
        m_audioAdvance += AdvanceStart;
        m_audioRotPhase += AdvanceStart;
    }

    audio_fx.audioRotPhase = static_cast<float>( m_audioRotPhase );
    audio_fx.audioAdvance = static_cast<float>( m_audioAdvance );
    audio_fx.audioRotPhaseD = m_audioRotPhase;
    audio_fx.audioAdvanceD = m_audioAdvance;
}

void AudioConditioner::Harmony::step( Step &s )
{
    const AudioFeatures &audio = s.audio;
    AudioFeatures       &audio_fx = s.out;
    const float          dt = s.dt, gate = s.gate;

    // Harmonic change: the analyzer's spike above its floor (0.3: a held
    // drone reads ~0.02, the noise of real music up to ~0.4), held at its
    // peak and released over ~1.2 s, rising over ~0.4 s: a chord change is a
    // soft swell of a second or two, never a flicker (a typical one peaks at
    // ~0.6; a melody moving over a held chord counts about half as much).
    // Integrated, it is the harmony's advance (~1 per typical chord change,
    // Tools/make_chord_wav.py) -- what a scene adds to a phase, which the
    // envelope itself must never be: a pulse added to a phase moves the
    // picture forward and snaps it back.
    {
        float h = ( audio.harmonicChange - 0.3f ) / 0.5f;
        h = h < 0.f ? 0.f : ( h > 1.f ? 1.f : h );
        // A drone's chord changes stay under that floor (its strongest 0.30): there the change counts against its own
        // peak (24.12.2026), at a third: a scene's phase goes about 5 on a minute, twice what a dance track's does.
        h = fmaxf( h, s.calm * 0.3f * s.chordNow );
        m_harmEnv = fmaxf( m_harmEnv * expf( -dt / 1.2f ), h );
        m_harmSmooth = slewToward( m_harmSmooth, m_harmEnv, 2.5f, dt );
        m_harmAdvance += dt * m_harmSmooth * gate / HarmPerChord;
    }
    audio_fx.harmonicChange = m_harmSmooth * gate;
    audio_fx.harmAdvance = static_cast<float>( m_harmAdvance );
    audio_fx.harmAdvanceD = m_harmAdvance;

    // The chroma slowed to ~1.2 s, for shapes that take their form from the harmony: the analyzer's own ~0.5 s
    // follows a chord change within a few frames, and Harmonograph's figure, weighing its intervals by it, turned
    // into the next one in a single frame (jump screening, 02.12.2026).
    {
        const float k = 1.f - expf( -dt / 1.2f );
        for ( int i = 0; i < 12; ++i )
        {
            m_chromaSlow[i] += ( audio.chroma[i] - m_chromaSlow[i] ) * k;
            audio_fx.chromaSlow[i] = m_chromaSlow[i];
        }
    }
    // the pitch classes through a stage of 0.2 s (AudioFeatures::chromaVis)
    const float kc = 1.f - expf( -dt / 0.2f );
    for ( int i = 0; i < 12; ++i )
    {
        m_chromaVis[i] += ( audio_fx.chroma[i] - m_chromaVis[i] ) * kc;
        audio_fx.chromaVis[i] = m_chromaVis[i];
    }

    // Key colour: slew the chroma hue AROUND the colour circle (shortest
    // way, max ~20 deg/s) so key changes glide instead of jumping the
    // global palette from one frame to the next.
    //
    // The result is deliberately NOT wrapped back into [0, 1) and NOT
    // scaled by the gate.  About 800 shaders use audioChromaHue as an angle
    // in RADIANS (imgPalette's `ang = audioChromaHue + ...`, hueRot(c, h),
    // sin(h)), not in turns: a value that wraps from 0.999 to 0.0 turned
    // their palette by a whole radian (57 deg) in one frame, every time the
    // key hue crossed C -- and a key near C crosses back and forth.
    // Multiplying by the gate pulled the hue toward 0 whenever the music
    // thinned out, another colour sweep with no musical cause.  Unwrapped,
    // every consumer stays continuous: the radian users see a smooth angle,
    // the turn users (fract(h), cos(2*pi*h)) see the same colour as before.
    // The net winding of a key walk is small, so the value stays O(1..10).
    {
        float d = audio.chromaHue - m_chromaHueSlew;
        d -= floorf( d + 0.5f ); // shortest way, [-0.5, 0.5)
        float max_step = 0.055f * dt;
        if ( d > max_step )
            d = max_step;
        if ( d < -max_step )
            d = -max_step;
        m_chromaHueSlew += d;
    }
    audio_fx.chromaHue = m_chromaHueSlew;
}

void AudioConditioner::Pulses::step( Step &s )
{
    follow( s );
    publish( s );
    s.kick = m_kickSmooth;
    s.downbeat = m_downbeatSmooth;
}

void AudioConditioner::Drive::step( Step &s )
{
    // Until December the clocks of the scenes followed the spectral flux of every block and jerked; then they were
    // smoothed (Motion) until nothing of the music was left in them: measured on 27.12.2026, the flow of the picture
    // after a kick was 1.02 times that before it, in the median of 51 scenes ("I hardly perceive any movement by the
    // music").  Now every hit pushes the scene's own motion on and it slows down until the next one: always forward,
    // its speed without a jump, and on average as fast as before.
    AudioFeatures &f = s.out;
    const float    dt = s.dt, raw[3] = { s.audio.onsetKick, s.audio.onsetSnare, s.audio.onsetHat };
    const float    release[3] = { 0.20f, 0.17f, 0.11f }, weight[3] = { 1.f, 0.7f, 0.3f };
    float          drums = 0.f;
    for ( int i = 0; i < 3; ++i )
    {
        m_hit[i] = std::max( m_hit[i] * std::exp( -dt / release[i] ), std::min( raw[i], 1.f ) );
        drums += weight[i] * m_hit[i];
    }
    const float notes = f.chordPulse + 0.8f * f.strikePulse + 0.4f * f.timbrePulse;
    const float hit = std::min( drums, 1.4f ) + s.calm * ( notes - std::min( drums, 1.4f ) );
    m_push += ( hit - m_push ) * ( 1.f - std::exp( -dt / 0.03f ) );

    const float pace = 0.20f + 0.25f * f.overallLevel + 1.9f * m_push + 0.5f * f.swell;
    m_mean += ( pace - m_mean ) * ( 1.f - std::exp( -dt / 5.f ) );
    m_loud += ( f.overallLevel - m_loud ) * ( 1.f - std::exp( -dt / 2.5f ) );
    const float with = std::clamp( pace / std::max( m_mean, 0.3f ), 0.15f, 4.f ) * ( 0.65f + 0.75f * m_loud );
    f.drive = 0.6f + s.gate * ( with - 0.6f ); // speech and silence: the scene goes on by itself, slowly
}

void AudioConditioner::Pulses::follow( const Step &s )
{
    const AudioFeatures &audio = s.audio;
    const float          dt = s.dt;

    // Peak-hold + exponential-release envelopes for the transient pulses.
    // The analyzer's raw pulses decay at audio-block rate (gone in ~60 ms):
    // the rise-limited smoothing below could never reach the peak before the
    // target collapsed, which flattened every beat to a barely-visible blip.
    // Holding the peak and releasing exponentially gives the slew a stable
    // target — beats now rise to their FULL strength and breathe out.
    m_beatEnv = fmaxf( m_beatEnv * expf( -dt / 0.30f ), audio.beatDecay );
    m_onsetEnv = fmaxf( m_onsetEnv * expf( -dt / 0.22f ), audio.onsetStrength );
    m_downbeatEnv = fmaxf( m_downbeatEnv * expf( -dt / 0.45f ), s.accent );
    // Instrument-separated onsets: same peak-hold treatment, with releases
    // matched to the instrument (kick booms, hats snap).
    m_kickEnv = fmaxf( m_kickEnv * expf( -dt / 0.24f ), audio.onsetKick );
    m_snareEnv = fmaxf( m_snareEnv * expf( -dt / 0.20f ), audio.onsetSnare );
    m_hatEnv = fmaxf( m_hatEnv * expf( -dt / 0.14f ), audio.onsetHat );

    // Tempo-locked pulse: when the rhythm is confidently periodic, blend a
    // pulse derived from the CONTINUOUS beat phase into the beat target — the
    // visible pulse then sits exactly on the tempo grid and keeps pulsing
    // through the occasional missed kick (detection gaps no longer stutter
    // the rhythm).  Its rise (~1/4 beat) is inherently slower than the slew
    // limit, so photosensitivity safety is unaffected.
    float conf = ( audio.rhythmStrength - 0.40f ) / 0.40f;
    conf = ( conf < 0.f ) ? 0.f : ( conf > 1.f ? 1.f : conf );
    float tri = 1.f - 2.f * fminf( s.phaseLead, 1.f - s.phaseLead );
    float phase_pulse = tri * tri * tri; // narrow pulse peaked ON the grid
    float beat_target = fmaxf( m_beatEnv, 0.8f * conf * phase_pulse );

    // Slew-limit the visible values (photosensitive-safety: a rise to full
    // takes >= ~150 ms, never a single frame).  The envelopes' exponential
    // release is slower than the fall slew, so the decay stays smooth.
    m_audioBeatSmooth = slewToward( m_audioBeatSmooth, beat_target, 6.0f, dt );
    m_onsetSmooth = slewToward( m_onsetSmooth, m_onsetEnv, 7.0f, dt );
    m_downbeatSmooth = slewToward( m_downbeatSmooth, m_downbeatEnv, 5.0f, dt );
    m_kickSmooth = slewToward( m_kickSmooth, m_kickEnv, 7.0f, dt );
    m_snareSmooth = slewToward( m_snareSmooth, m_snareEnv, 7.0f, dt );
    m_hatSmooth = slewToward( m_hatSmooth, m_hatEnv, 8.0f, dt );
}

void AudioConditioner::Pulses::publish( Step &s )
{
    const AudioFeatures &audio = s.audio;
    AudioFeatures       &audio_fx = s.out;
    const float          dt = s.dt, gate = s.gate;

    audio_fx.beatDecay = m_audioBeatSmooth * gate;
    audio_fx.onsetStrength = m_onsetSmooth * gate;
    audio_fx.downbeat = m_downbeatSmooth * gate;
    // A drum hit is part of a beat.  Without a steady rhythm the instrument
    // onsets still fire -- the kick detector compares against its own running
    // average, so on an ambient piece every swell of the bass is a "kick", 13
    // to 34 % of the time (16.10.2026) -- and 1050 shaders flash their light
    // with audioKick.  There they count at 35 %; with a rhythm, in full.
    {
        float r = ( audio.rhythmStrength - 0.15f ) / 0.30f;
        r = r < 0.f ? 0.f : ( r > 1.f ? 1.f : r );
        m_drumGate = slewToward( m_drumGate, 0.35f + 0.65f * r * r * ( 3.f - 2.f * r ), 1.0f, dt );
    }
    audio_fx.onsetKick = m_kickSmooth * gate * m_drumGate;
    audio_fx.onsetSnare = m_snareSmooth * gate * m_drumGate;
    audio_fx.onsetHat = m_hatSmooth * gate * m_drumGate;
    // The drum envelopes as the shaders' light gets them: one more stage of 50 ms (AudioFeatures::kickVis).
    {
        const float  k = 1.f - expf( -dt / 0.05f );
        const float  raw[6] = { audio_fx.onsetKick, audio_fx.onsetSnare, audio_fx.onsetHat,
                                audio_fx.beatDecay, audio_fx.onsetStrength, audio_fx.downbeat };
        float *const vis[6] = { &audio_fx.kickVis, &audio_fx.snareVis, &audio_fx.hatVis,
                                &audio_fx.beatVis, &audio_fx.onsetVis, &audio_fx.downbeatVis };
        // ... times the preset's and the user's light on the drums (Context::drumLight, 03.12.2026): one place for
        // what the rounds before had to turn down shader by shader.  Within 0..1 whatever the factor.
        const float light = std::max( s.ctx.drumLight, 0.f );
        for ( int i = 0; i < 6; ++i )
        {
            m_drumVis[i] += ( raw[i] - m_drumVis[i] ) * k;
            *vis[i] = std::min( m_drumVis[i] * light, 1.f );
        }
        // Calm music has no drums: what the shaders' light calls kick, snare and hi-hat follows the harmony, the
        // notes that begin and the changes of the timbre there (24.12.2026) -- some 1,500 scenes light something with
        // audioKick, and over a drone it was dark but for false kicks.  They rise over half a second: the root of
        // the drums' factor, so that a calm preset's 0.5 leaves seven tenths of them, and 0 none.
        const float soft = sqrtf( std::min( light, 1.f ) );
        audio_fx.kickVis += s.calm * ( soft * audio_fx.chordPulse - audio_fx.kickVis );
        audio_fx.snareVis += s.calm * ( soft * audio_fx.strikePulse - audio_fx.snareVis );
        audio_fx.hatVis += s.calm * ( soft * audio_fx.timbrePulse - audio_fx.hatVis );
        audio_fx.onsetVis += s.calm * ( soft * audio_fx.strikePulse - audio_fx.onsetVis );
    }
}

void AudioConditioner::Chase::step( const Step &s )
{
    const AudioFeatures &audio = s.audio;
    const float          dt = s.dt, gate = s.gate;

    // Colour-chase phase: the target advances a quarter-turn on each fresh onset (music-gated), so the corner cones
    // light up in sequence (a chase / Lauflicht).  The lamps follow it, a quarter turn in about 200 ms and never
    // faster than 1.25 turns/s: stepped, as it was, the old corner fell and the new one rose in the same frame -- a
    // jump in the brightness of a large corner area.  Unwrapped until both are past a whole turn, so the wrap never
    // runs backwards; a run of onsets queues at most half a turn ahead.
    float onset_gated = audio.onsetStrength * gate;
    if ( onset_gated > 0.30f && m_prevChaseOnset <= 0.15f )
        m_chaseTarget = std::min( m_chaseTarget + 0.25f, m_chasePhase + 0.5f );
    m_prevChaseOnset = onset_gated;
    {
        const float cap = 1.25f * dt;
        m_chasePhase += std::clamp( ( m_chaseTarget - m_chasePhase ) * ( 1.f - expf( -dt / 0.07f ) ), -cap, cap );
        if ( m_chasePhase >= 1.f )
        {
            m_chasePhase -= 1.f;
            m_chaseTarget -= 1.f;
        }
    }
}

void AudioConditioner::Descriptors::step( Step &s )
{
    const AudioFeatures &audio = s.audio;
    AudioFeatures       &audio_fx = s.out;
    const float          dt = s.dt, gate = s.gate;

    m_audioLevelSmooth = slewToward( m_audioLevelSmooth, audio.overallLevel, 3.0f, dt );
    m_audioFluxSmooth = slewToward( m_audioFluxSmooth, audio.spectralFlux, 3.0f, dt );
    audio_fx.overallLevel = ( m_audioLevelSmooth + s.calm * ( s.levelWide - m_audioLevelSmooth ) ) * gate;
    audio_fx.spectralFlux = m_audioFluxSmooth * gate;
    audio_fx.stereoWidth = audio.stereoWidth * gate;
    audio_fx.buildUp = audio.buildUp * gate;

    // Spectral spread, the timbre's width: 268 shaders scale a warp or a whole
    // map with it (the 2D chain lab five of its global maps), so it may only
    // breathe -- the analyzer's own average is ~0.2 s, and the picture's scale
    // wobbled with every chord.  ~1.5 s here; the analysis keeps the fast one.
    if ( m_spreadSmooth < 0.f )
        m_spreadSmooth = audio.spectralSpread;
    m_spreadSmooth += ( audio.spectralSpread - m_spreadSmooth ) * ( 1.f - expf( -dt / 1.5f ) );
    if ( gate > 0.3f )
        m_rangeSpread.follow( m_spreadSmooth, dt );
    audio_fx.spectralSpread = m_spreadSmooth
                              + s.calm * ( m_rangeSpread.widened( m_spreadSmooth, 0.36f, 3.f ) - m_spreadSmooth );

    // Mood signals collapse to neutral (0.5 / 0) as music fades out.  The valence is a mood as well, but a third of it
    // is the consonance (1 - roughness) of the last ~0.14 s: it moved by 0.06 .. 0.10 in half a second (a quarter of
    // its range in one case in twenty, seven real tracks), and some 2,100 shaders set their saturation with it
    // (mix( grey, colour, 0.55 + 0.45 * audioValence )) -- the colour breathed with every chord.  ~1.5 s, like the
    // arousal (02.12.2026).
    if ( m_valenceSmooth < 0.f )
        m_valenceSmooth = audio.valence;
    m_valenceSmooth += ( audio.valence - m_valenceSmooth ) * ( 1.f - expf( -dt / 1.5f ) );
    if ( gate > 0.3f )
        m_rangeValence.follow( m_valenceSmooth, dt );
    const float valence = m_valenceSmooth
                          + s.calm * ( m_rangeValence.widened( m_valenceSmooth, 0.50f, 2.f ) - m_valenceSmooth );
    audio_fx.valence = 0.5f + ( valence - 0.5f ) * gate;
    // The arousal is a mood, but 30 % of it is the spectral flux of the last ~0.1 s: a scene that melts a crystal or
    // spreads a swarm with it trembled with every frame (ChargedDustCrystal, the jump screening of 02.12.2026).  The
    // shaders get it over ~1.5 s, like the spread.
    if ( m_arousalSmooth < 0.f )
        m_arousalSmooth = audio.arousal;
    m_arousalSmooth += ( audio.arousal - m_arousalSmooth ) * ( 1.f - expf( -dt / 1.5f ) );
    audio_fx.arousal = 0.5f + ( m_arousalSmooth - 0.5f ) * gate;
    // The flatness (noise against tone) over ~0.4 s.  The analyser's is averaged over ~0.14 s and on a busy mix still
    // moves by a fifth of its range from one frame to the next; TunnelPlain shapes its bore with it, and 0.1 / r made
    // that the tunnel's texture flickering back and forth at half the frame rate (the catalogue bench, 03.12.2026).
    // Nine more scenes shape a curtain, a clump or a line's width with it.
    if ( m_flatSmooth < 0.f )
        m_flatSmooth = audio.spectralFlatness;
    m_flatSmooth += ( audio.spectralFlatness - m_flatSmooth ) * ( 1.f - expf( -dt / 0.4f ) );
    audio_fx.spectralFlatness = m_flatSmooth;

    const float centroid = audio.spectralCentroid + s.calm * ( s.centroidWide - audio.spectralCentroid );
    audio_fx.spectralCentroid = 0.5f + ( centroid - 0.5f ) * gate;

    // The roughness (beating partials) follows every note within ~0.14 s: on seven real tracks it moved by 0.1 in half
    // a second as a rule and by 0.3 .. 0.43 in one case in twenty, ten times as fast as the spread.  183 shaders scale
    // a warp, a ripple, a spatial frequency or a scatter with it (BandLab's shear, warp = 1.5 * ( 1 + 0.55 * rough )):
    // the shape wobbled with the notes.  The shaders get it over ~1.5 s, like the spread (02.12.2026).
    if ( m_roughSmooth < 0.f )
        m_roughSmooth = audio.roughness;
    m_roughSmooth += ( audio.roughness - m_roughSmooth ) * ( 1.f - expf( -dt / 1.5f ) );
    if ( gate > 0.3f )
        m_rangeRough.follow( m_roughSmooth, dt );
    audio_fx.roughness = ( m_roughSmooth
                           + s.calm * ( m_rangeRough.widened( m_roughSmooth, 0.60f, 2.f ) - m_roughSmooth ) )
                         * gate;
    audio_fx.sharpness = audio.sharpness * gate;
    audio_fx.deltaPitch = audio.deltaPitch * gate;
}

void AudioConditioner::Drop::step( Step &s )
{
    const AudioFeatures &audio = s.audio;
    AudioFeatures       &audio_fx = s.out;
    const Context       &ctx = s.ctx;
    const float          dt = s.dt, gate = s.gate;

    // The DJ-stop slam-back rides the same "hit" channel as a drop
    // (camera punch + shake + the shaders' audioDrop uniform).
    audio_fx.dropPulse = std::max( audio.dropPulse, audio.breakSlam ) * gate;

    // Dev hook KALEIDO_FORCE_DROP=<sec>: injects one synthetic drop (counter
    // + pulse) at the given global time - makes the whole drop chain
    // (cut/shatter, rewind race, streaks) deterministically testable without
    // having to hit the detector.
    if ( m_forceDropAt < -1.f )
    {
        const char *fd = getenv( "KALEIDO_FORCE_DROP" );
        m_forceDropAt = fd ? static_cast<float>( atof( fd ) ) : -1.f;
    }
    if ( m_forceDropAt >= 0.f && ctx.globalTime >= m_forceDropAt )
    {
        ++m_fakeDrops;
        m_fakePulse = 1.f;
        m_forceDropAt = -1.f;
        fprintf( stderr, "FORCED DROP (t=%.1fs)\n", ctx.globalTime );
    }
    m_fakePulse *= expf( -dt / 0.5f );
    audio_fx.dropPulse = std::max( audio_fx.dropPulse, m_fakePulse );
    // The hit rises like every other visible envelope, over about 150 ms, never in one frame (02.12.2026): the
    // analyser sets it to 1 at once, and 63 shaders light with it -- AnglerfishAbyss' lamp went 3.5 times as bright
    // in a single frame, in Ambient on a drop the detector merely thought it heard.  The cut on the drop is the
    // drop counter's, not this pulse's.
    m_dropSmooth = slewToward( m_dropSmooth, audio_fx.dropPulse, 7.0f, dt );
    audio_fx.dropPulse = m_dropSmooth;
    m_dropVis += ( m_dropSmooth - m_dropVis ) * ( 1.f - expf( -dt / 0.05f ) );      // AudioFeatures::dropVis
    audio_fx.dropVis = std::min( m_dropVis * std::max( ctx.dropFlash, 0.f ), 1.f ); // (Context::dropFlash)
    // The drop for shapes (AudioFeatures::dropSlow, 03.12.2026): two more stages of 0.15 s, so it starts with no
    // slope and takes half a second to come up.  44 vertex stages put a position on a fast value, a dozen of them on
    // the drop -- OrbitalDrop's orbits closed from 61 units to 6 within five frames.
    {
        const float k = 1.f - expf( -dt / 0.15f );
        m_dropSlowA += ( audio_fx.dropVis - m_dropSlowA ) * k;
        m_dropSlowB += ( m_dropSlowA - m_dropSlowB ) * k;
        audio_fx.dropSlow = m_dropSlowB;
    }

    s.drops = audio.dropCount + m_fakeDrops;
}

void AudioConditioner::Camera::step( const Step &s )
{
    const AudioFeatures &audio = s.audio;
    const AudioFeatures &audio_fx = s.out;
    const Context       &ctx = s.ctx;
    const float          dt = s.dt, gate = s.gate;

    // ---- Virtual camera (global "Regie" layer, applied in the present
    // pass): micro drift keeps every effect subtly "filmed"; the downbeat
    // punches in and releases; the bar rolls the frame gently; a build-up
    // slowly tightens the shot; kicks add a tiny shake and a DROP hits
    // hard.  All terms are either slew-limited envelopes or fixed-
    // frequency oscillations — no phase remapping, no flicker.
    // Downbeat punch AND kick shake damped (user feedback: the beat
    // reaction, the pulsing in particular, was too present) - the drop
    // hit (1.1*dropPulse further down, 0.010*dropPulse in the shake)
    // deliberately stays strong, that is the dramatic moment; only the
    // constant PER-BEAT pumping gets quieter.
    if ( s.downbeatTick )
        m_camPunch = std::max( m_camPunch, 0.13f + 0.16f * s.downbeat );
    m_camPunch *= expf( -dt / 0.35f );
    // The LAST beat-motion channel found in the hunt for "the models
    // still twitch": this virtual camera punches ~1.6% zoom on every
    // downbeat, plus kick shake and bar sway -- measured as a 3 px
    // beat-periodic edge hop on a loaded model's silhouette after every
    // in-scene coupling was gone. On abstract scenes the punch IS the
    // look; on a solid object it pumps the object. Damped, not zeroed:
    // drops still land.
    // calmMotion (settings, default on): the virtual camera does not move
    // at all -- no punch, no shake, no sway, no drift, no gate-weave.  A
    // whole-frame motion that is not the scene's own travel makes some
    // viewers ill (gaming sickness); rule V7d applies to the host too.
    const float mesh_calm = ctx.calm ? 0.f : 1.f - 0.85f * ctx.meshUp;
    float       punch = ( m_camPunch + 1.1f * audio_fx.dropPulse ) * mesh_calm;
    float       zoom = 1.f + ( ctx.calm ? 0.f : 0.045f * audio_fx.buildUp * audio_fx.buildUp )
                       + 0.055f * punch;
    float       sway = 0.010f * sinf( 6.2831853f * audio_fx.barPhase )
                       * audio.rhythmStrength * gate * mesh_calm;
    float       shake_amp = ( 0.0022f * s.kick * gate
                              + 0.010f * audio_fx.dropPulse )
                            * mesh_calm;
    // Gate weave: the fine 24 fps jitter of a film print in the projector
    // - discrete, tiny offsets per "film frame" (no audio factor on
    // absolute time, only a wall-time hash).
    float film = floorf( cycledTime( ctx.globalTime ) * 24.f );
    float wvx = ( sinf( film * 12.9898f ) * 43758.5453f );
    wvx = ( wvx - floorf( wvx ) - 0.5f ) * 0.0012f;
    float wvy = ( sinf( film * 78.2330f ) * 12543.8530f );
    wvy = ( wvy - floorf( wvy ) - 0.5f ) * 0.0012f;
    float ox = 0.0030f * sinf( turning( ctx.globalTime, 0.23 ) ) + wvx
               + shake_amp * sinf( turning( ctx.globalTime, 39.7 ) );
    float oy = 0.0030f * cosf( turning( ctx.globalTime, 0.17 ) ) + wvy
               + shake_amp * cosf( turning( ctx.globalTime, 31.3 ) );
    if ( ctx.calm )
    {
        ox = 0.f;
        oy = 0.f;
    }
    // The zoom must always pay for the offset + rotation so no edge
    // ever samples outside the frame.  The 2.5D parallax shifts near
    // structures up to 1.8x more than the frame itself - the coverage
    // factor grows with it (the slew's previous-frame value suffices).
    float need = ( fabsf( ox ) + fabsf( oy ) ) * ( 1.f + 1.8f * ctx.trailDepth3D )
                 + 0.62f * fabsf( sway );
    zoom = std::max( zoom, 1.f + 2.4f * need );
    m_camZoom = zoom;
    m_camRot = sway;
    m_camOffX = ox;
    m_camOffY = oy;
}

void AudioConditioner::Direction::step( const Step &s )
{
    // ---- Zeit-Regie: Drop-Rewind, Break-Scrub, Zeitecho, Atem-anhalten --
    rewind( s );
    breathe( s );
    shockwave( s );
    // Dev hook KALEIDO_REGIE_TEST: a fixed 12 s pattern (3 s echo, 3 s
    // breath, 2 s rewind scrub, the rest live) for deterministic frame
    // probes of the time direction without real drops/build-ups.
    static int regie_test = -1;
    if ( regie_test < 0 )
        regie_test = getenv( "KALEIDO_REGIE_TEST" ) ? 1 : 0;
    if ( regie_test )
        testPattern( cycledTime( s.ctx.globalTime ) );
}

void AudioConditioner::Direction::rewind( const Step &s )
{
    const AudioFeatures &audio = s.audio;
    const Context       &ctx = s.ctx;
    const float          dt = s.dt, gate = s.gate;

    // Drop rewind race: on ~40% of the drops the display jumps 1.6 s into
    // the past and visibly catches up in ~0.5 s - the tape catch-up lands
    // exactly on the drop hit.
    const int drop_count_now = s.drops;
    if ( m_lastDropSeen < 0 )
        m_lastDropSeen = drop_count_now;
    if ( drop_count_now > m_lastDropSeen )
    {
        m_lastDropSeen = drop_count_now;
        // calmMotion: the rewind race is a cut back in time -- off.
        if ( !ctx.calm && gate > 0.5f && ( rand() % 100 ) < 40 )
        {
            m_rewindBack = 1.6f;
            m_rewindRace = true;
        }
    }
    // DJ stop: while the music holds its breath, the picture scrubs
    // backwards (at most ~2.8 s of ring depth); the slam-back snaps it
    // back to live at a high rate.
    if ( !ctx.calm && audio.breakHold > 0.5f && !m_rewindRace )
        m_rewindBack = std::min( m_rewindBack + 1.5f * dt, 2.8f );
    else if ( m_rewindBack > 0.f )
    {
        float rate = m_rewindRace ? 3.2f : 6.0f;
        m_rewindBack -= rate * dt;
        if ( m_rewindBack <= 0.f )
        {
            m_rewindBack = 0.f;
            m_rewindRace = false;
        }
    }
    // Switch the visibility fast but not hard (12/s slew); the END of the
    // race stays a crisp cut back to live.
    float rm_target = ( m_rewindBack > 0.02f ) ? 1.f : 0.f;
    m_rewindMixSm = slewToward( m_rewindMixSm, rm_target, 12.f, dt );
}

void AudioConditioner::Direction::breathe( const Step &s )
{
    const AudioFeatures &audio = s.audio;
    const AudioFeatures &audio_fx = s.out;
    const Context       &ctx = s.ctx;
    const float          dt = s.dt, gate = s.gate;

    // Held breath: only the upper half of the build-up counts - a normal
    // groove should not keep desaturating the picture.
    float b_target = std::max( 0.f, std::min( 1.f,
                                              ( audio.buildUp - 0.5f ) * 2.2f ) )
                     * gate;
    // ... and the drop lets it go (the user's decision of 27.11.2026).
    // The depth effects' tension arc (tensionArc() in FX/FxDepth*.frag
    // and the three others) clears 0.25-0.5 s after the hit with an
    // envelope read off the decaying drop pulse; the breath's target takes
    // the same envelope, so the whole picture opens with the depth instead
    // of a second later, when the build-up has fallen.  The pulse jumps
    // 0 -> 1 at the hit and the envelope maps both to 0: no step.  The
    // slew (2.5/s) still bounds how fast the picture brightens.
    // KALEIDO_BREATH_DROP=0: the breath follows the build-up alone.
    static const bool BreathDrop = !getenv( "KALEIDO_BREATH_DROP" )
                                   || atoi( getenv( "KALEIDO_BREATH_DROP" ) ) != 0;
    float             breath_target = b_target;
    float             drop_open = 1.f; // 1 = held; 0 in the window after a drop
    if ( BreathDrop )
    {
        const float p = audio_fx.dropPulse;
        float       hi = std::max( 0.f, std::min( 1.f, ( p - 0.45f ) / 0.35f ) );
        float       lo = std::max( 0.f, std::min( 1.f, ( p - 0.0005f ) / 0.0295f ) );
        hi = hi * hi * ( 3.f - 2.f * hi ); // smoothstep( 0.45, 0.8, p )
        lo = lo * lo * ( 3.f - 2.f * lo ); // smoothstep( 0.0005, 0.03, p )
        drop_open = 1.f - ( 1.f - hi ) * lo;
        breath_target *= drop_open;
    }
    m_breathSm = slewToward( m_breathSm, breath_target, 2.5f, dt );

    // CinemaScope letterbox: the bars CREEP in during the build-up
    // (0.8/s - one notices only late that the picture narrows) and tear
    // open abruptly on the drop (12/s).  Until 27.11.2026 they did not: the target was the build-up alone, which
    // is still high at the hit, so the bars stayed for the second the build-up takes to fall.  Now the target
    // takes the breath's drop envelope (the user's decision of 27.11.2026) and the fast rate holds as long as
    // that envelope does.  KALEIDO_LETTER_DROP=0: the target as before.
    {
        static const bool LetterDrop = !getenv( "KALEIDO_LETTER_DROP" )
                                       || atoi( getenv( "KALEIDO_LETTER_DROP" ) ) != 0;
        const float       lb_open = LetterDrop ? drop_open : 1.f;
        const float       lb_target = b_target * lb_open;
        // calmMotion: the bars never snap, they only creep (2/s).
        float lb_rate = ( ( audio_fx.dropPulse > 0.4f || lb_open < 0.999f ) && !ctx.calm )
                            ? 12.f
                            : ( lb_target > m_letterSm ? 0.8f : 2.0f );
        m_letterSm = slewToward( m_letterSm, lb_target, lb_rate, dt );
    }
}

void AudioConditioner::Direction::shockwave( const Step &s )
{
    const AudioFeatures &audio_fx = s.out;
    const Context       &ctx = s.ctx;
    const float          dt = s.dt, gate = s.gate;

    // Bass shockwave: every strong kick starts a distortion ring in the
    // centre (small), a drop a big one.  Pure displacement, no brightness
    // - harmless for photosensitivity.
    {
        bool kick_edge = ( s.kick > 0.55f && m_prevShockKick <= 0.55f );
        bool drop_edge = ( audio_fx.dropPulse > 0.85f && m_prevShockDrop <= 0.85f );
        m_prevShockKick = s.kick;
        m_prevShockDrop = audio_fx.dropPulse;
        // calmMotion: no displacement wave through the picture, on any hit.
        if ( ctx.calm )
        { /* shockAmp decays to nothing below */
        }
        else if ( drop_edge )
        {
            m_shockR = 0.f;
            m_shockAmp = 0.030f;
        }
        else if ( kick_edge && gate > 0.5f )
        {
            m_shockR = 0.f;
            m_shockAmp = std::max( m_shockAmp, 0.011f );
        }
        m_shockR += dt * 1.7f;
        m_shockAmp *= expf( -dt / 0.30f );
    }
}

void AudioConditioner::Notes::step( Step &s )
{
    static_assert( AudioFeatures::Notes == ScoreNotes::MaxNotes, "a place for each note" );
    static_assert( AudioFeatures::NoteNumbers == 4 * AudioFeatures::Notes, "four numbers for each" );
    if ( s.ctx.notes )
        s.out.noteCount = s.ctx.notes->shaderNotes( s.out.notes );
}

void AudioConditioner::ToldLayers::step( Step &s )
{
    const ScoreNotes *notes = s.ctx.notes;
    const float       share = notes ? notes->layerPresence() : 0.f;
    if ( share <= 0.f )
        return;
    static_assert( AudioFeatures::SoundLayerPlaces == ScoreNotes::MaxLayers, "a place for each layer" );
    AudioFeatures &out = s.out;
    for ( int i = 0; i < AudioFeatures::SoundLayerPlaces; ++i )
    {
        const ScoreNotes::Layer &l = notes->layerAt( i );
        out.soundLayerLevel[i] += share * ( l.level - out.soundLayerLevel[i] );
        // a free place has no level, and nothing to say about the rest
        out.soundLayerBright[i] += share * l.held * ( l.bright - out.soundLayerBright[i] );
        out.soundLayerTonal[i] += share * l.held * ( l.tonal - out.soundLayerTonal[i] );
    }
}

void AudioConditioner::Direction::testPattern( float globalTime )
{
    float ph = fmodf( globalTime, 12.f );
    m_echoOverride = ( ph < 3.f ) ? 0.40f : 0.f;
    m_breathSm = ( ph >= 3.f && ph < 6.f ) ? 1.f : 0.f;
    m_letterSm = m_breathSm; // the bars follow the breath
    if ( ph >= 6.0f && ph < 6.4f && m_shockR > 1.f )
    {
        m_shockR = 0.f;
        m_shockAmp = 0.03f;
    } // 1 Welle pro Zyklus
    if ( ph >= 7.f && ph < 9.f )
    {
        m_rewindBack = 1.5f;
        m_rewindMixSm = 1.f;
    }
    else if ( ph >= 9.f && ph < 9.5f )
    {
        m_rewindBack = 0.f;
        m_rewindMixSm = 0.f;
    }
}
