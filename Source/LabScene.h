//---------------------------------------------------------------------------
//                              LabScene
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  All a laboratory knows of the scene it belongs to (25.12.2026).
 *
 *  A lab is played by the host: ChainLab (the chain labs) and ActLab (the labs that play in acts) decide what is on
 *  screen, EffectShader has the program, the clocks and the knobs.  It hands them over in this structure, one frame at
 *  a time (EffectShader::labScene()); a lab keeps nothing of it but the frame it is in.
 *
 *  @author René Weller
 */

#pragma once

#include <algorithm>
#include <cmath>
#include <string>
#include <vector>

#include "AudioFeatures.h"
#include "Uniform.h"

typedef unsigned int GLuint; ///< As in GL: the header stays free of glcore.h, whose macros the editor must not see.

/** @class LabKnobs
 *
 * The rolled knobs of a scene by their names.  No entry of a preset has a knob twice.
 **/
class LabKnobs
{
public:
    /** No knobs at all. */
    LabKnobs() = default;
    /**  The knobs of a scene.
     *
     * @param uniforms  They; must outlive this object. (in)
     **/
    explicit LabKnobs( const std::vector<Uniform *> &uniforms )
        : m_uniforms( &uniforms )
    {
    }

    /**  A knob.
     *
     * @param name  Its name. (in)
     *
     * @return
     *   It, or null if the scene has none of that name.
     **/
    Uniform *find( const char *name ) const
    {
        if ( m_uniforms )
            for ( Uniform *u : *m_uniforms )
                if ( u->getName() == name )
                    return u;
        return nullptr;
    }
    /**  The value a knob was rolled to.
     *
     * @param name     Its name. (in)
     * @param without  What a scene without this knob has. (in)
     *
     * @return
     *   The value.
     **/
    float value( const char *name, float without ) const
    {
        const Uniform *u = find( name );
        return u ? u->snapshotValue() : without;
    }
    /**  Every knob of the scene.
     *
     * @return
     *   They, in the order of the preset entry; empty for a scene without any.
     **/
    const std::vector<Uniform *> &all() const
    {
        static const std::vector<Uniform *> None;
        return m_uniforms ? *m_uniforms : None;
    }

private:
    const std::vector<Uniform *> *m_uniforms = nullptr; ///< all(); null: none.
};

/** What a journey of one photo through several labs (LabJourney.h) asks of a lab in this frame.
 *
 * Going to the whole photo and back is the lab's own business, in its own way; what it must keep to is where the whole
 * photo lies on the screen -- 0.9 of it, turned by turn(), moved by shiftX() and shiftY() (the chain labs' Rest.frag
 * draws it so) -- because two labs that both show it whole are cross-faded there.
 **/
struct LabStand
{
    bool together = false; ///< The lab is a stop of a journey: its whole photo is the first one, no other.
    bool home = false;     ///< It is to show that photo whole: it goes there and stays.  A lab that comes on with this
                           ///< begins so.
    float way = 4.f;       ///< Seconds from its looks to the whole photo, and back.
    float clock = 0.f;     ///< Seconds since the journey began: the whole photo's slow drift runs on it.

    /**  The whole photo's turn.
     *
     * @return
     *   Radians.
     **/
    float turn() const { return 0.02f * std::sin( 0.05f * clock ); }
    /**  Its way to the side.
     *
     * @return
     *   In widths of the photo.
     **/
    float shiftX() const { return 0.02f * std::sin( 0.041f * clock ); }
    /**  Its way up.
     *
     * @return
     *   In heights of the photo.
     **/
    float shiftY() const { return 0.02f * std::cos( 0.053f * clock ); }
};

/** A scene in one frame, as its lab sees it. */
struct LabScene
{
    GLuint               prog = 0;           ///< The scene's program, bound; 0 before it is compiled.
    int                  width = 0;          ///< Width of the picture (`resolution`).
    int                  height = 0;         ///< Its height.
    float                time = 0.f;         ///< `time`.
    float                sceneTime = 0.f;    ///< `sceneTime`: seconds since the activation.
    float                mix = 1.f;          ///< `interpolation`: the photos' cross-fade.
    float                mixB = 0.f;         ///< `photoBMix`: the one of the second photo's two slots.
    float                lives = 0.f;        ///< `photoLives`: 1 while a running picture stands in for the photos.
    float                startAdvance = 0.f; ///< audioAdvance at the activation: `sceneAdvance` counts from here.
    const AudioFeatures *audio = nullptr;    ///< The music, its clocks relative to the activation.
    int                  section = -1;       ///< The music's section as the shaders get it (`audioSectionId`).
    unsigned             activation = 0;     ///< Which of its visits this is.
    unsigned             seed = 1u;          ///< A number of this visit's own for what the lab rolls by itself.
    GLuint               parts[2] = {};      ///< The parts of the two photos along their outlines (PhotoParts.h).
    bool                 frozen = false;     ///< The picture stands (VJ freeze, a comparison run).
    float                freezeTime = -1.f;  ///< The scene time a comparison run stands at; below 0: none.
    LabKnobs             knobs;              ///< The rolled knobs.
    LabStand             stand;              ///< What a journey through several labs asks of this one.
};

/** @class LabPace
 *
 * How fast the music's clocks run, smoothed over three seconds: a look at a world as it will be in a while needs to
 * know where they will be then.
 **/
class LabPace
{
public:
    /**  The clocks begin here, and stand.
     *
     * @param f  The frame's music. (in)
     **/
    void start( const AudioFeatures &f )
    {
        m_advance = m_turn = 0.f;
        follow( f, 0.f );
    }
    /**  One frame.
     *
     * @param f   The frame's music. (in)
     * @param dt  Seconds since the last one; 0 while the picture stands: the pace stays as it is. (in)
     **/
    void follow( const AudioFeatures &f, float dt )
    {
        if ( dt > 0.f )
        {
            const float ease = std::min( dt / 3.f, 1.f );
            m_advance += ( ( f.audioAdvance - m_lastA ) / dt - m_advance ) * ease;
            m_turn += ( ( f.audioRotPhase - m_lastR ) / dt - m_turn ) * ease;
        }
        m_lastA = f.audioAdvance;
        m_lastR = f.audioRotPhase;
    }
    /**  audioAdvance a second.
     *
     * @return
     *   The pace.
     **/
    float advance() const { return m_advance; }
    /**  audioRotPhase a second.
     *
     * @return
     *   The pace.
     **/
    float turn() const { return m_turn; }

private:
    float m_advance = 0.f; ///< advance()
    float m_turn = 0.f;    ///< turn()
    float m_lastA = 0.f;   ///< audioAdvance of the last frame.
    float m_lastR = 0.f;   ///< audioRotPhase of the last frame.
};
