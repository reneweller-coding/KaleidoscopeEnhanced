//---------------------------------------------------------------------------
//                              StereoImage
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  Where the sound sits between left and right: its width, three bands per channel, its balance.
 *
 *  @author René Weller
 */

#ifndef STEREOIMAGE_H
#define STEREOIMAGE_H

#include "AudioFrame.h"

/**  Width, bands per channel and balance of a stereo signal.
 *
 * A listener: nothing in the analysis reads what it finds.
 *
 * In:  the block's interleaved samples (a mono signal counts as the same on both sides), AudioFrame::gain.
 * Out: published: stereoWidth, stereoLowL .. stereoHighR, stereoBalance.
 **/
class StereoImage
{
public:
    /**  Measures one block.
     *
     * @param frame  The block, after BandLevels. (in,out)
     **/
    void process( AudioFrame &frame );

private:
    float m_sStereoWidth = 0.f; ///< Smoothed stereo side/mid width; see AudioFeatures::stereoWidth.
    float m_lpStL[2] = {};      ///< L-channel LP filter states (~250 Hz, ~2500 Hz cutoffs).
    float m_lpStR[2] = {};      ///< R-channel LP filter states (~250 Hz, ~2500 Hz cutoffs).
    float m_sStBand[2][3] = {}; ///< Smoothed [L/R][low/mid/high] per-channel band energies.
    float m_balNum = 0.f;       ///< Slow average of the channels' energy difference R - L (stereoBalance).
    float m_balDen = 0.f;       ///< Slow average of their energy sum L + R (the balance's denominator).
    float m_balSmooth = 0.f;    ///< Their ratio, smoothed once more (~0.6 s): AudioFeatures::stereoBalance.
};

#endif // STEREOIMAGE_H
