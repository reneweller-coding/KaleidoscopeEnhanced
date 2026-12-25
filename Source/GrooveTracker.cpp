/*****************************************************************************\
 *                              GrooveTracker
\*****************************************************************************/
/*! @file
 *
 *
 *  @brief
 *  Implements GrooveTracker: the grid under the last bars, the pattern on it, and the time to its next hits.
 *
 *  @author René Weller
 */

#include "GrooveTracker.h"

#include <algorithm>
#include <cmath>
#include <cstring>

/** What the pattern learns from one bar: after four bars three quarters of what it knows is theirs. */
static constexpr float Learn = 0.28f;
/** An onset is a hit from this share of the register's loud ones on (the 92nd percentile of the last four bars). */
static constexpr float HitShare = 0.45f;
/** A share of loudness at which nothing has been heard, for each register: far below the quietest playback (music
 * turned down by 34 dB has onsets ten times as strong). */
static constexpr float Silence[GrooveTracker::Registers] = { 0.001f, 0.0005f, 0.0002f };
/** The onset functions peak this long after the attack that a listener hears (seconds): the newest samples weigh next
 * to nothing in the FFT's window. */
static constexpr float PeakDelay = 0.022f;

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

/**  A quantile, interpolated.
 *
 * @param v  The values; their order is lost. (in/out)
 * @param n  Their number, at least 1. (in)
 * @param q  Which one, 0..1. (in)
 *
 * @return
 *   The value that the share @p q of them lies below.
 **/
static float quantile( float *v, int n, float q )
{
    const float x = q * static_cast<float>( n - 1 );
    const int   k = static_cast<int>( x );
    std::nth_element( v, v + k, v + n );
    const float a = v[k];
    if ( k + 1 >= n )
        return a;
    const float b = *std::min_element( v + k + 1, v + n );
    return a + ( x - static_cast<float>( k ) ) * ( b - a );
}

void GrooveTracker::newSong()
{
    // The bars that are kept are another song's.  What is published falls as it does when a rhythm ends.
    m_head = m_count = 0;
    m_loudHead = m_loudCount = 0;
    m_beat = 0.f;
    std::fill( m_next, m_next + Registers, Never );
    judge();
}

void GrooveTracker::process( AudioFrame &frame )
{
    m_closed.now = false;
    // A hundred samples a second, whatever the block's length: a sample is the strongest onset since the last one, and
    // where a block is longer than that the next one repeats it.
    for ( int d = 0; d < Registers; ++d )
        m_rise[d] = std::max( m_rise[d], frame.rise[d] );
    m_due += frame.frames * Rate;
    bool taken = false;
    while ( m_due >= frame.sampleRate )
    {
        sample( m_rise );
        m_due -= frame.sampleRate;
        taken = true;
    }
    if ( taken )
        std::fill( m_rise, m_rise + Registers, 0.f );

    publish( frame );
}

void GrooveTracker::publish( AudioFrame &frame ) const
{
    // Seconds, as heard: the onset function peaks PeakDelay after the attack, and the last sample is a little old.
    AudioFeatures &out = frame.out;
    const float    old = static_cast<float>( m_due ) / static_cast<float>( frame.sampleRate ) + PeakDelay * Rate;
    for ( int d = 0; d < Registers; ++d )
    {
        out.grooveNext[d] = std::clamp( ( m_next[d] - old ) / Rate, 0.f, AudioFeatures::GrooveNever );
        out.grooveSince[d] = std::clamp( ( m_last[d] + old ) / Rate, 0.f, AudioFeatures::GrooveNever );
        out.grooveSure[d] = m_sure[d];
        for ( int j = 0; j < Places; ++j )
            out.groove[j][d] = m_beat > 0.f ? std::min( m_strength[j][d] * HitShare / m_least[d], 1.f ) : 0.f;
    }
    const float bar = m_beat > 0.f ? ( m_since + old ) / ( 4.f * m_beat ) : 0.f;
    out.grooveBar = bar - std::floor( bar );
    out.grooveBpm = m_beat > 0.f ? 60.f * Rate / m_beat : 0.f;
    out.grooveConf = m_conf;
    out.grooveDepart = m_beat > 0.f ? smooth( ( m_apart - m_usual - 0.1f ) / 0.4f ) : 0.f;
    out.grooveDensity = m_density;
    out.grooveSyncopation = m_sync;
    out.grooveSwing = m_swing;
}

void GrooveTracker::sample( const float *rise )
{
    for ( int d = 0; d < Registers; ++d )
    {
        m_past[m_head][d] = rise[d];
        m_last[d] = std::min( m_last[d] + 1.f, Never );
        if ( m_next[d] < Never )
            m_next[d] -= 1.f;
    }
    m_head = ( m_head + 1 ) % Past;
    m_count = std::min( m_count + 1, Past );
    if ( m_beat <= 0.f )
    {
        // Nothing to go by yet: look twice a second.
        const float k = 1.f - std::exp( -0.5f / Rate );
        m_conf -= m_conf * k;
        if ( ++m_idle >= Rate / 2 )
        {
            m_idle = 0;
            look();
        }
    }
    else
    {
        m_since += 1.f;
        // A place is over half a sixteenth after it.
        if ( m_since >= static_cast<float>( m_place ) * m_beat / 4.f + m_beat / 8.f + 1.f )
            close();
    }
    aim();
}

// ---------------------------------------------------------------------------------------------------- the grid

float GrooveTracker::alike( const float *u, const float *v, float least )
{
    float mu = 0.f, mv = 0.f, uu = 0.f, vv = 0.f, uv = 0.f;
    for ( int j = 0; j < Places; ++j )
    {
        mu += u[j] / Places;
        mv += v[j] / Places;
    }
    for ( int j = 0; j < Places; ++j )
    {
        uu += ( u[j] - mu ) * ( u[j] - mu );
        vv += ( v[j] - mv ) * ( v[j] - mv );
        uv += ( u[j] - mu ) * ( v[j] - mv );
    }
    return std::sqrt( uu / Places ) > least && std::sqrt( vv / Places ) > least ? uv / std::sqrt( uu * vv ) : 0.f;
}

bool GrooveTracker::cells( const GridS &grid, int bars, float ( *out )[Registers] ) const
{
    const int   n = bars * Places;
    const float step = grid.beat / 4.f, half = grid.beat / 8.f;
    // The newest place that is over: half a sixteenth after it.
    float       last = -grid.phase;
    const float over = last + half + 1.f;
    if ( over > 0.f )
        last -= std::ceil( over / step ) * step;
    for ( int j = 0; j < n; ++j )
    {
        const float at = last - static_cast<float>( n - 1 - j ) * step;
        const int   from = static_cast<int>( std::ceil( at - half ) ), to = static_cast<int>( std::floor( at + half ) );
        if ( -from >= m_count )
            return false;
        float most[Registers] = {};
        for ( int i = from; i <= to; ++i )
            for ( int d = 0; d < Registers; ++d )
                most[d] = std::max( most[d], onset( -i )[d] );
        std::copy( most, most + Registers, out[j] );
    }
    return true;
}

float GrooveTracker::repeats( const GridS &grid ) const
{
    static constexpr int MostBars = 6;
    const int            bars = std::min(
        MostBars, static_cast<int>( ( static_cast<float>( m_count - 3 ) - 1.5f * grid.beat ) / ( 4.f * grid.beat ) ) );
    float cell[MostBars * Places][Registers];
    if ( bars < 2 || !cells( grid, bars, cell ) )
        return -1.f;
    float out = 0.f, total = 0.f;
    for ( int d = 0; d < Registers; ++d )
    {
        total += weight( d );
        float sum[Places] = {};
        for ( int j = 0; j < bars * Places; ++j )
            sum[j % Places] += cell[j][d];
        for ( int k = 0; k < bars; ++k )
        {
            float one[Places], others[Places];
            for ( int j = 0; j < Places; ++j )
            {
                one[j] = cell[k * Places + j][d];
                others[j] = ( sum[j] - one[j] ) / static_cast<float>( bars - 1 );
            }
            out += weight( d ) * alike( one, others, 0.05f * Silence[d] );
        }
    }
    return out / ( total * static_cast<float>( bars ) );
}

void GrooveTracker::sharpen()
{
    // Over the mean of the 310 ms around it, each register against its own loudest: what is left are the attacks.
    static constexpr int Around = 15;
    const int            n = m_count;
    for ( int d = 0; d < Registers; ++d )
    {
        m_work[0] = 0.f;
        for ( int i = 0; i < n; ++i )
            m_work[i + 1] = m_work[i] + onset( n - 1 - i )[d];
        for ( int i = 0; i < n; ++i )
        {
            const int from = std::max( i - Around, 0 ), to = std::min( i + Around + 1, n );
            m_sharp[i][d] = std::max( 0.f, onset( n - 1 - i )[d]
                                               - ( m_work[to] - m_work[from] ) / static_cast<float>( to - from ) );
        }
        for ( int i = 0; i < n; ++i )
            m_work[i] = m_sharp[i][d];
        const float top = std::max( quantile( m_work, n, 0.98f ), Silence[d] );
        for ( int i = 0; i < n; ++i )
            m_sharp[i][d] /= top;
    }
    // The beats' comb hears the middle register best: that is where the beat's second half has its snare.
    double mean = 0.0;
    for ( int i = 0; i < n; ++i )
    {
        m_mix[i] = 0.6f * m_sharp[i][0] + m_sharp[i][1] + 0.4f * m_sharp[i][2];
        m_all[i] = m_sharp[i][0] + m_sharp[i][1] + m_sharp[i][2];
        mean += m_all[i];
    }
    mean /= n;
    for ( int i = 0; i < n; ++i )
        m_all[i] -= static_cast<float>( mean );
}

float GrooveTracker::comb( const GridS &grid ) const
{
    const int   n = m_count, beats = static_cast<int>( static_cast<float>( n ) / grid.beat ) - 1;
    float       sum = 0.f;
    const float newest = static_cast<float>( n - 1 ) - grid.phase;
    for ( int k = 0; k < beats; ++k )
    {
        const float x = std::max( 0.f, newest - static_cast<float>( k ) * grid.beat );
        const int   i = std::min( static_cast<int>( x ), n - 2 );
        sum += m_mix[i] + ( x - static_cast<float>( i ) ) * ( m_mix[i + 1] - m_mix[i] );
    }
    return beats > 0 ? sum / static_cast<float>( beats ) : 0.f;
}

int GrooveTracker::candidates( GridS *found ) const
{
    // How well the onsets repeat after one, two and four beats, 70 to 185 beats a minute; a mild preference for the
    // tempos in the middle, where people tap.
    static constexpr int   Shortest = Rate * 60 / 185, Longest = Rate * 60 / 70;
    static constexpr float Centre = 125.f, Octaves = 0.6f;
    const int              n = m_count;
    const auto             alike_after = [&]( int lag )
    {
        float sum = 0.f;
        for ( int i = lag; i < n; ++i )
            sum += m_all[i] * m_all[i - lag];
        return sum;
    };
    float score[Longest - Shortest];
    for ( int lag = Shortest; lag < Longest; ++lag )
    {
        const float off = std::log2( 60.f * Rate / static_cast<float>( lag ) / Centre ) / Octaves;
        score[lag - Shortest] = ( alike_after( lag ) + alike_after( 2 * lag ) + alike_after( 4 * lag ) )
                                * std::exp( -0.5f * off * off );
    }
    // The three highest peaks of it.
    int best[3] = { -1, -1, -1 };
    for ( int j = 1; j + 1 < Longest - Shortest; ++j )
        if ( score[j] >= score[j - 1] && score[j] > score[j + 1] && score[j] > 0.f )
        {
            int k = j;
            for ( int &b : best )
                if ( k >= 0 && ( b < 0 || score[k] > score[b] ) )
                    std::swap( b, k );
        }
    // Each of them exactly: the beat within one and a half per cent, the phase in fortieths of it.
    int count = 0;
    for ( const int b : best )
    {
        if ( b < 0 )
            continue;
        float most = -1.f;
        for ( int i = 0; i < 31; ++i )
        {
            GridS grid;
            grid.beat = static_cast<float>( Shortest + b ) * ( 0.985f + 0.001f * static_cast<float>( i ) );
            for ( int j = 0; j < 40; ++j )
            {
                grid.phase = static_cast<float>( j ) * grid.beat / 40.f;
                const float c = comb( grid );
                if ( c > most )
                {
                    most = c;
                    found[count] = grid;
                }
            }
        }
        ++count;
    }
    return count;
}

void GrooveTracker::look()
{
    if ( m_count < 4 * Rate )
        return;
    sharpen();
    GridS     found[3];
    const int n = candidates( found );
    if ( n == 0 )
        return;

    const bool have = m_beat > 0.f;
    GridS      now;
    now.beat = m_beat;
    now.phase = have ? std::fmod( m_since + 8.f * m_beat, m_beat ) : 0.f;
    float height = 0.f; // of the comb under the present grid
    if ( have )
    {
        // A drifting tempo: a part of the way to the best place close by.
        static constexpr float Follow = 0.3f;
        GridS                  best = now;
        for ( int j = -1; j <= 1; ++j )
            height = std::max( height, comb( { now.beat, now.phase + static_cast<float>( j ) } ) );
        float most = height;
        for ( int i = -8; i <= 8; ++i )
            for ( int j = -6; j <= 6; ++j )
            {
                const GridS near{ now.beat * ( 1.f + 0.0015f * static_cast<float>( i ) ),
                                  now.phase + static_cast<float>( j ) * now.beat / 50.f };
                const float c = comb( near );
                if ( c > most )
                {
                    most = c;
                    best = near;
                }
            }
        m_beat += Follow * ( best.beat - now.beat );
        m_since += Follow * ( best.phase - now.phase );
    }

    // Judged by both: how strong the beats are under it, and how much the bars repeat.
    float combs[3], top = height;
    for ( int k = 0; k < n; ++k )
    {
        combs[k] = comb( found[k] );
        top = std::max( top, combs[k] );
    }
    const auto score = [&]( const GridS &grid, float c )
    { return std::max( 0.f, repeats( grid ) ) * c / ( top + 1e-9f ); };
    int   best = 0;
    float most = -1.f;
    for ( int k = 0; k < n; ++k )
    {
        const float s = score( found[k], combs[k] );
        if ( s > most )
        {
            most = s;
            best = k;
        }
    }
    // The first one has to repeat at all; a later one has to be clearly better for four seconds.
    static constexpr float First = 0.25f, Better = 0.15f, For = 4.f;
    if ( !have )
    {
        if ( most > First )
            take( found[best] );
        return;
    }
    // (looked at twice a bar)
    m_better = most > score( now, height ) + Better ? m_better + 2.f * m_beat / Rate : 0.f;
    if ( m_better > For )
        take( found[best] );
}

void GrooveTracker::take( const GridS &grid )
{
    if ( m_beat <= 0.f )
    {
        // Nothing departs from a pattern that is just being learnt.
        m_apart = 0.f;
        m_usual = 0.4f;
    }
    m_beat = grid.beat;
    m_since = grid.phase;
    m_better = 0.f;
    ++m_closed.grid;
    std::fill( m_next, m_next + Registers, Never );
    std::memset( m_strength, 0, sizeof( m_strength ) );
    std::memset( m_odds, 0, sizeof( m_odds ) );
    std::memset( m_shift, 0, sizeof( m_shift ) );

    // The last place that is over, counted from the last beat ...
    const float step = m_beat / 4.f, half = m_beat / 8.f;
    int         last = static_cast<int>( std::floor( m_since / step + 0.5f ) );
    while ( static_cast<float>( last ) * step + half + 1.f > m_since )
        --last;
    // ... and the pattern of the bars before it.
    static constexpr int MostBars = 4;
    const int            bars = std::min(
        MostBars, static_cast<int>( ( static_cast<float>( m_count - 3 ) - 1.5f * m_beat ) / ( 4.f * m_beat ) ) );
    float cell[MostBars * Places][Registers];
    if ( bars > 0 && cells( grid, bars, cell ) )
    {
        const int n = bars * Places;
        for ( int j = 0; j < n; ++j )
        {
            std::copy( cell[j], cell[j] + Registers, m_loud[m_loudHead] );
            m_loudHead = ( m_loudHead + 1 ) % Cells;
            m_loudCount = std::min( m_loudCount + 1, Cells );
        }
        judge();
        for ( int j = 0; j < n; ++j )
        {
            const int place = ( ( last - ( n - 1 - j ) ) % Places + Places ) % Places;
            for ( int d = 0; d < Registers; ++d )
            {
                m_strength[place][d] += cell[j][d] / static_cast<float>( bars );
                m_odds[place][d] += cell[j][d] > m_least[d] ? 1.f / static_cast<float>( bars ) : 0.f;
            }
        }
    }
    m_place = last + 1;
    if ( m_place < 0 )
    {
        m_place += Places;
        m_since += 4.f * m_beat;
    }
}

void GrooveTracker::turn( AudioFrame &frame, int beats )
{
    const auto shift = [beats]( float ( &v )[Places][Registers] )
    { std::rotate( v[0], v[4 * beats], v[0] + Places * Registers ); };
    shift( m_strength );
    shift( m_odds );
    shift( m_shift );
    m_place -= 4 * beats;
    m_since -= static_cast<float>( beats ) * m_beat;
    if ( m_place < 0 )
    {
        m_place += Places;
        m_since += 4.f * m_beat;
    }
    publish( frame );
}

// ------------------------------------------------------------------------------------------------- the pattern

void GrooveTracker::judge()
{
    for ( int d = 0; d < Registers; ++d )
    {
        float v[Cells];
        for ( int j = 0; j < m_loudCount; ++j )
            v[j] = m_loud[j][d];
        const float loud = m_loudCount > 0 ? quantile( v, m_loudCount, 0.92f ) : Never;
        m_least[d] = HitShare * std::max( loud, Silence[d] );
    }
}

void GrooveTracker::close()
{
    const int   place = m_place;
    const float half = m_beat / 8.f, ago = m_since - static_cast<float>( place ) * m_beat / 4.f;
    const int   from = std::min( static_cast<int>( std::floor( ago + half ) ), m_count - 1 );
    const int   to = std::max( 0, static_cast<int>( std::ceil( ago - half ) ) );
    float       most[Registers] = {}, when[Registers] = {}; // the strongest onset and its time against the place
    for ( int i = from; i >= to; --i )
        for ( int d = 0; d < Registers; ++d )
            if ( onset( i )[d] > most[d] )
            {
                most[d] = onset( i )[d];
                when[d] = ago - static_cast<float>( i );
            }
    std::copy( most, most + Registers, m_loud[m_loudHead] );
    m_loudHead = ( m_loudHead + 1 ) % Cells;
    m_loudCount = std::min( m_loudCount + 1, Cells );
    judge();

    m_closed.now = true;
    m_closed.place = place;
    m_closed.ago = ago / Rate + PeakDelay;
    float late = 0.f, weights = 0.f;
    for ( int d = 0; d < Registers; ++d )
    {
        float     &strength = m_strength[place][d], &shift = m_shift[place][d];
        const bool hit = most[d] > m_least[d], due = strength > m_least[d];
        m_closed.level[d] = most[d] * HitShare / m_least[d];
        m_closed.hit[d] = hit;
        m_closed.due[d] = due;
        m_closed.when[d] = when[d] / Rate;
        m_closed.late[d] = ( when[d] - shift ) / Rate;
        m_came[m_ring][d] = std::min( most[d] / m_least[d], 3.f );
        m_told[m_ring][d] = std::min( strength / m_least[d], 3.f );
        m_off[m_ring][d] = hit && due ? std::fabs( when[d] - shift ) / half : -1.f;
        if ( hit )
        {
            if ( due )
            {
                late += weight( d ) * ( when[d] - shift );
                weights += weight( d );
            }
            shift += Learn * ( std::clamp( when[d], -half, half ) - shift );
        }
        strength += Learn * ( most[d] - strength );
        m_odds[place][d] += Learn * ( ( hit ? 1.f : 0.f ) - m_odds[place][d] );
    }
    m_ring = ( m_ring + 1 ) % Places;
    if ( weights > 0.f )
    {
        // The hits that were due steer the grid: a twentieth of what they were late, and a little of it as tempo.
        m_since -= 0.05f * late / weights;
        m_beat += 0.0025f * late / weights;
    }
    if ( place % 2 == 1 )
        compare();
    if ( place % 4 == 3 )
        describe();
    m_place = place + 1;
    if ( m_place % ( Places / 2 ) == 0 )
        look(); // it may take another grid, with a next place of its own
    if ( m_place == Places )
    {
        m_place = 0;
        m_since -= 4.f * m_beat;
    }
}

float GrooveTracker::foretold() const
{
    float shape = 0.f, shapes = 0.f, off = 0.f, met = 0.f, dues = 0.f;
    for ( int d = 0; d < Registers; ++d )
    {
        float came[Places], told[Places], mc = 0.f, mt = 0.f, vc = 0.f, vt = 0.f;
        for ( int j = 0; j < Places; ++j )
        {
            came[j] = m_came[j][d];
            told[j] = m_told[j][d];
            mc += came[j] / Places;
            mt += told[j] / Places;
        }
        for ( int j = 0; j < Places; ++j )
        {
            vc += ( came[j] - mc ) * ( came[j] - mc ) / Places;
            vt += ( told[j] - mt ) * ( told[j] - mt ) / Places;
            if ( told[j] > 1.f )
                dues += weight( d );
            if ( m_off[j][d] >= 0.f )
            {
                off += weight( d ) * std::min( m_off[j][d], 1.f );
                met += weight( d );
            }
        }
        if ( vc > 0.0025f || vt > 0.0025f ) // a register that has a pattern, or should have
        {
            shape += weight( d ) * alike( came, told, 0.05f );
            shapes += weight( d );
        }
    }
    shape = shapes > 0.f ? std::max( 0.f, shape / shapes ) : 0.f;
    // By chance the hits lie half a place off in the mean.
    const float exact = met > 0.f ? std::max( 0.f, 1.f - 2.f * off / met ) * met / std::max( dues, 2.f ) : 0.f;
    return 1.f - ( 1.f - shape ) * ( 1.f - std::min( exact, 1.f ) );
}

void GrooveTracker::compare()
{
    static constexpr float ConfSecs = 2.5f, StopSecs = 0.8f, UsualSecs = 25.f;
    float                  apart = 0.f, all = 2.f, heard = 0.f;
    for ( int d = 0; d < Registers; ++d )
        for ( int j = 1; j <= 4; ++j ) // the last beat
        {
            const int   k = ( m_ring - j + Places ) % Places;
            const float came = std::min( m_came[k][d], 2.f ), told = std::min( m_told[k][d], 2.f );
            apart += std::fabs( came - told );
            all += 0.5f * ( came + told );
            heard = std::max( heard, came );
        }
    // (every second place: an eighth note)
    const float secs = m_beat / 2.f / Rate;
    // Where the music stops the pattern is counted on for a beat or two, no longer.
    m_conf += ( foretold() - m_conf ) * ( 1.f - std::exp( -secs / ( heard < 0.05f ? StopSecs : ConfSecs ) ) );
    m_apart += ( std::min( apart / all, 1.f ) - m_apart ) * 0.35f;
    m_usual += ( m_apart - m_usual ) * ( 1.f - std::exp( -secs / UsualSecs ) );
}

void GrooveTracker::describe()
{
    const float step = m_beat / 4.f;
    float       places = 0.f, off = 0.f, hits = 0.f;
    float       swung[2] = {}, between[2] = { 0.5f, 0.5f }; // sixteenths, eighths
    for ( int j = 0; j < Places; ++j )
    {
        const int in_beat = j % 4;
        float     any = 0.f;
        for ( int d = 0; d < Registers; ++d )
        {
            const float odds = m_odds[j][d];
            any = std::max( any, odds );
            if ( d < 2 ) // the hats run through: they carry no syncopation
            {
                // Longuet-Higgins and Lee (1984), within the beat: a hit off the beat is syncopated if the next
                // stronger place -- the eighth after a sixteenth, the beat after an eighth -- stays empty.
                const float then = in_beat == 0 ? 1.f : m_odds[( j + ( in_beat == 2 ? 2 : 1 ) ) % Places][d];
                off += weight( d ) * odds * ( 1.f - then );
                hits += weight( d ) * odds;
            }
            if ( in_beat == 0 || odds < 0.4f )
                continue;
            // Where the hit lies between the beats.  Swung sixteenths: the first and the last come up to a third of
            // their length late.  Swung eighths: the second lies at up to two thirds of the beat, which is nearer to
            // the last sixteenth than to its own place.
            const float at = static_cast<float>( in_beat ) + m_shift[j][d] / step;
            const bool  eighth = at > 1.5f && at < 2.95f;
            const float way = eighth ? std::min( ( at - 2.f ) * 1.5f, ( 3.f - at ) * 5.f )
                                     : ( at - static_cast<float>( in_beat ) ) * 3.f;
            swung[eighth] += odds * smooth( ( way - 0.15f ) / 0.7f );
            between[eighth] += odds;
        }
        places += any;
    }
    m_density = places / Places;
    m_sync = off / std::max( hits, 1.f );
    m_swing = std::max( swung[0] / between[0], swung[1] / between[1] );
}

// ------------------------------------------------------------------------------------------------- what is due

float GrooveTracker::target( int d, float after, float &sure ) const
{
    const float step = m_beat / 4.f;
    const int   wide = static_cast<int>( HitGap * Rate / step ); // places on either side in which it is the strongest
    const int   first = static_cast<int>( std::ceil( ( m_since + after ) / step - 0.49f ) );
    for ( int k = first; k <= first + 2 * Places; ++k )
    {
        const int   place = ( k % Places + Places ) % Places;
        const float strength = m_strength[place][d];
        const float in = static_cast<float>( k ) * step + m_shift[place][d] - m_since;
        if ( strength <= m_least[d] || in <= after )
            continue;
        bool strongest = true;
        for ( int j = -wide; j <= wide && strongest; ++j )
        {
            const float other = m_strength[( ( k + j ) % Places + Places ) % Places][d];
            // (of equal ones the first)
            strongest = j == 0 || other <= m_least[d] || other * ( j > 0 ? 1.f : 1.0001f ) <= strength;
        }
        if ( strongest )
        {
            sure = m_odds[place][d];
            return in;
        }
    }
    return Never;
}

void GrooveTracker::aim()
{
    if ( m_beat <= 0.f )
        return;
    for ( int d = 0; d < Registers; ++d )
    {
        const bool reached = m_next[d] <= 0.f;
        if ( !reached && m_next[d] < Never )
            continue;
        if ( reached )
            m_last[d] = -m_next[d];
        // Not at once again: the way there has to be a way.
        m_next[d] = target( d, std::max( 0.08f, 0.9f * HitGap - m_last[d] / Rate ) * Rate, m_sure[d] );
        if ( m_next[d] >= Never )
            m_sure[d] = 0.f;
    }
}
