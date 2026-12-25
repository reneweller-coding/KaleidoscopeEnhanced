//---------------------------------------------------------------------------
//                              BassLine
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  The note the bass is at.
 *
 *  @author René Weller
 */

#ifndef BASSLINE_H
#define BASSLINE_H

#include "AudioFrame.h"

/**  Reads the bass's note from the finished mix, and how sure that is.
 *
 * A listener: nothing in the analysis reads what it finds.
 *
 * The lows (27 to 330 Hz), thinned out to about 2400 samples a second, are compared with themselves some time ago
 * (YIN: de Cheveigne and Kawahara 2002).  A note is a pitch that holds for four blocks: a kick, whose pitch falls, is
 * none, and a note rings on under it.
 *
 * It tells where the bass IS, not when a note begins: on ten finished mixes, against their separated basses, the note
 * was right for 77 % of the time, but of the changes it told only 36 % were some.  So there is no pulse for them.
 *
 * In:  the block's mono samples.
 * Out: published: bassPitch, bassConf.
 **/
class BassLine
{
public:
    /**  Listens to one block.
     *
     * @param frame  The block. (in,out)
     **/
    void process( AudioFrame &frame );

private:
    static constexpr int   Keep = 512;     ///< Thinned samples kept (a power of two).
    static constexpr float LowHz = 31.f;   ///< The lowest pitch looked for ...
    static constexpr float HighHz = 260.f; ///< ... and the highest: three octaves.
    static constexpr int   Holds = 4;      ///< Blocks a pitch has to hold to be a note.

    /** A second-order filter section, transposed direct form II. */
    struct SectionS
    {
        float b[3] = {}; ///< The coefficients of the input, now and one and two samples ago.
        float a[2] = {}; ///< Those of the output, one and two samples ago.
        float z[2] = {}; ///< Its state.
    };

    /**  Computes the filters.
     *
     * @param rate  Sample rate in Hz. (in)
     **/
    void prepare( int rate );
    /**  The pitch of the last 60 ms.
     *
     * @param periodic  How well the sound repeats at it, 0..1. (out)
     *
     * @return
     *   Octaves above LowHz.
     **/
    float pitch( float &periodic ) const;

    int      m_rate = 0;         ///< Sample rate the filters are made for.
    int      m_thin = 20;        ///< Every which sample is kept.
    int      m_skip = 0;         ///< Samples until the next one that is.
    SectionS m_filter[3];        ///< Two low-pass sections (Butterworth, fourth order) and a high-pass one.
    float    m_past[Keep] = {};  ///< The lows (ring).
    int      m_head = 0;         ///< Next write index in it.
    float    m_top = 1e-3f;      ///< The loudest they have been, sinking by half a dB a second.
    float    m_last[Holds] = {}; ///< The pitches of the last blocks; -1: none.
    int      m_at = 0;           ///< Next write index in it.
    float    m_note = -1.f;      ///< The note, octaves above LowHz; -1: none yet.
    float    m_glide = 0.f;      ///< It, gliding within 70 ms.
    float    m_quiet = 1e3f;     ///< Seconds since a note was heard.
    float    m_conf = 0.f;       ///< How much of the last second and a half had one.
};

#endif // BASSLINE_H
