//---------------------------------------------------------------------------
//                              PhraseFinder
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  Which beat of its eight bars the music is at.
 *
 *  @author René Weller
 */

#ifndef PHRASEFINDER_H
#define PHRASEFINDER_H

#include "GrooveTracker.h"

/**  Finds the beginning of the eight-bar phrase from what changes there.
 *
 * A listener that goes by another one: GrooveTracker's beats.
 *
 * Dance music and most songs are built of eight bars, and what changes -- an instrument, a chord, the drums' figure --
 * changes at their beginning, now and then after four bars, seldom elsewhere.  Every beat line is measured for eight
 * kinds of change, two of them with the two bars after it; a kind's rank among the last 160 lines says how unusual it
 * is.  How much more often a rank like this stands on the first beat of eight bars, of four, of two, of one, on the
 * third beat or between is learnt (Weight).  A count of 32 runs along (a hidden Markov model whose states are the 32
 * beats; it may slip to 0 with a small probability), and collects this evidence.
 *
 * In:  AudioFrame::bands, chroma, out.dropCount; the places the groove has closed.
 * Out: published: phraseBeat, phraseConf, barConf.  Turns the groove's place 0 to the bar's first beat, once it is sure
 * of it.
 **/
class PhraseFinder
{
public:
    static constexpr int Count = 32; ///< Beats of a phrase: eight bars of four.

    /** Nothing has been heard. */
    PhraseFinder() { newSong(); }
    /**  Listens to one block.
     *
     * @param frame   The block, after HarmonyTracker. (in,out)
     * @param groove  The groove after the same block; its bar is turned if it begins elsewhere. (in,out)
     **/
    void process( AudioFrame &frame, GrooveTracker &groove );
    /** A new song: it is counted from its own beginning. */
    void newSong();

private:
    static constexpr int   Ahead = 8;     ///< A beat line is judged once so many beats after it have been heard.
    static constexpr int   Keep = 32;     ///< Beats that are kept (at least 2 * #Ahead + 1).
    static constexpr int   Lines = 160;   ///< Beat lines a new one is ranked among.
    static constexpr int   Kinds = 8;     ///< Kinds of change.
    static constexpr int Classes = 6; ///< Classes of beats: the first of 8 bars, of 4, of 2, of 1, the third, the rest.
    static constexpr float Slip = 0.004f; ///< Probability that a phrase is cut short at a beat.

    /** What a beat was like. */
    struct BeatS
    {
        float bands[AudioFeatures::SpectrumBands] = {}; ///< The 32 bands, its mean, in dB.
        float chroma[12] = {};                          ///< The pitch classes, its sum.
        float hits[4][GrooveTracker::Registers] = {};   ///< The hits at its four places: 1 a loud one.
    };

    /**  A beat that is kept.
     *
     * @param number  Its number, not older than #Keep. (in)
     *
     * @return
     *   The beat.
     **/
    const BeatS &beat( int number ) const { return m_beat[number % Keep]; }
    /**  How far the bands before and after a line are apart.
     *
     * @param line   The line: the beginning of this beat. (in)
     * @param width  Beats on either side. (in)
     * @param bands  How many of the bands, from the lowest. (in)
     *
     * @return
     *   Their mean difference in dB, each at most 15.
     **/
    float bandsApart( int line, int width, int bands ) const;
    /**  How different the harmony is before and after a line.
     *
     * @param line   The line: the beginning of this beat. (in)
     * @param width  Beats on either side. (in)
     *
     * @return
     *   0 the same .. 1 nothing in common.
     **/
    float chromaApart( int line, int width ) const;
    /**  The eight kinds of change at a line.
     *
     * @param line  The line: the beginning of this beat. (in)
     * @param out   The changes. (out)
     **/
    void measure( int line, float out[Kinds] ) const;
    /**  What a line's changes say about its count.
     *
     * @param change  measure()'s result; joins the lines that are kept. (in)
     * @param out     The evidence for each class of beats (logarithmic). (out)
     **/
    void weigh( const float change[Kinds], float out[Classes] );
    /** A beat is over (it is in #m_now): the count goes on by one, with the evidence of the line #Ahead beats back. */
    void endBeat();

    // ---- the beat that is running ----
    BeatS m_now;                               ///< Sums so far.
    int   m_blocks = 0;                        ///< Blocks in it.
    float m_top[AudioFeatures::SpectrumBands]; ///< Each band's loudest, in dB; sinks by 0.04 dB a second.
    int   m_grid = -1;                         ///< GrooveTracker::ClosedS::grid of the last place.
    int   m_drops = 0;                         ///< AudioFeatures::dropCount as it was.

    // ---- the count ----
    BeatS m_beat[Keep];           ///< The last beats (ring).
    int   m_beats = 0;            ///< How many there have been.
    float m_change[Lines][Kinds]; ///< The changes at the last lines (ring).
    int   m_lines = 0;            ///< How many there have been.
    float m_odds[Count];          ///< How likely the line #Ahead beats back has each count.
    int   m_count = 0;            ///< The count of the beat that begins next.
    float m_conf = 0.f;           ///< How likely it is.
    int   m_line = 0;             ///< Which beat of the groove's bar that is.
    float m_bar = 0.f;            ///< How likely the groove's place 0 is the bar's first beat.
};

#endif // PHRASEFINDER_H
