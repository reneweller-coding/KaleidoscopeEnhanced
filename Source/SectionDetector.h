//---------------------------------------------------------------------------
//                              SectionDetector
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  The music's form: where a new section begins (a verse, a chorus, a break), and whether it has been heard before.
 *
 *  @author René Weller
 */

#ifndef SECTIONDETECTOR_H
#define SECTIONDETECTOR_H

#include "AudioFrame.h"

#include <cstdio>

/**  Section changes and the memory of a song's sections.
 *
 * In:  AudioFrame::bands, hits; the last block's musicPresence and dropCount (and, for the trace, chroma).
 * Out: published: sectionCount, sectionNovelty, sectionThreshold, sectionId, sectionKnown.
 **/
class SectionDetector
{
public:
    /** A new song: the windows start over, and only its own sections are recognised. */
    void newSong();
    /** A drop is a section change: none beside it for 12 s. */
    void holdOff();
    /**  Watches one block.
     *
     * @param frame  The block, after DrumHits. (in,out)
     * @param trace  Receives the detector's frames, 55 floats every 0.1 s (AudioAnalyzer::M_SectionTrace), or null.
     * (in)
     **/
    void process( AudioFrame &frame, FILE *trace );

private:
    static const int NB = AudioFeatures::SpectrumBands; ///< Bands.

    /**  A 0.1-s frame is complete: its shape, the novelty, and whether a change begins here.
     *
     * @param frame  The block. (in)
     * @param sum    Sum of the block's bands: silence begins no section. (in)
     * @param trace  See process(). (in)
     *
     * @return
     *   True if the change found one frame ago stands.
     **/
    bool closeFrame( const AudioFrame &frame, float sum, FILE *trace );
    /** A section has begun: has it been heard before?  Its number, and its fingerprint into the memory. */
    void recognise();

    static const int     SecA = 30;                                   ///< The recent window: 3 s of 0.1-s frames.
    static const int     SecB = 120;                                  ///< The window before it: 12 s.
    static const int     SecRingLen = SecA + SecB;                    ///< Frames kept.
    static const int     SecDims = AudioFeatures::SpectrumBands + 1;  ///< The 32 bands' log shape, and the loudness.
    static constexpr int SecMedLen = 600;                             ///< The novelty's last minute, for its median.
    float m_secAcc[AudioFeatures::SpectrumBands] = {}; ///< Band power summed over the current frame's blocks.
    int                  m_secAccN = 0;                               ///< Blocks in it.
    float                m_secAccSecs = 0.f;                          ///< Seconds in it.
    float                m_secOnsAcc[3] = {};                         ///< The band groups' onset envelopes summed over
                                                                      ///< the frame's blocks (for the trace only).
    float m_secRing[SecRingLen][SecDims] = {};                        ///< The last 15 s of frames (dB).
    int   m_secRingPos = 0;                                           ///< Where the next frame goes (the oldest one).
    int   m_secFrames = 0;                                            ///< Frames since the start (or the song's).
    float m_secNovHist[SecMedLen] = {};                               ///< The novelty of the last minute.
    int   m_secNovPos = 0;                                            ///< Where the next one goes.
    int   m_secNovN = 0;                                              ///< How many there are.
    int   m_secMedTick = 0;                                           ///< Frames until the median is taken again.
    float m_secNovMed = 0.f;                                          ///< Their median.
    float m_secNovelty = 0.f;   ///< The novelty over its median of the last minute; see AudioFeatures::sectionNovelty.
    int   m_secCooldown = 0;    ///< Frames until the next section trigger is allowed.
    bool  m_secPending = false; ///< A change found in the last frame, published in this one unless a drop came.
    int   m_secPendingDrops = 0;                                      ///< AudioFeatures::dropCount when it was found.
    float m_secThr = 2.5f;    ///< The relative novelty a change must exceed (see AudioFeatures::sectionThreshold).
    int   m_sectionCount = 0; ///< Cumulative section-change count; see AudioFeatures::sectionCount.

    long long m_secWarm = 0; ///< Blocks since the start: the fingerprint's EMA settles on it, the log line's clock.

    /** Song-structure memory: spectral fingerprints of the sections heard so far.
     *
     * #m_secPrint is a ~1 s EMA of the shape (at trigger time it is already
     * ~90% the NEW section, unlike the laggier 2.5 s average). On a section
     * trigger it is matched against the stored prints (cosine similarity) —
     * the same chorus is recognised when it returns.
     **/
    static const int MaxSectionPrints = 8;
    float m_secPrint[AudioFeatures::SpectrumBands] = {}; ///< ~1 s EMA of the spectral shape (used as the section
                                                         ///< fingerprint).
    float m_secPrints[MaxSectionPrints][AudioFeatures::SpectrumBands] = {}; ///< Stored fingerprints of
                                                                            ///< previously-seen sections.
    int  m_secPrintUse[MaxSectionPrints] = {}; ///< Last-used stamp per stored fingerprint (LRU replacement policy).
    int  m_secPrintN = 0;                                                   ///< Number of stored fingerprints so far.
    int  m_secPrintEpoch[MaxSectionPrints] = {}; ///< The song (m_songEpoch) each stored fingerprint was heard in.
    int  m_songEpoch = 0;    ///< Songs begun so far (newSong()): a section is only recognised within its song.
    int  m_secCurId = -1;    ///< Current section's id (index into #m_secPrints); see AudioFeatures::sectionId.
    bool m_secKnown = false; ///< Whether the current section matched a stored print (vs. was newly stored, possibly in
                             ///< a recycled slot); see AudioFeatures::sectionKnown.
};

#endif // SECTIONDETECTOR_H
