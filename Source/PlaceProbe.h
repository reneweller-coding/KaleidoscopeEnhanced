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
 * picture.  With KALEIDO_PLACES set to a file the program measures them instead: every number of the scene that no
 * clock is multiplied with becomes a uniform, and out of sight the scene is drawn again and again, at several moments
 * and with other knobs.
 *
 *  - measure(): one number at a time is moved a little further each time (sweep()).  A number that may move changes the
 *    picture little by little; one that may not makes a piece of it jump, dots blink or a seam open.  On the way the
 *    scene itself is examined: every clock that starts a new round is driven to its end, and the picture before and
 *    after is compared.
 *  - prove(), with KALEIDO_PLACES_PROOF=1: the numbers the table has chosen move all together, as they do in the show,
 *    and nothing may jump there either; if something does, the numbers that take part in it are named.
 *
 *  Tools/place_table.py runs the scenes through both and writes Engine/places.tsv, from which the program takes its
 * places (EffectShader::prepareModulation()).
 *
 *  @author René Weller
 */

#pragma once

#include <cstdint>
#include <functional>
#include <map>
#include <string>
#include <vector>

typedef unsigned int GLuint; ///< As in GL: the header stays free of glcore.h, whose macros the editor must not see.
typedef int          GLint;  ///< The same.

namespace placeprobe
{

constexpr int W = 480;            ///< Width of the pictures.
constexpr int H = 272;            ///< Their height.
constexpr int MaxSteps = 128;     ///< Steps of a sweep at most.
constexpr int Fine = 8;           ///< Places of a sweep where a step of a sixteenth is looked at as well.
constexpr int Parts = 8;          ///< Parts a step is cut into that looks like a jump.
constexpr int JumpTexels = 12; ///< An area of this size may change at once unnoticed (texels inside it), or a 300th of
                               ///< what changes.
constexpr size_t MaxNumbers = 72; ///< Numbers of a shader that are measured at most.

/**  Where the measurements go.
 *
 * @return
 *   The file KALEIDO_PLACES names, or null: this run measures nothing.
 **/
const char *file();
/**  Whether the run proves the table instead of measuring anew (KALEIDO_PLACES_PROOF).
 *
 * @return
 *   True for prove().
 **/
bool proving();

/** What the table says of a scene. */
struct KnownS
{
    /** A number that may move. */
    struct NumberS
    {
        double value = 0.;    ///< The number as it stands in the source.
        bool   shape = false; ///< It stands in the vertex stage of a scene with a geometry of its own.
        float  way = 0.f;     ///< How far it may go to either side, relative.
        bool   still = false; ///< It moves the camera or the photo as a whole: nothing for the music.
        float  vis = 0.f;     ///< The largest effect that was measured (musicpatch::EffectS::vis).
        float  disp = 0.f;    ///< The same for how far things move.
        float  carry = 0.f;   ///< The same for how far that carries the picture as a whole.
        float  gain = 0.f;    ///< The same for its light.
    };
    /** A knob that may move. */
    struct KnobS
    {
        float              way = 0.f;     ///< How far it may go, halves of its range.
        bool               still = false; ///< As NumberS::still.
        std::vector<float> cuts;          ///< Where it may not pass, -1..1 of its range.

        /**  Between which ends it may move where it stands: the jumps beside it, or the ends of its range.
         *
         * @param at  Where it stands, -1..1 of its range. (in)
         * @param lo  The lower end. (out)
         * @param hi  The upper end. (out)
         **/
        void span( float at, float &lo, float &hi ) const;
        /**  Where it stands while it moves: a knob rolled at the end of its range, or beside a place where the picture
         * jumps, makes room first, so that the whole swing fits in and no movement is cut off.
         *
         * @param at    Where it was rolled, -1..1 of its range. (in)
         * @param need  How far it is to go to either side; half the span at the most. (in,out)
         *
         * @return
         *   Its middle, -1..1.
         **/
        float rest( float at, float &need ) const;
    };
    std::string                  line;    ///< Its line, as it stands there.
    std::vector<NumberS>         numbers; ///< The numbers, the best first.
    std::map<std::string, KnobS> knobs;   ///< The knobs by name.

    /**  The values of one stage's numbers, for ShaderModScan's Scan::numbers().
     *
     * @param shape  Those of the vertex stage, not of the fragments. (in)
     *
     * @return
     *   The values, the best first; no number (NaN) where one of the other stage stands.
     **/
    std::vector<double> values( bool shape = false ) const;
    /**  Reads a line of the table.
     *
     * @param line  The line. (in)
     * @param name  The scene's name. (out)
     * @param hash  The hash of its source. (out)
     *
     * @return
     *   What it says.
     **/
    static KnownS of( const std::string &line, std::string &name, std::string &hash );
};
/**  Looks a scene up in Engine/places.tsv (Tools/place_table.py writes it; read once).
 *
 * @param name  The shader's name, without folder and ending; "Scene3D/..." for one with a geometry of its own. (in)
 * @param src   Its source; with a geometry the other stages' behind it. (in)
 *
 * @return
 *   What was measured, or null: nothing, or the source has changed since.
 **/
const KnownS *known( const std::string &name, const std::string &src );

/**  The drums a scene uses for nothing but its light (Engine/drum_light.tsv, written by Tools/drum_light.py; read
 * once). They do not count as shown: the music gives them a place in the scene as if it did not know them.
 *
 * @param scene  The shader's file, however its path is written. (in)
 *
 * @return
 *   One bit per voice (musicpatch::VoiceE): KICK, SNARE, HAT; 0 for a scene the table does not name.
 **/
uint32_t drumsAsLight( const std::string &scene );

/**  A 2D scene's own factor on the music's clock (Engine/pace.tsv, written by Tools/scene_pace.py from the flow
 * measured in its picture; read once): a scene that hardly moved runs faster, one that rushes slower.
 *
 * @param scene  The shader's file, however its path is written. (in)
 *
 * @return
 *   The factor; 1 for a scene the table does not name.
 **/
float tempo( const std::string &scene );

/** Draws the scene with the place moved to each of the given positions, and hands the pictures over: one after the
 * other, four bytes a texel. */
using ShootF =
    std::function<void( const std::vector<float> &at, const std::function<void( const unsigned char * )> &look )>;

/** What a sweep says about a place. */
struct SweepS
{
    std::vector<int>   jumps;      ///< Per step: texels inside areas that change there all at once.
    std::vector<float> cuts; ///< Where something jumps, to a sixteenth of a step (if all of the way was asked for).
    float              free = 0.f; ///< How far the place may go to either side before something jumps.
    float              ends = 0.f; ///< The jump that ends the way: where it is, on the side it is.
    int                hard = 0;   ///< The size of the jump that ends the way, texels; 0: nothing jumps on it.
    int                looked = 0; ///< Steps that were looked at in parts.
    int                fine = 0;   ///< Texels inside areas that change however small the step is.
    int                pops = 0;   ///< Dots that come or go on the way instead of moving.
    float              stay = 0.f; ///< The change of a sixteenth over the change of a step: 0.06 smooth .. 1 chaos.
    float              step = 0.f; ///< The mean change of a step, 0..1.

    /**  The jumps as one character per step, for the table.
     *
     * @return
     *   "0" for none, else one more than the logarithm to the base 2 as a digit or a letter.
     **/
    std::string curve() const;
};

/**  Moves a place all its way, step by step, and says what happens (no GL: the self test paints its own pictures).
 *
 * A texel counts as changed when a channel differs by more than a twentieth, and only inside an area: with its eight
 * neighbours changed as well.  So an edge that moves by a pixel does not count, nor does a thin line.  A step's area is
 * suspicious when the steps before and after change nothing there: what moves on passes through its neighbourhood.  So
 * is a step in which the picture as a whole changes far more than in the ones beside it.  Something fast does the same,
 * so the suspicious step is drawn again in parts, and they are judged like the steps: what jumps does so in one part,
 * what is fast passes through an eighth of its way in each.
 *
 * What is smaller than an area is looked at as a dot: a spot of a few texels, brighter or darker than everything round
 * it, that has no such spot near it in the picture of the step before.  A star whose brightness is a number compared
 * with a hash comes and goes that way.
 *
 * @param shoot  Draws. (in)
 * @param way    How far to either side. (in)
 * @param steps  In how many steps; about as large as what the music does in a frame. (in)
 * @param w      Width of the pictures. (in)
 * @param h      Height. (in)
 * @param all    Look for every jump on the way (a knob: it may start anywhere), not only for the nearest. (in)
 *
 * @return
 *   What it says.
 **/
SweepS sweep( const ShootF &shoot, float way, int steps, int w, int h, bool all = false );
/**  How much two pictures differ.
 *
 * @param a  The one, four bytes a texel. (in)
 * @param b  The other. (in)
 * @param w  Width. (in)
 * @param h  Height. (in)
 *
 * @return
 *   Texels inside areas that are not the same (as in sweep()).
 **/
int differs( const unsigned char *a, const unsigned char *b, int w, int h );

/** A scene on the bench: its program is bound, its uniforms and textures are set. */
struct SceneS
{
    /** A knob that may move. */
    struct KnobS
    {
        std::string   name;     ///< Its name.
        float         lo = 0.f; ///< The lower end of its range.
        float         hi = 1.f; ///< The upper one.
        float         at = 0.f; ///< Where it was rolled, -1..1 of its range.
        KnownS::KnobS known;    ///< What the table says (prove()).
    };
    std::string                        name;                 ///< The shader as the preset spells it.
    GLuint prog = 0; ///< The program, rewritten with the run's handles (modscan::Scan::rewrite()).
    GLint                              size = -1;            ///< The uniform that holds the picture's size.
    std::vector<std::string>           numbers;              ///< Per slot of kmodC_: the number and where it stands.
    std::vector<float>                 ways;                 ///< How far each may go (prove()).
    std::vector<KnobS>                 knobs;                ///< The knobs.
    std::vector<std::string> sites; ///< The calls in which a clock starts a new round (modscan::Scan::sites()).
    std::vector<std::string>           notes;                ///< Lines for the file: what the scan says of the numbers.
    int                                looks = 3;            ///< At how many moments it is looked at.
    bool solid = false; ///< It has a geometry of its own: a camera that travels while it is shown.
    std::function<void( bool values )> paint; ///< Draws it into the target that is bound; with values one thing over
                                              ///< the other, not their light added up (Bench::values()).
    std::function<void( float time, float progress )> build; ///< Builds the geometry of a moment, if a program makes
                                                             ///< it.
    std::function<void()> roll; ///< Rolls every uniform anew, uploads it and fills in KnobS::at.
};
/**  Measures what every number and every knob does (needs the current GL context) and writes it into file().
 *
 * @param s  The scene. (in,out)
 **/
void measure( SceneS &s );
/**  Moves the table's numbers and knobs all together and writes whether anything jumps into file().
 *
 * @param s  The scene. (in,out)
 **/
void prove( SceneS &s );

/**  Writes pictures side by side into the folder KALEIDO_PLACES_SHOTS names: a place at both ends of its way and in the
 * middle, to look at.  Nothing without the variable.
 *
 * @param name  The file's name, without folder and ending. (in)
 * @param px    The pictures, W x H x 4 bytes each, the lowest row first. (in)
 * @param n     How many. (in)
 **/
void save( const std::string &name, const unsigned char *px, int n );
/**  Whether pictures are wanted (KALEIDO_PLACES_SHOTS).
 *
 * @return
 *   True if save() writes.
 **/
bool saves();

} // namespace placeprobe
