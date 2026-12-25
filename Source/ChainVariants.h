//---------------------------------------------------------------------------
//                              ChainVariants
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  A chain laboratory's program with only the classes on screen built in (experimental, KALEIDO_SPEC=1).
 *
 *  One lab shader holds every class, and the graphics card reserves registers for the heaviest branch on every pixel.
 *  A variant with the classes on screen built in runs 2.5-6x faster (3D lab: 5.1 -> 1.3 ms for the same world).  Off
 *  by default: a new variant costs a 0.8-1.8 s stall on the NVIDIA driver (its compile blocks the render thread even
 *  from a worker context) -- see docs/leistung-2026-10-01.md.  The chain drawn as passes (ChainPasses) took its place;
 *  a lab without them (KALEIDO_NO_CHAINPASS) can still be measured this way.
 *
 *  @author René Weller
 */

#pragma once

#include <map>
#include <string>
#include <vector>

#include "ChainSource.h"

typedef unsigned int GLuint; ///< As in GL: the header stays free of glcore.h, whose macros the editor must not see.

/** @class ChainVariants
 *
 * The variants of one lab: which one is bound, and which one comes next.
 *
 * While one is bound, a fade of the walk waits at 0 % until the variant with its target is bound (draws()), and at
 * 100 % until the one after it is (ask()).
 **/
class ChainVariants
{
public:
    /**  No variant yet.
     *
     * @param source   The lab's tables; must outlive this object. (in)
     * @param allowed  Whether the scene's program may be exchanged at all. (in)
     **/
    ChainVariants( const ChainSource &source, bool allowed );

    /** A new activation: variants given up in the last one are tried again. */
    void activate();
    /**  Whether the bound program draws a world; always without a variant.
     *
     * @param w  The world. (in)
     *
     * @return
     *   False: a fade that has not begun waits.
     **/
    bool draws( const ChainWorld &w ) const;
    /**  Asks for the variant of the world after a fade.
     *
     * @param after  The world, the fade over. (in)
     *
     * @return
     *   False: the fade waits at its end until the variant is bound.
     **/
    bool ask( const ChainWorld &after );
    /**  One frame: asks for the variant of the world on screen, frees those not wanted for long, and gives up when a
     * fade has waited for more than 4 s (a slow driver).
     *
     * @param w     The world on screen, its fades moved on. (in)
     * @param held  Whether a fade waited in this frame. (in)
     * @param dt    Seconds since the last one. (in)
     **/
    void follow( const ChainWorld &w, bool held, float dt );
    /**  The program of this frame, asked for at its start: every uniform of the frame goes to it.
     *
     * @param prog  The program so far. (in)
     *
     * @return
     *   It, or the variant that takes over, or the lab's own program again.
     **/
    GLuint next( GLuint prog );
    /**  Back to the lab's own program, and every variant freed.
     *
     * @param prog  The program so far. (in)
     *
     * @return
     *   The lab's own.
     **/
    GLuint release( GLuint prog );
    /**  Whether the program was exchanged since the last call: no new activation then, the walk goes on.
     *
     * @return
     *   True once per exchange.
     **/
    bool exchanged();

private:
    /**  Whether variants are used now.
     *
     * @return
     *   False without KALEIDO_SPEC=1, for a lab without a table of its branches, and once they were given up.
     **/
    bool on() const { return m_allowed && !m_off; }
    /**  The defines of the variant for a world: the classes shown and faded to.
     *
     * @param w  The world. (in)
     *
     * @return
     *   "\#define SPEC_<stage>0 <branch>" lines for both ends of every stage.
     **/
    std::string defines( const ChainWorld &w ) const;
    /**  A variant's program, its build started if need be.
     *
     * @param key  Its defines(). (in)
     *
     * @return
     *   The program; 0 while it is being built.
     **/
    GLuint program( const std::string &key );
    /**  Back to the lab's own program.
     *
     * @param prog  The program so far. (in)
     *
     * @return
     *   The lab's own.
     **/
    GLuint revert( GLuint prog );

    const ChainSource            &m_source;            ///< The lab's tables.
    const bool                    m_allowed;           ///< Variants may be used at all.
    GLuint                        m_generic = 0;       ///< The lab's own program while a variant is bound, else 0.
    std::string                   m_bound;             ///< Defines of the bound variant ("" = generic).
    GLuint                        m_next = 0;          ///< The program that takes over with the next frame, 0: none.
    std::string                   m_nextKey;           ///< Its defines.
    std::map<std::string, GLuint> m_programs;          ///< Built variants this lab holds a reference to.
    std::vector<std::string>      m_lru;               ///< Their keys, least recently wanted first.
    float                         m_wait = 0.f;        ///< Seconds a fade has been held for a variant.
    bool                          m_off = false;       ///< Given up for this activation (timeout or failure).
    bool                          m_revert = false;    ///< Back to the lab's own program with the next frame.
    bool                          m_exchanged = false; ///< exchanged()
};
