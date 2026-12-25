//---------------------------------------------------------------------------
//                              DrumHits
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  Kick, snare and hat: the hits in three groups of bands, and the drum separator beside them.
 *
 *  @author René Weller
 */

#ifndef DRUMHITS_H
#define DRUMHITS_H

#include "AudioFrame.h"
#include "DrumSeparator.h"

#include <cstdio>

/**  The three drums' envelopes.
 *
 * In:  AudioFrame::groupOdf, mags.
 * Out: AudioFrame::hits; published: onsetKick, onsetSnare, onsetHat.
 **/
class DrumHits
{
public:
    /** Reads which drums keep their band group's envelope (KALEIDO_OLD_DRUMS). */
    DrumHits();
    /**  Looks for hits in one block.
     *
     * @param frame  The block, after SpectrumAnalysis. (in,out)
     * @param trace  Receives both sources' signals, 16 floats a block (AudioAnalyzer::M_DrumTrace), or null. (in)
     **/
    void process( AudioFrame &frame, FILE *trace );

private:
    /** Instrument-separated onsets (see AudioFeatures::onsetKick/Snare/Hat): per-group positive flux (low/mid/high
     * bands) with its own spike test.
     **/
    float m_onsetAvgGrp[3] = {};  ///< Running ODF averages per instrument group (kick/snare/hat).
    int   m_onsetCoolGrp[3] = {}; ///< Per-group re-trigger cooldowns, in blocks.
    float m_onsetEnvGrp[3] = {};  ///< Decaying output envelopes per instrument group: the analysis' own readers
                                  ///< (sections, build-up) and, per #m_oldDrum, the published kick/snare/hat.
    /** The separator's kick/snare/hat envelopes (27.11.2026; Tools/drum_lab.py), published per #m_oldDrum. */
    DrumSeparator m_drums;
    /** All three drums from the band groups (KALEIDO_OLD_DRUMS=1): the separator is skipped. */
    bool m_oldDrums = false;
    /** Per drum (kick, snare, hat): publish its band group's envelope.  Read once at construction: unset kick and
     * snare (the separator lost to them on a real kit), 1 all, 0 none, else the drums named in KALEIDO_OLD_DRUMS. */
    bool m_oldDrum[3] = {};
};

#endif // DRUMHITS_H
