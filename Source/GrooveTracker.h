//---------------------------------------------------------------------------
//                              GrooveTracker
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  The pattern of the bar: which of its sixteenths have a kick, a snare, a hat, and when the next one is due.
 *
 *  @author René Weller
 */

#ifndef GROOVETRACKER_H
#define GROOVETRACKER_H

#include "AudioFrame.h"

/**  Learns the rhythm of the last bars and says when its next hits are due.
 *
 * A listener: of the analysis only SpeechGate reads what it finds, a block later (#AudioFeatures::grooveConf: is there
 * a pattern in the strokes?).
 *
 * Everything else in the analysis answers a hit when it has been heard.  Dance music repeats its bar, so most hits can
 * be known beforehand: this class lays a grid of sixteen places over the bar, learns for three registers how strong a
 * hit is at each place, and publishes the time to the next one that is due -- what a movement needs that is to ARRIVE
 * with the hit instead of starting with it.
 *
 * It looks for the grid by itself (look()), in the last eleven seconds of the three onset functions: the distances at
 * which they repeat, the phase at which a comb of beats meets most of them, and of those the grid under which the bars
 * are most alike.  A pattern needs a grid that stands still under it and that its own hits steer, so BeatGrid's is not
 * used; its beats are right as often (on 18 songs with tapped beats 75 % of BeatGrid's and 78 % of this one's, both
 * with the right tempo for 94 % of the time).
 *
 * In:  AudioFrame::rise, frames, sampleRate.
 * Out: published: groove, grooveBar, grooveBpm, grooveNext, grooveSince, grooveSure, grooveConf, grooveDepart,
 *      grooveDensity, grooveSwing, grooveSyncopation.
 **/
class GrooveTracker
{
public:
    static constexpr int Places = AudioFeatures::GroovePlaces; ///< The bar's places: sixteenths.
    static constexpr int Registers = 3;                        ///< Low, middle, high: kick, snare, hats.

    /** What became of the place that was closed last (the phrase listens to it, and the self test). */
    struct ClosedS
    {
        bool  now = false;           ///< It was closed with this block.
        int   grid = 0;              ///< How many grids have been taken so far: another number, another beat.
        int   place = 0;             ///< Its number in the bar, 0 .. Places - 1.
        float ago = 0.f;             ///< Seconds since it was due.
        float level[Registers] = {}; ///< The strongest onset around it: 1 as loud as the register's loud hits.
        bool  hit[Registers] = {};   ///< That is a hit.
        bool  due[Registers] = {};   ///< The pattern had one there.
        float when[Registers] = {};  ///< Seconds from the place to the hit: later positive.
        float late[Registers] = {};  ///< Seconds from the hit's usual time to it.
    };

    /**  Listens to one block.
     *
     * @param frame  The block, after SpectrumAnalysis. (in,out)
     **/
    void process( AudioFrame &frame );
    /** A new song: its rhythm is learnt from its first bar on. */
    void newSong();
    /**  The place closed last.
     *
     * @return
     *   The place; ClosedS::now says whether it was closed with the last block.
     **/
    const ClosedS &closed() const { return m_closed; }
    /**  The bar begins elsewhere (PhraseFinder has found out): its places are numbered anew.
     *
     * @param frame  The block, after process(): published again. (in,out)
     * @param beats  The number that the bar's first beat has had so far, 1..3. (in)
     **/
    void turn( AudioFrame &frame, int beats );

private:
    static constexpr int   Rate = 100;   ///< Onset samples a second: the grid is computed in these.
    static constexpr int   Past = 1100;  ///< Kept of them: eleven seconds.
    static constexpr int   Cells = 64;   ///< Places a hit's loudness is judged by: four bars.
    static constexpr float Never = 1e5f; ///< Samples: "not in sight".

    /** A grid of beats. */
    struct GridS
    {
        float beat = 0.f;  ///< Samples from one beat to the next; 0: there is no grid.
        float phase = 0.f; ///< Samples since the last beat.
    };

    /**  The onset functions some time ago.
     *
     * @param ago  Samples back, 0 the newest. (in)
     *
     * @return
     *   Its three values.
     **/
    const float *onset( int ago ) const { return m_past[( m_head - 1 - ago + 2 * Past ) % Past]; }
    /**  How much a register counts where the three are weighed against each other.
     *
     * @param d  The register. (in)
     *
     * @return
     *   The kick 1, the others 0.7.
     **/
    static float weight( int d ) { return d == 0 ? 1.f : 0.7f; }
    /**  How alike two bars are.
     *
     * @param u      One, Places values. (in)
     * @param v      The other. (in)
     * @param least  A spread below which a bar has no pattern. (in)
     *
     * @return
     *   Their correlation, -1 .. 1; 0 if one of them has no pattern.
     **/
    static float alike( const float *u, const float *v, float least );

    /**  Writes the groove's fields.
     *
     * @param frame  The block. (in,out)
     **/
    void publish( AudioFrame &frame ) const;
    /**  One hundredth of a second.
     *
     * @param rise  The onset functions of the three registers. (in)
     **/
    void sample( const float *rise );
    // ---- the grid ----
    /**  The strongest onsets around the places of the last bars, were the beats at a given grid.
     *
     * @param grid  The grid. (in)
     * @param bars  How many bars back. (in)
     * @param out   The places, bars * Places of them, the oldest first, the last one closed just now. (out)
     *
     * @return
     *   False if that much has not been heard yet.
     **/
    bool cells( const GridS &grid, int bars, float ( *out )[Registers] ) const;
    /**  How much the last bars repeat under a grid: each against the mean of the others.
     *
     * @param grid  The grid. (in)
     *
     * @return
     *   Their mean correlation, up to six bars; -1 if two bars have not been heard yet.
     **/
    float repeats( const GridS &grid ) const;
    /** Prepares a look at the grid: the onsets of all that is kept, sharpened, each register against its own loudest.
     */
    void sharpen();
    /**  How strong the sharpened onsets are on the beats of a grid.
     *
     * @param grid  The grid. (in)
     *
     * @return
     *   Their mean over the beats that are kept.
     **/
    float comb( const GridS &grid ) const;
    /**  The grids that come into question.
     *
     * @param found  Up to three. (out)
     *
     * @return
     *   Their number: the strongest distances of repetition, each with the phase its comb is strongest at.
     **/
    int candidates( GridS *found ) const;
    /** Looks for the grid: takes one if there is none, follows a drifting tempo, changes to a clearly better one. */
    void look();
    /**  Takes a grid and learns its pattern from the bars that are kept.
     *
     * @param grid  The grid. (in)
     **/
    void take( const GridS &grid );
    // ---- the pattern ----
    /** From when on an onset is a hit: against the loud ones of the last four bars, in each register. */
    void judge();
    /** The next place is over: was there a hit, was one due, and what it teaches. */
    void close();
    /** Compares the last bar with what had been expected: confidence and departure. */
    void compare();
    /**  How well the pattern had foretold the last bar.
     *
     * @return
     *   0..1.
     *
     * Two things speak for it, and either is enough: that the bar went up and down where the pattern does (a piece
     * whose places all have a hit shows nothing there), and that the hits that were due came, on time (chance would
     * spread them evenly between two places).
     **/
    float foretold() const;
    /** What the pattern is like: density, syncopation, swing. */
    void describe();
    // ---- what is due ----
    /**  The next hit of a register that the pattern is sure of.
     *
     * @param d      The register. (in)
     * @param after  No nearer than this, in samples. (in)
     * @param sure   How often there has been a hit at that place, 0..1. (out)
     *
     * @return
     *   Samples from now, or Never.
     *
     * Of places closer together than HitGap the strongest is taken: what follows it has a goal at most four times a
     * second.
     **/
    float target( int d, float after, float &sure ) const;
    /** One sample on: a register whose hit is due now gets its next goal. */
    void aim();

    static constexpr float HitGap = 0.24f; ///< Seconds: the least distance of two goals of a register.

    // ---- the onsets ----
    float m_past[Past][Registers] = {};  ///< The last eleven seconds of the onset functions (ring).
    int   m_head = 0;                    ///< Next write index in it.
    int   m_count = 0;                   ///< Samples in it.
    float m_rise[Registers] = {};        ///< The strongest onset since the last sample.
    int   m_due = 0;                     ///< Sample frames since the last sample, times Rate.
    float m_sharp[Past][Registers] = {}; ///< sharpen()'s result, the oldest first.
    float m_mix[Past] = {};              ///< The three of it in one, for comb().
    float m_all[Past] = {};              ///< The same without weights and without its mean, for the repetition.
    float m_work[Past + 1] = {};         ///< Scratch.

    // ---- the grid ----
    float m_beat = 0.f;   ///< Samples from one beat to the next; 0: no grid.
    float m_since = 0.f;  ///< Samples since the bar's place 0.
    int   m_place = 0;    ///< The place that is closed next.
    int   m_idle = 0;     ///< Samples since the last look for a grid while there is none.
    float m_better = 0.f; ///< Seconds for which another grid has been better.

    // ---- the pattern ----
    float m_strength[Places][Registers] = {};           ///< How strong a hit is at each place, in the onsets' unit.
    float m_odds[Places][Registers] = {};               ///< How often there is one, 0..1.
    float m_shift[Places][Registers] = {};              ///< When it comes, in samples after the place: what swings.
    float m_loud[Cells][Registers] = {};                ///< The strongest onset at each of the last places (ring).
    int   m_loudHead = 0;                               ///< Next write index in it.
    int   m_loudCount = 0;                              ///< Places in it.
    float m_least[Registers] = { Never, Never, Never }; ///< From here on an onset is a hit.
    float m_came[Places][Registers] = {}; ///< The last sixteen places as they came, in units of #m_least (ring) ...
    float m_told[Places][Registers] = {};               ///< ... and as the pattern had told.
    float m_off[Places][Registers] = {}; ///< How far a hit that was due came from its time, 0 at it .. 1 between two
                                         ///< places; negative: there was none.
    int     m_ring = 0;                                 ///< Next write index in both.
    ClosedS m_closed;                                   ///< See closed().

    // ---- what is due ----
    float m_last[Registers] = { Never, Never, Never }; ///< Samples since the last goal was reached.
    float m_next[Registers] = { Never, Never, Never }; ///< Samples to the next one.
    float m_sure[Registers] = {};                      ///< How often there has been a hit at its place.

    // ---- what is published ----
    float m_conf = 0.f;    ///< How well the pattern foretells, 0..1.
    float m_apart = 0.f;   ///< How far the last beat was from the pattern, over a few eighths.
    float m_usual = 0.f;   ///< The same over half a minute: what this piece always does.
    float m_density = 0.f; ///< See AudioFeatures::grooveDensity.
    float m_sync = 0.f;    ///< See AudioFeatures::grooveSyncopation.
    float m_swing = 0.f;   ///< See AudioFeatures::grooveSwing.
};

#endif // GROOVETRACKER_H
