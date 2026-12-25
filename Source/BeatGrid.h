//---------------------------------------------------------------------------
//                              BeatGrid
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  The music's time: tempo, beat phase, the bar's "1", and how rhythmic it is.
 *
 *  @author René Weller
 */

#ifndef BEATGRID_H
#define BEATGRID_H

#include "AudioFrame.h"
#include "TempoTracker.h"

#include <cstdio>

/**  Tempo and bar around the TempoTracker.
 *
 * In:  isBeat, beatStrength, trackChange; the last block's AudioFrame::odf and superFlux.
 * Out: AudioFrame::rhythm; published: estimatedBPM, beatPhase, rhythmStrength, downbeat, tempoAc, tempoAcConf,
 *      tempoKick, tempoKickExplained.
 **/
class BeatGrid
{
public:
    /** A new song: the tempo starts over. */
    void newSong() { m_tempo.reset(); }

    /**  Begins far out, as after hours of music (AudioAnalyzer::analyzeSamples(), for the self test).
     *
     * @param frames      The sample frames already counted. (in)
     * @param sampleRate  Their sample rate in Hz. (in)
     **/
    void startAt( long long frames, int sampleRate )
    {
        m_frameCount = m_lastBeatFrame = frames;
        m_tempo.startAt( static_cast<double>( frames ) / static_cast<double>( sampleRate ) );
    }

    /**  Follows the time through one block.
     *
     * @param frame  The block, after BeatDetector. (in,out)
     * @param trace  Receives the tempo's inputs and outputs, 14 floats a block (AudioAnalyzer::M_TempoTrace), or
     *               null. (in)
     **/
    void process( AudioFrame &frame, FILE *trace );

private:
    TempoTracker m_tempo;          ///< The tempo: autocorrelation of the onset envelope, fused with the kick intervals.
    long long    m_frameCount = 0; ///< Sample frames since the start.  An integer: as a float it gained 512 for a block
                                   ///< of 480 after 3.1 h at 48 kHz and stood still after 49.7 h.
    long long m_lastBeatFrame = 0; ///< #m_frameCount at the last detected beat.
    float     m_sRhythm = 0.f;     ///< Smoothed rhythm strength (beat regularity); see AudioFeatures::rhythmStrength.

    // ---- The bar ----
    float m_downbeatPulse = 0.f; ///< Decaying accent on the bar's "1"; see AudioFeatures::downbeat.
    float m_prevBeatPhase = 0.f; ///< Previous beatPhase value (for downbeat wrap detection).
    int   m_barBeat = 0;         ///< Beat-within-bar counter, 0..3.
    float m_barAccum[4] = {};    ///< Per-bar-position accent strength (argmax = the musical "1").

    // ---- The onset envelope the tempo reads, at a fixed rate ----
    /** Onset-envelope sample rate, in Hz. */
    static constexpr int EnvRate = 100;
    /** Length of #m_odfEnv: ~4 s of envelope. */
    static constexpr int OdfEnvLen = 400;
    float m_odfEnv[OdfEnvLen] = {}; ///< Fixed-rate ring of the onset detection function (diagnostic only:
                                    ///< KALEIDO_SPEECH_DEBUG's odfMean/odfStd).
    int m_odfEnvIdx = 0;                           ///< Next write index into #m_odfEnv.
    int m_envFrameAcc = 0; ///< Sample-frame accumulator that paces writes into #m_odfEnv to #EnvRate.
};

#endif // BEATGRID_H
