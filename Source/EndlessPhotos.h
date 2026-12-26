//---------------------------------------------------------------------------
//                              EndlessPhotos
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  The tiles on which the photos go on beyond their edge (25.12.2026, PhotoQuilt.h): made, uploaded and faded in.
 *
 *  A tile takes about half a second to make and has 16 MB, so neither may happen in a frame.  A thread of low priority
 *  makes one tile after the other; the render thread uploads a strip of it per frame, then its mipmaps, and only then
 *  its share rises: the shaders mix the mirrored photo and the tile by it (`endlessAmt`).  A photo stands hidden for
 *  many seconds before it fades in, so on screen the change is only ever seen at the program's start.  A video export
 *  waits for the tiles, so what it shows does not depend on the machine's speed.
 *
 *  Each photo slot of RenderPipeline (the photo on screen, the next one, the second photo's two) has a tile of its own;
 *  tiles change places with their photos and are never copied.
 *
 *  `KALEIDO_NO_ENDLESS=1` switches the tiles off, for comparisons: every photo is mirrored at its edge, and the chain
 *  labs' passes mirror between two stages (ChainPasses.cpp).
 *
 *  @author René Weller
 */

#pragma once

#include <vector>

#include <QtCore/QThread>
#include <QtGui/QImage>

#include "PhotoDepth.h"
#include "PhotoQuilt.h"
#include "glcore.h"

/** The photos' tiles. */
class EndlessPhotos
{
public:
    /** The photo slots, in the order of the shaders' `endlessAmt` and of the texture units. */
    enum SlotE
    {
        ACT,    ///< The photo on screen (tex0).
        NEXT,   ///< The one that fades in next (tex1).
        SECOND, ///< The second photo's slot 0 (texPhotoB0); slot 1 is the one after it.
        SLOTS = 4
    };
    static const int Unit = 52; ///< Texture unit of the first slot's tile (texEndless0); the others follow.

    /** No tiles yet. */
    EndlessPhotos() = default;

    /** Waits for the thread; the textures must have been given back before (release()). */
    ~EndlessPhotos();

    /**  Has the tile of a photo made; until it is there the photo is mirrored.
     *
     * @param slot   Where the photo was loaded into. (in)
     * @param photo  The photo as it was uploaded. (in)
     * @param depth  What is known about its depth and its subject. (in)
     **/
    void begin( int slot, const QImage &photo, const PhotoDepth::Info &depth );

    /**  Moves everything on by one frame.
     *
     * @param dt    Seconds since the last frame. (in)
     * @param wait  Wait until every tile is there (a video export). (in)
     *
     * @sideeffects
     *   Binds a texture on unit `Unit`; leaves unit 0 active.
     **/
    void step( float dt, bool wait );

    /** The photo on screen and the next one have changed places. */
    void swapped();

    /**  The photo just faded out (it lies in NEXT now) has become the second photo.
     *
     * @param slot  The second photo's slot, 0 or 1. (in)
     **/
    void toSecond( int slot );

    /**  How much of a photo's surroundings its tile shows.
     *
     * @param slot  The slot. (in)
     *
     * @return
     *   0 (the mirrored photo) .. 1 (the tile).
     **/
    float share( int slot ) const
    {
        return m_slot[slot].share;
    }

    /** Binds the tiles to their units.
     *
     * @sideeffects
     *   Leaves unit 0 active.
     **/
    void bind() const;

    /** Gives the textures back. */
    void release();

private:
    /** Not copyable. */
    EndlessPhotos( const EndlessPhotos & ) = delete;
    /**  Not assignable; see the copy constructor.
     *
     * @return
     *   Nothing: the operator is deleted, so no call compiles.
     **/
    EndlessPhotos &operator=( const EndlessPhotos & ) = delete;

    /** What a tile is made of. */
    struct JobS
    {
        QImage              photo;      ///< The photo; null: nothing to do.
        PhotoQuilt::Subject subject;    ///< Its subject.
        int                 ticket = 0; ///< The number of the order.
    };

    /** The thread that makes the tiles. */
    class Maker : public QThread
    {
    public:
        JobS             m_job;  ///< What to do; not touched while the thread runs.
        PhotoQuilt::Tile m_tile; ///< The result, once the thread has finished.

    protected:
        /** Makes the tile of m_job. */
        void run() override;
    };

    /** One photo's tile. */
    struct SlotS
    {
        GLuint           tex = 0;      ///< The texture; 0 until a tile was uploaded.
        JobS             job;          ///< Its order; the photo is taken out when the thread begins.
        PhotoQuilt::Tile tile;         ///< The tile while it is being uploaded.
        int              rows = 0;     ///< How many of its rows are uploaded.
        bool             done = false; ///< The texture holds the photo's tile.
        float            share = 0.f;  ///< How much of it is shown, 0..1.
    };

    /**  Uploads the next strip of a tile, or its mipmaps after the last one.
     *
     * @param s     The slot. (in,out)
     * @param rows  How many rows at most. (in)
     **/
    static void upload( SlotS &s, int rows );

    /**  Collects the thread's tile and gives it the next order.
     *
     * @return
     *   true while a tile is being made.
     **/
    bool feed();

    SlotS m_slot[SLOTS];    ///< The tiles.
    Maker m_maker;          ///< The thread.
    bool  m_making = false; ///< The thread has an order whose result was not collected yet.
    int   m_tickets = 0;    ///< Orders so far.
};
