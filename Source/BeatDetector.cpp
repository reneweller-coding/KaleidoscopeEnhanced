/*****************************************************************************\
 *                              BeatDetector
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Implementation of the kick and onset detection, the beat-or-drone classifier and the track change.
 *
 *  @author René Weller
 */

#include "BeatDetector.h"

#include <algorithm>
#include <cstdlib>

void BeatDetector::process( AudioFrame &frame )
{
    kick( frame );
    classify( frame );
    pulse( frame );
    trackChange( frame );
    symmetry( frame );
}

void BeatDetector::kick( AudioFrame &frame )
{
    // ---- Beat detection on combined sub_bass + bass (linear RMS) ----
    // Beat detection intentionally stays in linear domain (more sensitive
    // to energy transients than dB). Combined sub+bass catches both:
    //   - Electronic kick drums (body in 60-150 Hz)
    //   - Dark ambient sub-bass pulses (modulation in 20-60 Hz)
    // Uses the RAW per-block RMS, NOT the display-smoothed bands: the smoothed
    // release kept the level high between kicks, crushing the peak/background
    // contrast to ~1.9x — any ambient-raised threshold then missed real kicks
    // entirely (measured: 4 of 32 kicks detected on a plain 120 BPM pattern).
    // Raw RMS falls to ~0 between kicks -> contrast 5-10x, so real kicks clear
    // the threshold while slow drone wobble still stays below it.
    float beat_band = frame.rms[AudioFrame::SubBass] * 0.35f + frame.rms[AudioFrame::Bass] * 0.65f;

    m_bassHistory[m_histIdx] = beat_band;
    m_histIdx = ( m_histIdx + 1 ) % HistoryLen;

    float hist_mean = 0.f;
    for ( float v : m_bassHistory )
        hist_mean += v;
    hist_mean /= static_cast<float>( HistoryLen );

    bool  is_beat = false;
    float beat_str = 0.f;

    // Ambient-adaptive beat threshold.
    // Beat music (ambientFactor≈0): threshold = 1.5× hist_mean  (normal sensitivity).
    // Drone music (ambientFactor≈1): threshold = 4.5× hist_mean  (requires a true
    // transient 3× above the drone level — small sustain fluctuations never qualify).
    // This is the primary defence against false beats on Köner / Lustmord / Heemann.
    // (The factor is the last block's: classify() comes after.)
    const float dyn_thresh = BeatThresholdRatio + m_ambientFactor * 3.0f;

    if ( m_beatCooldown > 0.f )
    {
        m_beatCooldown -= 1.f;
    }
    else if ( hist_mean > 1e-4f && beat_band > dyn_thresh * hist_mean
              && beat_band > m_prevBeatBand * 1.15f )
    {
        // The rising-edge test (vs. the previous block) makes sure we trigger on
        // the kick's ATTACK only — a long kick/808 tail that is still above the
        // threshold when the cooldown expires must not fire a phantom 2nd beat.
        is_beat = true;
        beat_str = std::min( ( beat_band / ( hist_mean * dyn_thresh ) ) - 1.f, 1.f );
        m_beatCooldown = BeatCooldownFrames;
    }
    m_prevBeatBand = beat_band;

    frame.out.isBeat = is_beat;
    frame.out.beatStrength = beat_str;
    if ( is_beat ) // the counters a reader that looks once a frame cannot miss (AudioEventLatch)
        ++frame.out.beatCount;
}

void BeatDetector::classify( AudioFrame &frame )
{
    // ---- Ambient / beat classification (content-based, HPSS-inspired) ----
    // The old test used the rolling loudness VARIANCE, which classified by
    // dynamics statistics — and misfiled steadily-loud electronic music as
    // "ambient" (low variance!) while lively drones could read as "beat".  Per
    // the MIR literature the robust separator is CONTENT: harmonic-sustained
    // (drone/pad/chord) vs. percussive-transient material.  Three ingredients:
    //   harmonicity  — spectral frame-to-frame self-similarity (AudioFrame::similarity):
    //                  drones ~0.99+, beat music dips hard on every transient;
    //   percussiveness — onset density (AudioFrame::onsetRate, ~onsets/sec);
    //   rhythm evidence — AudioFrame::rhythm (beat regularity + autocorrelation tempo).
    // Ambient = harmonic AND sparse-onset AND arrhythmic.
    //
    // Near-silence is NOT "ambient drone": pushing the factor up during quiet
    // intros / pauses used to leave the beat threshold ambient-boosted for ~10 s
    // into the next song — the detector was measurably deaf (4 of 32 kicks).
    // Hold the factor while there is no signal to classify.
    // SPEECH is not classifiable material either: dialogue is mid-dominant,
    // gappy and arrhythmic, so letting it drive the factor would drag the
    // beat/drone classification around while the reactivity is gated off
    // anyway.  Hold the factor whenever the music/speech classifier says
    // this isn't music — the beat/drone state then survives a talk break
    // unchanged and is instantly right when the music returns.
    if ( frame.out.rawLevel > 0.05f && frame.out.musicPresence > 0.45f )
    {
        // Calibrated against the offline test WAVs: a 120 BPM kick pattern
        // measures sim ~0.32, a sustained 4-partial drone ~0.82.
        float harm = ( frame.similarity - 0.50f ) / 0.25f;
        harm = std::max( 0.f, std::min( harm, 1.f ) );
        float perc = std::min( frame.onsetRate / 2.5f, 1.f ); // >=2.5 onsets/s = fully percussive
        float target_ambient = harm * ( 1.f - perc ) * ( 1.f - frame.rhythm );

        // Transition speeds: rising into ambient stays deliberate (~2 s); the
        // fall back to beat mode is nearly as fast (~2.5 s) so the beat
        // threshold recovers quickly when a rhythm starts.
        const float amb_speed_rise = 0.005f; // 200 blocks ≈ 2 s
        const float amb_speed_fall = 0.004f; // 250 blocks ≈ 2.5 s
        float       ambient_speed = ( target_ambient > m_ambientFactor ) ? amb_speed_rise : amb_speed_fall;
        m_ambientFactor += ambient_speed * ( target_ambient - m_ambientFactor );
    }
    frame.out.ambientFactor = m_ambientFactor;
}

void BeatDetector::pulse( AudioFrame &frame )
{
    const bool  is_beat = frame.out.isBeat;
    const float beat_str = frame.out.beatStrength;

    // ---- Speed scale envelope ----
    // On beat: m_beatPulse jumps then decays at 0.85×/cycle → 4-frame ramp.
    // In ambient mode: speed tracks spectral flux (drone moves when it changes).
    // beatPulse magnitude is gated by ambientFactor:
    //   ambientFactor=0 → full pulse (1 + beat_str*2, up to 3.0)
    //   ambientFactor=1 → almost no pulse (×0.05 = max 0.15)
    // Even if the raised threshold of kick() lets a drone fluctuation through as a "beat",
    // the resulting visual flash is negligible because beatDecay ≤ 0.15/3 = 0.05.
    if ( is_beat )
        m_beatPulse = ( 1.f + beat_str * 2.f ) * ( 1.f - m_ambientFactor * 0.95f );
    m_beatPulse = std::max( m_beatPulse * 0.85f, 0.f );

    // Kick dominance: a leaky rate of DETECTED BASS-DRUM beats.  While a
    // steady kick grid is running (>= ~1 kick/s) the full-spectrum onsets
    // below (snares/hats/melodic hits) contribute far less to the global
    // pulse — the picture pumps ON the kick grid instead of on every hi-hat
    // ("hectic, off-rhythm" feel).  Without a kick (kickRate -> 0) the
    // onsets keep their full drive, so kick-less genres stay reactive.
    if ( is_beat )
        m_kickRate += 0.333f;
    m_kickRate *= 0.99667f; // tau ~3 s -> ~kicks per second

    // ---- Power (distortion) scale ----
    frame.out.powerScale = ( 1.f + frame.band[AudioFrame::High] * 2.f ) * ( 1.f - m_ambientFactor )
                           + ( 1.f + frame.out.rawLevel * 0.5f ) * m_ambientFactor;

    // ---- Full-spectrum onset detection (snares / claps / melodic, not just kicks) ----
    // Peak-pick the onset detection function: an onset is a clear rising jump
    // above its recent average.  The ODF is the FFT-based normalised spectral
    // flux (AudioFrame::odf) — the old per-block band-RMS deltas rippled on sustained
    // low-frequency content and fired ~10 phantom onsets/sec on pure drones,
    // which in turn faked a "rhythm" and kept ambientFactor at 0.  A detected
    // onset boosts the visual beat pulse, so the SAME beat-driven reactions
    // (zoom, rotation kick) fire across every genre.
    const float odf = frame.odf; // the last block's: SpectrumAnalysis runs later
    float       onset_strength = 0.f;
    if ( m_onsetCooldown > 0.f )
    {
        m_onsetCooldown -= 1.f;
    }
    else if ( odf > m_onsetAvg * 2.2f + 0.060f && odf > m_prevODF )
    {
        // SPIKE test: a real onset is a jump far above its own short-term average
        // (2.2x + 0.06 abs).  Slowly swelling drones keep the ODF *steadily*
        // elevated — near its average — so they no longer fire; a kick from
        // silence exceeds many times its decayed average.
        onset_strength = std::min( ( odf / ( m_onsetAvg * 2.2f + 1e-4f ) ) - 1.f, 1.f );
        m_onsetCooldown = 5.f;
        // Kick-dominant global pulse: with a running bass-drum grid the
        // non-kick onsets only NUDGE the pulse (25%), on kick-less material
        // they carry it fully (see m_kickRate above).
        float kick_dom = std::min( m_kickRate / 1.2f, 1.f );
        float onset_pulse = ( 0.6f + 0.8f * onset_strength )
                            * ( 1.f - m_ambientFactor * 0.9f )
                            * ( 1.f - 0.75f * kick_dom );
        m_beatPulse = std::max( m_beatPulse, onset_pulse );
        m_onsetRate += 0.333f; // leaky integrator: += 1/tau per event
    }
    m_onsetRate *= 0.99667f; // tau ~3 s at ~100 blocks/s -> ~onsets/sec
    m_onsetAvg = 0.95f * m_onsetAvg + 0.05f * odf;
    m_prevODF = odf;

    // ---- beatDecay: smooth decaying pulse 0..1 for shaders ----
    // Jumps to >0 on a beat and decays in ~4-5 frames (40-50 ms).
    // Shaders can use this for a sustained visual pop, unlike the one-frame isBeat flag.
    frame.out.beatDecay = std::min( m_beatPulse / 3.f, 1.f );

    frame.onsetRate = m_onsetRate;
    frame.out.onsetStrength = onset_strength;
    if ( onset_strength > 0.f )
    {
        ++frame.out.onsetCount;
        frame.out.onsetPeak = onset_strength;
    }
}

void BeatDetector::trackChange( AudioFrame &frame )
{
    const float level = frame.out.rawLevel, onset_strength = frame.out.onsetStrength;
    const bool  stopped = frame.out.breakHold > 0.f; // the last block's: DropDetector runs later

    // ---- Track-change detection (sustained silence -> first onset/energy) ----
    // When the audio goes near-silent for a while (track ends / is changed) and
    // then sound returns, fire a one-shot flag so the host can start the new
    // track with a clean, fresh transition instead of mid-effect.
    bool track_change = false;
    {
        const float silence_thresh = 0.015f; // raw level below this ≈ silence
        if ( level < silence_thresh )
        {
            m_silenceFrames += 1.f;
            if ( m_silenceFrames > 60.f ) // ~0.6 s+ of silence → armed
                m_wasSilent = true;
        }
        else
        {
            // A DJ STOP claims short gaps (DropDetector::stop() freezes
            // and slam-resumes) — only an unclaimed silence means a new track.
            if ( m_wasSilent && !stopped
                 && ( onset_strength > 0.25f || level > 0.05f ) )
                track_change = true; // first real sound after the gap
            m_silenceFrames = 0.f;
            m_wasSilent = false;
        }
    }

    frame.wasSilent = m_wasSilent;
    frame.out.trackChange = track_change;
    if ( track_change )
        ++frame.out.trackChangeCount;
}

void BeatDetector::symmetry( AudioFrame &frame )
{
    const bool  is_beat = frame.out.isBeat;
    const float beat_str = frame.out.beatStrength;

    // ---- Beat-triggered discrete changes (sub-sampled to avoid restlessness) ----
    // FIX for "too restless": sides change only every 4 beats, flip every 8.
    // In ambient mode (few/no beats) these rarely trigger anyway.
    int   beat_sides_hint = m_currentSides;
    float audio_flip = m_flipDir;

    // Discrete visual changes are gated by ambientFactor.
    // In ambient / drone mode (ambientFactor > 0.4) these changes are suppressed
    // entirely — a static drone like Köner's Daikan should produce a single,
    // slowly evolving geometry that holds for minutes, not one that flips every
    // few seconds due to false beats.
    if ( is_beat && m_ambientFactor < 0.4f )
    {
        ++m_beatCount;

        // Change kaleidoscope symmetry only every 16 beats (≈ every 4 bars) so it
        // is a rare, deliberate event rather than a constant churn.
        if ( m_beatCount % 16 == 0 )
        {
            static const int SidesSet[] = { 3, 4, 6, 8, 10, 12 };
            static const int SidesCount = 6;
            int              idx;
            do
            {
                idx = rand() % SidesCount;
            } while ( SidesSet[idx] == m_currentSides );
            m_currentSides = SidesSet[idx];
            beat_sides_hint = m_currentSides;
        }

        // Flip rotation only every 8 beats, only on very strong beats (strength > 0.6)
        if ( m_beatCount % 8 == 0 && beat_str > 0.6f && ( rand() % 10 ) < 4 )
        {
            m_flipDir = -m_flipDir;
            audio_flip = m_flipDir;
        }
    }

    frame.out.beatSidesHint = beat_sides_hint;
    frame.out.audioFlip = audio_flip;
}
