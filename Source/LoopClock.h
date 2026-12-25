//---------------------------------------------------------------------------
//                              LoopClock
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  Clocks that a shader can take as a float however long the show has been running.
 *
 *  @author René Weller
 */

#ifndef LOOPCLOCK_H
#define LOOPCLOCK_H

#include <cmath>

/** After how much a loopClock() is back at its start: a thousand turns, 2000 pi (as seconds 1 h 44 min). */
constexpr double LoopClockTurns = 6283.185307179586;

/**  A phase or a clock that only grows, kept in double, as the float a shader gets.
 *
 * @param grown  The phase in radians, or the clock in seconds. (in)
 *
 * @return
 *   The same up to LoopClockTurns, and from there again from 0.
 *
 * A float that only grows gets coarser: after 18 hours the seconds move in steps of 1/128, and what turns with them
 * turns unevenly.  Starting over cannot be seen where the shader puts it into sines, or into a rotation, at rates that
 * are whole multiples of 0.001 -- sin( 0.37 * x ) is 370 whole turns further --, or where it only draws lots
 * (floor( x * 27 ), fract( x * 17 )).  It CAN be seen in a noise that drifts with it: loopDrift().
 **/
inline float loopClock( double grown )
{
    return static_cast<float>( std::fmod( grown, LoopClockTurns ) );
}

/**  A drift through a value noise that repeats.
 *
 * @param grown   The way so far, in cells of the noise, kept in double. (in)
 * @param period  After how many cells the noise repeats: a whole number, and one after every factor that the shader
 *                puts in front of the drift. (in)
 *
 * @return
 *   The same up to the period, and from there again from 0.
 *
 * The shader's noise has to repeat, too: loopCell() in Engine/FluidSim.frag and Engine/CfxParticleStep.comp,
 * driftNoise() in Engine/Present.frag.
 **/
inline float loopDrift( double grown, double period )
{
    return static_cast<float>( std::fmod( grown, period ) );
}

#endif // LOOPCLOCK_H
