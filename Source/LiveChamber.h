//---------------------------------------------------------------------------
//                              LiveChamber
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  A running scene in the chamber of a kaleidoscope, where the photo was.
 *
 *  The kaleidoscopes of the library (Tools/scenegen/mirror_lib.glsl) look at a photo between their mirrors: a still,
 * however much the mirrors turn.  Here another scene of the preset, the GUEST, is drawn into a square picture of the
 * photos' size each frame, and the kaleidoscope, the HOST, reads that picture instead of the photo (26.12.2026).
 *
 *  Two ways lead from one to the other.  The scene that was on screen can go into the mirrors: it is the guest while it
 *  fades out and runs on inside without a break.  And the guest can come out: it is the next scene, and the fade
 * unveils it at the moment it has reached.  Neither starts the guest anew (SceneScheduler::setKeepCallback()).
 *
 *  Which scenes can be guests is asked of the scene: a flat picture of its own that needs nothing of the pipeline but
 * the photos and the music (canEnter()).
 *
 *  @author René Weller
 */

#ifndef LIVECHAMBER_H
#define LIVECHAMBER_H

#include "glcore.h"

#include <functional>
#include <string>
#include <vector>

class EffectShader;
struct AudioFeatures;

/** @class LiveChamber
 *
 * Up to two kaleidoscopes at a time (the one on screen and the one fading in), each with its guest and the picture of
 * it.
 **/
class LiveChamber
{
public:
    static const int Size = 1024; ///< The picture's edge in texels: the bundled photos'.

    static constexpr float FollowShare = 0.5f; ///< How often the scene that goes out is the guest, where it can be.
    static constexpr float UnveilShare = 0.4f; ///< How often the guest is the next scene.
    static constexpr float Pace = 0.5f;        ///< How fast a guest runs: its own motion and the mirrors' add up.

    /**  How often a kaleidoscope gets a scene instead of the photo.
     *
     * @param share  0: never, 1: whenever there is a guest. (in)
     **/
    void setShare( float share ) { m_share = share; }

    /**  A test run: this scene and no other is the guest, always.
     *
     * @param name  The shader's name without its folder and ending; empty: no such wish. (in)
     **/
    void setWish( const std::string &name ) { m_wish = name; }

    /**  Decides, as soon as a kaleidoscope is the next scene, whether it has a guest and which: a guest with a model
     * has the time of a scene to load it.  Lets the guests of those that have gone go.  Once a frame, before the scenes
     * are drawn.
     *
     * @param tex     The preset's scenes. (in)
     * @param act     The scene on screen. (in)
     * @param next    The scene to come. (in)
     * @param fading  True while both are drawn. (in)
     * @param suits   Whether the picture of a scene gains by mirrors (SceneScheduler::suitsMirrors()). (in)
     * @param loads   Whether a scene's program is loaded, or built and loaded in a few ms. (in)
     **/
    void plan( const std::vector<EffectShader *> &tex, unsigned int act, unsigned int next, bool fading,
               const std::function<bool( unsigned int )> &suits, bool ( *loads )( EffectShader * ) );

    /**  Draws the guests' pictures.  Leaves the framebuffer, the viewport and the program to the caller; the photos
     * stay bound.  A guest whose model has not arrived when its kaleidoscope begins stays away: the photo is shown, for
     * no picture may change at once.
     *
     * @param tex     The preset's scenes. (in)
     * @param act     The scene on screen. (in)
     * @param next    The scene to come. (in)
     * @param fading  True while both are drawn. (in)
     * @param time    The show's clock, seconds. (in)
     * @param photos  The photos' cross-fade, 1: the first alone. (in)
     * @param audio   The music, as the scenes get it. (in)
     **/
    void draw( const std::vector<EffectShader *> &tex, unsigned int act, unsigned int next, bool fading, float time,
               float photos, const AudioFeatures &audio );

    /**  The picture a scene is to read instead of the photos.
     *
     * @param scene  A scene's index. (in)
     *
     * @return
     *   The texture, 0: the photos.
     **/
    GLuint pictureFor( unsigned int scene ) const;

    /**  Whether a scene runs in a chamber: it must keep its program and must not be started anew.
     *
     * @param scene  A scene's index. (in)
     *
     * @return
     *   True for a guest.
     **/
    bool holds( unsigned int scene ) const;

    /**  Whether a guest reads the spectrogram, which the host makes only when somebody asks for it.
     *
     * @param tex  The preset's scenes. (in)
     *
     * @return
     *   True if it is needed for a chamber.
     **/
    bool wantsSpectro( const std::vector<EffectShader *> &tex ) const;

    /**  The guest that is to come out of the mirrors after a kaleidoscope.
     *
     * @param host  The kaleidoscope's index. (in)
     *
     * @return
     *   The guest's index, -1: the scheduler rolls as always.
     **/
    int unveils( unsigned int host ) const;

    /** Forgets everything planned (another preset); the pictures are kept. */
    void reset();

    /** Deletes the pictures.  Needs the GL context. */
    void release();

    /**  Whether a scene is a kaleidoscope whose chamber holds the photo.
     *
     * @param frag  The fragment shader's path. (in)
     *
     * @return
     *   True for a host.
     **/
    static bool isHost( const char *frag );

    /**  Whether a scene can be drawn into a chamber: a picture of its own, nothing needed of the pipeline but a depth
     * buffer (no shadow, no see-through pass, no simulation).
     *
     * @param e  The scene. (in)
     *
     * @return
     *   True for a possible guest.  Asks the program, so the scene has to be compiled.
     **/
    static bool canEnter( EffectShader *e );

private:
    /** One kaleidoscope on screen. */
    struct SlotS
    {
        int    host = -1;     ///< The kaleidoscope, -1: free.
        int    guest = -1;    ///< The scene inside, -1: the photo.
        bool   out = false;   ///< The guest is to be the next scene.
        bool   drawn = false; ///< The picture holds this guest.
        GLuint tex = 0;       ///< The picture, with mip levels, mirrored beyond its edges as the photos are.
        GLuint fbo = 0;       ///< Its framebuffer.
    };

    /**  Makes the smoothed target the 3D guests draw into, both slots one after the other.
     *
     * @return
     *   False if there is none.
     **/
    bool ensureSolid();

    /**  A number of its own stream: the scenes' rolls (rand()) stay as they are without a chamber.
     *
     * @return
     *   0..1.
     **/
    float roll();

    /**  Finds a guest for a kaleidoscope that comes on screen.
     *
     * @param tex    The preset's scenes. (in)
     * @param host   The kaleidoscope. (in)
     * @param other  The other scene on screen, -1: none. (in)
     * @param suits  Whether the picture of a scene gains by mirrors. (in)
     * @param loads  Whether a scene's program is loaded, or built and loaded in a few ms. (in)
     *
     * @return
     *   The guest's index, -1: none.
     *
     * @sideeffects
     *   Loads its program if need be.
     **/
    int choose( const std::vector<EffectShader *> &tex, int host, int other,
                const std::function<bool( unsigned int )> &suits, bool ( *loads )( EffectShader * ) );

    /**  Makes a slot's picture where there is none yet.
     *
     * @param s  The slot. (in/out)
     *
     * @return
     *   False if there is no picture.
     **/
    static bool ensurePicture( SlotS &s );

    SlotS              m_slot[2];        ///< The kaleidoscopes on screen.
    GLuint             m_solidFbo = 0;   ///< The 3D guests' framebuffer, four samples a pixel.
    GLuint             m_solidColor = 0; ///< Its colours.
    GLuint             m_solidDepth = 0; ///< Its depth.
    std::vector<int>   m_lately;         ///< The last guests, the newest behind: they wait before they come again.
    std::string        m_wish;           ///< setWish()
    float              m_share = 0.f;    ///< setShare()
    unsigned long long m_state = 0;      ///< roll()'s stream; 0: not started.
};

#endif
