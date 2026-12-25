/*****************************************************************************\
 *                              PhraseFinder
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Implementation of the phrase finder (PhraseFinder.h).
 *
 *  @author René Weller
 */

#include "PhraseFinder.h"

#include <algorithm>
#include <cmath>

void PhraseFinder::newSong()
{
    m_now = BeatS();
    m_blocks = 0;
    std::fill( std::begin( m_top ), std::end( m_top ), -200.f );
    m_beats = m_lines = 0;
    std::fill( std::begin( m_odds ), std::end( m_odds ), 1.f / Count );
    m_count = 0;
    m_conf = m_bar = 0.f;
}

void PhraseFinder::process( AudioFrame &frame, GrooveTracker &groove )
{
    for ( int b = 0; b < AudioFeatures::SpectrumBands; ++b )
    {
        const float dB = 20.f * std::log10( frame.bands[b] + 1e-9f );
        m_top[b] = std::max( m_top[b] - 0.0004f, dB );
        m_now.bands[b] += std::max( dB, m_top[b] - 50.f );
    }
    for ( int k = 0; k < 12; ++k )
        m_now.chroma[k] += frame.chroma[k];
    ++m_blocks;

    if ( frame.out.dropCount != m_drops )
    {
        // Drops land on phrases, and the detector fires up to two beats ahead of them.
        m_drops = frame.out.dropCount;
        for ( const int count : { 30, 31, 0, 1 } ) // of the beat that is running or begins now
            m_odds[( count + Count - Ahead ) % Count] *= 4.f;
    }

    const GrooveTracker::ClosedS &closed = groove.closed();
    if ( closed.now )
    {
        if ( closed.grid != m_grid )
        {
            // The beats lie elsewhere now: what was known of the count is a little less sure.
            m_grid = closed.grid;
            float wide[Count];
            for ( int i = 0; i < Count; ++i )
                wide[i] = 0.6f * m_odds[i] + 0.2f * ( m_odds[( i + 1 ) % Count] + m_odds[( i + Count - 1 ) % Count] );
            std::copy( wide, wide + Count, m_odds );
        }
        const int in_beat = closed.place % 4;
        for ( int d = 0; d < GrooveTracker::Registers; ++d )
            m_now.hits[in_beat][d] = std::min( closed.level[d], 1.5f );
        if ( in_beat == 3 )
        {
            endBeat();
            m_line = ( closed.place / 4 + 1 ) % 4;
            // The bar: what the phrase says about it is surer than its count.
            float bar[4] = {};
            for ( int i = 0; i < Count; ++i )
                bar[( i + Ahead ) % 4] += m_odds[i];
            const int one = static_cast<int>( std::max_element( bar, bar + 4 ) - bar );
            if ( bar[one] > 0.65f && one != m_line )
            {
                groove.turn( frame, ( m_line - one + 4 ) % 4 );
                m_line = one;
            }
            m_bar = bar[m_line];
        }
    }

    // The groove's bar says how far the beat has come.
    AudioFeatures &out = frame.out;
    if ( out.grooveBpm > 0.f && m_beats > 0 )
    {
        float in_beat = 4.f * out.grooveBar - static_cast<float>( m_line );
        in_beat -= 4.f * std::round( 0.25f * in_beat - 0.1f ); // -0.4 beats and more of the bar's four
        const float at = ( static_cast<float>( m_count ) + in_beat ) / Count;
        out.phraseBeat = Count * ( at - std::floor( at ) );
        out.phraseConf = m_conf;
        out.barConf = m_bar;
    }
    else
        out.phraseConf = out.barConf = 0.f;
}

// ---------------------------------------------------------------------------------------------------- the count

float PhraseFinder::bandsApart( int line, int width, int bands ) const
{
    float sum = 0.f;
    for ( int b = 0; b < bands; ++b )
    {
        float apart = 0.f;
        for ( int i = 0; i < width; ++i )
            apart += beat( line + i ).bands[b] - beat( line - 1 - i ).bands[b];
        sum += std::min( std::fabs( apart ) / static_cast<float>( width ), 15.f );
    }
    return sum / static_cast<float>( bands );
}

float PhraseFinder::chromaApart( int line, int width ) const
{
    float uu = 1e-9f, vv = 1e-9f, uv = 0.f;
    for ( int k = 0; k < 12; ++k )
    {
        float u = 0.f, v = 0.f;
        for ( int i = 0; i < width; ++i )
        {
            u += beat( line + i ).chroma[k];
            v += beat( line - 1 - i ).chroma[k];
        }
        uu += u * u;
        vv += v * v;
        uv += u * v;
    }
    return 1.f - uv / std::sqrt( uu * vv );
}

void PhraseFinder::measure( int line, float out[Kinds] ) const
{
    out[0] = bandsApart( line, 8, AudioFeatures::SpectrumBands );
    out[1] = bandsApart( line, 4, AudioFeatures::SpectrumBands );
    out[2] = bandsApart( line, 2, 12 ); // up to 380 Hz
    out[3] = chromaApart( line, 4 );
    out[4] = chromaApart( line, 8 );
    // the drums' figure, this bar against the last
    float apart = 0.f, all = 2.f;
    for ( int i = 0; i < 4; ++i )
        for ( int j = 0; j < 4; ++j )
            for ( int d = 0; d < GrooveTracker::Registers; ++d )
            {
                const float now = beat( line + i ).hits[j][d], before = beat( line - 4 + i ).hits[j][d];
                apart += std::fabs( now - before );
                all += now + before;
            }
    out[5] = apart / all;
    // the kick and the snare on the line
    out[6] = beat( line ).hits[0][0];
    out[7] = beat( line ).hits[0][1];
}

void PhraseFinder::weigh( const float change[Kinds], float out[Classes] )
{
    // Learnt from 33 pieces (fifteen demos of the own generators with their scores, eighteen songs whose beats and
    // sections people have marked): for each kind of change, how much a high rank speaks for each class of beats, as a
    // multiple of one curve (below).  Each piece judged with what the others had taught gave the same as all together.
    static constexpr float Weight[Kinds][Classes] = {
        { 0.96f, 0.f, 0.f, -0.13f, 0.f, 0.f },         // the bands, two bars against two
        { 1.16f, 0.25f, 0.f, -0.20f, 0.f, 0.f },       // the bands, a bar against a bar
        { 0.68f, 0.33f, 0.f, 0.f, 0.f, 0.f },          // the low bands, two beats against two
        { 0.88f, 0.46f, 0.44f, -0.14f, -0.23f, 0.f },  // the harmony, a bar against a bar
        { 0.93f, 0.18f, 0.15f, -0.19f, 0.f, 0.f },     // the harmony, two bars against two
        { 0.83f, 0.f, -0.36f, -0.17f, 0.f, 0.f },      // the drums' figure
        { 0.37f, 0.45f, 0.31f, 0.49f, 0.f, -0.25f },   // the kick
        { 0.f, 0.f, -0.17f, -0.19f, -0.34f, 0.23f } }; // the snare
    // The kinds say much the same at once, so together they count a third.
    static constexpr float Share = 0.3f;

    std::fill( out, out + Classes, 0.f );
    const int have = std::min( m_lines, Lines );
    for ( int k = 0; k < Kinds && have >= 16; ++k )
    {
        float below = 0.5f;
        for ( int i = 0; i < have; ++i )
            below += m_change[i][k] < change[k] ? 1.f : m_change[i][k] == change[k] ? 0.5f
                                                                                    : 0.f;
        const float rank = std::min( below / static_cast<float>( have + 1 ), 0.995f );
        const float says = 1.2f * std::sqrt( -std::log( 1.f - rank ) ) - 1.18f; // the curve: -1.1 .. 1.6
        for ( int c = 0; c < Classes; ++c )
            out[c] += Share * says * Weight[k][c];
    }
    std::copy( change, change + Kinds, m_change[m_lines % Lines] );
    ++m_lines;
}

void PhraseFinder::endBeat()
{
    BeatS &over = m_beat[m_beats % Keep];
    over = m_now;
    for ( float &dB : over.bands )
        dB /= static_cast<float>( std::max( m_blocks, 1 ) );
    m_now = BeatS();
    m_blocks = 0;
    ++m_beats;

    const int line = m_beats - Ahead;
    float     evidence[Classes] = {}, slip = 0.f;
    if ( line >= Ahead )
    {
        float change[Kinds];
        measure( line, change );
        weigh( change, evidence );
        slip = Slip;
    }
    float next[Count], sum = 0.f;
    for ( int i = 0; i < Count; ++i )
        next[( i + 1 ) % Count] = ( 1.f - slip ) * m_odds[i];
    next[0] += slip;
    for ( int i = 0; i < Count; ++i )
    {
        const int beats = i == 0 ? 0 : i == 16  ? 1
                                   : i % 8 == 0 ? 2
                                   : i % 4 == 0 ? 3
                                   : i % 2 == 0 ? 4
                                                : 5; // its class
        m_odds[i] = next[i] * std::exp( std::clamp( evidence[beats], -4.f, 4.f ) );
        sum += m_odds[i];
    }
    for ( float &odds : m_odds )
        odds /= sum;

    // The count goes on; another one is taken when it is clearly more likely.
    const auto odds_of = [this]( int count )
    { return m_odds[( count - Ahead + Count ) % Count]; };
    m_count = ( m_count + 1 ) % Count;
    const int best = ( static_cast<int>( std::max_element( m_odds, m_odds + Count ) - m_odds ) + Ahead ) % Count;
    if ( odds_of( best ) > 1.5f * odds_of( m_count ) )
        m_count = best;
    m_conf = odds_of( m_count );
}
