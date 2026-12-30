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
    BASS,     ///< Where the bass stands in its own range.
    LAYER,    ///< The first layer of the sound (SoundLayers): how loud it is, in its own range ...
    LAYER_2,  ///< ... the second ...
    LAYER_3,  ///< ... the third ...
    LAYER_4,  ///< ... the fourth ...
    LAYER_5,  ///< ... the fifth.  In a drone they tell most of what the sound does, the loudness next to nothing.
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
        { "swell", SLOW, 0.35f },      { "bass", MEDIUM, 0.30f },     { "layer 1", SLOW, 0.24f },
        { "layer 2", SLOW, 0.24f },    { "layer 3", SLOW, 0.24f },    { "layer 4", SLOW, 0.24f },
        { "layer 5", SLOW, 0.24f } };
    return T[std::clamp( v, 0, VOICE_COUNT - 1 )];
}

/**  A soft step.
 *
 * @param x  The way, 0..1; beyond it stands. (in)
 *
 * @return
 *   0..1.
 **/
inline float smooth( float x )
{
    x = std::clamp( x, 0.f, 1.f );
    return x * x * ( 3.f - 2.f * x );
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
        { "audioKick", 1u << KICK },
        { "audioBeat", 1u << KICK },
        { "audioDownbeat", 1u << KICK },
        { "audioSnare", 1u << SNARE },
        { "audioOnset", 1u << SNARE },
        { "audioHat", 1u << HAT },
        { "audioMelodyPitch", 1u << MELODY },
        { "audioMelodyPhase", 1u << MELODY },
        { "audioMelody", 1u << MELODY },
        { "audioPitch", 1u << MELODY },
        { "audioChroma", Harmony },
        { "audioHarmChange", Harmony },
        { "audioHarmAdvance", Harmony },
        { "audioCentroid", 1u << TIMBRE },
        { "audioRolloff", 1u << TIMBRE },
        { "audioSpread", 1u << TIMBRE },
        { "audioFlatness", 1u << TIMBRE },
        { "audioRoughness", 1u << ROUGH },
        { "audioStereoBal", 1u << PANORAMA },
        { "audioStereoL", 1u << PANORAMA },
        { "audioStereoR", 1u << PANORAMA },
        { "audioStereo", 1u << WIDTH },
        { "audioPhrasePos", 1u << PHRASE },
        { "audioPhraseLeft", 1u << RUNUP },
        { "audioBarPhase", 1u << PHRASE },
        { "audioBuildUp", 1u << BUILDUP },
        { "audioSwell", 1u << SWELL },
        { "audioLevel", 1u << SWELL },
        { "audioArousal", 1u << SWELL },
        // what hears the drums a moment ahead, or by their pattern, shows them all the same
        { "audioKickNext", 1u << KICK },
        { "audioSnareNext", 1u << SNARE },
        { "audioHatNext", 1u << HAT },
        { "audioGroove", 1u << KICK | 1u << SNARE | 1u << HAT },
        { "audioSoundLayerLevel", 1u << LAYER | 1u << LAYER_2 | 1u << LAYER_3 | 1u << LAYER_4 | 1u << LAYER_5 },
        { "audioBassPitch", 1u << BASS },
        { "audioBassLean", 1u << BASS } };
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
    static constexpr int Layers = 5; ///< Voices from LAYER on.

    /**  One frame.
     *
     * @param f           The conditioned features. (in)
     * @param dt          Seconds since the last frame. (in)
     * @param reactivity  How much the picture is to answer the music at all, 0..1 and more (the user's setting). (in)
     **/
    void step( const AudioFeatures &f, float dt, float reactivity = 1.f )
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
        to[BASS] = f.bassLean;
        for ( int i = 0; i < Layers; ++i )
            to[static_cast<size_t>( LAYER + i )] = f.soundLayerLevel[i];
        // (clear speech has a presence of about 0.3: the conditioner's own gate)
        const float here = smooth( ( f.musicPresence - 0.32f ) / 0.28f );
        m_react += ( std::clamp( reactivity, 0.f, 1.f ) - m_react ) * ( 1.f - std::exp( -dt / 0.5f ) );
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
            // and since when it does not move at all (its spread takes a minute to forget a drum that has stopped)
            static const float Follow[3] = { 2.f, 4.f, 15.f };
            m_rest[v] += ( m_x[v] - m_rest[v] ) * ( 1.f - std::exp( -dt / Follow[s] ) );
            m_quiet[v] = std::fabs( m_x[v] - m_rest[v] ) > 0.06f ? 0.f : m_quiet[v] + dt;
        }
        m_first = false;
        m_secs += dt;
        m_conf += ( f.melodyConf - m_conf ) * ( 1.f - std::exp( -dt / 8.f ) );
        m_bass += ( f.bassConf - m_bass ) * ( 1.f - std::exp( -dt / 8.f ) );
        m_calm += ( std::clamp( f.calm, 0.f, 1.f ) - m_calm ) * ( 1.f - std::exp( -dt / 2.f ) );
    }

    /**  A voice's value.
     *
     * @param v  The voice. (in)
     *
     * @return
     *   0..1 for hits and the build-up, -1..1 for the others; continuous.
     **/
    float value( int v ) const { return m_react * m_x[static_cast<size_t>( v )]; }
    /**  How alive a voice is.
     *
     * @param v  The voice. (in)
     *
     * @return
     *   0 (it has stood still for twenty seconds) .. 1 (it moves over its whole range).
     **/
    float alive( int v ) const
    {
        const size_t i = static_cast<size_t>( v );
        const float  a = std::sqrt( std::max( m_var[i], 0.f ) ) / voice( v ).full
                         * ( 1.f - smooth( ( m_quiet[i] - 12.f ) / 8.f ) );
        const float  sure = v == MELODY ? 1.4f * m_conf : v == BASS ? 1.4f * m_bass
                                                                    : 1.f;
        return std::clamp( a * std::clamp( sure, 0.f, 1.f ), 0.f, 1.f );
    }
    /**  Whether a drum or a tune pauses: alive() believes in it for a while yet, but it is no time to give it a place.
     *
     * @param v  The voice. (in)
     *
     * @return
     *   True if it has stood still for six seconds; never for a slow voice.
     **/
    bool pauses( int v ) const { return voice( v ).speed != SLOW && m_quiet[static_cast<size_t>( v )] > 6.f; }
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
    std::array<float, VOICE_COUNT> m_x = {};       ///< value()
    std::array<float, VOICE_COUNT> m_mean = {};    ///< Its mean of the last seconds.
    std::array<float, VOICE_COUNT> m_var = {};     ///< Its variance of the last seconds.
    std::array<float, VOICE_COUNT> m_rest = {};    ///< Where it stands: it follows within seconds.
    std::array<float, VOICE_COUNT> m_quiet = {};   ///< Seconds it has stood there.
    OwnRange                       m_harm[4];      ///< The harmony's four axes.
    OwnRange                       m_rough;        ///< The roughness.
    OwnRange                       m_width;        ///< The stereo width.
    OwnRange                       m_swell;        ///< The slow loudness.
    float                          m_conf = 0.f;   ///< How sure the tune was over the last seconds.
    float                          m_bass = 0.f;   ///< The same of the bass.
    float                          m_secs = 0.f;   ///< heard()
    float                          m_calm = 0.f;   ///< calm()
    float                          m_react = 1.f;  ///< How much of it the picture shall show (the reactivity setting).
    bool                           m_first = true; ///< Nothing was heard yet.
};

/** What a place does to the picture, per unit of its movement (a constant: relative; a knob: halves of its range). */
struct EffectS
{
    float vis = 0.f;      ///< How much of the picture changes: the change's size over the picture's own contrast.
    float disp = 0.f;     ///< How far things move, screen heights.
    float glob = 0.f;     ///< The share of the movement that shifts, turns or zooms the picture as a whole, 0..1.
    float whole = 0.f;    ///< How far that carries the picture, screen heights: the way times the share.
    float light = 0.f;    ///< The share that only makes the picture brighter or darker, 0..1.
    float gain = 0.f;     ///< How much brighter: the change of the light over the light.
    float mean = 0.f;     ///< The picture's light (not per unit).
    float contrast = 0.f; ///< Its contrast, the spread of the light (not per unit).
    /** What it does where, in short: the change of every texel, added up with random signs into a few numbers of length
     * one together (a count sketch: Charikar, Chen and Farach-Colton 2002).  See alike(). */
    std::vector<float> mark;
};

/**  Whether two places do the same to the picture.
 *
 * @param a  What the one does. (in)
 * @param b  What the other does. (in)
 *
 * @return
 *   0 different things or different spots .. 1 the same, or its opposite; 0 as well if one of them was not measured.
 **/
inline float alike( const EffectS &a, const EffectS &b )
{
    if ( a.mark.size() != b.mark.size() )
        return 0.f;
    float x = 0.f;
    for ( size_t i = 0; i < a.mark.size(); ++i )
        x += a.mark[i] * b.mark[i];
    return std::min( std::fabs( x ), 1.f );
}

/**  A channel as the screen shows it.
 *
 * @param x  Its value; a shader may write one that is no number (the root of a negative colour). (in)
 *
 * @return
 *   0..1; 0 for what is no number.
 **/
inline float shown( float x )
{
    return std::max( 0.f, std::min( x, 1.f ) ); // (in this order: both comparisons fail for a NaN)
}

/** A movement of the picture as a whole. */
struct FlowS
{
    float share = 0.f; ///< The share of the change it explains, times how much of the picture goes along, 0..1.
    float way = 0.f;   ///< How far it carries the picture, screen heights.
};
/**  The one shift, turn and zoom that explains most of a change.
 *
 * The fit is a robust one (reweighted least squares, Holland and Welsch 1977): what stands still in front of a picture
 * that moves -- rings, wires, a frame -- would hold an ordinary one down to nothing.  Their hard edges must not have
 * more to say than the soft ones behind them either, so the weights fall with the gradient as well (a bounded influence
 * of both sides of the equations, after Mallows).  Where such things are so close together that every texel has one
 * beside it, a second fit leaves out what has an edge and goes much slower than the rest, with the texels round it, and
 * takes the outliers out little by little.  A third one leaves out what stands still where the movement found so far
 * would carry it along (a picture in layers, Wang and Adelson 1994).  The best of them counts.
 *
 * @param p  The picture's light. (in)
 * @param d  Its change per unit. (in)
 * @param w  Width. (in)
 * @param h  Height. (in)
 *
 * @return
 *   The movement.
 **/
inline FlowS carried( const std::vector<float> &p, const std::vector<float> &d, int w, int h )
{
    FlowS        best;
    const size_t line = static_cast<size_t>( w );
    /** A texel: its place from the middle, the picture's gradient there, its change. */
    struct CellS
    {
        float x, y, gx, gy, d, steep;
        bool  front;
    };
    std::vector<CellS> cells;
    cells.reserve( p.size() );
    double all = 0., steep = 0.;
    for ( int y = 1; y + 1 < h; ++y )
        for ( int x = 1; x + 1 < w; ++x )
        {
            const size_t i = static_cast<size_t>( y ) * line + static_cast<size_t>( x );
            const float  gx = 0.5f * ( p[i + 1] - p[i - 1] ), gy = 0.5f * ( p[i + line] - p[i - line] );
            cells.push_back( { static_cast<float>( x ) - 0.5f * static_cast<float>( w ),
                               static_cast<float>( y ) - 0.5f * static_cast<float>( h ), gx, gy, d[i],
                               gx * gx + gy * gy, false } );
            all += static_cast<double>( d[i] ) * d[i];
            steep += static_cast<double>( cells.back().steep );
        }
    const float n = static_cast<float>( cells.size() ),
                usual = static_cast<float>( std::sqrt( all / n ) ), edge = static_cast<float>( 0.25 * steep / n );
    if ( usual < 1e-7f )
        return best;
    const float        scale = 2.f / usual;
    const size_t       every = cells.size() / 2500 + 1; // (two thousand texels are plenty for four unknowns)
    std::vector<float> steeps, speeds;
    for ( size_t i = 0; i < cells.size(); i += every )
        if ( cells[i].steep > 1e-8f )
        {
            steeps.push_back( cells[i].steep );
            if ( std::fabs( cells[i].d ) > 0.5f * usual )
                speeds.push_back( std::fabs( cells[i].d ) / std::sqrt( cells[i].steep ) );
        }
    const auto median = []( std::vector<float> &v, float none )
    {
        if ( v.empty() )
            return none;
        const auto mid = v.begin() + static_cast<std::ptrdiff_t>( v.size() / 2 );
        std::nth_element( v.begin(), mid, v.end() );
        return *mid;
    };
    const float soft = 2.f * median( steeps, 0.5f ), speed = median( speeds, 0.f );
    // marks what stands in front, with the texels round it
    const int  across = w - 2, down = h - 2;
    const auto mark = [&]( const auto &stands )
    {
        for ( CellS &c : cells )
            c.front = false;
        bool any = false;
        for ( int y = 0; y < down; ++y )
            for ( int x = 0; x < across; ++x )
                if ( stands( cells[static_cast<size_t>( y * across + x )] ) )
                    for ( int b = std::max( y - 1, 0 ); b <= std::min( y + 1, down - 1 ); ++b )
                        for ( int a = std::max( x - 1, 0 ); a <= std::min( x + 1, across - 1 ); ++a )
                            cells[static_cast<size_t>( b * across + a )].front = any = true;
        return any;
    };
    float      found[4] = {}; // the best movement so far: shift, zoom, turn
    const auto change_of = []( const float q[4], const CellS &c )
    { return -c.gx * ( q[0] + q[2] * c.x - q[3] * c.y ) - c.gy * ( q[1] + q[2] * c.y + q[3] * c.x ); };
    const auto slow = [&]( const CellS &c )
    { return c.steep > edge && std::fabs( c.d ) < 0.25f * speed * std::sqrt( c.steep ); };
    const auto left_behind = [&]( const CellS &c )
    {
        const float would = std::fabs( change_of( found, c ) );
        return c.steep > edge && would > 0.25f * usual && std::fabs( c.d ) < 0.3f * would;
    };
    for ( int kind = 0; kind < 3; ++kind )
    {
        if ( ( kind == 1 && !mark( slow ) ) || ( kind == 2 && ( best.share <= 0.f || !mark( left_behind ) ) ) )
            continue;
        float q[4] = {};
        if ( kind == 2 )
            std::copy( std::begin( found ), std::end( found ), std::begin( q ) );
        for ( int round = 0; round < ( kind ? 7 : 5 ); ++round )
        {
            const float strict = kind ? scale * std::min( 0.25f * std::pow( 2.f, 0.5f * ( round - 1 ) ), 1.f ) : scale;
            float       M[4][5] = {};
            for ( size_t i = round % every; i < cells.size(); i += every )
            {
                const CellS &c = cells[i];
                if ( kind && c.front )
                    continue;
                float k = 0.f;
                if ( round == 0 && kind < 2 ) // only what changes at all has a say in the beginning
                    k = std::fabs( c.d ) > 0.5f * usual ? 1.f : 0.f;
                else
                {
                    const float off = ( c.d - change_of( q, c ) ) * strict;
                    k = 1.f / ( ( 1.f + off * off ) * ( 1.f + off * off ) );
                }
                if ( kind == 0 )
                    k /= 1.f + c.steep / soft;
                const float r[5] = { -c.gx, -c.gy, -( c.gx * c.x + c.gy * c.y ), c.gx * c.y - c.gy * c.x, c.d };
                for ( int a = 0; a < 4; ++a )
                    for ( int b = 0; b < 5; ++b )
                        M[a][b] += k * r[a] * r[b];
            }
            double S[4][5];
            for ( int a = 0; a < 4; ++a )
                for ( int b = 0; b < 5; ++b )
                    S[a][b] = M[a][b] + ( a == b ? 1e-9 + 1e-4 * M[a][a] : 0. );
            for ( int a = 0; a < 4; ++a )
            {
                int top = a;
                for ( int b = a + 1; b < 4; ++b )
                    if ( std::fabs( S[b][a] ) > std::fabs( S[top][a] ) )
                        top = b;
                std::swap( S[a], S[top] );
                if ( std::fabs( S[a][a] ) < 1e-14 )
                    continue;
                for ( int b = 0; b < 4; ++b )
                    if ( b != a )
                    {
                        const double k = S[b][a] / S[a][a];
                        for ( int j = a; j < 5; ++j )
                            S[b][j] -= k * S[a][j];
                    }
            }
            for ( int a = 0; a < 4; ++a )
                q[a] = std::fabs( S[a][a] ) < 1e-14 ? 0.f : static_cast<float>( S[a][4] / S[a][a] );
        }
        // How much of the change it explains, and in how many parts of the picture that has something to show.
        constexpr int Across = 12, Down = 7;
        /** A part of the picture. */
        struct PartS
        {
            float change = 0.f;  ///< How much changes there.
            float left = 0.f;    ///< What the movement does not explain of it.
            float texture = 0.f; ///< The edges there, without what stands in front.
            int   size = 0;      ///< Its texels.
            int   front = 0;     ///< Those of what stands in front.
        };
        PartS  parts[Across * Down];
        double has = 0., rest = 0., way = 0., usual_texture = 0.;
        for ( size_t i = 0; i < cells.size(); ++i )
        {
            const CellS &c = cells[i];
            PartS       &t = parts[i / static_cast<size_t>( across ) * Down / static_cast<size_t>( down ) * Across
                                   + i % static_cast<size_t>( across ) * Across / static_cast<size_t>( across )];
            const float  vx = q[0] + q[2] * c.x - q[3] * c.y, vy = q[1] + q[2] * c.y + q[3] * c.x;
            way += static_cast<double>( vx * vx + vy * vy );
            ++t.size;
            if ( kind && c.front )
            {
                ++t.front;
                continue;
            }
            const float off = c.d - change_of( q, c ), d2 = c.d * c.d, l = std::min( off * off, d2 );
            t.texture += c.steep;
            t.change += d2;
            t.left += l;
            has += static_cast<double>( d2 );
            rest += static_cast<double>( l );
        }
        for ( const PartS &t : parts )
            usual_texture += static_cast<double>( t.texture ) / ( Across * Down );
        int goes = 0, shows = 0;
        for ( const PartS &t : parts )
        {
            // (a part that stands still altogether is no picture behind something: it shows, and does not go)
            shows += t.texture > 0.05 * usual_texture || t.front > 0.85f * static_cast<float>( t.size ) ? 1 : 0;
            goes += t.change > 0.1 * has / ( Across * Down ) && t.left < 0.5f * t.change ? 1 : 0;
        }
        const double part = goes / std::max( static_cast<double>( shows ), 0.35 * Across * Down );
        const FlowS  f = { static_cast<float>(
                               std::clamp( ( 1. - rest / ( has + 1e-12 ) ) * std::min( 1.5 * part, 1. ), 0., 1. ) ),
                           static_cast<float>( std::sqrt( way / static_cast<double>( n ) ) / h ) };
        if ( f.share > best.share )
        {
            best = f;
            std::copy( std::begin( q ), std::end( q ), std::begin( found ) );
        }
    }
    return best;
}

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
            a[c] = shown( plus[4 * i + c] );
            b[c] = shown( minus[4 * i + c] );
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

    // its mark
    constexpr size_t Marks = 256;
    e.mark.assign( Marks, 0.f );
    for ( size_t i = 0; i < n; ++i )
    {
        uint32_t r = static_cast<uint32_t>( i ) * 2654435761u; // the same signs and places for every picture
        r ^= r >> 15;
        r *= 0x85ebca6bu;
        r ^= r >> 13;
        e.mark[r % Marks] += ( r >> 16 & 1u ) ? d[i] : -d[i];
    }
    float length = 0.f;
    for ( float x : e.mark )
        length += x * x;
    length = std::sqrt( length );
    if ( length > 1e-6f )
        for ( float &x : e.mark )
            x /= length;
    else
        e.mark.clear();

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

    // The rest as movement: along the picture's gradient, d = -grad p . v.  First the one shift, turn and zoom that
    // carries the picture as a whole, seen from near and from afar (a fine pattern in front of a photo that is zoomed
    // stands still near by, and is gone from afar) ...
    FlowS flow = carried( p, d, w, h );
    {
        const int          w2 = w / 2, h2 = h / 2;
        std::vector<float> p2( static_cast<size_t>( w2 ) * static_cast<size_t>( h2 ) ), d2( p2.size() );
        const auto         mean4 = [w]( const std::vector<float> &v, int x, int y )
        {
            const size_t i = static_cast<size_t>( 2 * y ) * static_cast<size_t>( w ) + static_cast<size_t>( 2 * x );
            return 0.25f * ( v[i] + v[i + 1] + v[i + static_cast<size_t>( w )] + v[i + static_cast<size_t>( w ) + 1] );
        };
        for ( int y = 0; y < h2; ++y )
            for ( int x = 0; x < w2; ++x )
            {
                const size_t i = static_cast<size_t>( y ) * static_cast<size_t>( w2 ) + static_cast<size_t>( x );
                p2[i] = mean4( p, x, y );
                d2[i] = mean4( d, x, y );
            }
        const FlowS afar = carried( p2, d2, w2, h2 );
        if ( afar.share > flow.share )
            flow = afar;
    }
    e.glob = flow.share;
    // (what explains two fifths of the change has the picture in its hand as much as what explains all of it; a sixth
    // is chance)
    e.whole = flow.way * smooth( ( flow.share - 0.15f ) / 0.25f );
    // ... then how fast the edges go that go at all: half of the change on edges is slower than this
    double steep = 0.;
    for ( int y = 1; y + 1 < h; ++y )
        for ( int x = 1; x + 1 < w; ++x )
        {
            const size_t i = static_cast<size_t>( y ) * static_cast<size_t>( w ) + static_cast<size_t>( x );
            const double gx = 0.5 * ( p[i + 1] - p[i - 1] ),
                         gy = 0.5 * ( p[i + static_cast<size_t>( w )] - p[i - static_cast<size_t>( w )] );
            steep += gx * gx + gy * gy;
        }
    steep = std::sqrt( steep / static_cast<double>( ( w - 2 ) * ( h - 2 ) ) );
    constexpr int Bins = 256; // of an eighth of an octave
    float         by_speed[Bins] = {};
    double        total = 0.;
    for ( int y = 1; y + 1 < h; ++y )
        for ( int x = 1; x + 1 < w; ++x )
        {
            const size_t i = static_cast<size_t>( y ) * static_cast<size_t>( w ) + static_cast<size_t>( x );
            const float  gx = 0.5f * ( p[i + 1] - p[i - 1] ),
                         gy = 0.5f * ( p[i + static_cast<size_t>( w )] - p[i - static_cast<size_t>( w )] ),
                         g1 = std::sqrt( gx * gx + gy * gy ), d1 = std::fabs( d[i] );
            if ( g1 <= 0.6f * static_cast<float>( steep ) || g1 <= 1e-5f || d1 < 1e-7f )
                continue;
            const int bin = static_cast<int>( 8.f * std::log2( d1 / g1 ) + 128.f );
            by_speed[std::clamp( bin, 0, Bins - 1 )] += d1 * d1;
            total += static_cast<double>( d1 ) * d1;
        }
    double seen = 0.;
    for ( int k = 0; k < Bins && total > 0.; ++k )
    {
        seen += by_speed[k];
        if ( seen >= 0.5 * total )
        {
            e.disp = std::exp2( ( static_cast<float>( k ) + 0.5f - 128.f ) / 8.f ) / static_cast<float>( h );
            break;
        }
    }
    return e;
}

/** The least change per unit that is one: below it a look says nothing about a place. */
constexpr float Blind = 0.02f;

/**  A place's effect after another look: what grows counts at once, what shrinks only little by little -- the picture
 * may have been empty for a moment.  A look in which nothing is to be seen says nothing about what the change is like.
 *
 * @param was  What it did so far. (in)
 * @param now  What it does. (in)
 *
 * @return
 *   What to reckon with.
 **/
inline EffectS followed( const EffectS &was, const EffectS &now )
{
    EffectS e = now.vis < Blind ? was : now;
    e.vis = std::max( now.vis, 0.8f * was.vis );
    e.disp = std::max( now.disp, 0.8f * was.disp );
    e.whole = std::max( now.whole, 0.8f * was.whole );
    e.gain = std::max( now.gain, 0.8f * was.gain );
    if ( now.vis >= Blind )
        e.glob = std::max( now.glob, 0.8f * was.glob );
    if ( e.mark.empty() )
        e.mark = was.mark;
    return e;
}

/** What a try of a place's whole way said (tried()). */
enum TryE
{
    HOLDS,   ///< The picture keeps its light and its contrast at both ends.
    EMPTIES, ///< Either end is much darker, much brighter or much emptier.
    DARK     ///< There is nothing to see just now, moved or not: it says nothing.
};
/**  Whether a picture holds at both ends of a place's way.
 *
 * All three pictures are of the same moment: a scene that flashes or comes out of the dark between an ordinary look and
 * the try would be blamed on the place otherwise.
 *
 * @param plus   The picture with the place moved up as far as the music may, as for measure(). (in)
 * @param minus  The picture with it moved down. (in)
 * @param home   The picture with it where it rests. (in)
 * @param w      Width. (in)
 * @param h      Height. (in)
 *
 * @return
 *   What it said.
 **/
inline TryE tried( const float *plus, const float *minus, const float *home, int w, int h )
{
    const size_t n = static_cast<size_t>( w ) * static_cast<size_t>( h );
    double       mean[3] = {}, contrast[3] = {};
    const float *of[3] = { home, plus, minus };
    for ( int k = 0; k < 3; ++k )
    {
        double sum = 0., sq = 0.;
        for ( size_t i = 0; i < n; ++i )
        {
            const float *q = of[k] + 4 * i;
            const double l = 0.299 * shown( q[0] ) + 0.587 * shown( q[1] ) + 0.114 * shown( q[2] );
            sum += l;
            sq += l * l;
        }
        mean[k] = sum / static_cast<double>( n );
        contrast[k] = std::sqrt( std::max( sq / static_cast<double>( n ) - mean[k] * mean[k], 0. ) );
    }
    if ( contrast[0] < 0.01 )
        return DARK;
    for ( int k = 1; k < 3; ++k )
        if ( mean[k] < 0.45 * mean[0] || mean[k] > 1.9 * mean[0] + 0.08 || contrast[k] < 0.5 * contrast[0] )
            return EMPTIES;
    return HOLDS;
}

/**  Keeps a movement within its bounds without a corner: from seven tenths of the way on it goes slower and slower.
 *
 * @param x     The movement. (in)
 * @param most  The bound, to either side. (in)
 *
 * @return
 *   -most..most.
 **/
inline float softly( float x, float most )
{
    const float a = std::fabs( x ), knee = 0.7f * most;
    if ( a <= knee || most <= 0.f )
        return most <= 0.f ? 0.f : x;
    const float y = knee + 0.3f * most * std::tanh( ( a - knee ) / ( 0.3f * most ) );
    return x < 0.f ? -y : y;
}

/** A place the music may play: a knob or a constant of the scene. */
struct PlaceS
{
    int     index = 0;       ///< The knob or the constant's slot.
    bool    isConst = false; ///< A constant.
    float   most = 0.3f;     ///< The farthest it may move (relative; a knob: halves of its range).
    float   sure = 1e9f;     ///< As far as it was tried: the picture holds there (tried()).
    bool    still = false;   ///< It moves the camera or the photo as a whole: nothing for the music.
    EffectS effect; ///< What it does at the most, as far as is known (measure(), Engine/places.tsv): its bounds.
    float   shows = -1.f;    ///< The change it makes in this activation, as EffectS::vis; below 0: as effect says.

    /**  The change it makes now.
     *
     * @return
     *   As EffectS::vis.
     **/
    float vis() const { return shows < 0.f ? effect.vis : shows; }
    /**  Takes in another look at it: the bounds may only sink slowly, and what it shows is what was seen here, not what
     * the measuring run once saw.
     *
     * @param now  What it does. (in)
     **/
    void look( const EffectS &now )
    {
        effect = followed( effect, now );
        shows = std::max( now.vis, 0.8f * shows );
    }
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
    static constexpr float ThinkSecs = 7.f;    ///< Seconds into a new part the wiring is thought over once.
    static constexpr float WantFast = 0.50f;   ///< The change a full hit should make, over the picture's contrast.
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
        m_most.clear();
        for ( const PlaceS &p : places )
            m_most.push_back( p.most );
        m_own = own;
        m_ready = true;
    }
    /**  What a place does now: the audition looks again now and then, and the depths follow.
     *
     * @param place  The place (index into the places). (in)
     * @param now    The same place with what is known of it now. (in)
     **/
    void setPlace( int place, const PlaceS &now )
    {
        if ( place < 0 || place >= static_cast<int>( m_places.size() ) )
            return;
        m_places[static_cast<size_t>( place )] = now;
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

    /**  Whether a voice may move the picture as a whole a little: the breath of the music and the way toward a drop,
     * and nothing else.
     *
     * @param v  The voice. (in)
     *
     * @return
     *   True for those two.
     **/
    static bool carries( int v ) { return v == SWELL || v == BUILDUP; }
    /**  How far a voice of a speed may move a place.
     *
     * @param s      The speed. (in)
     * @param p      The place. (in)
     * @param frame  The voice is one that carries(). (in)
     *
     * @return
     *   The depth: 0 when it may not at all.
     **/
    static float reach( SpeedE s, const PlaceS &p, bool frame = false )
    {
        static const float Far[3] = { 0.035f, 0.045f, 0.13f };     // things move so far at most, screen heights
        static const float Carry[3] = { 0.0025f, 0.006f, 0.012f }; // the picture as a whole
        static const float Gain[3] = { 0.10f, 0.12f, 0.25f };      // its light
        const EffectS     &e = p.effect;
        // what mostly shifts, turns or zooms the picture stays with the slow drift: no camera follows the music
        if ( p.still || p.vis() < Blind || e.glob > ( frame ? 0.7f : 0.45f ) )
            return 0.f;
        float d = p.most;
        d = std::min( d, Far[s] / std::max( e.disp, 1e-4f ) );
        d = std::min( d, ( frame ? 0.03f : Carry[s] ) / std::max( e.whole, 1e-4f ) );
        d = std::min( d, Gain[s] / std::max( e.gain, 1e-4f ) );
        return d;
    }
    /**  How far a voice of a speed moves a place: as far as it takes to be seen, no farther than it may, and not beyond
     * what was tried.
     *
     * @param s      The speed. (in)
     * @param p      The place. (in)
     * @param frame  The voice is one that carries(). (in)
     *
     * @return
     *   The depth.
     **/
    float depthOf( SpeedE s, const PlaceS &p, bool frame ) const
    {
        return std::min( { reach( s, p, frame ), want( s ) / std::max( p.vis(), 1e-3f ), p.sure } );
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
        // (a bound that was drawn in -- a try did not hold -- comes as the depths come, not in one frame)
        for ( size_t p = 0; p < m_most.size(); ++p )
            m_most[p] += ( m_places[p].most - m_most[p] ) * k;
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
            if ( back )
                m_luck = m_keptLuck[part];
            else
                roll();
            rewire( back ? m_kept[part] : choose( voices ) );
            m_think = true;
            m_part = f.sectionCount;
            m_wired = true;
            m_since = 0.f;
            if ( !back )
                keep( part );
            return;
        }
        // A voice that fell silent gives its place to one that lives; so does one whose place shows nothing any more,
        // or may not be moved any more.  And when drums come in, or a tune, in the middle of a part, they get one.
        bool dead = false, has[3] = {}, lives[3] = {};
        for ( const RouteS &r : m_routes )
        {
            dead = dead
                   || ( r.on && ( voices.alive( r.voice ) < 0.25f * Least || depthNow( r.aim, voices ) < 1e-4f ) );
            has[voice( r.voice ).speed] = has[voice( r.voice ).speed] || r.on;
        }
        for ( int v = 0; v < VOICE_COUNT; ++v )
            lives[voice( v ).speed] = lives[voice( v ).speed] || ( voices.alive( v ) > 0.5f && !voices.pauses( v ) );
        const bool few = living() < std::min<size_t>( 2, m_places.size() )
                         || ( lives[FAST] && !has[FAST] ) || ( lives[MEDIUM] && !has[MEDIUM] );
        // What came in with the part (the drums after a break) was not heard yet when the part began, and a part that
        // comes back may sound otherwise: once more with the same dice, so that whatever has not changed keeps its
        // place.
        const bool think = m_think && m_since > ThinkSecs;
        if ( think || ( ( dead || few ) && m_since > 8.f ) )
        {
            rewire( choose( voices, m_wirings > 1 ? 1.35f : 1.f ) );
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
                x += r.sign * depthNow( r.depth, voices ) * ease( r.weight ) * voices.value( r.voice );
        const float most = m_most[static_cast<size_t>( place )];
        return std::clamp( x, -most, most );
    }
    /**  How far the music may take a place at the most as things stand: at() stays within.
     *
     * @param place   The place (index into the places). (in)
     * @param voices  The voices. (in)
     *
     * @return
     *   The way to either side.
     **/
    float swing( int place, const Voices &voices ) const
    {
        if ( place < 0 || place >= static_cast<int>( m_places.size() ) )
            return 0.f;
        float x = 0.f;
        for ( const RouteS &r : m_routes )
            if ( r.place == place )
                x += depthNow( r.depth, voices ) * ease( r.weight );
        return std::min( x, m_most[static_cast<size_t>( place )] );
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
    /**  A route's depth in the music as it is now.
     *
     * @param d       RouteS::depth or RouteS::aim. (in)
     * @param voices  The voices. (in)
     *
     * @return
     *   Between the one with a beat and the one in calm music.
     **/
    static float depthNow( const float d[2], const Voices &voices ) { return d[0] + ( d[1] - d[0] ) * voices.calm(); }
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
        r.aim[0] = depthOf( s, p, carries( r.voice ) );
        r.aim[1] = s == FAST ? depthOf( MEDIUM, p, false ) : r.aim[0];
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
     * @param stay    A route that is on has to be beaten by this much, 1 or more: a wiring that is thought over
     *                changes only where something else has become clearly better. (in)
     *
     * @return
     *   The routes, none weighted yet.
     **/
    std::vector<RouteS> choose( const Voices &voices, float stay = 1.f ) const
    {
        std::vector<RouteS>          out;
        const size_t                 n = m_places.size();
        std::vector<char>            used( n, 0 ), on( n * VOICE_COUNT, 0 );
        std::array<int, VOICE_COUNT> played = {};
        int                          axes = 0; // of the harmony
        const size_t most = std::min( n, static_cast<size_t>( std::lround( 2.f + 4.f * std::min( m_amount, 1.5f ) ) ) );
        for ( const RouteS &o : m_routes )
            on[static_cast<size_t>( o.place * VOICE_COUNT + o.voice )] = o.on ? 1 : 0;
        // First one of each kind, so that a beat, a tune and something slow are seen side by side whatever the dice
        // say: a hit, a note or a chord, a slow voice.  Then whatever suits best.
        int turn = FAST;
        while ( out.size() < most )
        {
            const int kind = turn <= SLOW ? turn : -1;
            float     best = 0.f;
            RouteS    r;
            for ( size_t p = 0; p < n; ++p )
            {
                if ( used[p] )
                    continue;
                // Two voices on places that do the same could not be told apart.
                float own = 1.f;
                for ( const RouteS &o : out )
                    own = std::min(
                        own,
                        1.f - 0.8f * alike( m_places[p].effect, m_places[static_cast<size_t>( o.place )].effect ) );
                for ( int v = 0; v < VOICE_COUNT; ++v )
                {
                    const size_t i = static_cast<size_t>( v );
                    const float  a = voices.alive( v );
                    if ( a < Least || played[i] > 1 || ( kind >= 0 && voice( v ).speed != kind )
                         || ( voices.pauses( v ) && !on[p * VOICE_COUNT + i] ) )
                        continue;
                    const SpeedE s = voice( v ).speed == FAST && voices.calm() > 0.5f ? MEDIUM : voice( v ).speed;
                    const float  shows =
                        std::min( depthOf( s, m_places[p], carries( v ) ) * m_places[p].vis() / want( s ), 1.f );
                    if ( shows < 0.2f )
                        continue;
                    // A voice the scene shows itself already, or that has a place, comes after the others; so does the
                    // harmony's next axis: four of them must not leave the rest without a place.
                    const bool  chord = v >= FIFTHS_X && v <= THIRDS_Y;
                    const float fresh = ( ( m_own >> i ) & 1u ? 0.45f : 1.f ) * ( !played[i] ? 1.f : v == KICK ? 0.7f
                                                                                                               : 0.25f )
                                        * ( chord ? std::pow( 0.6f, static_cast<float>( axes ) ) : 1.f );
                    // In calm music the layers of the sound say what happens: they go before loudness and timbre.
                    const float says = v >= LAYER ? 0.8f + 0.9f * voices.calm() : 1.f;
                    // What moves and bends things tells more than what only lights them.
                    const float form = 1.f - 0.8f * m_places[p].effect.light;
                    // The beat is what everybody hears: of the hits the kick chooses first (26.12.2026; the dice
                    // gave the place to a hi-hat or a snare, and in a dance track no form answered the kick).
                    const float lead = kind == FAST && v == KICK ? 3.f : 1.f;
                    const float score = std::sqrt( a ) * shows * fresh * says * form * own * lead
                                        * std::fabs( m_luck[p * VOICE_COUNT + i] )
                                        * ( on[p * VOICE_COUNT + i] ? stay : 1.f );
                    if ( score > best )
                    {
                        best = score;
                        r.voice = v;
                        r.place = static_cast<int>( p );
                    }
                }
            }
            ++turn;
            if ( best <= 0.f )
            {
                if ( kind < 0 )
                    break;
                continue;
            }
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
            // (one that comes back begins with what the picture bears now, not with what it bore then)
            std::copy( std::begin( t.aim ), std::end( t.aim ), std::begin( m_routes.back().depth ) );
        }
    }

    /**  Keeps the wiring for the part that plays.
     *
     * @param part  Its place in the analyser's store. (in)
     **/
    void keep( size_t part )
    {
        m_keptLuck[part] = m_luck;
        m_kept[part].clear();
        for ( const RouteS &r : m_routes )
            if ( r.on )
                m_kept[part].push_back( r );
    }

    modulation::Rng                        m_rng;           ///< The activation's random stream.
    float                                  m_amount = 1.f;  ///< start()
    std::vector<PlaceS>                    m_places;        ///< places()
    std::vector<float>                     m_most;          ///< How far each may go just now: glides to PlaceS::most.
    std::vector<RouteS>                    m_routes;        ///< routes()
    std::array<std::vector<RouteS>, Parts> m_kept;          ///< The wiring of each part.
    std::array<std::vector<float>, Parts>  m_keptLuck;      ///< Its dice.
    std::vector<float>                     m_luck;          ///< roll(): per place and voice; the sign is the way.
    uint32_t                               m_own = 0u;      ///< The voices the scene shows itself.
    float                                  m_since = 0.f;   ///< Seconds since the last wiring.
    int                                    m_part = 0;      ///< AudioFeatures::sectionCount as last seen.
    int                                    m_wirings = 0;   ///< wirings()
    bool                                   m_ready = false; ///< ready()
    bool                                   m_wired = false; ///< A first wiring was made.
    bool                                   m_think = false; ///< The part's wiring is thought over once more.
};

} // namespace musicpatch
