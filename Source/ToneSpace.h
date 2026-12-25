//---------------------------------------------------------------------------
//                              ToneSpace
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  The formulas of pitch and harmony, each in one place: how a tone is filed under the twelve pitch classes, where
 *  they lie on the circle of fifths, how far the harmony moves, and the scale of a melody's height.
 *
 *  Two readers use them: the analysis, which finds the tones in the sound (HarmonyTracker, MelodyTracker), and
 *  ScoreHarmony, which is told them by the instrument.  What both hand on lies on the same scales because it comes from
 *  the same lines.
 *
 *  Free of Qt and OpenGL.
 *
 *  @author René Weller
 */

#pragma once

#include <algorithm>
#include <cmath>

/** The formulas of pitch and harmony. */
namespace tones
{
/** The twelve pitch classes, C .. B, each with its share. */
using Classes = float[12];

/**  How much of a tone counts for a pitch class: a cos^2 window of 4/3 semitones (HPCP, Gomez 2006).
 *
 * @param dist  Distance between the tone and the class in semitones, 0 or more. (in)
 *
 * @return
 *   1 on the class, 0.15 right between two of them, 0 from two thirds of a semitone on.
 **/
inline float classShare( float dist )
{
    if ( dist >= 2.f / 3.f )
        return 0.f;
    const float cs = std::cos( 1.57079633f * dist * 1.5f );
    return cs * cs;
}

/**  Files a tone under the two pitch classes it lies nearest to.
 *
 * @param pitch    The tone, a MIDI number with fractions. (in)
 * @param weight   How much it counts. (in)
 * @param classes  What has been filed so far. (in,out)
 **/
inline void addTone( float pitch, float weight, Classes &classes )
{
    float pc = std::fmod( pitch, 12.f );
    if ( pc < 0.f )
        pc += 12.f;
    const float lo = std::floor( pc ), frac = pc - lo;
    const int   c0 = static_cast<int>( lo ) % 12, c1 = ( c0 + 1 ) % 12;
    classes[c0] += weight * classShare( frac );
    classes[c1] += weight * classShare( 1.f - frac );
}

/**  Where the pitch classes lie together on the circle of fifths, as a vector: related keys are neighbours.
 *
 * @param classes  Their shares. (in)
 * @param cs       The cosine part. (out)
 * @param sn       The sine part. (out)
 *
 * A key's or a chord's classes lie close together there, so the vector is long; twelve equal shares cancel out.
 **/
inline void onFifths( const Classes &classes, float &cs, float &sn )
{
    cs = 0.f;
    sn = 0.f;
    for ( int i = 0; i < 12; ++i )
    {
        float ang = 6.28318530718f * static_cast<float>( ( 7 * i ) % 12 ) / 12.f;
        sn += classes[i] * std::sin( ang );
        cs += classes[i] * std::cos( ang );
    }
}

/**  The hue of a place on the circle of fifths.
 *
 * @param cs  Cosine part of the vector. (in)
 * @param sn  Sine part. (in)
 *
 * @return
 *   Turns, 0..1 (AudioFeatures::chromaHue).
 **/
inline float hueOf( float cs, float sn )
{
    float hue = std::atan2( sn, cs ) * 0.15915494f; // /(2 pi): -0.5..0.5
    if ( hue < 0.f )
        hue += 1.f;
    return hue;
}

/**  A frequency's place on the scale of AudioFeatures::melodyPitch, dominantPitch and melodyNote.
 *
 * @param hz  The frequency. (in)
 *
 * @return
 *   0 at 60 Hz .. 1 at 1200 Hz, logarithmic; below and above for what lies outside.
 **/
inline float melodyScale( float hz )
{
    return ( std::log2( hz + 1.f ) - std::log2( 61.f ) ) / ( std::log2( 1201.f ) - std::log2( 61.f ) );
}

/**  The frequency at a place of that scale.
 *
 * @param place  The place, as melodyScale() gives it. (in)
 *
 * @return
 *   In Hz.
 **/
inline float melodyHz( float place )
{
    return std::exp2( std::log2( 61.f ) + place * ( std::log2( 1201.f ) - std::log2( 61.f ) ) ) - 1.f;
}

/**  A pitch as a frequency.
 *
 * @param pitch  A MIDI number with fractions. (in)
 *
 * @return
 *   In Hz, 440 for 69.
 **/
inline float hzOf( float pitch )
{
    return 440.f * std::exp2( ( pitch - 69.f ) / 12.f );
}

/**  A frequency as a pitch.
 *
 * @param hz  The frequency, above 0. (in)
 *
 * @return
 *   A MIDI number with fractions.
 **/
inline float pitchOf( float hz )
{
    return 69.f + 12.f * std::log2( hz / 440.f );
}

/** @class HarmonicMotion
 *
 * How far the harmony has moved in the last 400 ms (the harmonic change detection function, Harte 2006): the twelve
 * classes, slowed, as a point on three circles -- fifths, minor thirds, major thirds --, and its distance to where it
 * was.  It rises where a chord changes and is near zero while one is held.
 **/
class HarmonicMotion
{
public:
    /** Seconds between two steps: a block of the analysis. */
    static constexpr float StepSecs = 0.01f;

    /**  One step of 10 ms.
     *
     * @param classes  The pitch classes now, sum 1. (in)
     *
     * @return
     *   The change, 0..1, smoothed over about 60 ms (AudioFeatures::harmonicChange before the conditioner).
     **/
    float step( const Classes &classes )
    {
        for ( int i = 0; i < 12; ++i )
            m_classes[i] = 0.975f * m_classes[i] + 0.025f * classes[i];

        // Project the 12-bin chroma onto the 6-D tonal centroid (three circles:
        // fifths, minor thirds, major thirds), then measure how far that point
        // moved in the last 400 ms, on its own slower chroma (~0.4 s).  Spikes on chord/key changes, ~0 on held
        // harmony.  (Until 16.10.2026 it measured the step from the previous
        // block: the chroma is smoothed over ~0.12 s and the blocks are 10 ms,
        // so a chord change was spread over thirty small steps and the value
        // never passed 0.17 -- no scene and no lab ever reacted to harmony.)
        const float P = 3.14159265358979f;
        float       tc[6] = { 0, 0, 0, 0, 0, 0 };
        for ( int n = 0; n < 12; ++n )
        {
            float c = m_classes[n];
            tc[0] += c * std::sin( static_cast<float>( n ) * 7.f * P / 6.f );
            tc[1] += c * std::cos( static_cast<float>( n ) * 7.f * P / 6.f );
            tc[2] += c * std::sin( static_cast<float>( n ) * 3.f * P / 2.f );
            tc[3] += c * std::cos( static_cast<float>( n ) * 3.f * P / 2.f );
            tc[4] += 0.5f * c * std::sin( static_cast<float>( n ) * 2.f * P / 3.f );
            tc[5] += 0.5f * c * std::cos( static_cast<float>( n ) * 2.f * P / 3.f );
        }
        float        hcdf = 0.f;
        const float *then = m_ring[m_pos]; // the oldest centroid: 400 ms ago once the ring is full
        for ( int i = 0; i < 6; ++i )
        {
            const float d = m_fill < Span ? 0.f : tc[i] - then[i];
            hcdf += d * d;
        }
        for ( int i = 0; i < 6; ++i )
            m_ring[m_pos][i] = tc[i];
        m_pos = ( m_pos + 1 ) % Span;
        if ( m_fill < Span )
            ++m_fill;
        hcdf = std::min( std::sqrt( hcdf ) * Gain, 1.f ); // normalise to ~[0,1]
        m_shown = 0.85f * m_shown + 0.15f * hcdf;
        return m_shown;
    }

    /**  Starts at a harmony instead of at silence: the first chord is no change.
     *
     * @param classes  The pitch classes, sum 1. (in)
     **/
    void begin( const Classes &classes )
    {
        *this = HarmonicMotion();
        std::copy( classes, classes + 12, m_classes );
    }

private:
    static constexpr int Span = 40; ///< The centroid is compared with the one this many steps ago (400 ms).
    /// Scale of the distance to ~0..1, calibrated on Tools/make_chord_wav.py: 3.3 for the old all-bins
    /// chroma; 1.3 since the peak chroma of 16.10.2026 (24 of 38 changes seen, 4 false alarms; 3.3 saturated it).
    static constexpr float Gain = 1.3f;

    Classes m_classes = {};     ///< The classes smoothed over ~0.4 s (a kick or a passing note averages out, a chord
                                ///< stays).
    float m_ring[Span][6] = {}; ///< The last Span centroids (ring).
    int   m_pos = 0;            ///< Next write slot of m_ring (its oldest entry).
    int   m_fill = 0;           ///< Entries of m_ring written so far (up to Span).
    float m_shown = 0.f;        ///< What step() returned last.
};
} // namespace tones
