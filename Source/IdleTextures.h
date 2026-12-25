//---------------------------------------------------------------------------
//                              IdleTextures
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  Textures that go when their owner has not been on screen for a while.
 *
 *  A chain lab keeps its coordinate textures between frames (75-525 MB at 2880x1620); a preset with four labs held
 *  them all for its whole life.  Whoever has such textures derives from this class, says used() in every frame that
 *  needs them, and frees them when it is told to (as ComputeFX::retireIdle() does for the simulations).
 *
 *  @author René Weller
 */

#pragma once

#include <chrono>
#include <set>

#include "coreclock.h"

/** @class IdleTextures
 *
 * The owner of textures that are freed after 25 seconds without use.  All calls belong on the render thread with the
 * GL context current.
 **/
class IdleTextures
{
public:
    /**  Frees the textures of every owner idle for 25 s; once a frame.
     *
     * @sideeffects
     *   Changes s_holders.
     **/
    static void retire()
    {
        const auto now = EngineClock::now();
        for ( auto it = s_holders.begin(); it != s_holders.end(); )
        {
            IdleTextures *e = *it;
            if ( now - e->m_used <= std::chrono::seconds( 25 ) )
            {
                ++it;
                continue;
            }
            it = s_holders.erase( it );
            e->freeTextures();
        }
    }

protected:
    /** Holds nothing yet. */
    IdleTextures() = default;
    /** Forgotten: the textures are the derived class's to free. */
    virtual ~IdleTextures() { s_holders.erase( this ); }

    /**  The textures are used in this frame; those of owners idle for 25 s go.
     *
     * @sideeffects
     *   Changes s_holders.
     **/
    void used()
    {
        m_used = EngineClock::now();
        s_holders.insert( this );
        retire();
    }
    /** Frees the textures; the next frame that needs them makes them again. */
    virtual void freeTextures() = 0;

private:
    /** Not copyable. */
    IdleTextures( const IdleTextures & ) = delete;
    /**  Not assignable; see the copy constructor.
     *
     * @return
     *   Nothing: the operator is deleted, so no call compiles.
     **/
    IdleTextures &operator=( const IdleTextures & ) = delete;

    inline static std::set<IdleTextures *> s_holders; ///< Owners with textures.
    std::chrono::steady_clock::time_point  m_used;    ///< When they were used last.
};
