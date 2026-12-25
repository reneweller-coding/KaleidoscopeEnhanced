/*****************************************************************************\
 *                              BeatGrid
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Implementation of the tempo's inputs, the rhythm strength and the bar tracking.
 *
 *  @author René Weller
 */

#include "BeatGrid.h"

#include <algorithm>
#include <cmath>

void BeatGrid::process( AudioFrame &frame, FILE *trace )
{
    const bool  is_beat = frame.out.isBeat, track_change = frame.out.trackChange;
    const float beat_str = frame.out.beatStrength;

    m_frameCount += frame.frames;
    const double rate = static_cast<double>( frame.sampleRate );

    // ---- Autocorrelation tempo ----
    // Feed the onset detection function into a fixed-rate envelope, then autocorrelate
    // it over the natural-tempo lag range (70..180 BPM).  The peak lag gives a robust
    // tempo estimate (and confidence) that refines the inter-beat BPM below.
    // (Both onset functions are the last block's: SpectrumAnalysis runs later.)
    float trace_env[3] = {}; // the onset-envelope samples of this block, for the trace
    int   trace_env_n = 0;
    {
        int frames_per_env = std::max( 1, frame.sampleRate / EnvRate );
        m_envFrameAcc += frame.frames;
        while ( m_envFrameAcc >= frames_per_env )
        {
            m_envFrameAcc -= frames_per_env;
            // FFT-based ODF: the old band-RMS flux rippled on sustained bass and
            // made the autocorrelation "find" a phantom tempo in pure drones.
            m_odfEnv[m_odfEnvIdx] = frame.odf;
            m_tempo.pushOnset( frame.superFlux );
            m_odfEnvIdx = ( m_odfEnvIdx + 1 ) % OdfEnvLen;
            if ( trace_env_n < 3 )
                trace_env[trace_env_n++] = frame.superFlux;
        }
        float env_sum = 0.f;
        for ( int i = 0; i < OdfEnvLen; ++i )
            env_sum += m_odfEnv[i];
        float env_mean = env_sum / static_cast<float>( OdfEnvLen );
        // MEAN-REMOVED variance: the raw ODF envelope is all-positive (DC-heavy)
        // and the normalised AC of a DC-dominated signal is ~1 at EVERY lag.
        float ac_z = 1e-6f;
        for ( int i = 0; i < OdfEnvLen; ++i )
        {
            float z = m_odfEnv[i] - env_mean;
            ac_z += z * z;
        }
        float env_std = std::sqrt( ac_z / static_cast<float>( OdfEnvLen ) );
        // Published for KALEIDO_SPEECH_DEBUG so the tempo gate stays checkable.
        frame.odfEnvMean = env_mean;
        frame.odfEnvStd = env_std;
    }

    // ---- BPM ----
    // The tempo: the autocorrelation of the onset envelope and the kick intervals, fused (TempoTracker, moved out
    // of the analyser on 20.11.2026 unchanged).  The kick's interval is measured here, where the frame counter lives.
    float trace_beat_iv = 0.f; // this block's kick interval, for the trace
    if ( is_beat )
    {
        trace_beat_iv = static_cast<float>( static_cast<double>( m_frameCount - m_lastBeatFrame ) / rate );
        m_lastBeatFrame = m_frameCount;
    }
    m_tempo.update( is_beat, trace_beat_iv, track_change,
                    static_cast<float>( frame.frames ) / static_cast<float>( frame.sampleRate ) );
    const float tempo_bpm = m_tempo.tempo();

    // Normalise BPM to [0,1] over 40..200 BPM — every frame, not only on beats.
    float estimated_bpm = std::max( 0.f, std::min( ( tempo_bpm - 40.f ) / 160.f, 1.f ) );

    // ---- Rhythm strength: beat-interval (tempo) consistency × recency ----
    // Regular, recent beats → ~1; irregular / no recent beats / speech → ~0.
    const double since_beat = static_cast<double>( m_frameCount - m_lastBeatFrame ) / rate; // seconds
    const float  recency = std::exp( static_cast<float>( -since_beat / 2.0 ) );             // ~2 s
    // The share of the recent kick intervals the tempo explains (ioiPeriod()) -- not 1 minus their spread: a
    // boom-bap's 1.5- and 1-beat intervals are perfectly regular, and a spread said they were not.
    float kick_rhythm = ( m_tempo.kickCount() >= 3 ? m_tempo.kickExplained() : 0.f ) * recency;
    // A steady onset envelope (autocorrelation confidence) also means "rhythmic",
    // so genres without a strong kick still register a rhythm.
    float rhythm = std::max( kick_rhythm, m_tempo.acConfidence() );
    m_sRhythm = 0.90f * m_sRhythm + 0.10f * rhythm;
    frame.rhythm = m_sRhythm;

    // ---- Continuous beat phase 0..1 (wraps every beat) from the tempo ----
    // From the beat tracker since 20.11.2026 (TempoTracker::beatStep(): a cumulative score and a predicted next
    // beat); until then it restarted at every kick and ran at the tempo in between.
    const float beat_phase = m_tempo.phase();

    // The tempo's inputs and outputs of this block, for replaying candidates offline (Tools/tempo_lab.py,
    // PresetEditor --features ... --tempo-trace FILE): 14 float32 per block.
    if ( trace )
    {
        const float rec[14] = { static_cast<float>( static_cast<double>( m_frameCount ) / rate ),
                                static_cast<float>( trace_env_n ),
                                trace_env[0],
                                trace_env[1],
                                trace_env[2],
                                is_beat ? 1.f : 0.f,
                                trace_beat_iv,
                                track_change ? 1.f : 0.f,
                                m_tempo.acTempo(),
                                m_tempo.acConfidence(),
                                tempo_bpm,
                                beat_phase,
                                m_tempo.kickTempo(),
                                m_tempo.kickExplained() };
        fwrite( rec, sizeof( float ), 14, trace );
    }

    // ---- Downbeat accent: accent the bar's "1" ----
    // Triggered below from the continuous beat phase (every 4th beat), which is
    // far more reliable than counting kick transients (works for kick-light music
    // via the autocorrelation tempo too); here we just decay the pulse.
    m_downbeatPulse = std::max( m_downbeatPulse * 0.92f, 0.f );

    // True downbeat (bar tracking).  Every detected beat's strength is
    // accumulated into its position within the 4-beat bar (with per-bar decay);
    // the consistently-strongest position is the musical "1" — instead of the
    // old "every 4th wrap from an arbitrary start", the accent now lands on the
    // actual bar line (kick/accent on the 1 outweighs snares on 2 & 4).
    if ( is_beat )
    {
        // A beat firing just before the phase wrap belongs to the NEXT position.
        int slot = ( m_prevBeatPhase > 0.5f ) ? ( ( m_barBeat + 1 ) & 3 ) : m_barBeat;
        m_barAccum[slot] = 0.80f * m_barAccum[slot] + ( 0.4f + beat_str );
    }
    if ( tempo_bpm > 1.f && m_prevBeatPhase > 0.65f && beat_phase < 0.35f )
    {
        m_barBeat = ( m_barBeat + 1 ) & 3;
        int best = 0;
        for ( int k = 1; k < 4; ++k )
            if ( m_barAccum[k] > m_barAccum[best] )
                best = k;
        if ( m_barBeat == best )
            m_downbeatPulse = 1.f;
    }
    m_prevBeatPhase = beat_phase;

    frame.out.estimatedBPM = estimated_bpm;
    frame.out.rhythmStrength = m_sRhythm;
    frame.out.beatPhase = beat_phase;
    frame.out.downbeat = m_downbeatPulse;
    frame.out.tempoAc = m_tempo.acTempo();
    frame.out.tempoAcConf = m_tempo.acConfidence();
    frame.out.tempoKick = m_tempo.kickTempo();
    frame.out.tempoKickExplained = ( m_tempo.kickCount() >= 6 ) ? m_tempo.kickExplained() : 0.f;
}
