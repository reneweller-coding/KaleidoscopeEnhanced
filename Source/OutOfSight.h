//---------------------------------------------------------------------------
//                              OutOfSight
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  What a shader will look like, drawn tiny and out of sight before the audience sees it (25.12.2026).
 *
 *  A lab looks at every world before it comes (docs/engine-internals.md (115) to (117)): it draws the world as it will
 *  be, with its own program and the photos on screen, into a picture of 240 x 136 nobody sees, and asks how much there
 *  is to see in it.  This class is that picture: the texture, its framebuffer, the way back to the CPU, and the GL
 *  state around it.  What a look shows -- the program, its uniforms, its textures -- is the caller's business:
 *
 *      m_tiny.begin();            // keeps the GL state; from here on the tiny picture is drawn into
 *      ...                        // the uniforms as they will be then
 *      m_tiny.shoot( 0 );         // one look
 *      ...                        // the uniforms for the next one
 *      m_tiny.shoot( 1 );
 *      ...                        // the uniforms as they were
 *      m_tiny.end();              // the GL state as it was
 *
 *      if ( m_tiny.structure( 0 ) < WorldJudge::Shows ) ...    // some four frames later
 *
 *  A look is read back as a small mip of the picture through a pixel buffer.  Asked for right away the CPU waits until
 *  the graphics card has drawn it; four frames later it is there and nothing waits.
 *
 *  All calls belong on the render thread with the GL context current.
 *
 *  @author René Weller
 */

#pragma once

#include <vector>

typedef unsigned int GLuint; ///< As in GL: the header stays free of glcore.h, whose macros the editor must not see.

/** @class OutOfSight
 *
 * A tiny picture beside the show, and what was drawn into it as numbers.
 *
 * It holds several looks at a time, each in a slot of its own: a caller draws all looks of a question, waits, and reads
 * them together.  The GL objects are made by the first begin() and go with release() or the destructor.
 **/
class OutOfSight
{
public:
    static constexpr int W = 240; ///< Width of the tiny picture.
    static constexpr int H = 136; ///< Its height.

    /**  Creates no GL object yet.
     *
     * @param looks  How many looks are kept at a time: slots 0 .. looks - 1. (in)
     * @param level  The mip that is read back: 4 is 15 x 8 texels, 3 is 30 x 17, 2 is 60 x 34. (in)
     **/
    explicit OutOfSight( int looks, int level = 4 )
        : m_looks( looks ),
          m_level( level )
    {
    }
    /** Deletes the GL objects: the owner goes while the context is current. */
    ~OutOfSight() { release(); }

    /**  Keeps the GL state a look changes, and makes the tiny picture the one that is drawn into.
     *
     * @sideeffects
     *   Binds the framebuffer and sets the viewport; the first call creates the GL objects (on texture unit 41, which
     *   stays the active one then).
     **/
    void begin();
    /**  Draws a look with the current program -- the triangle that covers the picture -- and keeps it.
     *
     * @param slot  Where it is kept. (in)
     *
     * @sideeffects
     *   Switches blending, the depth and the scissor test off, binds the empty vertex array; see also keep().
     **/
    void shoot( int slot );
    /**  Keeps what is in the tiny picture: its mips are made, and one of them is asked for.
     *
     * For a look the caller draws in a way of its own; shoot() does it itself.
     *
     * @param slot  Where it is kept. (in)
     *
     * @sideeffects
     *   Makes texture unit 41 the active one, with the tiny picture on it, and binds the pixel-pack buffer.
     **/
    void keep( int slot );
    /** Puts back the state begin() kept: framebuffers, viewport, tests, vertex array, pixel buffer, active unit. */
    void end();

    /**  A look as numbers.
     *
     * @param slot  Which one. (in)
     *
     * @return
     *   columns() x rows() texels from the bottom up, red, green and blue interleaved, each 0..1; empty before the
     *   first begin(), black where the graphics card gave nothing.  Waits for a look that is not drawn yet.
     **/
    std::vector<float> texels( int slot ) const;
    /**  How much there is to see in a look (PictureGuard::structure()).
     *
     * @param slot  Which one. (in)
     *
     * @return
     *   The structure; 1 before the first begin().  Waits for a look that is not drawn yet.
     **/
    float structure( int slot ) const;

    /**  Width of the mip that is read back.
     *
     * @return
     *   Texels across.
     **/
    int columns() const { return W >> m_level; }
    /**  Height of the mip that is read back.
     *
     * @return
     *   Texels down.
     **/
    int rows() const { return H >> m_level; }

    /** Deletes the GL objects, and the looks with them; the next begin() makes new ones. */
    void release();

private:
    /** Not copyable. */
    OutOfSight( const OutOfSight & ) = delete;
    /**  Not assignable; see the copy constructor.
     *
     * @return
     *   Nothing: the operator is deleted, so no call compiles.
     **/
    OutOfSight &operator=( const OutOfSight & ) = delete;

    /** The GL state a look changes. */
    struct StateS
    {
        int           viewport[4] = {}; ///< The viewport.
        int           drawFb = 0;       ///< The framebuffer drawn into.
        int           readFb = 0;       ///< The one read from.
        int           activeTex = 0;    ///< The active texture unit.
        int           vao = 0;          ///< The vertex array.
        int           pack = 0;         ///< The buffer pixels are read into.
        unsigned char blend = 0;        ///< Blending.
        unsigned char depth = 0;        ///< The depth test.
        unsigned char scissor = 0;      ///< The scissor test.
    };

    /**  Bytes of one look in the pixel buffer: RGBA, a float each.
     *
     * @return
     *   The bytes.
     **/
    size_t lookBytes() const { return static_cast<size_t>( columns() * rows() * 4 ) * sizeof( float ); }

    const int m_looks;   ///< Slots.
    const int m_level;   ///< The mip that is read back.
    GLuint    m_tex = 0; ///< The tiny picture (RGBA16F with mips).
    GLuint    m_fbo = 0; ///< Its framebuffer.
    GLuint    m_pbo = 0; ///< The mips of the looks.
    StateS    m_was;     ///< The state at begin().
};
