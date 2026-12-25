//---------------------------------------------------------------------------
//                              ChainMemory
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  What the viewer has seen of the chain laboratories' classes, and what they liked.
 *
 *  A like or a skip of a whole scene says little about a chain lab, whose walk shows dozens of chains in one
 *  activation; what was on screen says more.  The classes shown at the moment weigh a little more (like) or less
 *  (skip), within [0.6, 1.6]: a liked class comes about twice as often as a skipped one, never always and never never,
 *  and the music still picks the region.  A class seen minutes ago is five times less likely than one not seen for six
 *  hours, and one of the last few hardly comes at all.
 *
 *  All labs share this memory; RenderPipeline keeps the taste and the stamps in the settings file.
 *
 *  @author René Weller
 */

#pragma once

#include <map>
#include <set>
#include <string>
#include <utility>
#include <vector>

/** @class ChainMemory
 *
 * The memory; there is one, for all labs.
 **/
class ChainMemory
{
public:
    /** Taste per chain class, key() -> weight in [0.6, 1.6] (absent: 1).
     *
     * Likes and skips of a chain lab weight the classes it showed; among several targets in the music's region the walk
     * takes one with odds after these weights.  RenderPipeline loads and saves it.
     **/
    static std::map<std::string, float> M_ClassTaste;
    /** When each chain class was last on screen: key() -> seconds since the epoch (wall clock).
     *
     * The walk weighs its candidate classes by how long ago the viewer saw them (classNovelty() in
     * LongRunVariety.h), so over days every class comes round instead of the music's favourite few.  RenderPipeline
     * loads it and stores what changed (M_ClassSeenDirty).
     **/
    static std::map<std::string, double> M_ClassSeen;
    static std::set<std::string>         M_ClassSeenDirty; ///< Keys of M_ClassSeen changed since they were stored.
    /** The walk weighs its candidates by novelty (M_ClassSeen); RenderPipeline turns it off for a scripted run
     * (KALEIDO_SEED ...), which must not depend on the wall clock or the settings file.
     **/
    static bool M_ClassNovelty;

    /**  Key of a class in the maps ("knob/class name", slashes replaced: the ini would read them as groups).
     *
     * @param s    Walk stage. (in)
     * @param cls  Class name. (in)
     *
     * @return
     *   The key.
     **/
    static std::string key( int s, const std::string &cls );
    /**  How likely a stage should take a class when several are drawn: its taste times its novelty, and next to nothing
     * for one of the last the labs showed.
     *
     * @param s      Walk stage. (in)
     * @param names  Its classes. (in)
     * @param k      Which of them. (in)
     * @param now    The wall clock, seconds since the epoch. (in)
     *
     * @return
     *   The weight; 1 for every class of a stage without a table.
     **/
    static float odds( int s, const std::vector<std::string> &names, int k, double now );
    /**  A class begins to show: the labs keep off the last ones for a while (odds()).
     *
     * @param s    Walk stage. (in)
     * @param cls  Class name. (in)
     *
     * @sideeffects
     *   Changes s_last.
     **/
    static void begins( int s, const std::string &cls );
    /**  A class is on screen.
     *
     * @param s    Walk stage. (in)
     * @param cls  Class name. (in)
     * @param now  The wall clock, seconds since the epoch. (in)
     *
     * @sideeffects
     *   Changes M_ClassSeen, M_ClassSeenDirty.
     **/
    static void seen( int s, const std::string &cls, double now );
    /**  A like or a skip while a class is on screen; logged.
     *
     * @param s    Walk stage. (in)
     * @param cls  Class name. (in)
     * @param mul  Factor for its taste. (in)
     *
     * @return
     *   The class's key and its new weight.
     *
     * @sideeffects
     *   Changes M_ClassTaste.
     **/
    static std::pair<std::string, float> bump( int s, const std::string &cls, float mul );
};
