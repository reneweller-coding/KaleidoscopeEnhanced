//---------------------------------------------------------------------------
//                              ContinuityWatch
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  The review bench's measures, taken while the show runs: jumps, flat frames and flicker of the scene on screen.
 *
 *  The bench (Tools/jump_screen.py) shows every scene for some twenty seconds at one place of one piece of music.
 *  What a scene does at a drop, a stop, a change of photo or the end of a phrase it shows only if one of those
 *  happened to fall into its twenty seconds -- the two steps of light the host made at every stop and every drop
 *  had passed every bench for that reason (docs/engine-internals.md (89)).  The watch counts the same three things in
 *  the running show, with the user's own music, for days: per scene the seconds watched and what was found, one line
 *  when the scene leaves (RenderPipeline::updateWatch(), Tools/watch_report.py).
 *
 *  The rules are the bench's, on the picture the present pass hands over (the scene before exposure and grade, about
 *  30 x 17 texels), sampled at about thirty a second whatever the frame rate:
 *
 *    jump     the picture's change from one sample to the next, each normalised to zero mean and unit deviation, is
 *             more than Factor times the median of the second around it (and above Floor)
 *    flat     the spatial deviation falls below FlatShare of the median of the two seconds around it, abruptly (a
 *             neighbour within two samples has twice the deviation), while the picture keeps its light: the eye
 *             inside a wall
 *    flicker  a sample's mean colour is unlike both neighbours' while those two agree
 *
 *  A sample is judged one second after it was taken, when its neighbourhood is complete; nothing is judged across a
 *  gap (a fade, a held picture, a blackout).
 *
 *  Kept Qt- and GL-free so `Kaleidoscope.exe -q` checks it with made-up samples.
 *
 *  @author René Weller
 */

#pragma once

#include <algorithm>
#include <cmath>
#include <cstddef>
#include <vector>

/** @class ContinuityWatch
 *
 *  @brief
 *  Counts jumps, flat frames and flicker in a stream of small pictures (see the file description).
 *
 **/
class ContinuityWatch
{
public:
    /** The thresholds (Tools/jump_screen.py's). */
    struct Config
    {
        float sampleSecs = 1.f / 31.f; ///< no two samples closer than this
        float factor = 5.f;            ///< a jump: this many times the neighbourhood's median ...
        float floor = 0.12f;           ///< ... and above this (normalised units)
        float flick = 15.f;            ///< flicker: the mean colour this far from both neighbours (R + G + B, 8 bit)
        float flatShare = 0.35f;       ///< a flat frame: its deviation under this share of the neighbourhood's median
        float flatFloor = 4.f;         ///< ... where that median is above this (8-bit levels)
    };
    /** What was found in the stretch since the last take(). */
    struct Found
    {
        float secs = 0.f;  ///< seconds judged
        int   jumps = 0;   ///< samples that were a jump
        int   flat = 0;    ///< samples that were flat
        int   flicker = 0; ///< samples that flickered
        float worst = 0.f; ///< the largest jump, in medians of its neighbourhood
    };

    /**  Sets the thresholds.
     *
     * @param c  The thresholds. (in)
     *
     * @warning
     *   Changes m_cfg.
     **/
    void setConfig( const Config &c ) { m_cfg = c; }

    /**  A gap: the next sample starts a new stretch (a fade, a held or a dark picture); nothing is judged across it.
     *
     * @warning
     *   Changes m_ring, m_prev, m_since.
     **/
    void gap()
    {
        m_ring.clear();
        m_prev.clear();
        m_since = 0.f;
    }

    /**  One picture.
     *
     * @param rgb     The texels, rgb interleaved, 0..1. (in)
     * @param texels  Their number. (in)
     * @param dt      Seconds since the previous call. (in)
     *
     * @warning
     *   Changes m_ring, m_prev, m_since, m_found.
     **/
    void sample( const float *rgb, int texels, float dt )
    {
        if ( !rgb || texels < 16 )
            return;
        m_since += dt;
        if ( !m_prev.empty() && m_since < m_cfg.sampleSecs )
            return;
        const float step = m_prev.empty() ? 0.f : m_since;
        m_since = 0.f;

        // the grey picture, 8-bit levels: its mean, its deviation, and itself normalised
        std::vector<float> g( static_cast<size_t>( texels ) );
        Sample             s;
        double             sum = 0.0, rr = 0.0, gg = 0.0, bb = 0.0;
        for ( int i = 0; i < texels; ++i )
        {
            const float r = rgb[3 * i], gr = rgb[3 * i + 1], b = rgb[3 * i + 2];
            g[static_cast<size_t>( i )] = 255.f * ( 0.299f * r + 0.587f * gr + 0.114f * b );
            sum += g[static_cast<size_t>( i )];
            rr += r;
            gg += gr;
            bb += b;
        }
        const float mean = static_cast<float>( sum / texels );
        double      var = 0.0;
        for ( float v : g )
            var += ( v - mean ) * ( v - mean );
        s.sd = static_cast<float>( std::sqrt( var / texels ) );
        s.rgb[0] = static_cast<float>( 255.0 * rr / texels );
        s.rgb[1] = static_cast<float>( 255.0 * gg / texels );
        s.rgb[2] = static_cast<float>( 255.0 * bb / texels );
        const float inv = 1.f / std::max( s.sd, 2.f );
        for ( float &v : g )
            v = ( v - mean ) * inv;
        if ( m_prev.size() == g.size() )
        {
            double d = 0.0;
            for ( size_t i = 0; i < g.size(); ++i )
                d += std::fabs( g[i] - m_prev[i] );
            s.d = static_cast<float>( d / texels );
        }
        else
            m_ring.clear(); // the first of a stretch (or another size): no difference to a sample before
        s.dt = step;
        m_prev.swap( g );
        m_ring.push_back( s );
        if ( m_ring.size() > static_cast<size_t>( 2 * Half + 1 ) )
            m_ring.erase( m_ring.begin() );
        if ( m_ring.size() == static_cast<size_t>( 2 * Half + 1 ) )
            judge();
    }

    /**  What was found since the last call, and starts counting anew.
     *
     * @return
     *   The counts.
     *
     * @warning
     *   Changes m_found.
     **/
    Found take()
    {
        const Found f = m_found;
        m_found = Found();
        return f;
    }

    /**  What was found so far (not reset).
     *
     * @return
     *   The counts.
     **/
    const Found &found() const { return m_found; }

private:
    /** One sample's measures. */
    struct Sample
    {
        float d = 0.f;     ///< change from the sample before (normalised pictures, mean absolute difference)
        float sd = 0.f;    ///< spatial deviation of the grey picture, 8-bit levels
        float rgb[3] = {}; ///< mean colour, 8-bit levels
        float dt = 0.f;    ///< seconds since the sample before
    };
    static const int Half = 30; ///< samples each side of the one judged (a second at thirty a second)

    /**  The median of a few numbers.
     *
     * @param v  The numbers (reordered). (in/out)
     *
     * @return
     *   Their median, 0 for none.
     **/
    static float median( std::vector<float> &v )
    {
        if ( v.empty() )
            return 0.f;
        const size_t k = v.size() / 2;
        std::nth_element( v.begin(), v.begin() + static_cast<std::ptrdiff_t>( k ), v.end() );
        return v[k];
    }

    /**  Judges the sample in the ring's middle against its neighbourhood.
     *
     * @warning
     *   Changes m_found.
     **/
    void judge()
    {
        const int     c = Half;
        const Sample &s = m_ring[static_cast<size_t>( c )];
        m_found.secs += s.dt;

        // a jump: against the second around it (15 samples each side, as the bench has it)
        std::vector<float> nb;
        for ( int i = c - 15; i <= c + 15; ++i )
            if ( i != c )
                nb.push_back( m_ring[static_cast<size_t>( i )].d );
        const float ratio = s.d / std::max( median( nb ), 0.01f );
        if ( s.d > m_cfg.floor && ratio > m_cfg.factor )
        {
            ++m_found.jumps;
            m_found.worst = std::max( m_found.worst, ratio );
        }

        // flicker: unlike both neighbours, which agree
        const Sample &a = m_ring[static_cast<size_t>( c - 1 )], &b = m_ring[static_cast<size_t>( c + 1 )];
        float         da = 0.f, db = 0.f, ab = 0.f;
        for ( int k = 0; k < 3; ++k )
        {
            da += std::fabs( s.rgb[k] - a.rgb[k] );
            db += std::fabs( s.rgb[k] - b.rgb[k] );
            ab += std::fabs( a.rgb[k] - b.rgb[k] );
        }
        if ( 0.5f * ( da + db - ab ) > m_cfg.flick )
            ++m_found.flicker;

        // flat: the deviation collapses abruptly while the light stays
        std::vector<float> sds, lights;
        for ( const Sample &q : m_ring )
        {
            sds.push_back( q.sd );
            lights.push_back( q.rgb[0] + q.rgb[1] + q.rgb[2] );
        }
        const float med = median( sds ), light = s.rgb[0] + s.rgb[1] + s.rgb[2];
        float       beside = 0.f;
        for ( int i = c - 2; i <= c + 2; ++i )
            beside = std::max( beside, m_ring[static_cast<size_t>( i )].sd );
        if ( med > m_cfg.flatFloor && s.sd < m_cfg.flatShare * med && light > 0.4f * median( lights )
             && beside > 2.f * s.sd )
            ++m_found.flat;
    }

    Config              m_cfg;         ///< setConfig()
    std::vector<Sample> m_ring;        ///< The last 2 Half + 1 samples of the stretch.
    std::vector<float>  m_prev;        ///< The sample before, normalised.
    float               m_since = 0.f; ///< Seconds since the last sample taken.
    Found               m_found;       ///< found()
};
