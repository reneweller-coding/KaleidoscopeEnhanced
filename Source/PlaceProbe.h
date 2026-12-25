//---------------------------------------------------------------------------
//                              PlaceProbe
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  Which numbers of a scene may move, measured instead of guessed (docs/engine-internals.md (120)).
 *
 *  ShaderModScan reads a shader and judges its numbers from the text.  It has to hold back whatever it cannot prove
 * harmless: a noise's lattice, a tile's number, an angle -- a third of all numbers, and often the ones that shape the
 * picture.  With KALEIDO_PLACES=<file> the program measures them instead: every number of the scene that no clock is
 * multiplied with becomes a uniform, and out of sight the scene is drawn again and again with one of them moved a
 * little further each time, at several moments and with other knobs.  A number that may move changes the picture
 * little by little; one that may not makes a piece of it jump.
 *
 *  Tools/place_table.py runs the scenes through it and writes Engine/places.tsv, from which the program takes its
 * places (EffectShader::prepareModulation()).
 *
 *  @author René Weller
 */

#pragma once

#include <functional>
#include <map>
#include <string>
#include <vector>

namespace placeprobe
{

constexpr int    W = 480;         ///< Width of the pictures.
constexpr int    H = 272;         ///< Their height.
constexpr int    MaxSteps = 64;   ///< Steps of a sweep at most.
constexpr int    Fine = 8;        ///< Places of a sweep where a step of a sixteenth is looked at as well.
constexpr size_t MaxNumbers = 72; ///< Numbers of a shader that are measured at most.

/**  Where the measurements go.
 *
 * @return
 *   The file KALEIDO_PLACES names, or null: this run measures nothing.
 **/
const char *file();

/** What the table says of a scene. */
struct KnownS
{
    std::string                  line;    ///< Its line, as it stands there.
    std::vector<double>          numbers; ///< The numbers that may move, the best first.
    std::vector<float>           way;     ///< How far each may move to either side, relative.
    std::map<std::string, float> knobs;   ///< The knobs that may move, and how far (halves of their range).
};
/**  Looks a scene up in Engine/places.tsv (Tools/place_table.py writes it; read once).
 *
 * @param name  The shader's name, without folder and ending. (in)
 * @param src   Its source. (in)
 *
 * @return
 *   What was measured, or null: nothing, or the source has changed since.
 **/
const KnownS *known( const std::string &name, const std::string &src );

/** What a sweep says about a place. */
struct SweepS
{
    std::vector<int> jumps;      ///< Per step: texels inside areas that changed there and in no step beside it.
    int              fine = 0;   ///< The same in the steps of a sixteenth: areas that change however small the step.
    float            stay = 0.f; ///< The change of a sixteenth over the change of a step: 0.06 smooth .. 1 chaos.
    float            step = 0.f; ///< The mean change of a step, 0..1.

    /**  The largest jump.
     *
     * @return
     *   Its size in texels.
     **/
    int worst() const;
    /**  The jumps as one character per step, for the table.
     *
     * @return
     *   "0" for none, else one more than the logarithm to the base 2 as a digit or a letter.
     **/
    std::string curve() const;
};

/**  Judges a sweep (no GL: the self test checks it with made-up pictures).
 *
 * A texel counts as changed when a channel differs by more than a twentieth, and only inside an area: with its eight
 * neighbours changed as well.  So an edge that moves by a pixel does not count, nor does a thin line.  A step's area
 * is a jump when the steps before and after change nothing there: what moves on passes through its neighbourhood.
 *
 * @param rgba   The pictures one after the other, four bytes a texel, then the Fine pictures. (in)
 * @param steps  How many steps: one picture more than that. (in)
 * @param w      Width. (in)
 * @param h      Height. (in)
 *
 * @return
 *   What it says.
 **/
SweepS judge( const unsigned char *rgba, int steps, int w, int h );
/**  The step beside which a fine picture is taken.
 *
 * @param k      The fine picture's number, 0..Fine-1. (in)
 * @param steps  How many steps the sweep has. (in)
 *
 * @return
 *   The number of the picture it is compared with.
 **/
int fineAt( int k, int steps );

/**  Draws pictures with the bound program and hands them over (needs the current GL context; Audition::begin() and
 * end() keep its state).
 *
 * @param n     How many. (in)
 * @param set   Called before each with its number: sets the uniforms. (in)
 * @param read  Gets all of them, W x H x 4 bytes each. (in)
 **/
void draw( int n, const std::function<void( int )> &set, const std::function<void( const unsigned char * )> &read );

} // namespace placeprobe
