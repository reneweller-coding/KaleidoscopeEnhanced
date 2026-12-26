//---------------------------------------------------------------------------
//                              MusicLight
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  The music's light on the finished picture (docs/engine-internals.md (114)): each instrument at its own place, as
 *  much of it as the scene does not show itself, and for calm music the panorama, the timbre and the chords.
 *
 *  Every scene hangs its own light on the music, but how much of it reaches the eye differs: measured over 200 scenes
 *  the drums moved the picture's brightness by 3 % or more in fewer than half.  Turning all scenes up would blind the
 *  half that answers well.  So the light is added where it lacks:
 *
 *  - **With a beat** the kick lights the picture from below, the snare its rim, the hi-hat the fine bright grain and,
 *    since many pictures have none, a quarter of some hundred round glints that stay where they are, like sequins
 *    (Engine/Present.frag).  Each has a Meter: a regression of the picture's brightness on the drum's envelope, from
 *    the picture guard's tiny sample (PresentPass::guardSample()), the scene BEFORE this light.  What the scene does
 *    itself is taken off what is wanted; a scene that answers in full gets nothing.
 *  - **In calm music** (AudioFeatures::calm) the light leans to the side the sound comes from and up or down with the
 *    timbre, a bright timbre brings the fine structure out of the picture and a dark one lets it go soft, and a chord
 * change sends a wide soft ring of light across the picture, from the side of the panorama.
 *
 *  - **The tune** lifts the light with its high notes and lowers it with its low ones.
 *  - **Each part of the piece** (AudioFeatures::sectionId) has its own light -- a darker or a brighter rim, a floor or
 *    a ceiling, more or less contrast -- which comes over seconds where the part begins; a part that returns brings
 *    its own light back.
 *
 *  Light only: nothing moves, nothing takes a colour, so the labs that show the photo's own colours stay what they are.
 *
 *  Kept Qt- and GL-free so `Kaleidoscope.exe -q` checks it with made-up pictures.
 *
 *  @author René Weller
 */

#pragma once

#include "AudioFeatures.h"

#include <algorithm>
#include <cmath>

/** @class MusicLight
 *
 * One pipeline's light: step() once a frame, sample() whenever a picture sample comes back, out() for the present pass.
 **/
class MusicLight
{
public:
    /** What the present pass draws (Engine/Present.frag, musicHit .. musicWaveB). */
    struct Out
    {
        float kick = 0.f;      ///< The light from below, 0 none.
        float snare = 0.f;     ///< The light of the rim.
        float hat = 0.f;       ///< The light of the fine bright grain.
        float clear = 0.f;     ///< The contrast of the fine structure: +1 doubles it, below 0 softer.
        float glint[4] = {};   ///< The four groups of glints: each hi-hat lights the next one.
        float leanX = 0.f;     ///< The lean to the right (negative: left), as the light's change at the edge.
        float leanY = 0.f;     ///< The lean upward.
        float part[3] = {};    ///< The part's light: the rim's, the lean upward's and the contrast's change.
        float wave[2][4] = {}; ///< Two rings: centre x and y (screen heights from the middle), radius, strength.
    };

    static constexpr int   Lag = 12;           ///< A sample shows the picture this many frames ago (PresentPass).
    static constexpr float WantKick = 0.11f;   ///< The change of the picture's log brightness a full kick should make.
    static constexpr float WantSnare = 0.09f;  ///< The same for a full snare.
    static constexpr float WantHat = 0.08f;    ///< The same for a full hi-hat.
    static constexpr float ClearHat = 1.0f;    ///< Out::clear of a full hi-hat.
    static constexpr float ClearBright = 0.9f; ///< Out::clear of the brightest timbre in a calm piece ...
    static constexpr float ClearDark = 0.45f;  ///< ... and, below 0, of its darkest.
    static constexpr float GlintMost = 8.f;    ///< What a full hi-hat adds to the light in the middle of a glint.
    static constexpr float GlintGoes = 0.16f;  ///< How fast a glint goes out, seconds.
    static constexpr float LeanMost = 0.14f;   ///< The lean's largest change of the light at the picture's edge.
    static constexpr float TuneMost = 0.10f;   ///< The tune's largest lean.
    static constexpr float PartSecs = 2.5f;    ///< How fast a part's light comes (two stages of it).
    static constexpr float WaveMost = 0.18f;   ///< A chord ring's largest change of the light.
    static constexpr float WaveSecs = 7.f;     ///< A ring's life.
    static constexpr float WaveReach = 2.2f;   ///< How far it runs, screen heights.
    static constexpr float WaveApart = 3.f;    ///< Seconds between two rings at least.

    /**  One frame.
     *
     * @param f         The conditioned features. (in)
     * @param dt        Seconds since the last frame. (in)
     * @param strength  The preset's and the user's factor (0 none, 1 normal, up to 2). (in)
     * @param strict    The strict light protection: nothing on the drums, only what is slow. (in)
     **/
    void step( const AudioFeatures &f, float dt, float strength, bool strict = false )
    {
        dt = std::clamp( dt, 0.f, 0.1f );
        m_head = ( m_head + 1 ) % Ring;
        const float drums[3] = { f.kickVis, f.snareVis, f.hatVis };
        const float want[3] = { WantKick, WantSnare, WantHat };
        const float beat = 1.f - std::clamp( f.calm, 0.f, 1.f );
        m_calm = 1.f - beat;
        float *const hit[3] = { &m_out.kick, &m_out.snare, &m_out.hat };
        for ( int i = 0; i < 3; ++i )
        {
            m_drive[m_head][i] = drums[i];
            // The share still wanted; before the meter has heard enough, an average scene's.
            const float own = std::max( m_meter[i].slope() - m_meter[i].slopeError(), 0.f ) / want[i];
            const float sure = m_meter[i].sure();
            const float share = sure * std::clamp( 1.f - own, 0.f, 1.f ) + ( 1.f - sure ) * Unknown;
            m_share[i] += std::clamp( share - m_share[i], -0.12f * dt, 0.12f * dt );
            // In calm music the three are slow pulses (AudioConditioner), which the scenes light with: here they
            // would brighten the picture as a whole for seconds; the ring below shows the chord instead.
            *hit[i] = strict ? 0.f : strength * beat * m_share[i] * want[i] * drums[i];
        }

        // The glints: each hi-hat lights the next of four groups; each goes out by itself, wherever the next one is.
        const float hat = strict ? 0.f : beat * m_share[2] * drums[2];
        if ( hat > m_hatWas + 0.02f && !m_hatUp )
            m_group = ( m_group + 1 ) % 4;
        m_hatUp = hat > m_hatWas + 0.002f;
        m_hatWas = hat;
        for ( int i = 0; i < 4; ++i )
        {
            // a soft hi-hat still glints: its strength goes in by the power of 0.6
            const float to = i == m_group ? std::pow( std::max( hat, 0.f ), 0.6f ) : 0.f;
            m_glint[i] += ( to - m_glint[i] ) * ( 1.f - std::exp( -dt / ( to > m_glint[i] ? 0.02f : GlintGoes ) ) );
            m_out.glint[i] = strength * GlintMost * m_glint[i];
        }

        const float ease = 1.f - std::exp( -dt / 1.2f );
        m_leanX += ( std::clamp( f.stereoBalance / 0.35f, -1.f, 1.f ) - m_leanX ) * ease;
        m_leanY += ( f.centroidLean - m_leanY ) * ease;
        // a beat's panorama is mostly the mix's; it leans at a third
        m_out.leanX = strength * LeanMost * m_leanX * ( 1.f - 0.67f * beat );
        m_out.leanY = strength * ( LeanMost * m_leanY * m_calm + TuneMost * f.melodyLean );
        m_out.clear = strength * ( m_calm * m_leanY * ( m_leanY > 0.f ? ClearBright : ClearDark ) + ClearHat * hat );

        // The part of the piece: a new one rolls a light unlike the last one's, a known one has its own back.
        if ( f.sectionCount != m_part )
        {
            const int slot = std::clamp( f.sectionId, 0, Slots - 1 );
            if ( !f.sectionKnown || m_slotLight[slot] < 0 )
            {
                // one no stored part has, as long as there is one; never the one that shines now
                const int from = f.sectionCount * 5 + slot * 3;
                int       pick = ( m_partLight + 1 + from % ( Lights - 1 ) ) % Lights;
                for ( int k = 0; k < Lights; ++k )
                {
                    const int c = ( from + k ) % Lights;
                    if ( c != m_partLight && std::find( m_slotLight, m_slotLight + Slots, c ) == m_slotLight + Slots )
                    {
                        pick = c;
                        break;
                    }
                }
                m_slotLight[slot] = pick;
            }
            m_partLight = m_slotLight[slot];
            m_part = f.sectionCount;
        }
        const float come = 1.f - std::exp( -dt / PartSecs );
        for ( int i = 0; i < 3; ++i )
        {
            const float to = f.sectionCount > 0 && f.sectionId >= 0 ? PartLight[m_partLight][i] : 0.f;
            m_partA[i] += ( to - m_partA[i] ) * come;
            m_partB[i] += ( m_partA[i] - m_partB[i] ) * come;
            m_out.part[i] = strength * m_partB[i];
        }

        m_sinceWave += dt;
        const bool chord = f.chordPulse > 0.45f;
        if ( chord && !m_chordOn && m_sinceWave > WaveApart && m_calm > 0.3f )
            startWave();
        m_chordOn = chord || ( m_chordOn && f.chordPulse > 0.35f );
        for ( int i = 0; i < 2; ++i )
        {
            Wave &w = m_wave[i];
            w.age += dt;
            const float  a = w.age / WaveSecs;
            float *const o = m_out.wave[i];
            o[0] = w.x;
            o[1] = w.y;
            o[2] = WaveReach * a - 0.1f;
            // comes up over its first sixth, goes over its second half: neither end is seen
            const float in = std::clamp( a * 6.f, 0.f, 1.f ), out = std::clamp( ( 1.f - a ) * 2.f, 0.f, 1.f );
            o[3] = a < 1.f ? strength * WaveMost * w.strength * in * in * ( 3.f - 2.f * in ) * out * out
                                 * ( 3.f - 2.f * out )
                           : 0.f;
        }
    }

    /**  A picture sample came back: how much of the drums does the scene show itself?
     *
     * @param rgb     The texels, rgb interleaved, 0..1. (in)
     * @param texels  Their number. (in)
     * @param dt      Seconds since the previous sample. (in)
     * @param solo    One scene stands on screen: during a fade the picture's brightness is the fade's. (in)
     **/
    void sample( const float *rgb, int texels, float dt, bool solo )
    {
        if ( !rgb || texels <= 0 )
            return;
        float sum = 0.f;
        for ( int i = 0; i < texels; ++i )
            sum += 0.299f * rgb[3 * i] + 0.587f * rgb[3 * i + 1] + 0.114f * rgb[3 * i + 2];
        const float  light = std::log( sum / static_cast<float>( texels ) + 0.01f );
        const float *was = m_drive[( m_head - Lag + 2 * Ring ) % Ring];
        for ( int i = 0; i < 3; ++i )
            m_meter[i].add( was[i], light, dt, solo );
    }

    /** A new scene: what the last one did says nothing about it. */
    void sceneChanged()
    {
        for ( Meter &m : m_meter )
            m = Meter();
    }

    /**  What to draw this frame.
     *
     * @return
     *   The light.
     **/
    const Out &out() const { return m_out; }
    /**  The share of the wanted light a drum still gets.
     *
     * @param i  0 kick, 1 snare, 2 hi-hat. (in)
     *
     * @return
     *   0 (the scene shows it in full) .. 1 (not at all).
     **/
    float share( int i ) const { return m_share[i]; }
    /**  What the scene does with a drum itself, as measured.
     *
     * @param i  0 kick, 1 snare, 2 hi-hat. (in)
     *
     * @return
     *   The change of the log brightness per full envelope.
     **/
    float ownAnswer( int i ) const { return m_meter[i].slope(); }

private:
    /** The scene's own answer to one drum: the regression of the picture's log brightness on the drum's envelope, both
     * without what moves slower than a second, forgetting over 15 s. */
    struct Meter
    {
        float meanX = 0.f; ///< The slow part of the first.
        float meanY = 0.f; ///< The slow part of the second.
        float sxx = 0.f;   ///< The sum of the squares of the first, forgetting.
        float sxy = 0.f;   ///< The sum of the products, forgetting.
        float syy = 0.f;   ///< The sum of the squares of the second, forgetting.
        float count = 0.f; ///< Samples in them.
        float secs = 0.f;  ///< Seconds heard.
        bool  set = false; ///< The slow parts hold a value.

        /**  One sample.
         *
         * @param x   The drum's envelope when the picture was drawn. (in)
         * @param y   The picture's log brightness. (in)
         * @param dt  Seconds since the last one. (in)
         * @param on  Whether it counts. (in)
         **/
        void add( float x, float y, float dt, bool on )
        {
            if ( !set || !on )
            {
                meanX = x;
                meanY = y;
                set = on;
                return;
            }
            const float k = 1.f - std::exp( -dt / 1.f );
            meanX += ( x - meanX ) * k;
            meanY += ( y - meanY ) * k;
            const float keep = std::exp( -dt / 15.f );
            sxx = sxx * keep + ( x - meanX ) * ( x - meanX );
            sxy = sxy * keep + ( x - meanX ) * ( y - meanY );
            syy = syy * keep + ( y - meanY ) * ( y - meanY );
            count = count * keep + 1.f;
            secs += dt;
        }
        /**  The answer.
         *
         * @return
         *   The change of the log brightness per full envelope; near 0 while hardly a hit was heard.
         **/
        float slope() const { return sxy / ( sxx + 0.05f ); }
        /**  The slope's standard error: a scene that moves a lot has a brightness of its own, and a slope of chance.
         *
         * @return
         *   The error, in the slope's unit; the samples count as half as many, since neighbours resemble each other.
         **/
        float slopeError() const
        {
            const float rest = std::max( syy - slope() * sxy, 0.f );
            return std::sqrt( rest / ( std::max( 0.5f * count, 1.f ) * ( sxx + 0.05f ) ) );
        }
        /**  How far the slope can be trusted.
         *
         * @return
         *   0 at the start, 1 after about eight seconds with hits in them.
         **/
        float sure() const
        {
            return std::clamp( secs / 8.f, 0.f, 1.f ) * std::clamp( sxx / 0.3f, 0.f, 1.f );
        }
    };
    /** One ring of light. */
    struct Wave
    {
        float x = 0.f;        ///< Its centre: to the right, screen heights from the picture's middle.
        float y = 0.f;        ///< Its centre: upward, the same.
        float age = 1e6f;     ///< Seconds since it started.
        float strength = 0.f; ///< 0..1.
    };

    static constexpr int Slots = 8;  ///< The analyser's store of parts (AudioFeatures::sectionId).
    static constexpr int Lights = 6; ///< The parts' lights.
    /** A part's light: the rim's change, the lean upward, the contrast. */
    static constexpr float PartLight[Lights][3] = { { -0.14f, 0.f, 0.05f },   { 0.14f, 0.f, -0.05f },
                                                    { 0.f, 0.08f, 0.09f },    { -0.06f, -0.08f, -0.06f },
                                                    { 0.09f, -0.06f, 0.07f }, { -0.10f, 0.07f, -0.03f } };
    static constexpr int   Ring = 32;      ///< Frames of envelopes kept (more than Lag).
    static constexpr float Unknown = 0.6f; ///< The share before a scene is measured.

    /** Starts a ring in the older slot, at the side the sound comes from, high for a bright timbre. */
    void startWave()
    {
        Wave &w = m_wave[m_wave[0].age >= m_wave[1].age ? 0 : 1];
        if ( w.age < WaveSecs )
            return; // both still run
        w.x = 0.75f * m_leanX;
        w.y = 0.35f * m_leanY;
        w.age = 0.f;
        w.strength = m_calm;
        m_sinceWave = 0.f;
    }

    Out   m_out;                                                   ///< out()
    Meter m_meter[3];                                              ///< Kick, snare, hi-hat.
    float m_share[3] = { Unknown, Unknown, Unknown };              ///< share(), eased (at most 0.12 a second).
    float m_drive[Ring][3] = {};                                   ///< The envelopes of the last frames.
    int   m_head = 0;                                              ///< The newest of them.
    float m_calm = 0.f;                                            ///< AudioFeatures::calm of this frame.
    int   m_part = 0;                                              ///< AudioFeatures::sectionCount as last seen.
    int   m_partLight = 0;                                         ///< The part's light (index into PartLight).
    int   m_slotLight[Slots] = { -1, -1, -1, -1, -1, -1, -1, -1 }; ///< The light each stored part was given.
    float m_partA[3] = {}; ///< The part's light on its way, first stage (two, so that it has no corner).
    float m_partB[3] = {};                                         ///< The second stage.
    float m_leanX = 0.f;                                           ///< The lean to the side, -1..1.
    float m_leanY = 0.f;                                           ///< The lean up and down, -1..1.
    Wave  m_wave[2];                                               ///< The rings.
    float m_sinceWave = 1e6f;                                      ///< Seconds since the last ring started.
    float m_glint[4] = {};                                         ///< The groups' light, 0..1.
    float m_hatWas = 0.f;                                          ///< The hi-hat of the last frame.
    int   m_group = 0;                                             ///< The group the last hi-hat lit.
    bool  m_hatUp = false;                                         ///< The hi-hat was rising.
    bool  m_chordOn = false;                                       ///< The chord pulse stands above its threshold.
};
