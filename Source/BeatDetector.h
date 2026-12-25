//---------------------------------------------------------------------------
//                              BeatDetector
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  What strikes in the music: the kick, every other onset, the pulse the picture follows, and whether there is a beat
 *  at all; also where a new track begins.
 *
 *  @author René Weller
 */

#ifndef BEATDETECTOR_H
#define BEATDETECTOR_H

#include "AudioFrame.h"

/**  Kicks, onsets, the visual pulse, beat or drone, track change.
 *
 * In:  AudioFrame::rms and band, rawLevel; the last block's AudioFrame::odf (onsets), similarity, rhythm and
 *      musicPresence (beat or drone), breakHold (a DJ stop is no end of a track).
 * Out: AudioFrame::onsetRate, wasSilent; published: isBeat, beatStrength, beatCount, beatDecay, onsetStrength,
 *      onsetPeak, onsetCount, ambientFactor, powerScale, trackChange, trackChangeCount, beatSidesHint, audioFlip.
 **/
class BeatDetector
{
public:
    /**  Judges one block.
     *
     * @param frame  The block, after BandLevels. (in,out)
     *
     * With AudioFeatures::trackChange set afterwards a new track has begun: the caller tells the stages
     * (AudioAnalyzer::beginSong()).
     **/
    void process( AudioFrame &frame );

private:
    /**  The kick: a jump of the bass far above its last 1.5 s.
     *
     * @param frame  The block. (in,out)
     **/
    void kick( AudioFrame &frame );
    /**  Beat or drone: AudioFeatures::ambientFactor.
     *
     * @param frame  The block. (in,out)
     **/
    void classify( AudioFrame &frame );
    /**  The pulse the picture follows, set by kicks and onsets, and the onsets themselves.
     *
     * @param frame  The block, after kick() and classify(). (in,out)
     **/
    void pulse( AudioFrame &frame );
    /**  The first sound after a silence: a new track.
     *
     * @param frame  The block, after pulse(). (in,out)
     **/
    void trackChange( AudioFrame &frame );
    /**  What changes on a beat now and then: the kaleidoscope's symmetry, the direction of rotation.
     *
     * @param frame  The block, after kick() and classify(). (in,out)
     **/
    void symmetry( AudioFrame &frame );

    // ---- Beat detection ----
    /** Length of #m_bassHistory: ~1.5 s at ~10 ms poll interval. */
    static constexpr int HistoryLen = 64;
    float m_bassHistory[HistoryLen] = {}; ///< Ring of combined subBass+bass linear RMS, for the adaptive beat
                                          ///< threshold.
    int                    m_histIdx = 0;                ///< Next write index into #m_bassHistory.
    float                  m_beatCooldown = 0.f;         ///< Blocks remaining before another beat may fire.
    static constexpr float BeatThresholdRatio = 1.32f;   ///< Base beat-band/history-mean ratio required to fire (more
                                                         ///< sensitive — catches softer kicks).
    static constexpr float BeatCooldownFrames = 18.f; ///< ~180 ms cooldown — a kick's decay tail must not re-trigger.
    float                  m_prevBeatBand = 0.f;         ///< Previous-block beat band value (rising-edge test).

    float m_ambientFactor = 0.f; ///< 0 = beat-driven, 1 = ambient/drone; see AudioFeatures::ambientFactor.

    // ---- The pulse ----
    float m_beatPulse = 0.f; ///< Decays exponentially after each beat; drives speed/power envelopes.
    float m_kickRate = 0.f;  ///< Leaky BASS-DRUM beats/second (kick dominance).

    // ---- Full-spectrum onset detection ----
    float m_onsetAvg = 0.f;      ///< Recent average of the onset detection function (AudioFrame::odf).
    float m_prevODF = 0.f;       ///< Previous-frame ODF (rising-edge test).
    float m_onsetCooldown = 0.f; ///< Blocks remaining before another onset may fire (min spacing between onsets).
    float m_onsetRate = 0.f;     ///< Leaky onsets-per-second (percussive density).

    // ---- Beat-triggered discrete state ----
    int   m_currentSides = 6; ///< Current kaleidoscope symmetry (changes every 16 beats).
    float m_flipDir = 1.f;    ///< Rotation direction: +1 or -1 (flips on strong beats).
    int   m_beatCount = 0;    ///< Cumulative beat counter (for sub-sampling discrete changes).

    // ---- Track-change detection (sustained silence -> first onset) ----
    float m_silenceFrames = 0.f; ///< Consecutive near-silent update cycles.
    bool  m_wasSilent = false;   ///< Armed once the silence is long enough to count as a track boundary.
};

#endif // BEATDETECTOR_H
