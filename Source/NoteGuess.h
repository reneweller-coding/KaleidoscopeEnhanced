//---------------------------------------------------------------------------
//                              NoteGuess
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  The analysis as a sender of notes: what a picture made of notes shows while no instrument says any.
 *
 *  A scene that gives every note a place of its own (ScoreNotes.h) would be empty over most music.  This class says for
 *  the analysis which notes seem to sound: up to four pitch classes that stand out of the chroma, and the tune's note.
 *  They take the same slots by the same easing as an instrument's.
 *
 *  It would rather say nothing than flicker.  A class must have stood out for a while (at twice its fair share of the
 *  whole, averaged over most of a second) before it is a note, and it stays one until it has clearly gone; a tone of
 *  the tune must have held still.  A drone shows its two or three tones and they stay.  The notes are quiet: at most
 *  0.6 of what an instrument's can be, and what an instrument says takes their place as ScoreNotes::presence() rises.
 *
 *  The chroma knows no octave.  A class is put into the lowest one in which the spectrum is nearly as loud as in the
 *  loudest, and stays there for as long as it sounds.
 *
 *  Free of Qt and OpenGL.
 *
 *  @author René Weller
 */

#pragma once

#include "AudioFeatures.h"
#include "ScoreNotes.h"
#include "ToneSpace.h"

#include <algorithm>
#include <cmath>

/** @class NoteGuess
 *
 * step() once a frame, after the instruments' messages: it calls ScoreNotes::note() as a sender of its own.
 **/
class NoteGuess
{
public:
    NoteGuess() = default;
    /** Member-wise copy (CGVR template: always declared). */
    NoteGuess( const NoteGuess & ) = default;
    /**  Member-wise copy assignment.
     *
     * @return
     *   This object.
     **/
    NoteGuess &operator=( const NoteGuess & ) = default;

    static constexpr int   MostClasses = 4;     ///< So many pitch classes at once, the strongest.
    static constexpr float Enter = 2.f / 12.f;  ///< A class stands out from this share on: twice the fair one.
    static constexpr float Leave = 1.4f / 12.f; ///< It is gone below this one.
    static constexpr float ClassSecs = 0.6f;    ///< So long it has to stand out, or to be gone.
    static constexpr float TuneSecs = 0.2f;     ///< So long a tone of the tune has to hold still.
    static constexpr float LeastSecs = 2.f;     ///< So long a class stays at least.
    static constexpr float SpaceSecs = 0.4f;    ///< The tune's notes begin at least so far apart.

    /**  One frame.
     *
     * @param heard  What the analysis found in this frame. (in)
     * @param notes  Where the notes go. (in,out)
     * @param dt     Seconds since the last call. (in)
     **/
    void step( const AudioFeatures &heard, ScoreNotes &notes, float dt )
    {
        const float k = 1.f - std::exp( -dt / 0.8f );
        for ( int c = 0; c < 12; ++c )
            m_share[c] += ( heard.chroma[c] - m_share[c] ) * k;
        for ( int b = 0; b < AudioFeatures::SpectrumBands; ++b )
            m_loud[b] += ( heard.spectrum[b] - m_loud[b] ) * k;
        // Music, and nobody who knows better.  The analysis's own music gate: 0.32 .. 0.60 (AudioConditioner).
        m_music = m_music ? heard.musicPresence > 0.35f : heard.musicPresence > 0.50f;
        const float mine = 1.f - notes.presence();
        const bool  speak = m_music && mine > 0.05f;
        classes( notes, speak, mine, dt );
        tune( heard, notes, speak, mine, dt );
    }

private:
    /** One pitch class. */
    struct Place
    {
        float held = 0.f;  ///< Seconds it has stood out (from below zero after a tune), or, while a note, been gone.
        float age = -1.f;  ///< Seconds it has been a note; below zero it is none.
        float pitch = 0.f; ///< The pitch it was given.
    };

    /**  The classes that stand out.
     *
     * @param notes  Where the notes go. (in,out)
     * @param speak  The analysis has a say at all. (in)
     * @param mine   Its share, 0..1. (in)
     * @param dt     Seconds since the last step. (in)
     **/
    void classes( ScoreNotes &notes, bool speak, float mine, float dt )
    {
        int count = 0, weakest = -1;
        for ( int c = 0; c < 12; ++c )
        {
            Place &p = m_place[c];
            if ( p.age < 0.f )
            {
                // What a tune leaves behind in the average is no chord: its class has to stand out twice as long.
                p.held = c == tuneClass() ? -ClassSecs : m_share[c] > Enter ? p.held + dt
                                                                            : 0.f;
                continue;
            }
            p.age += dt;
            p.held = m_share[c] < Leave ? p.held + dt : 0.f;
            if ( !speak || ( p.held > ClassSecs && p.age > LeastSecs ) )
            {
                end( notes, c );
                continue;
            }
            notes.note( ScoreNotes::Analysis, c, p.pitch, mine * loudness( m_share[c] ), NoteVoiceE::PAD );
            ++count;
            if ( weakest < 0 || m_share[c] < m_share[weakest] )
                weakest = c;
        }
        if ( !speak )
            return;
        // One new class a frame at most: the strongest that has stood out long enough and is not the tune's.
        int best = -1;
        for ( int c = 0; c < 12; ++c )
            if ( m_place[c].age < 0.f && m_place[c].held > ClassSecs && c != tuneClass()
                 && ( best < 0 || m_share[c] > m_share[best] ) )
                best = c;
        if ( best < 0 )
            return;
        if ( count >= MostClasses ) // only for one a quarter weaker: two of a kind would take turns
        {
            if ( m_share[best] < 1.25f * m_share[weakest] || m_place[weakest].age < LeastSecs )
                return;
            end( notes, weakest );
        }
        m_place[best] = { 0.f, 0.f, octaveOf( best ) };
        notes.note( ScoreNotes::Analysis, best, m_place[best].pitch, mine * loudness( m_share[best] ),
                    NoteVoiceE::PAD );
    }

    /**  The tune's note.
     *
     * @param heard  What the analysis found. (in)
     * @param notes  Where the note goes. (in,out)
     * @param speak  The analysis has a say at all. (in)
     * @param mine   Its share, 0..1. (in)
     * @param dt     Seconds since the last step. (in)
     **/
    void tune( const AudioFeatures &heard, ScoreNotes &notes, bool speak, float mine, float dt )
    {
        m_since += dt;
        const bool sings = speak && heard.melodyNote > 0.f && heard.melodyConf > 0.5f;
        const int  now = sings ? nearest( heard ) : -1;
        m_still = now == m_seen ? m_still + dt : 0.f;
        m_seen = now;
        if ( now != m_tune && m_still > TuneSecs && ( now < 0 || m_since > SpaceSecs ) )
        {
            if ( m_tune >= 0 )
                notes.note( ScoreNotes::Analysis, TuneId, static_cast<float>( m_tune ), 0.f, NoteVoiceE::LEAD );
            m_tune = now;
            if ( now >= 0 )
                m_since = 0.f;
        }
        if ( m_tune >= 0 )
            notes.note( ScoreNotes::Analysis, TuneId, static_cast<float>( m_tune ),
                        mine * ( 0.30f + 0.30f * heard.melodyConf ), NoteVoiceE::LEAD );
    }

    /**  The semitone the tune's note is most likely: the analysis's bins are wider than one below 400 Hz, so the
     * strongest class of the chroma within a semitone and a half decides.
     *
     * @param heard  What the analysis found: a note, not 0. (in)
     *
     * @return
     *   A MIDI number.
     **/
    static int nearest( const AudioFeatures &heard )
    {
        const float pitch = tones::pitchOf( tones::melodyHz( heard.melodyNote ) );
        int         best = static_cast<int>( std::lround( pitch ) );
        for ( int p = best - 1; p <= best + 1; ++p )
            if ( std::fabs( static_cast<float>( p ) - pitch ) < 1.5f
                 && heard.chroma[( p + 120 ) % 12] > 1.2f * heard.chroma[( best + 120 ) % 12] )
                best = p;
        return best;
    }

    /**  The octave a class most likely sounds in.
     *
     * @param c  The class. (in)
     *
     * @return
     *   Its pitch, C2 .. B6: in the lowest octave whose band of the spectrum is at least 0.7 as loud as the loudest of
     *   the five.
     **/
    float octaveOf( int c ) const
    {
        const auto loud = [this]( int pitch )
        {
            // The spectrum's 32 bands lie from 40 Hz to 16 kHz, a little over a quarter of an octave each.
            const float at = 32.f * std::log2( tones::hzOf( static_cast<float>( pitch ) ) / 40.f ) / std::log2( 400.f );
            return m_loud[std::clamp( static_cast<int>( at ), 0, AudioFeatures::SpectrumBands - 1 )];
        };
        float most = 0.f;
        for ( int o = 0; o < 5; ++o )
            most = std::max( most, loud( 36 + c + 12 * o ) );
        int o = 0;
        while ( o < 4 && loud( 36 + c + 12 * o ) < 0.7f * most )
            ++o;
        return static_cast<float>( 36 + c + 12 * o );
    }

    /**  How loud a class is said to be.
     *
     * @param share  Its share of the whole. (in)
     *
     * @return
     *   0.2 where it just stands out, up to 0.6.
     **/
    static float loudness( float share ) { return std::clamp( 0.2f + 1.2f * ( share - Enter ), 0.1f, 0.6f ); }

    /**  A class is a note no longer.
     *
     * @param notes  Where it ends. (in,out)
     * @param c      The class. (in)
     **/
    void end( ScoreNotes &notes, int c )
    {
        notes.note( ScoreNotes::Analysis, c, m_place[c].pitch, 0.f, NoteVoiceE::PAD );
        m_place[c] = Place();
    }

    /**  The class of the tune's note.
     *
     * @return
     *   0..11, or -1 while there is none.
     **/
    int tuneClass() const { return m_tune < 0 ? -1 : m_tune % 12; }

    static constexpr int TuneId = 12; ///< The tune's number as a note; the classes have 0..11.

    float m_share[12] = {};                          ///< The chroma over most of a second.
    float m_loud[AudioFeatures::SpectrumBands] = {}; ///< The spectrum over the same time.
    Place m_place[12];                               ///< The classes.
    bool  m_music = false;                           ///< This is music (musicPresence with hysteresis).
    int   m_tune = -1;                               ///< The tune's note, or -1.
    int   m_seen = -1;                               ///< What the analysis takes for it in this frame.
    float m_still = 0.f;                             ///< Seconds it has taken the same.
    float m_since = 1.0e3f;                          ///< Seconds since a note of the tune began.
};
