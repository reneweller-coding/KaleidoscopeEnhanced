//---------------------------------------------------------------------------
//                              ActLab
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  The laboratories that play in acts by themselves: the app counts the acts for them and looks at every look before it
 *  comes (24.12.2026).
 *
 *  Such a lab rolls its looks in its shader (labActs() in Tools/scenegen/labact_lib.glsl).  100 random looks of each of
 *  the 25 labs on four photos: a long exposure and a long brush stroke average a finely grained photo to one even grey
 *  (15 % and 11 % of the looks of ExposureLab and FlowPaintLab showed next to nothing), a lattice of small cells grinds
 *  it to dust (DefectLab, 8 %).  So the app draws every look tiny and out of sight before it can be in the picture, and
 *  has it rolled again where there is nothing to see.
 *
 *  LabActs decides which looks come and when; ActLab runs its clock, draws what it asks for, and tells the shader.
 *
 *  @author René Weller
 */

#pragma once

#include <string>

#include "IdleTextures.h"
#include "LabActs.h"
#include "LabScene.h"
#include "OutOfSight.h"

typedef int GLint; ///< As in GL: the header stays free of glcore.h, whose macros the editor must not see.

/** @class ActLab
 *
 * The laboratory of one scene.
 *
 * The host makes it when the scene's program turns out to be such a lab (`labClock`), calls step() in every frame that
 * shows the scene, with the program bound and its uniforms set, and activate() whenever the scene comes on again.  All
 * calls belong on the render thread with the GL context current.
 **/
class ActLab : private IdleTextures
{
public:
    /**  A lab whose first activation is still to come.
     *
     * @param name    The scene's name in the log. (in)
     * @param pinned  The preset holds the lab on some class (a knob or an expression labPin...): nothing is tried. (in)
     **/
    ActLab( const std::string &name, bool pinned )
        : m_name( name ),
          m_pinned( pinned )
    {
    }
    /** Frees the tiny picture. */
    ~ActLab() override { ActLab::freeTextures(); }

    /** The scene comes on: the acts begin anew with the next step(). */
    void activate() { m_first = true; }
    /**  One frame: the acts' clock, the looks out of sight, and the looks on screen handed to the shader.
     *
     * @param scene  The scene. (in)
     **/
    void step( const LabScene &scene );
    /**  The look on screen shows nothing: the lab goes on to another one (LabActs::leave()).
     *
     * @return
     *   True if it goes on.
     **/
    bool leave() { return m_acts.leave(); }
    /**  Whether the photo stands whole, as a journey through several labs has asked (LabStand::home).
     *
     * @return
     *   True if so.
     **/
    bool whole() const { return m_scene.stand.home && m_rest >= 1.f; }
    /**  How far it has gone back to it.
     *
     * @return
     *   0 the lab's looks .. 1 the photo alone, eased; 0 off a journey.
     **/
    float wholeness() const { return m_rest * m_rest * ( 3.f - 2.f * m_rest ); }

private:
    static constexpr int Looks = 2 * LabActs::Moments; ///< Looks at most: every moment with both photos.

    /** Where the scene's program takes its uniforms; -1: it has none of that name. */
    struct LocS
    {
        GLint clock = -1;        ///< labClock: the act, how far into it, 1 (an app counts), 1 for one look alone.
        GLint section = -1;      ///< labSection: the section whose looks leave, the one shown, how far it has come.
        GLint rolls = -1;        ///< labRolls: the rolls of this act's and the next one's looks, of both sections.
        GLint rest = -1;         ///< labRest: how far the lab stands back as the whole photo, and where that lies.
        GLint resolution = -1;   ///< resolution.
        GLint time = -1;         ///< time.
        GLint sceneTime = -1;    ///< sceneTime.
        GLint advance = -1;      ///< audioAdvance.
        GLint sceneAdvance = -1; ///< sceneAdvance.
        GLint phase = -1;        ///< audioPhase.
        GLint mix = -1;          ///< interpolation.
    };

    void freeTextures() override { m_tiny.release(); }
    /** Looks the uniforms up when the scene has another program. */
    void findUniforms();
    /** The first frame of an activation: the clocks begin. */
    void begin();
    /** Settles what the activation begins with, before its first frame: nothing of it has been seen yet. */
    void settleFirst();
    /** One frame of the looks out of sight: two are drawn, or the finished ones judged. */
    void stepLooks();
    /**  Draws one look of the job tiny and out of sight, as it will be at its moment of the act.
     *
     * @param i  Which one: two for each moment, with the photo that will be on screen and with the other one. (in)
     **/
    void drawLook( int i );
    /** Hands the verdict on the job's looks to the acts. */
    void judge();
    /**  Goes back to the whole photo, or out of it again, as the journey asks.
     *
     * @param dt  Seconds since the last frame. (in)
     **/
    void stepRest( float dt );
    /** Tells the shader which looks to show. */
    void show() const;
    /**  Acts a second: about 26 seconds an act with music, 48 in silence.
     *
     * @return
     *   The pace.
     **/
    float pace() const { return 0.45f * m_clocks.advance() + 1.f / 48.f; }

    const std::string m_name;          ///< The scene's name in the log.
    const bool        m_pinned;        ///< The preset holds the lab on some class: nothing is tried.
    LabScene          m_scene;         ///< The scene in this frame.
    LocS              m_loc;           ///< Where its program takes its uniforms.
    GLuint            m_prog = 0;      ///< The program m_loc belongs to.
    LabActs           m_acts;          ///< Which looks the lab shows.
    LabActs::JobS     m_job;           ///< What is being looked at.
    bool              m_busy = false;  ///< m_job is on its way.
    int               m_drawn = 0;     ///< Looks of it drawn.
    int               m_looks = 0;     ///< Looks it has.
    int               m_waited = 0;    ///< Frames since the last one: the graphics card is done by then.
    bool              m_first = true;  ///< No frame drawn since the activation.
    float             m_start = 0.f;   ///< Where in its first act the lab starts, 0..1.
    LabPace           m_clocks;        ///< How fast the music's clocks run.
    float             m_mix = 1.f;     ///< The photos' cross-fade in the last frame.
    float             m_mixRate = 0.f; ///< How fast it runs, a second.
    float             m_rest = 0.f;    ///< How far the lab has gone back to the whole photo, 0..1 (before easing).
    double            m_at = -1.0;     ///< The engine's clock at the last step, seconds; -1: none yet.
    OutOfSight        m_tiny{ Looks }; ///< The tiny picture the looks are drawn into.
};
