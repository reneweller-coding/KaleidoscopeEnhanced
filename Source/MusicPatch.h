//---------------------------------------------------------------------------
//                              MusicPatch
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  The scene as an instrument: what the analyser hears plays the knobs and constants of a scene
 * (docs/engine-internals.md (120)).
 *
 *  The analyser knows the drums, the tune, the chords, the timbre, the panorama and the form of a piece, but of 2529
 *  scenes only 134 used more than three of these; 533 used none.  The modulation (Modulation.h) can move knobs and
 * constants of nearly every 2D scene without a jump, and moved them by chance.  This file gives these places to the
 * music:
 *
 *  - **Voices**: what is heard, each as one continuous value with a speed limit of its own, in the piece's own range,
 * and how alive it is at the moment (a drone has no hi-hat, a drum track no chords).
 *  - **The audition** (measure()): the scene is drawn tiny and out of sight with a place moved a little to either side
 *    (EffectShader::stepAudition()).  The two pictures tell what the place does: how much of the picture changes, how
 * far things move in it, whether that is a shift, turn or zoom of the whole picture, whether it is only light.
 *  - **The wiring** (Patch): living voices get places that show them.  The kick never gets a place that moves the
 * picture as a whole, and nothing fast gets one that moves things far: the depth of a route comes from the audition, so
 * that every voice is equally visible and none shakes the picture.  Every part of the piece has a wiring of its own,
 * and a part that returns brings its own back.
 *
 *  Kept Qt- and GL-free so `Kaleidoscope.exe -q` checks it with made-up music and pictures.
 *
 *  @author René Weller
 */

#pragma once

#include "AudioFeatures.h"
#include "Modulation.h"

#include <algorithm>
#include <array>
#include <cctype>
#include <cmath>
#include <string>
#include <vector>

namespace musicpatch
{

/** What is heard. */
enum VoiceE
{
    KICK = 0, ///< The kick drum; in calm music a change of the harmony (AudioFeatures::kickVis).
    SNARE,    ///< The snare; in calm music a note that begins.
    HAT,      ///< The hi-hat; in calm music a change of the timbre.
    MELODY,   ///< Where the tune stands in its own range.
    FIFTHS_X, ///< The harmony on the circle of fifths, one axis.
    FIFTHS_Y, ///< The other axis.
    THIRDS_X, ///< The harmony on the circle of the thirds, one axis.
    THIRDS_Y, ///< The other axis.
    TIMBRE,   ///< Where the timbre stands in the piece's own range, dark to bright.
    ROUGH,    ///< Dissonance in its own range.
    PANORAMA, ///< Where the sound comes from, left to right.
    WIDTH,    ///< How wide it is, in its own range.
    PHRASE,   ///< The way through the phrase: up to its middle and back.
    RUNUP,    ///< The run toward the next phrase: it rises over the last bar and a half and lets go at the change.
    BUILDUP,  ///< The build-up toward a drop.
    SWELL,    ///< The slow loudness in its own range.
    VOICE_COUNT
};
/** How fast a voice moves: how far it may move things. */
enum SpeedE
{
    FAST = 0, ///< A hit: tens of milliseconds.
    MEDIUM,   ///< A note or a chord: tenths of a second.
    SLOW      ///< Seconds.
};
/** What is fixed about a voice. */
struct VoiceS
{
    const char *name;  ///< Its name (logs).
    SpeedE      speed; ///< How fast it moves.
    float       full;  ///< Its spread when it moves over its whole range.
};
/**  A voice's fixed properties.
 *
 * @param v  The voice. (in)
 *
 * @return
 *   Its entry.
 **/
inline const VoiceS &voice( int v )
{
    static const VoiceS T[VOICE_COUNT] = {
        { "kick", FAST, 0.16f },       { "snare", FAST, 0.14f },      { "hat", FAST, 0.12f },
        { "melody", MEDIUM, 0.28f },   { "fifths x", MEDIUM, 0.35f }, { "fifths y", MEDIUM, 0.35f },
        { "thirds x", MEDIUM, 0.35f }, { "thirds y", MEDIUM, 0.35f }, { "timbre", SLOW, 0.30f },
        { "rough", SLOW, 0.35f },      { "panorama", SLOW, 0.18f },   { "width", SLOW, 0.35f },
        { "phrase", SLOW, 0.45f },     { "run-up", MEDIUM, 0.28f },   { "buildup", SLOW, 0.15f },
        { "swell", SLOW, 0.35f } };
    return T[std::clamp( v, 0, VOICE_COUNT - 1 )];
}

/**  The voices a scene shows by itself: those whose uniform its source uses.
 *
 * @param src  The source; the first mention of a uniform is its declaration. (in)
 *
 * @return
 *   One bit per voice.
 **/
inline uint32_t ownVoices( const std::string &src )
{
    struct EntryS
    {
        const char *name; ///< The uniform.
        uint32_t    bits; ///< The voices it shows.
    };
    static constexpr uint32_t Harmony = 1u << FIFTHS_X | 1u << FIFTHS_Y | 1u << THIRDS_X | 1u << THIRDS_Y;
    static const EntryS       T[] = {
        { "audioKick", 1u << KICK },          { "audioBeat", 1u << KICK },          { "audioDownbeat", 1u << KICK },
        { "audioSnare", 1u << SNARE },        { "audioOnset", 1u << SNARE },        { "audioHat", 1u << HAT },
        { "audioMelodyPitch", 1u << MELODY }, { "audioMelodyPhase", 1u << MELODY }, { "audioMelody", 1u << MELODY },
        { "audioPitch", 1u << MELODY },       { "audioChroma", Harmony },           { "audioHarmChange", Harmony },
        { "audioHarmAdvance", Harmony },      { "audioCentroid", 1u << TIMBRE },    { "audioRolloff", 1u << TIMBRE },
        { "audioSpread", 1u << TIMBRE },      { "audioFlatness", 1u << TIMBRE },    { "audioRoughness", 1u << ROUGH },
        { "audioStereoBal", 1u << PANORAMA }, { "audioStereoL", 1u << PANORAMA },   { "audioStereoR", 1u << PANORAMA },
        { "audioStereo", 1u << WIDTH },       { "audioPhrasePos", 1u << PHRASE },   { "audioPhraseLeft", 1u << RUNUP },
        { "audioBarPhase", 1u << PHRASE },    { "audioBuildUp", 1u << BUILDUP },    { "audioSwell", 1u << SWELL },
        { "audioLevel", 1u << SWELL },        { "audioArousal", 1u << SWELL } };
    const auto word = []( char c )
    { return std::isalnum( static_cast<unsigned char>( c ) ) || c == '_'; };
    uint32_t bits = 0u;
    for ( const EntryS &e : T )
    {
        const std::string name = e.name;
        int               seen = 0;
        for ( size_t at = src.find( name ); at != std::string::npos; at = src.find( name, at + name.size() ) )
        {
            const bool starts = at == 0 || !word( src[at - 1] );
            const bool ends = at + name.size() >= src.size() || !word( src[at + name.size()] );
            seen += starts && ends ? 1 : 0;
        }
        if ( seen > 1 )
            bits |= e.bits;
    }
    return bits;
}

/** A value in its own range: where it stands between its usual low and its usual high of the last half minute. */
struct OwnRange
{
    float mean = 0.f;   ///< The usual value.
    float spread = 0.f; ///< How far it usually strays from it.
    bool  set = false;  ///< mean holds a value.

    /**  One step.
     *
     * @param x     The value. (in)
     * @param dt    Seconds. (in)
     * @param tau   Seconds it takes to get used to a new range. (in)
     * @param least The least spread that counts: below it the value stands still, and so does the lean. (in)
     *
     * @return
     *   -1 (low for this piece) .. +1 (high).
     **/
    float lean( float x, float dt, float tau, float least )
    {
        if ( !set )
        {
            mean = x;
            set = true;
        }
        const float k = 1.f - std::exp( -dt / tau );
        mean += ( x - mean ) * k;
        spread += ( std::fabs( x - mean ) - spread ) * k;
        return std::tanh( ( x - mean ) / ( 2.2f * std::max( spread, least ) ) );
    }
};

/** @class Voices
 *
 * The music as voices: step() once a frame.
 **/
class Voices
{
public:
    /**  One frame.
     *
     * @param f   The conditioned features. (in)
     * @param dt  Seconds since the last frame. (in)
     **/
    void step( const AudioFeatures &f, float dt )
    {
        dt = std::clamp( dt, 0.f, 0.1f );
        std::array<float, VOICE_COUNT> to = {};
        to[KICK] = f.kickVis;
        to[SNARE] = f.snareVis;
        to[HAT] = f.hatVis;
        to[MELODY] = f.melodyLean;
        // The harmony as a point on two circles (Harte's tonal centroid): a chord is a place, and a chord that returns
        // returns to its place.
        float sum = 1e-4f, c[4] = {};
        for ( int k = 0; k < 12; ++k )
        {
            const float x = std::max( f.chromaSlow[k], 0.f ), a = 3.6651914f * static_cast<float>( k ),
                        b = 2.0943951f * static_cast<float>( k );
            sum += x;
            c[0] += x * std::sin( a );
            c[1] += x * std::cos( a );
            c[2] += x * std::sin( b );
            c[3] += x * std::cos( b );
        }
        for ( int i = 0; i < 4; ++i )
            to[static_cast<size_t>( FIFTHS_X + i )] = m_harm[i].lean( c[i] / sum, dt, 24.f, 0.012f );
        to[TIMBRE] = f.centroidLean;
        to[ROUGH] = m_rough.lean( f.roughness, dt, 24.f, 0.02f );
        to[PANORAMA] = std::clamp( f.stereoBalance / 0.35f, -1.f, 1.f );
        to[WIDTH] = m_width.lean( f.stereoWidth, dt, 24.f, 0.03f );
        // Without a tempo the phrase is a clock of its own (AudioConditioner): it says nothing about the music.
        const float at = std::clamp( f.phrasePos, 0.f, 1.f ), beat = 1.f - std::clamp( f.calm, 0.f, 1.f );
        to[PHRASE] = -std::cos( 6.2831853f * at ) * beat;
        to[RUNUP] = std::max( smooth( ( at - 0.8f ) / 0.19f ), 1.f - smooth( at / 0.05f ) ) * beat;
        to[BUILDUP] = f.buildUp;
        to[SWELL] = m_swell.lean( f.swell, dt, 30.f, 0.03f );
        const float here = std::clamp( f.musicPresence, 0.f, 1.f );
        for ( size_t v = 0; v < VOICE_COUNT; ++v )
        {
            // a glide, then a speed limit: no voice ever steps, whatever the analyser does
            static const float Glide[3] = { 0.f, 0.16f, 0.9f };
            static const float Limit[3] = { 14.f, 3.5f, 0.6f };
            const SpeedE       s = voice( static_cast<int>( v ) ).speed;
            const float        x = to[v] * here;
            const float aim = Glide[s] > 0.f ? m_x[v] + ( x - m_x[v] ) * ( 1.f - std::exp( -dt / Glide[s] ) ) : x;
            const float        cap = Limit[s] * dt, was = m_x[v];
            m_x[v] = m_first ? 0.f : was + std::clamp( aim - was, -cap, cap );
            // how much it moves: its own spread over the last twenty seconds
            const float k = 1.f - std::exp( -dt / ( s == SLOW ? 30.f : 15.f ) );
            m_mean[v] += ( m_x[v] - m_mean[v] ) * k;
            m_var[v] += ( ( m_x[v] - m_mean[v] ) * ( m_x[v] - m_mean[v] ) - m_var[v] ) * k;
        }
        m_first = false;
        m_secs += dt;
        m_conf += ( f.melodyConf - m_conf ) * ( 1.f - std::exp( -dt / 8.f ) );
        m_calm += ( std::clamp( f.calm, 0.f, 1.f ) - m_calm ) * ( 1.f - std::exp( -dt / 2.f ) );
    }

    /**  A voice's value.
     *
     * @param v  The voice. (in)
     *
     * @return
     *   0..1 for hits and the build-up, -1..1 for the others; continuous.
     **/
    float value( int v ) const { return m_x[static_cast<size_t>( v )]; }
    /**  How alive a voice is.
     *
     * @param v  The voice. (in)
     *
     * @return
     *   0 (it stands still) .. 1 (it moves over its whole range).
     **/
    float alive( int v ) const
    {
        const float a = std::sqrt( std::max( m_var[static_cast<size_t>( v )], 0.f ) ) / voice( v ).full;
        return std::clamp( v == MELODY ? a * std::clamp( 1.4f * m_conf, 0.f, 1.f ) : a, 0.f, 1.f );
    }
    /**  Seconds heard so far.
     *
     * @return
     *   The seconds since the start: before about ten alive() says little.
     **/
    float heard() const { return m_secs; }
    /**  How calm the music is.
     *
     * @return
     *   0 a beat .. 1 a drone, eased: the drums' voices are slow ones then (VoiceE).
     **/
    float calm() const { return m_calm; }

private:
    /**  A soft step.
     *
     * @param x  The way, 0..1; beyond it stands. (in)
     *
     * @return
     *   0..1.
     **/
    static float smooth( float x )
    {
        x = std::clamp( x, 0.f, 1.f );
        return x * x * ( 3.f - 2.f * x );
    }

    std::array<float, VOICE_COUNT> m_x = {};       ///< value()
    std::array<float, VOICE_COUNT> m_mean = {};    ///< Its mean of the last seconds.
    std::array<float, VOICE_COUNT> m_var = {};     ///< Its variance of the last seconds.
    OwnRange                       m_harm[4];      ///< The harmony's four axes.
    OwnRange                       m_rough;        ///< The roughness.
    OwnRange                       m_width;        ///< The stereo width.
    OwnRange                       m_swell;        ///< The slow loudness.
    float                          m_conf = 0.f;   ///< How sure the tune was over the last seconds.
    float                          m_secs = 0.f;   ///< heard()
    float                          m_calm = 0.f;   ///< calm()
    bool                           m_first = true; ///< Nothing was heard yet.
};

/** What a place does to the picture, per unit of its movement (a constant: relative; a knob: halves of its range). */
struct EffectS
{
    float vis = 0.f;      ///< How much of the picture changes: the change's size over the picture's own contrast.
    float disp = 0.f;     ///< How far things move, screen heights.
    float glob = 0.f;     ///< The share of the movement that shifts, turns or zooms the picture as a whole, 0..1.
    float whole = 0.f;    ///< How far that carries the picture, screen heights.
    float light = 0.f;    ///< The share that only makes the picture brighter or darker, 0..1.
    float gain = 0.f;     ///< How much brighter: the change of the light over the light.
    float mean = 0.f;     ///< The picture's light (not per unit).
    float contrast = 0.f; ///< Its contrast, the spread of the light (not per unit).
};

/**  What the two pictures of the audition say.
 *
 * @param plus   The picture with the place moved up, rgb with a fourth value ignored, @p w x @p h texels. (in)
 * @param minus  The picture with it moved down. (in)
 * @param w      Width. (in)
 * @param h      Height. (in)
 * @param step   How far it was moved to either side. (in)
 *
 * @return
 *   The place's effect per unit.
 **/
inline EffectS measure( const float *plus, const float *minus, int w, int h, float step )
{
    EffectS      e;
    const size_t n = static_cast<size_t>( w ) * static_cast<size_t>( h );
    if ( n < 64 || step <= 0.f )
        return e;
    std::vector<float> p( n ), d( n );
    double             sum = 0., sq = 0., change = 0.;
    for ( size_t i = 0; i < n; ++i )
    {
        float a[3], b[3];
        for ( size_t c = 0; c < 3; ++c )
        {
            a[c] = std::clamp( plus[4 * i + c], 0.f, 1.f );
            b[c] = std::clamp( minus[4 * i + c], 0.f, 1.f );
            change += static_cast<double>( ( a[c] - b[c] ) * ( a[c] - b[c] ) ) / 3.;
        }
        const float la = 0.299f * a[0] + 0.587f * a[1] + 0.114f * a[2],
                    lb = 0.299f * b[0] + 0.587f * b[1] + 0.114f * b[2];
        p[i] = 0.5f * ( la + lb );
        d[i] = ( la - lb ) / ( 2.f * step );
        sum += p[i];
        sq += static_cast<double>( p[i] ) * p[i];
    }
    const double mean = sum / static_cast<double>( n ),
                 var = std::max( sq / static_cast<double>( n ) - mean * mean, 0. );
    e.mean = static_cast<float>( mean );
    e.contrast = static_cast<float>( std::sqrt( var ) );
    const float contrast = e.contrast + 0.03f;
    e.vis = static_cast<float>( std::sqrt( change / static_cast<double>( n ) ) ) / ( 2.f * step ) / contrast;

    // what a change of the light explains: d = g p + c
    double dm = 0., dp = 0., dd = 0.;
    for ( size_t i = 0; i < n; ++i )
        dm += d[i];
    dm /= static_cast<double>( n );
    for ( size_t i = 0; i < n; ++i )
    {
        dp += ( d[i] - dm ) * ( p[i] - mean );
        dd += static_cast<double>( d[i] ) * d[i];
    }
    const double g = dp / ( var * static_cast<double>( n ) + 1e-9 );
    double       rest = 0.;
    for ( size_t i = 0; i < n; ++i )
    {
        d[i] -= static_cast<float>( dm + g * ( p[i] - mean ) );
        rest += static_cast<double>( d[i] ) * d[i];
    }
    if ( dd < 1e-12 )
        return e;
    e.light = static_cast<float>( std::clamp( 1. - rest / dd, 0., 1. ) );
    e.gain = static_cast<float>( std::fabs( dm ) / ( mean + 0.02 ) );

    // The rest as movement: along the picture's gradient, d = -grad p . v.  First the one shift, turn and zoom of the
    // whole picture that explains most of it (four unknowns, least squares) ...
    double             A[4][5] = {};
    std::vector<float> speed;
    speed.reserve( n );
    double steep = 0.;
    for ( int y = 1; y + 1 < h; ++y )
        for ( int x = 1; x + 1 < w; ++x )
        {
            const size_t i = static_cast<size_t>( y ) * static_cast<size_t>( w ) + static_cast<size_t>( x );
            const double gx = 0.5 * ( p[i + 1] - p[i - 1] ),
                         gy = 0.5 * ( p[i + static_cast<size_t>( w )] - p[i - static_cast<size_t>( w )] );
            const double u = x - 0.5 * w, v = y - 0.5 * h;
            const double r[5] = { -gx, -gy, -( gx * u + gy * v ), -( gy * u - gx * v ), d[i] };
            for ( int a = 0; a < 4; ++a )
                for ( int b = 0; b < 5; ++b )
                    A[a][b] += r[a] * r[b];
            steep += gx * gx + gy * gy;
        }
    const double cells = static_cast<double>( ( w - 2 ) * ( h - 2 ) );
    steep = std::sqrt( steep / cells );
    double q[4] = {};
    {
        double M[4][5];
        for ( int a = 0; a < 4; ++a )
            for ( int b = 0; b < 5; ++b )
                M[a][b] = A[a][b] + ( a == b ? 1e-9 + 1e-4 * A[a][a] : 0. );
        for ( int a = 0; a < 4; ++a )
        {
            int top = a;
            for ( int b = a + 1; b < 4; ++b )
                if ( std::fabs( M[b][a] ) > std::fabs( M[top][a] ) )
                    top = b;
            std::swap( M[a], M[top] );
            if ( std::fabs( M[a][a] ) < 1e-14 )
                continue;
            for ( int b = 0; b < 4; ++b )
                if ( b != a )
                {
                    const double k = M[b][a] / M[a][a];
                    for ( int c = a; c < 5; ++c )
                        M[b][c] -= k * M[a][c];
                }
        }
        for ( int a = 0; a < 4; ++a )
            q[a] = std::fabs( M[a][a] ) < 1e-14 ? 0. : M[a][4] / M[a][a];
    }
    double all = 0., left = 0., carry = 0.;
    for ( int y = 1; y + 1 < h; ++y )
        for ( int x = 1; x + 1 < w; ++x )
        {
            const size_t i = static_cast<size_t>( y ) * static_cast<size_t>( w ) + static_cast<size_t>( x );
            const double gx = 0.5 * ( p[i + 1] - p[i - 1] ),
                         gy = 0.5 * ( p[i + static_cast<size_t>( w )] - p[i - static_cast<size_t>( w )] );
            const double u = x - 0.5 * w, v = y - 0.5 * h;
            const double vx = q[0] + q[2] * u - q[3] * v, vy = q[1] + q[2] * v + q[3] * u, r = d[i] + gx * vx + gy * vy;
            all += static_cast<double>( d[i] ) * d[i];
            left += r * r;
            carry += vx * vx + vy * vy;
            // ... then each spot's own speed, where the gradient says anything about it
            const double s = std::sqrt( gx * gx + gy * gy );
            if ( s > 0.6 * steep && s > 1e-5 )
                speed.push_back( static_cast<float>( std::fabs( d[i] ) / s ) );
        }
    e.glob = static_cast<float>( std::clamp( 1. - left / ( all + 1e-12 ), 0., 1. ) );
    e.whole = static_cast<float>( std::sqrt( carry / cells ) / h );
    if ( !speed.empty() )
    {
        const size_t k = speed.size() * 7 / 10;
        std::nth_element( speed.begin(), speed.begin() + static_cast<std::ptrdiff_t>( k ), speed.end() );
        e.disp = speed[k] / static_cast<float>( h );
    }
    return e;
}

/**  Whether a picture holds at both ends of a place's way: it keeps its light and its contrast.
 *
 * @param plus   The picture with the place moved up as far as the music may, as for measure(). (in)
 * @param minus  The picture with it moved down. (in)
 * @param w      Width. (in)
 * @param h      Height. (in)
 * @param here   What the place does where it stands, with the picture's light and contrast there. (in)
 *
 * @return
 *   False when either end is much darker, much brighter or much emptier.
 **/
inline bool holds( const float *plus, const float *minus, int w, int h, const EffectS &here )
{
    const size_t n = static_cast<size_t>( w ) * static_cast<size_t>( h );
    for ( const float *q : { plus, minus } )
    {
        double sum = 0., sq = 0.;
        for ( size_t i = 0; i < n; ++i )
        {
            const double l = 0.299 * std::clamp( q[4 * i], 0.f, 1.f ) + 0.587 * std::clamp( q[4 * i + 1], 0.f, 1.f )
                             + 0.114 * std::clamp( q[4 * i + 2], 0.f, 1.f );
            sum += l;
            sq += l * l;
        }
        const double m = sum / static_cast<double>( n ),
                     c = std::sqrt( std::max( sq / static_cast<double>( n ) - m * m, 0. ) );
        if ( m < 0.45 * here.mean || m > 1.9 * here.mean + 0.08 || c < 0.5 * here.contrast )
            return false;
    }
    return true;
}

/** A place the music may play: a knob or a constant of the scene. */
struct PlaceS
{
    int     index = 0;       ///< The knob or the constant's slot.
    bool    isConst = false; ///< A constant.
    float   most = 0.3f;     ///< The farthest it may move (relative; a knob: halves of its range).
    EffectS effect;          ///< What it does (measure()).
};

/** A voice on a place. */
struct RouteS
{
    int   voice = 0;               ///< The voice.
    int   place = 0;               ///< The place (index into the places).
    float depth[2] = { 0.f, 0.f }; ///< How far a full voice moves it: with a beat, and in calm music.
    float aim[2] = { 0.f, 0.f };   ///< Where the depths glide to: the picture changes, and with it what a place does.
    float sign = 1.f;              ///< +1 or -1.
    float weight = 0.f;            ///< How far the route has faded in, 0..1.
    bool  on = true;               ///< False: it is fading out.
};

/** @class Patch
 *
 * The wiring of one activation: which voice plays which place, for every part of the piece.
 **/
class Patch
{
public:
    static constexpr float FadeSecs = 5.f;     ///< Seconds a route takes to come and to go.
    static constexpr int   Parts = 8;          ///< The analyser's store of parts (AudioFeatures::sectionId).
    static constexpr float Least = 0.12f;      ///< A voice less alive than this gets no place.
    static constexpr float DeadSecs = 22.f;    ///< A voice still for so long gives its place away.
    static constexpr float ThinkSecs = 7.f;    ///< Seconds into a new part the wiring is thought over once.
    static constexpr float WantFast = 0.35f;   ///< The change a full hit should make, over the picture's contrast.
    static constexpr float WantMedium = 0.45f; ///< The same for a note or a chord.
    static constexpr float WantSlow = 0.55f;   ///< The same for a slow voice.

    /**  A new activation.
     *
     * @param seed    Its seed. (in)
     * @param amount  How much: 0 nothing, 1 normal, up to 2. (in)
     **/
    void start( uint32_t seed, float amount )
    {
        *this = Patch();
        m_rng.s = seed ? seed : 1u;
        m_amount = std::clamp( amount, 0.f, 2.f );
    }
    /**  The places, with what the audition found.
     *
     * @param places  The places. (in)
     * @param own     Bit per voice: the scene shows it itself. (in)
     **/
    void setPlaces( const std::vector<PlaceS> &places, uint32_t own )
    {
        m_places = places;
        m_own = own;
        m_ready = true;
    }
    /**  What a place does now: the audition looks again now and then, and the depths follow.
     *
     * @param place  The place (index into the places). (in)
     * @param e      What it does. (in)
     **/
    void setEffect( int place, const EffectS &e )
    {
        if ( place < 0 || place >= static_cast<int>( m_places.size() ) )
            return;
        m_places[static_cast<size_t>( place )].effect = e;
        for ( RouteS &r : m_routes )
            if ( r.place == place )
                setAims( r );
        for ( std::vector<RouteS> &kept : m_kept )
            for ( RouteS &r : kept )
                if ( r.place == place )
                    setAims( r );
    }
    /**  Whether the places are known.
     *
     * @return
     *   True once setPlaces() was called.
     **/
    bool ready() const { return m_ready; }

    /**  How far a voice of a speed may move a place.
     *
     * @param s  The speed. (in)
     * @param p  The place. (in)
     *
     * @return
     *   The depth: 0 when it may not at all.
     **/
    static float reach( SpeedE s, const PlaceS &p )
    {
        static const float Far[3] = { 0.015f, 0.035f, 0.13f };    // things move so far at most, screen heights
        static const float Carry[3] = { 0.0025f, 0.006f, 0.03f }; // the picture as a whole
        static const float Gain[3] = { 0.10f, 0.12f, 0.25f };     // its light
        const EffectS     &e = p.effect;
        // what mostly shifts, turns or zooms the picture stays with the slow drift: no camera follows the music
        if ( e.vis < 0.02f || e.glob > ( s == SLOW ? 0.7f : 0.45f ) )
            return 0.f;
        float d = p.most;
        d = std::min( d, Far[s] / std::max( e.disp, 1e-4f ) );
        d = std::min( d, Carry[s] / std::max( e.whole * e.glob, 1e-4f ) );
        d = std::min( d, Gain[s] / std::max( e.gain, 1e-4f ) );
        return d;
    }
    /**  How far a voice of a speed moves a place: as far as it takes to be seen, no farther than it may.
     *
     * @param s  The speed. (in)
     * @param p  The place. (in)
     *
     * @return
     *   The depth.
     **/
    float depthOf( SpeedE s, const PlaceS &p ) const
    {
        return std::min( reach( s, p ), want( s ) / std::max( p.effect.vis, 1e-3f ) );
    }

    /**  One frame.
     *
     * @param voices  The voices. (in)
     * @param f       The features (the parts of the piece). (in)
     * @param dt      Seconds. (in)
     **/
    void step( const Voices &voices, const AudioFeatures &f, float dt )
    {
        dt = std::clamp( dt, 0.f, 0.1f );
        const float k = 1.f - std::exp( -dt / 3.f );
        for ( RouteS &r : m_routes )
        {
            r.weight = std::clamp( r.weight + ( r.on ? dt : -dt ) / FadeSecs, 0.f, 1.f );
            for ( int i = 0; i < 2; ++i )
                r.depth[i] += ( r.aim[i] - r.depth[i] ) * k;
        }
        m_routes.erase( std::remove_if( m_routes.begin(), m_routes.end(),
                                        []( const RouteS &r )
        { return !r.on && r.weight <= 0.f; } ),
                        m_routes.end() );
        if ( !m_ready || m_amount <= 0.f || m_places.empty() || voices.heard() < 4.f )
            return;
        m_since += dt;
        const size_t part = static_cast<size_t>( std::clamp( f.sectionId, 0, Parts - 1 ) );
        if ( !m_wired || f.sectionCount != m_part )
        {
            // A part that was here before brings its own wiring back.
            const bool back = m_wired && f.sectionKnown && !m_kept[part].empty();
            if ( !back )
                roll();
            rewire( back ? m_kept[part] : choose( voices ) );
            m_think = !back;
            m_part = f.sectionCount;
            m_wired = true;
            m_since = 0.f;
            if ( !back )
                keep( part );
            return;
        }
        // A voice that fell silent gives its place to one that lives.
        bool dead = false;
        for ( size_t v = 0; v < VOICE_COUNT; ++v )
        {
            m_still[v] = voices.alive( static_cast<int>( v ) ) < 0.5f * Least ? m_still[v] + dt : 0.f;
            if ( m_still[v] > DeadSecs )
                for ( const RouteS &r : m_routes )
                    dead = dead || ( r.on && r.voice == static_cast<int>( v ) );
        }
        const bool few = living() < std::min<size_t>( 2, m_places.size() );
        // What came in with the part (the drums after a break) was not heard yet when the part began: once more with
        // the same dice, so that whatever has not changed keeps its place.
        const bool think = m_think && m_since > ThinkSecs;
        if ( think || ( dead && m_since > 8.f ) || ( few && m_since > 20.f ) )
        {
            rewire( choose( voices ) );
            m_since = 0.f;
            m_think = false;
            keep( part );
        }
    }

    /**  How far a place is moved now.
     *
     * @param place   The place (index into the places). (in)
     * @param voices  The voices. (in)
     *
     * @return
     *   The movement: relative for a constant, halves of the range for a knob.
     **/
    float at( int place, const Voices &voices ) const
    {
        if ( place < 0 || place >= static_cast<int>( m_places.size() ) )
            return 0.f;
        float x = 0.f;
        for ( const RouteS &r : m_routes )
            if ( r.place == place )
                x += r.sign * ( r.depth[0] + ( r.depth[1] - r.depth[0] ) * voices.calm() ) * ease( r.weight )
                     * voices.value( r.voice );
        const float most = m_places[static_cast<size_t>( place )].most;
        return std::clamp( x, -most, most );
    }
    /**  How much of a place the music has taken (the drift gives way to it).
     *
     * @param place  The place. (in)
     *
     * @return
     *   0 none .. 1 a route has fully come.
     **/
    float taken( int place ) const
    {
        float x = 0.f;
        for ( const RouteS &r : m_routes )
            if ( r.place == place )
                x = std::max( x, ease( r.weight ) );
        return x;
    }
    /**  The routes (logs, tests).
     *
     * @return
     *   The routes, those that fade out as well.
     **/
    const std::vector<RouteS> &routes() const { return m_routes; }
    /**  The places (logs, tests).
     *
     * @return
     *   The places.
     **/
    const std::vector<PlaceS> &places() const { return m_places; }
    /**  How often it was wired anew (logs, tests).
     *
     * @return
     *   The number of wirings since start().
     **/
    int wirings() const { return m_wirings; }

private:
    /**  A soft start and end.
     *
     * @param w  0..1. (in)
     *
     * @return
     *   0..1.
     **/
    static float ease( float w ) { return w * w * ( 3.f - 2.f * w ); }
    /**  The change a full voice of a speed should make.
     *
     * @param s  The speed. (in)
     *
     * @return
     *   The change over the picture's contrast, times the amount.
     **/
    float want( SpeedE s ) const
    {
        static const float W[3] = { WantFast, WantMedium, WantSlow };
        return W[s] * std::min( m_amount, 1.6f );
    }
    /**  Sets where a route's depths go.
     *
     * @param r  The route. (in,out)
     **/
    void setAims( RouteS &r ) const
    {
        const PlaceS &p = m_places[static_cast<size_t>( r.place )];
        const SpeedE  s = voice( r.voice ).speed;
        r.aim[0] = depthOf( s, p );
        r.aim[1] = s == FAST ? depthOf( MEDIUM, p ) : r.aim[0];
    }
    /**  The routes that stay.
     *
     * @return
     *   Their number.
     **/
    size_t living() const
    {
        return static_cast<size_t>( std::count_if( m_routes.begin(), m_routes.end(), []( const RouteS &r )
        { return r.on; } ) );
    }

    /** Throws the dice of a part: how well each voice likes each place, and which way it moves it. */
    void roll()
    {
        m_luck.resize( m_places.size() * VOICE_COUNT );
        for ( float &l : m_luck )
            l = ( m_rng.next() < 0.5f ? -1.f : 1.f ) * ( 0.6f + 0.8f * m_rng.next() );
    }

    /**  Chooses routes for the voices that live now.
     *
     * @param voices  The voices. (in)
     *
     * @return
     *   The routes, none weighted yet.
     **/
    std::vector<RouteS> choose( const Voices &voices ) const
    {
        std::vector<RouteS>          out;
        const size_t                 n = m_places.size();
        std::vector<char>            used( n, 0 );
        std::array<int, VOICE_COUNT> played = {};
        int                          axes = 0; // of the harmony
        const size_t most = std::min( n, static_cast<size_t>( std::lround( 2.f + 4.f * std::min( m_amount, 1.5f ) ) ) );
        while ( out.size() < most )
        {
            float  best = 0.f;
            RouteS r;
            for ( size_t p = 0; p < n; ++p )
            {
                if ( used[p] )
                    continue;
                for ( int v = 0; v < VOICE_COUNT; ++v )
                {
                    const size_t i = static_cast<size_t>( v );
                    const float  a = voices.alive( v );
                    if ( a < Least || played[i] > 1 )
                        continue;
                    const SpeedE s = voice( v ).speed == FAST && voices.calm() > 0.5f ? MEDIUM : voice( v ).speed;
                    const float shows = std::min( depthOf( s, m_places[p] ) * m_places[p].effect.vis / want( s ), 1.f );
                    if ( shows < 0.2f )
                        continue;
                    // A voice the scene shows itself already, or that has a place, comes after the others; so does the
                    // harmony's next axis: four of them must not leave the rest without a place.
                    const bool  chord = v >= FIFTHS_X && v <= THIRDS_Y;
                    const float fresh = ( ( m_own >> i ) & 1u ? 0.45f : 1.f ) * ( played[i] ? 0.25f : 1.f )
                                        * ( chord ? std::pow( 0.6f, static_cast<float>( axes ) ) : 1.f );
                    // What moves and bends things tells more than what only lights them.
                    const float form = 1.f - 0.5f * m_places[p].effect.light;
                    const float score =
                        std::sqrt( a ) * shows * fresh * form * std::fabs( m_luck[p * VOICE_COUNT + i] );
                    if ( score > best )
                    {
                        best = score;
                        r.voice = v;
                        r.place = static_cast<int>( p );
                    }
                }
            }
            if ( best <= 0.f )
                break;
            r.sign = m_luck[static_cast<size_t>( r.place * VOICE_COUNT + r.voice )] < 0.f ? -1.f : 1.f;
            setAims( r );
            r.depth[0] = r.aim[0];
            r.depth[1] = r.aim[1];
            used[static_cast<size_t>( r.place )] = 1;
            ++played[static_cast<size_t>( r.voice )];
            axes += r.voice >= FIFTHS_X && r.voice <= THIRDS_Y ? 1 : 0;
            out.push_back( r );
        }
        return out;
    }

    /**  Lets the old routes go and the new ones come; one that is in both stays.
     *
     * @param to  The new routes. (in)
     **/
    void rewire( const std::vector<RouteS> &to )
    {
        ++m_wirings;
        for ( RouteS &r : m_routes )
            r.on = false;
        for ( const RouteS &t : to )
        {
            const auto same = std::find_if( m_routes.begin(), m_routes.end(), [&]( const RouteS &r )
            { return r.voice == t.voice && r.place == t.place && r.sign == t.sign; } );
            if ( same != m_routes.end() )
            {
                same->on = true;
                continue;
            }
            m_routes.push_back( t );
            m_routes.back().weight = 0.f;
            m_routes.back().on = true;
        }
    }

    /**  Keeps the wiring for the part that plays.
     *
     * @param part  Its place in the analyser's store. (in)
     **/
    void keep( size_t part )
    {
        m_kept[part].clear();
        for ( const RouteS &r : m_routes )
            if ( r.on )
                m_kept[part].push_back( r );
    }

    modulation::Rng                        m_rng;           ///< The activation's random stream.
    float                                  m_amount = 1.f;  ///< start()
    std::vector<PlaceS>                    m_places;        ///< places()
    std::vector<RouteS>                    m_routes;        ///< routes()
    std::array<std::vector<RouteS>, Parts> m_kept;          ///< The wiring of each part.
    std::vector<float>                     m_luck;          ///< roll(): per place and voice; the sign is the way.
    std::array<float, VOICE_COUNT>         m_still = {};    ///< Seconds each voice has been still.
    uint32_t                               m_own = 0u;      ///< The voices the scene shows itself.
    float                                  m_since = 0.f;   ///< Seconds since the last wiring.
    int                                    m_part = 0;      ///< AudioFeatures::sectionCount as last seen.
    int                                    m_wirings = 0;   ///< wirings()
    bool                                   m_ready = false; ///< ready()
    bool                                   m_wired = false; ///< A first wiring was made.
    bool                                   m_think = false; ///< The part's wiring is thought over once more.
};

} // namespace musicpatch
