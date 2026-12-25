//---------------------------------------------------------------------------
//                              AudioInputs
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  What a shader or a formula can read about the music, made from the one table Source/AudioInputs.def: the uniforms'
 *  slots, names and descriptions, and their values in an AudioFeatures.
 *
 *  Before there was the table (25.12.2026) the same inputs stood in nine lists kept by hand: the program had 67 names,
 *  the preset editor 56 of them, the handbook 49, the two tables of the shaders' comments 38 and 35, the formulas 33, a
 *  scene's compute stage 18.
 *
 *  @author René Weller
 */

#ifndef AUDIOINPUTS_H
#define AUDIOINPUTS_H

#include "AudioFeatures.h"
#include "ExprEval.h"

/** The inputs of the shaders and the formulas (AudioInputs.def). */
namespace audioinputs
{
/** How an input moves, and so what a shader may do with it (the authors' handbook, V7 to V7h). */
enum SpeedE
{
    FIXED,  ///< No signal: a texture, a state of the engine, a number rolled once.
    CLOCK,  ///< Runs on without an end and never jumps: an angle, a way, the phase of something periodic.
    CYCLE,  ///< Runs and starts over: only inside something periodic, or as a blend that has ended by then.
    SLOW,   ///< Moves over half a second to some seconds: what a shape or the whole frame may follow.
    MEDIUM, ///< Follows within a fifth to half a second: colour, light, a thing in the picture.
    FAST,   ///< Follows a hit within a tenth of a second: light only.
    STEP    ///< Changes at once: only behind a fade.
};

/** Slot of each uniform of the table in a program's location cache (AL_<id>); AL_COUNT is their number. */
enum AudioLocE
{
/// @cond AUDIO_INPUT_ROWS
#define AUDIO_INPUT( id, uniform, formula, value, speed, range, meaning ) AL_##id,
#define AUDIO_ARRAY( id, uniform, count, value, speed, range, meaning )   AL_##id,
#define AUDIO_VECTORS( id, uniform, count, value, speed, range, meaning ) AL_##id,
#define HOST_INPUT( id, uniform, type, source, speed, range, meaning )    AL_##id,
#include "AudioInputs.def"
    /// @endcond
    AL_COUNT
};

/** One row of the table. */
struct InputS
{
    const char *uniform; ///< The uniform's name; "" for what formulas alone read.
    const char *type;    ///< Its GLSL type (an array's: of one element).
    int         count;   ///< Its elements: 1, or the length of an array.
    bool        number;  ///< One number of AudioFeatures: a preset's formula of the uniform's name takes its place.
    const char *formula; ///< The name of the formulas' variable; "" for what shaders alone read.
    SpeedE      speed;   ///< How it moves.
    const char *range;   ///< Its values, for the reader.
    const char *meaning; ///< What it is, in a sentence.
};

/** The table: the uniforms in the order of their slots, then what formulas alone read. */
inline constexpr InputS Inputs[] = {
/// @cond AUDIO_INPUT_ROWS
#define AUDIO_INPUT( id, uniform, formula, value, speed, range, meaning ) \
    { uniform, "float", 1, true, formula, speed, range, meaning },
#define AUDIO_ARRAY( id, uniform, count, value, speed, range, meaning ) \
    { uniform, "float", count, false, "", speed, range, meaning },
#define AUDIO_VECTORS( id, uniform, count, value, speed, range, meaning ) \
    { uniform, "vec4", count, false, "", speed, range, meaning },
#define HOST_INPUT( id, uniform, type, source, speed, range, meaning ) \
    { uniform, type, 1, false, "", speed, range, meaning },
#define FORMULA_INPUT( id, formula, value, speed, range, meaning ) \
    { "", "float", 1, false, formula, speed, range, meaning },
#include "AudioInputs.def"
    /// @endcond
};

/**  Whether the rows for formulas alone stand behind all uniforms, so that a slot is a row's number.
 *
 * @return
 *   True if they do.
 **/
constexpr bool slotsAreRows()
{
    int row = 0;
    for ( const InputS &i : Inputs )
        if ( ( i.uniform[0] != 0 ) != ( row++ < AL_COUNT ) )
            return false;
    return true;
}
static_assert( slotsAreRows(), "AudioInputs.def: the rows FORMULA_INPUT stand last" );

/**  Hands out every number the shaders can read.
 *
 * @param f    The features they are taken from. (in)
 * @param put  Called for each as put( slot, value ). (in)
 **/
template <typename PutT>
void eachNumber( const AudioFeatures &f, PutT &&put )
{
/// @cond AUDIO_INPUT_ROWS
#define AUDIO_INPUT( id, uniform, formula, value, speed, range, meaning ) put( static_cast<int>( AL_##id ), value );
#include "AudioInputs.def"
    /// @endcond
}

/**  Hands out every row of numbers the shaders can read.
 *
 * @param f    The features they are taken from. (in)
 * @param put  Called for each as put( slot, count, pointer to the first ). (in)
 **/
template <typename PutT>
void eachArray( const AudioFeatures &f, PutT &&put )
{
/// @cond AUDIO_INPUT_ROWS
#define AUDIO_ARRAY( id, uniform, count, value, speed, range, meaning ) \
    put( static_cast<int>( AL_##id ), static_cast<int>( count ), value );
#include "AudioInputs.def"
    /// @endcond
}

/**  Hands out every row of places with four numbers each.
 *
 * @param f    The features they are taken from. (in)
 * @param put  Called for each as put( slot, count of the places, pointer to the first number ). (in)
 **/
template <typename PutT>
void eachVectors( const AudioFeatures &f, PutT &&put )
{
/// @cond AUDIO_INPUT_ROWS
#define AUDIO_VECTORS( id, uniform, count, value, speed, range, meaning ) \
    put( static_cast<int>( AL_##id ), static_cast<int>( count ), value );
#include "AudioInputs.def"
    /// @endcond
}

/**  The values of the formulas' variables.  The one place that knows them: the scenes, their compute stage, the camera
 * rig and the preview of the editor all ask here.
 *
 * @param f         The features they are taken from. (in)
 * @param timeVal   The scene's time in seconds. (in)
 * @param seeds     The three random numbers of the activation. (in)
 * @param progress  The scene's way through its time alone on the screen, 0..1. (in)
 * @param v         The values, ExprVars::V_COUNT of them. (out)
 **/
inline void formulaValues( const AudioFeatures &f, float timeVal, const float seeds[3], float progress, float *v )
{
/// @cond AUDIO_INPUT_ROWS
#define AUDIO_INPUT( id, uniform, formula, value, speed, range, meaning ) v[ExprVars::V_##id] = value;
#define FORMULA_INPUT( id, formula, value, speed, range, meaning )        v[ExprVars::V_##id] = value;
#include "AudioInputs.def"
    /// @endcond
}
}

#endif
