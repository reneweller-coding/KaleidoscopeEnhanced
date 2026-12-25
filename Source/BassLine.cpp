/*****************************************************************************\
 *                              BassLine
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Implementation of the bass's note (BassLine.h).
 *
 *  @author René Weller
 */

#include "BassLine.h"

#include <algorithm>
#include <cmath>

void BassLine::prepare( int rate )
{
    m_rate = rate;
    m_thin = std::max( 1, static_cast<int>( std::lround( rate / 2400.0 ) ) );
    static constexpr double Pi = 3.14159265358979;
    // Butterworth sections by the bilinear transform: the low-pass's two at 330 Hz, the high-pass at 27 Hz.
    const double corner[3] = { 330.0, 330.0, 27.0 }, q[3] = { 0.54119610, 1.30656296, 0.70710678 };
    for ( int i = 0; i < 3; ++i )
    {
        const double w = 2.0 * Pi * corner[i] / rate, c = std::cos( w ), alpha = std::sin( w ) / ( 2.0 * q[i] );
        const double a0 = 1.0 + alpha, b1 = i < 2 ? 1.0 - c : -( 1.0 + c );
        SectionS    &f = m_filter[i];
        f = SectionS();
        f.b[0] = f.b[2] = static_cast<float>( 0.5 * std::fabs( b1 ) / a0 );
        f.b[1] = static_cast<float>( b1 / a0 );
        f.a[0] = static_cast<float>( -2.0 * c / a0 );
        f.a[1] = static_cast<float>( ( 1.0 - alpha ) / a0 );
    }
}

float BassLine::pitch( float &periodic ) const
{
    const float rate = static_cast<float>( m_rate ) / static_cast<float>( m_thin );
    const int   window = static_cast<int>( 0.06f * rate );
    const int   shortest = std::max( 2, static_cast<int>( rate / HighHz ) );
    const int   longest = std::min( static_cast<int>( rate / LowHz ) + 2, Keep - window - 1 );
    float       x[Keep];
    for ( int i = 0; i < window + longest; ++i ) // the newest last
        x[i] = m_past[( m_head - window - longest + i + 2 * Keep ) % Keep];
    // How different the window is from itself some samples ago, against the mean over all shorter times.
    float differs[Keep] = { 1.f }, sum = 0.f;
    for ( int lag = 1; lag <= longest; ++lag )
    {
        float d = 0.f;
        for ( int i = longest; i < longest + window; ++i )
            d += ( x[i] - x[i - lag] ) * ( x[i] - x[i - lag] );
        sum += d;
        differs[lag] = d * static_cast<float>( lag ) / ( sum + 1e-12f );
    }
    // The first dip under the threshold, or the deepest.
    static constexpr float Enough = 0.18f;
    int                    best = -1;
    for ( int lag = shortest; lag < longest; ++lag )
    {
        if ( differs[lag] > differs[lag - 1] || differs[lag] >= differs[lag + 1] )
            continue;
        if ( best < 0 || differs[lag] < differs[best] )
            best = lag;
        if ( differs[lag] < Enough )
        {
            best = lag;
            break;
        }
    }
    periodic = 0.f;
    if ( best < 0 )
        return 0.f;
    periodic = 1.f - std::min( differs[best], 1.f );
    const float before = differs[best - 1], after = differs[best + 1];
    const float bend = before - 2.f * differs[best] + after;
    const float off = bend > 1e-9f ? std::clamp( 0.5f * ( before - after ) / bend, -0.5f, 0.5f ) : 0.f;
    return std::log2( rate / ( static_cast<float>( best ) + off ) / LowHz );
}

void BassLine::process( AudioFrame &frame )
{
    if ( frame.sampleRate != m_rate )
        prepare( frame.sampleRate );
    SectionS f[3] = { m_filter[0], m_filter[1], m_filter[2] }; // (in locals: the loop runs over every sample)
    int      skip = m_skip, head = m_head;
    for ( const float mono : frame.mono )
    {
        float v = mono;
        for ( SectionS &s : f )
        {
            const float y = s.b[0] * v + s.z[0];
            s.z[0] = s.b[1] * v - s.a[0] * y + s.z[1];
            s.z[1] = s.b[2] * v - s.a[1] * y;
            v = y;
        }
        if ( --skip < 0 )
        {
            skip = m_thin - 1;
            m_past[head] = v;
            head = ( head + 1 ) & ( Keep - 1 );
        }
    }
    for ( int i = 0; i < 3; ++i )
    {
        // (a filter that rings out in silence ends in denormals)
        m_filter[i] = f[i];
        m_filter[i].z[0] += 1e-20f;
        m_filter[i].z[0] -= 1e-20f;
    }
    m_skip = skip;
    m_head = head;

    const float secs = static_cast<float>( frame.frames ) / static_cast<float>( frame.sampleRate );
    // The lows' level over 30 ms.
    const int recent = std::min( Keep, static_cast<int>( 0.03f * static_cast<float>( m_rate / m_thin ) ) );
    float     square = 0.f;
    for ( int i = 1; i <= recent; ++i )
    {
        const float v = m_past[( m_head - i + Keep ) & ( Keep - 1 )];
        square += v * v;
    }
    const float level = std::sqrt( square / static_cast<float>( recent ) );
    m_top = std::max( { m_top * std::pow( 10.f, -0.025f * secs ), level, 1e-3f } );

    // A note: periodic, not too quiet, and the same for some blocks.
    static constexpr float Same = 0.45f / 12.f, Other = 0.6f / 12.f, Quiet = 0.05f; // half a semitone; -26 dB
    float                  periodic = 0.f;
    const float            now = level > Quiet * m_top ? pitch( periodic ) : 0.f;
    m_last[m_at] = periodic > 0.68f ? now : -1.f;
    m_at = ( m_at + 1 ) % Holds;
    float held[Holds];
    std::copy( m_last, m_last + Holds, held );
    std::sort( held, held + Holds );
    const bool steady = held[0] >= 0.f && held[Holds - 1] - held[0] < Same;
    if ( steady )
    {
        const float note = 0.5f * ( held[1] + held[2] );
        if ( m_note < 0.f )
            m_glide = note;
        m_note = std::fabs( note - m_note ) > Other ? note : m_note + 0.2f * ( note - m_note );
        m_quiet = 0.f;
    }
    else
        m_quiet = std::min( m_quiet + secs, 1e3f );
    m_glide += ( std::max( m_note, 0.f ) - m_glide ) * ( 1.f - std::exp( -secs / 0.07f ) );
    // It rings on under a kick, and between two notes.
    m_conf += ( ( m_quiet < 0.35f ? 1.f : 0.f ) - m_conf ) * ( 1.f - std::exp( -secs / 1.5f ) );

    frame.out.bassPitch = std::clamp( m_glide / 3.f, 0.f, 1.f );
    frame.out.bassConf = m_conf;
}
