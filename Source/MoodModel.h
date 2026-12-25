//---------------------------------------------------------------------------
//                              MoodModel
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  The music's mood on two axes, arousal and valence, and the pace of the show that follows from it.
 *
 *  @author René Weller
 */

#ifndef MOODMODEL_H
#define MOODMODEL_H

#include "AudioFrame.h"

/**  Arousal, valence and the timing scale.
 *
 * Holds nothing between blocks but what it published.
 *
 * In:  spectralFlux, sharpness, estimatedBPM, ambientFactor, AudioFrame::rhythm; the last block's keyClarity, roughness
 *      and musicalMode, and its own timingScale.
 * Out: published: arousal, valence, timingScale.
 **/
class MoodModel
{
public:
    /**  Judges one block.
     *
     * @param frame  The block, after BeatGrid. (in,out)
     **/
    void process( AudioFrame &frame );
};

#endif // MOODMODEL_H
