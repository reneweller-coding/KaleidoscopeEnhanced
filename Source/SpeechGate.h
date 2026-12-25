//---------------------------------------------------------------------------
//                              SpeechGate
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  Music, or somebody talking, or nothing: the gate in front of every reaction to the sound.
 *
 *  @author René Weller
 */

#ifndef SPEECHGATE_H
#define SPEECHGATE_H

#include "AudioFrame.h"

/**  The music-against-speech classifier.
 *
 * Drums alone pause like a voice, and words spoken to a beat repeat like drums: neither the pauses nor the pattern
 * tells the two apart.  What a voice cannot do is a kick drum's bottom, and set in from one block to the next; with a
 * pattern on top of either it is music, whatever the pauses say.
 *
 * In:  AudioFrame::mono, rms and smooth; AudioFeatures::grooveConf, the last block's (the groove listens after the
 *      gate).  For KALEIDO_SPEECH_DEBUG only also rhythm, the tempo's confidence and more.
 * Out: published: musicPresence.
 **/
class SpeechGate
{
public:
    /**  Judges one block.
     *
     * @param frame  The block, after BandLevels. (in,out)
     **/
    void process( AudioFrame &frame );

private:
    /** Length of #m_envHistory: 600 blocks, i.e. ~6 s at the usual 10 ms block. */
    static constexpr int EnvHistLen = 600;

    /**  Takes the block's level into #m_envHistory.
     *
     * @param frame  The block. (in)
     *
     * @return
     *   The mean of the last ~6 s, linear.
     **/
    float remember( const AudioFrame &frame );
    /**  How much of the last ~6 s are pauses: the share of the blocks well below the mean.
     *
     * @param envMean  What remember() returned. (in)
     *
     * @return
     *   0..1; 0 in silence.
     **/
    float pauses( float envMean ) const;
    /**  How periodic the last ~6 s are at the lags of a beat, into #m_sBeatAC; computed every 8th block.
     *
     * @param frame    The block. (in)
     * @param envMean  What remember() returned. (in)
     **/
    void period( const AudioFrame &frame, float envMean );
    /**  Whether the last seconds are strokes on drums rather than syllables.
     *
     * @param frame  The block, after period(). (in)
     *
     * @return
     *   0 nothing speaks for it .. 0.5 the sound does (#m_bottom or #m_sharp) .. 1 and so does a sure pattern.
     **/
    float strokes( const AudioFrame &frame );
    /**  How many of the last ~6 s' sounds set in within one block, into #m_sharp. */
    void countSharp();

    /** Rolling RAW LINEAR broadband envelope, one entry per block (music/speech classifier).
     *
     *  Deliberately NOT the dB-normalised, attack/release-smoothed `level`: both of
     *  those destroy exactly what this ring is read for. dB compression squeezes a
     *  speech pause at -40 dB up to 0.33 of full scale, and the release smoothing
     *  (up to ~1 s) fills the pause in before the next word starts, so gaps stop
     *  looking like gaps.
     **/
    float m_envHistory[EnvHistLen] = {};
    int   m_envIdx = 0;      ///< Next write index into #m_envHistory.
    float m_sBeatAC = 0.f;   ///< Envelope-autocorrelation peak over musical lags (music/speech classifier).
    int   m_beatAcCount = 0; ///< Block counter that paces the #m_sBeatAC recomputation.

    float m_lowState[5][2] = {}; ///< The five filters in a row that leave the bottom: their states.
    float m_lowPower = 0.f;      ///< Power of the bottom, 30..60 Hz, averaged over 3 s.
    float m_allPower = 0.f;      ///< Power of everything above 30 Hz, averaged alike.
    float m_bottom = 0.f;        ///< The bottom's share of the level, 0..1.
    float m_sharp = 0.f;         ///< Share of the sounds that set in within one block, 0..1.

    float m_sMusicPresence = 1.f; ///< Smoothed music-vs-speech gate (hysteresis); see AudioFeatures::musicPresence.
};

#endif // SPEECHGATE_H
