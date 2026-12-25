//---------------------------------------------------------------------------
//                              DropDetector
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  The dramaturgy of dance music: the build-up, the drop, the DJ's stop.
 *
 *  @author René Weller
 */

#ifndef DROPDETECTOR_H
#define DROPDETECTOR_H

#include "AudioFrame.h"

#include <cstdio>

/**  Build-up, drop and stop.
 *
 * In:  AudioFrame::bands, hits, onsetRate, rhythm, wasSilent; rawLevel, spectralCentroid, ambientFactor, musicPresence.
 * Out: published: buildUp, dropPulse, dropCount, breakHold, breakSlam.
 **/
class DropDetector
{
public:
    /**  Watches one block.
     *
     * @param frame       The block, after SpeechGate. (in,out)
     * @param newBuildUp  Publish the build-up of 27.11.2026 instead of the older one (a change cross-fades in a
     *                    second). (in)
     * @param trace       Receives the new build-up's signals, 12 floats a block (AudioAnalyzer::M_BuildUpTrace), or
     *                    null. (in)
     *
     * @return
     *   True if a drop was found: SectionDetector::holdOff().
     **/
    bool process( AudioFrame &frame, bool newBuildUp, FILE *trace );

private:
    /**  The older build-up: onsets, centroid and level, each rising above its own slow average.
     *
     * @param frame  The block. (in)
     **/
    void buildUp( const AudioFrame &frame );
    /**  The bass and its groove level: how loud it is now and how loud it was in the groove.
     *
     * @param frame  The block. (in)
     **/
    void bass( const AudioFrame &frame );
    /**  The build-up of 27.11.2026: the groove's bass missing while the top rises.
     *
     * @param frame  The block. (in)
     * @param trace  See process(). (in)
     **/
    void buildUpNew( const AudioFrame &frame, FILE *trace );
    /**  The drop: the bass back at its groove level.
     *
     * @param frame  The block. (in,out)
     *
     * @return
     *   True if it falls into this block.
     **/
    bool drop( AudioFrame &frame );
    /**  The DJ's stop: everything gone for up to 3 s, then back.
     *
     * @param frame  The block. (in,out)
     **/
    void stop( AudioFrame &frame );

    /** Build-up / drop detection state (see AudioFeatures::buildUp/dropPulse).
     *
     * Build-up evidence: fast-vs-slow (bias-corrected) EMAs of onset rate,
     * centroid and level, plus a leaky snare-roll density. Drop: a bass
     * vacuum while armed (recent build-up) followed by the bass slamming
     * back.
     **/
    float m_bldFastOnset = 0.f, m_bldSlowOnset = 0.f; ///< Fast (~1.5 s) / slow (~10 s) EMAs of onset rate.
    /** Fast (~1.5 s) EMA of the smoothed spectral centroid (0..1); its rise over #m_bldSlowCent is the "filter
     * sweep" build-up evidence.
     **/
    float m_bldFastCent = 0.f, m_bldSlowCent = 0.f; ///< Slow (~10 s) EMA of spectral centroid, the baseline the fast
                                                    ///< one is compared against.
    /** Fast (~1.5 s) EMA of the overall level (0..1); its ratio to #m_bldSlowLvl is the "swelling level" build-up
     * evidence.
     **/
    float m_bldFastLvl = 0.f, m_bldSlowLvl = 0.f; ///< Slow (~10 s) EMA of overall level, the baseline the fast one is
                                                  ///< compared against.
    float m_bldSnareRoll = 0.f;                   ///< Smoothed snare-onset envelope mean (snare-roll density).
    float m_sBuildUp = 0.f;                       ///< Smoothed 0..1 build-up output; see AudioFeatures::buildUp.

    long long m_bldWarm = 0; ///< Blocks since the start: the averages' warm-up, and the clock of the log lines (which
                             ///< stood still after 2.8 h while this stopped at a million).
    // ---- the build-up from the groove's missing bass and the rising top (27.11.2026; Tools/buildup_lab.py) ----
    float m_bldCentF = 0.f;     ///< ~1-s average of the centroid above the bass (a band index, 8..31).
    float m_bldCentS = 0.f;     ///< ~6-s average of it (the centroid rising: #m_bldCentF above this).
    float m_bldHiF = 0.f;       ///< ~1-s average of the share of 2.9-16 kHz above the bass, in dB.
    float m_bldHiS = 0.f;       ///< ~6-s average of it (the top rising: #m_bldHiF above this).
    bool  m_bldNewInit = false; ///< The averages above start at the first non-silent block.
    float m_sBuildUpNew = 0.f;  ///< The new build-up, smoothed (published with KALEIDO_OLD_BUILDUP=0).
    float m_buildUpMix = -1.f;  ///< 0 = #m_sBuildUp, 1 = #m_sBuildUpNew is published; below 0: not started yet.

    // ---- the drop: the bass back at its groove level (see drop()) ----
    static const int DropSlots = 90;              ///< Half-second slots of the groove level's 45-s memory.
    float            m_dropBassFast = 0.f;        ///< ~60 ms EMA of the bass power (the return's edge).
    float            m_dropBassSlow = 0.f;        ///< ~2 s EMA of it (what the groove level is the maximum of).
    float m_dropSlots[DropSlots] = {}; ///< Per half second the loudest 2-s bass in dB; their maximum is the groove.
    int              m_dropSlot = 0;              ///< The slot being filled.
    float            m_dropSlotSecs = 0.f;        ///< Seconds into that slot.
    bool             m_dropInGap = false;         ///< The bass is 30 dB under the groove (path A: a breakdown).
    float            m_dropGapSecs = 0.f;         ///< How long, until the bass is back in full.
    bool             m_dropInVacuum = false; ///< The bass is 45 dB under the groove with a build-up armed (path B).
    float            m_dropVacuumSecs = 0.f;      ///< How long.
    float            m_dropArmed = 0.f;           ///< Blocks of arming left (a recent build-up qualifies a vacuum).
    float            m_dropPulse = 0.f; ///< Decaying drop output (1.0 at the hit); see AudioFeatures::dropPulse.
    int              m_dropCooldown = 0;          ///< Blocks until the next drop may fire.
    int              m_dropCount = 0; ///< Cumulative drops (host-poll counter); see AudioFeatures::dropCount.
    float            m_bassDb = 0.f;              ///< The fast bass (#m_dropBassFast) of this block in dB.
    float            m_grooveDb = 0.f;            ///< The bass' groove level in dB: the maximum of #m_dropSlots.

    // ---- DJ-STOP detection (see AudioFeatures::breakHold/breakSlam) ----
    float m_lvlFast = 0.f;      ///< ~60 ms full-band level EMA.
    float m_lvlSlow = 0.f;      ///< ~2.5 s reference level EMA (frozen during a stop).
    int   m_stopBlocks = 0;     ///< Blocks spent in the current stop/collapse/slam state.
    bool  m_stopActive = false; ///< True while a DJ stop (full-spectrum collapse) is in progress.
    float m_breakSlam = 0.f;    ///< Decaying slam-back pulse; see AudioFeatures::breakSlam.
};

#endif // DROPDETECTOR_H
