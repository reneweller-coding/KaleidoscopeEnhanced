/*****************************************************************************\
 *                              SoundLayers
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Implementation of the sound's layers (SoundLayers.h).
 *
 *  @author René Weller
 */

#include "SoundLayers.h"

#include <algorithm>
#include <cmath>
#include <cstring>

/** Below this amplitude (-74 dB) of the loudest band there is silence: nothing is learnt and nothing forgotten. */
static constexpr float Silence = 2e-4f;
/** Seconds a layer takes to fade in. */
static constexpr float FadeIn = 3.f;
/** Seconds a layer takes to fade out. */
static constexpr float FadeOut = 1.5f;

/**  A quantile.
 *
 * @param v  The values; their order is lost. (in/out)
 * @param n  Their number. (in)
 * @param q  Which one, 0..1. (in)
 *
 * @return
 *   The value nearest to the one that the share @p q lies below.
 **/
static float quantile( float *v, int n, float q )
{
    const int i = std::clamp( static_cast<int>( q * static_cast<float>( n - 1 ) + 0.5f ), 0, n - 1 );
    std::nth_element( v, v + i, v + n );
    return v[i];
}

void SoundLayers::reset()
{
    std::memset( m_sum, 0, sizeof( m_sum ) );
    std::memset( m_fast, 0, sizeof( m_fast ) );
    std::memset( m_long, 0, sizeof( m_long ) );
    std::memset( m_rows, 0, sizeof( m_rows ) );
    std::memset( m_over, 0, sizeof( m_over ) );
    std::memset( m_levels, 0, sizeof( m_levels ) );
    std::memset( m_floor, 0, sizeof( m_floor ) );
    std::fill( m_tones, m_tones + Bands, 0.5f );
    m_parts = m_row = m_count = 0;
    m_secs = m_top = 0.f;
    for ( int k = 0; k < Layers; ++k )
    {
        const float centre = ( static_cast<float>( k ) + 0.5f ) * Bands / Layers;
        float       square = 0.f;
        for ( int b = 0; b < Bands; ++b )
        {
            const float d = ( static_cast<float>( b ) - centre ) / ( 0.14f * Bands );
            m_spectrum[k][b] = std::exp( -0.5f * d * d ) + 0.02f;
            square += m_spectrum[k][b] * m_spectrum[k][b];
        }
        for ( float &v : m_spectrum[k] )
            v /= std::sqrt( square );
        m_now[k] = m_low[k] = m_high[k] = m_alive[k] = m_weak[k] = 0.f;
        m_shown[k] = m_tonal[k] = 0.5f;
        m_bright[k] = ( static_cast<float>( k ) + 0.5f ) / Layers;
        m_leaving[k] = false;
        m_born[k] = true;
    }
    m_patience = 1.f;
    m_sinceBirth = 1e3f;
    m_restart = false;
}

float SoundLayers::edge( int band )
{
    return LowHz * std::pow( HighHz / LowHz, static_cast<float>( band ) / Bands );
}

float SoundLayers::dB( float amplitude ) const
{
    return 20.f * std::log10( amplitude + 1e-3f * m_top + 1e-9f );
}

float SoundLayers::dot( const float *u, const float *v )
{
    float sum = 0.f;
    for ( int b = 0; b < Bands; ++b )
        sum += u[b] * v[b];
    return sum;
}

void SoundLayers::grams( float ( &gram )[Layers][Layers] ) const
{
    for ( int k = 0; k < Layers; ++k )
        for ( int j = 0; j <= k; ++j )
            gram[k][j] = gram[j][k] = dot( m_spectrum[k], m_spectrum[j] );
}

void SoundLayers::solve( const float ( &gram )[Layers][Layers], const float *right, float *levels, int sweeps )
{
    for ( int i = 0; i < sweeps; ++i )
        for ( int k = 0; k < Layers; ++k )
        {
            float left = right[k];
            for ( int j = 0; j < Layers; ++j )
                left -= gram[k][j] * levels[j];
            levels[k] = std::max( 0.f, levels[k] + left / ( gram[k][k] + 1e-9f ) );
        }
}

void SoundLayers::process( AudioFrame &frame )
{
    if ( frame.longNew )
    {
        const float hz = static_cast<float>( frame.sampleRate ) / ( 2.f * LongBins );
        const float secs = 4.f * static_cast<float>( frame.frames ) / static_cast<float>( frame.sampleRate );
        // ---- the bands: a sine of amplitude A has the power A * A ----
        static constexpr float Unit = 1.f / ( static_cast<float>( LongBins ) * LongBins / 4.f );
        const int              keep = std::min( LongBins, static_cast<int>( 1.2f * HighHz / hz ) );
        float                  power[LongBins];
        for ( int i = 0; i < keep; ++i )
            power[i] = ( frame.longRe[i] * frame.longRe[i] + frame.longIm[i] * frame.longIm[i] ) * Unit;
        float now[Bands], most = 0.f;
        for ( int b = 0; b < Bands; ++b )
        {
            const int from = std::clamp( static_cast<int>( std::ceil( edge( b ) / hz ) ), 1, keep - 1 );
            const int to = std::clamp( static_cast<int>( std::ceil( edge( b + 1 ) / hz ) ), from + 1, keep );
            float     sum = 0.f;
            for ( int i = from; i < to; ++i )
                sum += power[i];
            now[b] = std::sqrt( sum );
            most = std::max( most, now[b] );
        }
        const bool sound = most > Silence;
        if ( sound && !m_restart )
        {
            m_top = std::max( m_top * std::exp( -secs / 60.f ), most );
            const float ease = 1.f - std::exp( -secs / 0.1f );
            for ( int b = 0; b < Bands; ++b )
            {
                m_sum[b] += now[b];
                m_fast[b] += ease * ( now[b] - m_fast[b] );
            }
            for ( int i = 0; i < keep; ++i )
                m_long[i] += power[i];
            ++m_parts;
            m_secs += secs;
            if ( m_secs >= RowSecs )
            {
                learn( hz );
                m_secs = std::fmod( m_secs, RowSecs );
            }
        }
        // ---- how much of each layer there is now ----
        if ( m_count >= 8 && sound )
        {
            float over[Bands], gram[Layers][Layers], right[Layers];
            for ( int b = 0; b < Bands; ++b )
                over[b] = std::max( dB( m_fast[b] ) - m_floor[b], 0.f );
            for ( int k = 0; k < Layers; ++k )
                right[k] = dot( m_spectrum[k], over );
            grams( gram );
            solve( gram, right, m_now, 4 );
        }
        for ( int k = 0; k < Layers; ++k )
        {
            // In its own range, which is five dB in its strongest band at least.
            const float least = 5.f / *std::max_element( m_spectrum[k], m_spectrum[k] + Bands );
            const float range = std::max( m_high[k] - m_low[k], least );
            const float to = std::clamp( 0.5f + ( m_now[k] - 0.5f * ( m_low[k] + m_high[k] ) ) / range, 0.f, 1.f );
            m_shown[k] += ( to - m_shown[k] ) * ( 1.f - std::exp( -secs / 0.1f ) );
            const bool in = sound && !m_restart && !m_leaving[k] && m_count >= 8;
            m_alive[k] = std::clamp( m_alive[k] + ( in ? secs / FadeIn : -secs / FadeOut ), 0.f, 1.f );
        }
        if ( m_restart && *std::max_element( m_alive, m_alive + Layers ) <= 0.f )
            reset();
    }
    for ( int k = 0; k < Layers; ++k )
    {
        frame.out.soundLayerLevel[k] = m_shown[k] * m_alive[k];
        frame.out.soundLayerBright[k] = m_bright[k];
        frame.out.soundLayerTonal[k] = m_tonal[k];
    }
}

// ------------------------------------------------------------------------------------------------- the learning

void SoundLayers::learn( float hz )
{
    const int row = m_row;
    for ( int b = 0; b < Bands; ++b )
    {
        m_rows[row][b] = dB( m_sum[b] / static_cast<float>( m_parts ) );
        m_sum[b] = 0.f;
    }
    for ( int k = 0; k < Layers; ++k )
        m_levels[k][row] = m_now[k];
    m_parts = 0;
    m_row = ( m_row + 1 ) % Rows;
    m_count = std::min( m_count + 1, Rows );

    // Each band over its own floor.
    for ( int b = 0; b < Bands; ++b )
    {
        float column[Rows];
        for ( int t = 0; t < m_count; ++t )
            column[t] = m_rows[t][b];
        m_floor[b] = m_count > 8 ? quantile( column, m_count, 0.05f )
                                 : *std::min_element( column, column + m_count ) - 1.f;
        for ( int t = 0; t < m_count; ++t )
            m_over[t][b] = std::max( m_rows[t][b] - m_floor[b], 0.f );
    }
    // The levels: the new row by itself, then all rows once; then the spectra.
    float gram[Layers][Layers];
    grams( gram );
    for ( int t = -1; t < m_count; ++t )
    {
        const int at = t < 0 ? row : t;
        float     right[Layers], levels[Layers];
        for ( int k = 0; k < Layers; ++k )
        {
            right[k] = dot( m_spectrum[k], m_over[at] );
            levels[k] = m_levels[k][at];
        }
        solve( gram, right, levels, t < 0 ? 10 : 1 );
        for ( int k = 0; k < Layers; ++k )
            m_levels[k][at] = levels[k];
    }
    improveSpectra();
    m_sinceBirth += RowSecs;
    if ( m_count > Rows / 2 )
        renew();
    measureTones( hz );
    describe( row );
}

void SoundLayers::improveSpectra()
{
    float right[Layers][Bands] = {}, gram[Layers][Layers];
    for ( int k = 0; k < Layers; ++k )
    {
        for ( int t = 0; t < m_count; ++t )
            for ( int b = 0; b < Bands; ++b )
                right[k][b] += m_levels[k][t] * m_over[t][b];
        for ( int j = 0; j <= k; ++j )
        {
            float sum = 0.f;
            for ( int t = 0; t < m_count; ++t )
                sum += m_levels[k][t] * m_levels[j][t];
            gram[k][j] = gram[j][k] = sum;
        }
    }
    for ( int k = 0; k < Layers; ++k )
    {
        float better[Bands], square = 0.f;
        for ( int b = 0; b < Bands; ++b )
        {
            float left = right[k][b];
            for ( int j = 0; j < Layers; ++j )
                left -= gram[k][j] * m_spectrum[j][b];
            better[b] = std::max( 0.f, m_spectrum[k][b] + left / ( gram[k][k] + 1e-6f ) );
            square += better[b] * better[b];
        }
        const float length = std::sqrt( square );
        if ( length <= 1e-6f )
            continue;
        // Unit length; what it loses goes into the levels.
        for ( int b = 0; b < Bands; ++b )
        {
            m_spectrum[k][b] = better[b] / length;
            right[k][b] *= length;
        }
        for ( int t = 0; t < m_count; ++t )
            m_levels[k][t] *= length;
        m_now[k] *= length;
        m_low[k] *= length;
        m_high[k] *= length;
        for ( int j = 0; j < Layers; ++j )
        {
            gram[k][j] *= length;
            gram[j][k] *= length;
        }
    }
}

void SoundLayers::renew()
{
    float gram[Layers][Layers], energy[Layers], all = 1e-9f;
    grams( gram );
    bool leaving = false;
    for ( int k = 0; k < Layers; ++k )
    {
        energy[k] = 0.f;
        for ( int t = 0; t < m_count; ++t )
            energy[k] += m_levels[k][t] * m_levels[k][t];
        all += energy[k];
        leaving = leaving || m_leaving[k];
    }
    for ( int k = 0; k < Layers; ++k )
    {
        int twin = k == 0 ? 1 : 0;
        for ( int j = 0; j < Layers; ++j )
            if ( j != k && gram[k][j] > gram[k][twin] )
                twin = j;
        const bool weak = energy[k] < 0.03f * all || ( gram[k][twin] > 0.9f && energy[k] < energy[twin] );
        m_weak[k] = weak ? m_weak[k] + RowSecs : std::max( 0.f, m_weak[k] - 2.f * RowSecs );
        // One at a time, and every birth makes the next one wait longer: the layers are to stay.
        if ( !leaving && m_weak[k] > 6.f * m_patience && m_sinceBirth > 5.f * m_patience )
            leaving = m_leaving[k] = true;
        if ( m_leaving[k] && m_alive[k] <= 0.f )
            bear( k );
    }
    m_patience = std::max( 1.f, m_patience - RowSecs / 60.f );
}

void SoundLayers::bear( int layer )
{
    // What the others leave over in the last ten seconds ...
    const auto left = [this, layer]( int t, int b )
    {
        float v = m_over[t][b];
        for ( int j = 0; j < Layers; ++j )
            v -= j == layer ? 0.f : m_levels[j][t] * m_spectrum[j][b];
        return v;
    };
    float over[Bands] = {}, mean = 0.f;
    for ( int i = 1; i <= std::min( m_count, 40 ); ++i )
        for ( int b = 0; b < Bands; ++b )
            over[b] += std::max( left( ( m_row - i + Rows ) % Rows, b ), 0.f );
    // ... about its strongest place.
    int   best = 0;
    float most = -1.f;
    for ( int b = 0; b < Bands; ++b )
    {
        float sum = 0.f;
        for ( int i = -4; i <= 4; ++i )
            sum += ( 0.5f + 0.5f * std::cos( 3.14159265f * static_cast<float>( i ) / 5.f ) )
                   * over[std::clamp( b + i, 0, Bands - 1 )];
        if ( sum > most )
        {
            most = sum;
            best = b;
        }
        mean += over[b] / Bands;
    }
    float square = 0.f;
    for ( int b = 0; b < Bands; ++b )
    {
        const float d = static_cast<float>( b - best ) / ( 0.12f * Bands );
        m_spectrum[layer][b] = over[b] * std::exp( -0.5f * d * d ) + 1e-3f * mean + 1e-6f;
        square += m_spectrum[layer][b] * m_spectrum[layer][b];
    }
    for ( float &v : m_spectrum[layer] )
        v /= std::sqrt( square );
    for ( int t = 0; t < m_count; ++t )
    {
        float sum = 0.f;
        for ( int b = 0; b < Bands; ++b )
            sum += left( t, b ) * m_spectrum[layer][b];
        m_levels[layer][t] = std::max( 0.f, sum );
    }
    m_now[layer] = m_levels[layer][( m_row - 1 + Rows ) % Rows];
    m_weak[layer] = 0.f;
    m_leaving[layer] = false;
    m_born[layer] = true;
    m_patience = std::min( 1.6f * m_patience, 10.f );
    m_sinceBirth = 0.f;
}

void SoundLayers::measureTones( float hz )
{
    const int keep = std::min( LongBins, static_cast<int>( 1.2f * HighHz / hz ) );
    for ( int b = 0; b < Bands; ++b )
    {
        const float centre = std::sqrt( edge( b ) * edge( b + 1 ) ) / hz, half = std::max( 0.12f * centre, 7.f );
        const int   from = std::max( 1, static_cast<int>( centre - half ) );
        const int   to = std::min( keep, static_cast<int>( centre + half ) + 1 );
        float       top = 0.f, sum = 1e-20f;
        for ( int i = from; i < to; ++i )
        {
            top = std::max( top, m_long[i] );
            sum += m_long[i];
        }
        if ( to - from < 4 )
            continue;
        // How far the highest bin stands above the mean: 2.6 times for noise that has been averaged a second long.
        const float crest = top / sum * static_cast<float>( to - from );
        const float tones = std::clamp( std::log( crest / 2.6f ) / std::log( 6.f / 2.6f ), 0.f, 1.f );
        m_tones[b] += 0.3f * ( tones - m_tones[b] );
    }
    for ( int i = 0; i < keep; ++i )
        m_long[i] *= 0.7f;
}

void SoundLayers::describe( int row )
{
    for ( int k = 0; k < Layers; ++k )
    {
        float weights = 1e-9f, place = 0.f, tones = 0.f, sound = 1e-6f;
        for ( int b = 0; b < Bands; ++b )
        {
            const float w = m_spectrum[k][b] * m_spectrum[k][b], now = w * m_over[row][b];
            weights += w;
            place += w * std::log2( std::sqrt( edge( b ) * edge( b + 1 ) ) / 55.f ) / 7.f;
            tones += now * m_tones[b];
            sound += now;
        }
        const float bright = std::clamp( place / weights, 0.f, 1.f );
        m_bright[k] += ( m_born[k] ? 1.f : 0.2f ) * ( bright - m_bright[k] );
        if ( sound > 0.05f )
            m_tonal[k] += ( m_born[k] ? 1.f : 0.12f ) * ( tones / sound - m_tonal[k] );
        float column[Rows];
        std::copy( m_levels[k], m_levels[k] + m_count, column );
        const float low = quantile( column, m_count, 0.10f ), high = quantile( column, m_count, 0.92f );
        const float glide = m_born[k] || m_count < 40 ? 1.f : 0.25f;
        m_low[k] += glide * ( low - m_low[k] );
        m_high[k] += glide * ( high - m_high[k] );
        m_born[k] = false;
    }
}
