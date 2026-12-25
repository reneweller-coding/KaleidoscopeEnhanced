//---------------------------------------------------------------------------
//                              Waveform
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  The oscilloscope's line: the last 43 ms of sound as 64 points.
 *
 *  @author René Weller
 */

#ifndef WAVEFORM_H
#define WAVEFORM_H

#include "AudioFrame.h"

/**  The waveform the shaders get as audioWave[64].
 *
 * A listener: nothing in the analysis reads what it finds.
 *
 * In:  the block's mono samples.
 * Out: published: wave.
 **/
class Waveform
{
public:
    /**  Takes one block in and draws the line anew.
     *
     * @param frame  The block. (in,out)
     **/
    void process( AudioFrame &frame );

private:
    /** Rolling mono ring (last 2048 samples) feeding the `audioWave[64]` waveform output.
     *
     * Downsampled to 64 averaged points per block and normalised with a
     * decaying-peak reference (see AudioFeatures::wave).
     **/
    static const int WaveRing = 2048;
    float            m_waveRing[WaveRing] = {}; ///< Rolling mono sample ring feeding the waveform downsampler.
    int              m_waveWritePos = 0;                      ///< Next write index into #m_waveRing.
    float            m_waveRef = 0.05f; ///< Decaying |peak| reference (keeps the wave visible independent of volume).
    float m_sWave[AudioFeatures::WavePoints] = {}; ///< Smoothed, downsampled waveform points; see AudioFeatures::wave.
};

#endif // WAVEFORM_H
