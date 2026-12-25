//---------------------------------------------------------------------------
//                              Audition
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  The bench of the music patch's audition (MusicPatch.h, docs/engine-internals.md (120)): a scene's own program is
 * drawn tiny and out of sight with one of its places moved a little to either side, and the two pictures are read back
 * some frames later without a stall.
 *
 *  One bench for all scenes: a picture of 240 x 136 and sixteen pixel buffers in a ring.  A pair of pictures (or three:
 * the third with the place at rest) is named by its number; a pair whose buffer has been used again since is lost, and
 * is drawn once more.
 *
 *  @author René Weller
 */

#pragma once

#include <functional>
#include <vector>

typedef unsigned int  GLuint;    ///< As in GL: the header stays free of glcore.h, whose macros the editor must not see.
typedef int           GLint;     ///< The same.
typedef unsigned char GLboolean; ///< The same.

/** @class Audition
 *
 * Draws and reads the pairs of tiny pictures.  Every function needs the current GL context.
 **/
class Audition
{
public:
    static constexpr int W = 240;     ///< Width of the tiny picture.
    static constexpr int H = 136;     ///< Its height.
    static constexpr int Level = 1;   ///< The mip read back.
    static constexpr int ReadW = 120; ///< Its width.
    static constexpr int ReadH = 68;  ///< Its height.
    static constexpr int Pairs = 16;  ///< Pairs in flight at most.
    static constexpr int Sides = 3;   ///< Pictures of one pair at most.
    static constexpr int Age = 4;     ///< Frames until a pair is read: the graphics card is done by then.

    /** The GL state a tiny picture changes. */
    struct StateS
    {
        GLint     viewport[4] = {}; ///< The viewport.
        GLint     drawFb = 0;       ///< The framebuffer drawn into.
        GLint     readFb = 0;       ///< The one read from.
        GLint     activeTex = 0;    ///< The active texture unit.
        GLint     unitTex = 0;      ///< The texture bound to the bench's unit.
        GLint     vao = 0;          ///< The vertex array.
        GLint     pack = 0;         ///< The buffer pixels are read into.
        GLboolean blend = 0;        ///< Blending.
        GLboolean depth = 0;        ///< The depth test.
        GLboolean scissor = 0;      ///< The scissor test.
    };

    /**  Keeps the GL state and turns to the tiny picture; makes the bench on the first call.
     *
     * @param s  The state. (out)
     *
     * @return
     *   The number of the pair to draw.
     **/
    static unsigned begin( StateS &s );
    /**  Draws the scene into the tiny picture and asks for it to be read back.
     *
     * @param pair   The pair's number. (in)
     * @param side   0 the first picture of the pair, 1 the second, 2 one of the place at rest. (in)
     * @param paint  Draws; its program is bound. (in)
     **/
    static void shoot( unsigned pair, int side, const std::function<void()> &paint );
    /**  Gives the framebuffer that is bound a depth buffer, for scenes with a geometry of their own.
     *
     * @param w  Its width. (in)
     * @param h  Its height. (in)
     **/
    static void addDepth( int w, int h );
    /**  Puts back the state begin() kept.
     *
     * @param s  The state. (in)
     **/
    static void end( const StateS &s );
    /**  Reads a pair.
     *
     * @param pair   Its number. (in)
     * @param sides  How many pictures of it were drawn. (in)
     * @param rgba   The pictures, ReadW x ReadH texels of four floats each, one after the other. (out)
     *
     * @return
     *   False when its buffer has been used again since: the pair is lost.
     **/
    static bool read( unsigned pair, int sides, std::vector<float> &rgba );

private:
    static GLuint   s_tex;        ///< The tiny picture.
    static GLuint   s_fbo;        ///< Its framebuffer.
    static GLuint   s_pbo[Pairs]; ///< The ring of pixel buffers.
    static unsigned s_next;       ///< The next pair's number.
};
