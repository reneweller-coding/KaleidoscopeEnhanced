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
 *  Two hosts want more than one picture.  One whose mirrors are doors (wantsTwo()) has a second guest, whose picture
 * stands where the second photo was.  One whose mirrors are late (wantsPast()) also gets the last seconds of its
 * guest: ten pictures a second in the layers of a texture array, `texPast`.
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
 * it, or with two of them.
 **/
class LiveChamber
{
public:
    static const int Size = 1024; ///< The picture's edge in texels: the bundled photos'.

    static constexpr float FollowShare = 0.5f; ///< How often the scene that goes out is the guest, where it can be.
    static constexpr float UnveilShare = 0.4f; ///< How often the guest is the next scene.
    static constexpr float Pace = 0.5f;        ///< How fast a guest runs: its own motion and the mirrors' add up.
    static constexpr float LatePace = 0.3f;    ///< And behind late mirrors, where the wave runs outwards besides.

    static const int       PastSize = 512;  ///< The edge of a picture of the past in texels.
    static const int       PastLayers = 72; ///< So many of them are kept.
    static constexpr float PastStep = 0.1f; ///< Seconds from one to the next.
    static const int       PastUnit = 57;   ///< Texture unit of `texPast`.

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
     * @param waits   Has a program built by the helper; true until it is there (RenderPipeline::waitsForBuild()). (in)
     **/
    void plan( const std::vector<EffectShader *> &tex, unsigned int act, unsigned int next, bool fading,
               const std::function<bool( unsigned int )> &suits, bool ( *loads )( EffectShader * ),
               bool ( *waits )( EffectShader * ) );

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

    /**  The picture a scene is to read instead of the second photo: the first guest's again, or the second guest's
     * where the mirrors are doors.
     *
     * @param scene  A scene's index. (in)
     *
     * @return
     *   The texture, 0: the second photo.
     **/
    GLuint secondFor( unsigned int scene ) const;

    /**  Hands a scene the last seconds of its guest: binds them to #PastUnit and tells how they lie there.
     *
     * @param scene  A scene's index, -1: no scene has a past any more. (in)
     * @param time   The show's clock, seconds. (in)
     *
     * @sideeffects
     *   Sets EffectShader::M_PastAt.
     **/
    void bindPast( int scene, float time ) const;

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

    /**  Whether a host shows two running scenes, one behind the other.
     *
     * @param frag  The fragment shader's path. (in)
     *
     * @return
     *   True for the one whose mirrors are doors.
     **/
    static bool wantsTwo( const char *frag );

    /**  Whether a host shows what its guest looked like some seconds ago.
     *
     * @param frag  The fragment shader's path. (in)
     *
     * @return
     *   True for the one whose mirrors are late.
     **/
    static bool wantsPast( const char *frag );

    /** How a scene that works on the photo as a picture looks at it (Engine/photo_worlds.tsv). */
    struct ViewS
    {
        float shown = 1.f;       ///< How many of the picture's heights the screen shows.
        bool  stretched = false; ///< Whether the picture is stretched over the frame.
        bool  second = false;    ///< Whether the scene reads the second photo as well.
        bool  first = true; ///< Whether the first one's place gets a world too; a lab that bends the photo keeps it
                            ///< and has a world in the second place, for what it shows unbent.
        bool  quiet = false; ///< Whether the scene wears the world as the skin of its things (wood, stone, silk): it
                             ///< wanders on, but no drum makes it swell or twist.
    };

    /**  Whether a scene shows the photo for the most part as it is: then it gets one of the photo's worlds instead
     * (Engine/PhotoWorlds.frag), a kaleidoscope, a well, a globe that travels through the photo.  Measured in the
     * scenes' own pictures (Tools/scene_look.py).
     *
     * @param frag  The fragment shader's path. (in)
     *
     * @return
     *   How it looks at the picture, null: it gets the photo.
     **/
    static const ViewS *worldView( const char *frag );

    /**  Whether the scenes of worldView() get their worlds (KALEIDO_PHOTO_WORLDS=0: never, for a comparison).
     *
     * @param on  Whether they do. (in)
     **/
    void setWorlds( bool on ) { m_worlds = on; }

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
    /** One guest and the picture of it. */
    struct GuestS
    {
        int           scene = -1;           ///< The scene inside, -1: the photo.
        bool          drawn = false;        ///< The picture holds this guest.
        GLuint        tex = 0; ///< The picture, with mip levels, mirrored beyond its edges as the photos are.
        GLuint        fbo = 0;              ///< Its framebuffer.
        int           size = 0;             ///< Its edge in texels.
        float         at[2] = { 0.f, 0.f }; ///< One of the photo's worlds: the first two of EffectShader::M_WorldAt.
        EffectShader *own = nullptr; ///< The shader that draws it (Engine/PhotoWorlds.frag), made at its first world.
    };

    /** One kaleidoscope on screen. */
    struct SlotS
    {
        int    host = -1;       ///< The kaleidoscope, -1: free.
        bool   out = false;     ///< The first guest is to be the next scene.
        bool   world = false;   ///< No kaleidoscope but a scene of worldView(): the pictures are the photo's worlds.
        ViewS  view;            ///< How that scene looks at them.
        int    turn = -1; ///< The lab's EffectShader::pictureTurn() these worlds were rolled for, -1: not asked yet.
        bool   two = false;     ///< Its mirrors are doors: the second guest or the second photo stands behind them.
        GuestS guest[2];        ///< The guests; the second one only where the mirrors are doors.
        GLuint past = 0;        ///< The first guest's last seconds, #PastLayers pictures with mip levels.
        int    pastHead = 0;    ///< The layer that holds the newest one.
        int    pastCount = 0;   ///< So many layers are filled.
        float  pastTime = 0.f;  ///< When the newest one was taken, the show's clock.
        float  pastFrame = 0.f; ///< When the picture was last drawn.
    };

    /**  Draws one guest into its picture.
     *
     * @param g       The guest. (in/out)
     * @param e       Its scene. (in)
     * @param pace    How fast it runs, 1 when it is on its way out of the mirrors. (in)
     * @param fresh   Whether it begins here. (in)
     * @param time    The show's clock, seconds. (in)
     * @param photos  The photos' cross-fade, 1: the first alone. (in)
     * @param audio   The music, as the scenes get it. (in)
     **/
    void drawGuest( GuestS &g, EffectShader *e, float pace, bool fresh, float time, float photos,
                    const AudioFeatures &audio );

    /**  Rolls the photo's worlds for a scene that comes on screen; plan() has their shader built.
     *
     * @param s     The slot, its host set. (in/out)
     * @param view  How the scene looks at the picture. (in)
     **/
    void rollWorlds( SlotS &s, const ViewS &view );

    /**  Draws the photo's worlds for a scene: the first from the photos, the second one from the second photo.
     *
     * @param s       The slot. (in/out)
     * @param time    The show's clock, seconds. (in)
     * @param photos  The photos' cross-fade, 1: the first alone. (in)
     * @param audio   The music, as the scenes get it. (in)
     **/
    void drawWorlds( SlotS &s, float time, float photos, const AudioFeatures &audio );

    /**  Takes a picture for the past when it is time for one.
     *
     * @param s     The slot, its first guest drawn. (in/out)
     * @param time  The show's clock, seconds. (in)
     **/
    void keepPast( SlotS &s, float time );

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
     * @param share  How often there is to be one, 0..1. (in)
     * @param enter  Whether the other scene on screen may be the one. (in)
     *
     * @return
     *   The guest's index, -1: none.
     *
     * @sideeffects
     *   Loads its program if need be.
     **/
    int choose( const std::vector<EffectShader *> &tex, int host, int other,
                const std::function<bool( unsigned int )> &suits, bool ( *loads )( EffectShader * ), float share,
                bool enter );

    /**  Makes a guest's picture where there is none yet.
     *
     * @param g     The guest. (in/out)
     * @param size  Its edge in texels. (in)
     *
     * @return
     *   False if there is no picture.
     **/
    static bool ensurePicture( GuestS &g, int size = Size );

    SlotS              m_slot[2];               ///< The kaleidoscopes on screen.
    GLuint             m_solidFbo = 0;          ///< The 3D guests' framebuffer, four samples a pixel.
    GLuint             m_solidColor = 0;        ///< Its colours.
    GLuint             m_solidDepth = 0;        ///< Its depth.
    GLuint             m_pastFbo[2] = { 0, 0 }; ///< Read and drawn when a picture goes into the past.
    std::vector<int>   m_lately; ///< The last guests, the newest behind: they wait before they come again.
    std::string        m_wish;                  ///< setWish()
    float              m_share = 0.f;           ///< setShare()
    bool               m_worlds = true;         ///< setWorlds()
    std::vector<int>   m_worldsLately;          ///< The last of the photo's worlds, the newest behind.
    unsigned long long m_state = 0;             ///< roll()'s stream; 0: not started.
};

#endif
