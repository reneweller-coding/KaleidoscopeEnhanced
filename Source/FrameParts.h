//---------------------------------------------------------------------------
//                              FrameParts
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  The two scenes of a fade cut along their own outlines, for the transitions of the group `motif` (23.12.2026).
 *
 *  A motif transition lifts leaves, stones, a hull or a stretch of sky out of the old scene's picture and lays the new
 *  scene's down.  What is a leaf no pixel shader can tell; PhotoParts::frameMap() can, in about 40 ms on a thread, from
 *  a small copy of the picture.  This class makes that copy without waiting for the GPU (a pixel buffer, read a few
 *  frames later), runs the cut on a thread and hands the result over as a texture:
 *
 *      request( 0, oldScene, w, h );  request( 1, newScene, w, h );     // once, when the fade begins
 *      while the fade runs: if ( poll( false ) ) ... texture( 0 ), texture( 1 )
 *
 *  The maps stay as they are for the whole fade, so a part keeps its shape while it flies, although the scene it shows
 *  goes on moving.  RenderPipeline holds the fade at its start until both maps are there (framePartsProgress()).
 *
 *  A map always exists: before the first cut, and for a picture that has no outlines, texture() is a picture cut into
 *  organic pieces of like size.
 *
 *  All calls belong on the render thread with the GL context current.
 *
 *  @author René Weller
 */

#pragma once

#include <cstdint>
#include <future>

#include "PhotoParts.h"

typedef unsigned int GLuint; ///< As in GL: the header stays free of glcore.h, whose macros the editor must not see.

/** @class FrameParts
 *
 * Cuts two finished pictures of the show into their parts without holding up the render thread.
 **/
class FrameParts
{
public:
    static const int UnitA = 52; ///< Texture unit of texPartsA (the old scene's parts); texPartsB is one up.

    /** Creates no GL object yet. */
    FrameParts() = default;
    /** Waits for a running cut; the GL objects go with the context. */
    ~FrameParts() = default;

    /**  Starts cutting a picture: the small copy is ordered from the GPU, nothing is waited for.
     *
     * @param slot  0 the old scene, 1 the new one. (in)
     * @param tex   The picture's texture. (in)
     * @param w     Its width, pixels. (in)
     * @param h     Its height, pixels. (in)
     *
     * @sideeffects
     *   Binds framebuffers, texture unit 0's texture and the pixel-pack buffer (both buffers back to 0).
     **/
    void request( int slot, GLuint tex, int w, int h );

    /**  Moves the two cuts on: fetches the copies the GPU has finished, starts the threads, uploads what they return.
     *
     * @param wait  Wait for all of it (a video export, the editor) instead of coming back later. (in)
     *
     * @return
     *   true once no requested cut is outstanding.
     **/
    bool poll( bool wait );

    /**  Gives up what was requested: the results are thrown away when they come. */
    void drop();

    /**  Forgets the cuts of the last fade: texture() is the neutral map again, until the next cut is there. */
    void clear();

    /**  The map of a slot, an RGBA8 texture as PhotoParts::frameMap() describes it.
     *
     * @param slot  0 the old scene, 1 the new one. (in)
     *
     * @return
     *   The texture; the neutral map (organic pieces) while there is no cut.
     *
     * @sideeffects
     *   Makes the neutral map on the first call (about 30 ms once).
     **/
    GLuint texture( int slot );

private:
    /** Not copyable. */
    FrameParts( const FrameParts & ) = delete;
    /**  Not assignable; see the copy constructor.
     *
     * @return
     *   Nothing: the operator is deleted, so no call compiles.
     **/
    FrameParts &operator=( const FrameParts & ) = delete;

    /** How far a slot's cut is. */
    enum StageE
    {
        IDLE,   ///< Nothing requested.
        COPIED, ///< The small copy is on its way into the pixel buffer.
        CUTTING ///< The thread is at work.
    };

    /** One slot. */
    struct Slot
    {
        StageE                       stage = IDLE;    ///< How far the cut is.
        bool                         dropped = false; ///< The result is not wanted any more.
        bool                         known = false;   ///< tex holds this fade's cut.
        GLuint                       pbo = 0;         ///< The small copy on its way to the CPU.
        int                          age = 0;         ///< Polls since the copy was ordered: read once it has arrived.
        GLuint                       tex = 0;         ///< The map.
        std::future<PhotoParts::Map> job;             ///< The thread's result.
    };

    /**  Creates or refills a map texture.
     *
     * @param tex  The texture; 0 creates it. (in,out)
     * @param map  The map. (in)
     **/
    static void upload( GLuint &tex, const PhotoParts::Map &map );

    /** The steps of the reduction: each at most a halving or so of the one before, so nothing is skipped over. */
    static const int Steps = 3;
    static const int ReadAfter = 3; ///< The poll that fetches a copy: by then the GPU is past it, nothing is waited
                                    ///< for.

    Slot   m_slot[2];                      ///< The two scenes.
    GLuint m_neutral = 0;                  ///< The map without a picture.
    GLuint m_stepTex[Steps] = { 0, 0, 0 }; ///< The reductions of a picture.
    GLuint m_stepFbo[Steps] = { 0, 0, 0 }; ///< Their framebuffers.
    GLuint m_srcFbo = 0;                   ///< The framebuffer the picture is read through.
};
