//---------------------------------------------------------------------------
//                              MelodyTracker
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  Pitch: the strongest harmonic tone, and the melody above the bass.
 *
 *  @author René Weller
 */

#ifndef MELODYTRACKER_H
#define MELODYTRACKER_H

#include "AudioFrame.h"

/**  Dominant pitch and melody from the harmonic product spectrum.
 *
 * A listener: nothing in the analysis reads what it finds.
 *
 * In:  AudioFrame::mags.
 * Out: published: dominantPitch, melodyPitch, melodyConf, melodyNote, deltaPitch.
 **/
class MelodyTracker
{
public:
    /**  Listens to one block.
     *
     * @param frame  The block, after SpectrumAnalysis. (in,out)
     **/
    void process( AudioFrame &frame );

private:
    static constexpr int FFTSize = AudioFrame::FFTSize; ///< Window of the spectrum's FFT.
    static constexpr int FFTHalf = AudioFrame::FFTHalf; ///< Its bins.

    float m_sPitch = 0.f;  ///< Smoothed dominant pitch, log-normalised 60..1200 Hz → 0..1; see
                           ///< AudioFeatures::dominantPitch.
    float m_sMelody = 0.f; ///< Smoothed MELODY pitch: the same HPS restricted to >= 150 Hz, so a loud bass line cannot
                           ///< claim it; see AudioFeatures::melodyPitch.
    // ---- pitch voicing (the harmonic product spectrum's peak against its median, in log units) ----
    float m_voiceMel = 0.f;    ///< Melody search's voicing, smoothed over ~0.2 s.
    float m_voiceDom = 0.f;    ///< Full-range search's voicing, smoothed over ~0.2 s.
    bool  m_melVoiced = false; ///< Melody voiced (hysteresis 10 / 7 on m_voiceMel).
    bool  m_domVoiced = false; ///< Dominant pitch voiced (the same on m_voiceDom).
    float m_melodyRaw[5] = {}; ///< The last five raw melody pitches (for the note's median).
    int   m_melodyRawIdx = 0;  ///< Next write index in m_melodyRaw.
    float m_melodyNote = 0.f;  ///< The published melody note (median while voiced, 0 otherwise).

    float m_prevPitch = 0.f;   ///< Previous dominant pitch (for delta-pitch).
    float m_sDeltaPitch = 0.f; ///< Smoothed melodic activity; see AudioFeatures::deltaPitch.
};

#endif // MELODYTRACKER_H
