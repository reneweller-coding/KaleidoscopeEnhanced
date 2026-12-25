/*****************************************************************************\
 *                              HarmonyTracker
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Implementation of the chroma, the key, the harmonic change and the harmony's colour.
 *
 *  @author René Weller
 */

#include "HarmonyTracker.h"
#include "AudioDsp.h"

#include <algorithm>
#include <cmath>

HarmonyTracker::HarmonyTracker()
{
    // The chroma's FFT buffers and window (computeChroma()).
    m_chromaRing.assign( ChromaFFT, 0.f );
    m_chromaRe.assign( ChromaFFT, 0.f );
    m_chromaIm.assign( ChromaFFT, 0.f );
    m_chromaWin.resize( ChromaFFT );
    for ( int i = 0; i < ChromaFFT; ++i )
        m_chromaWin[i] = 0.5f - 0.5f * std::cos( 6.28318530718f * static_cast<float>( i ) / ( ChromaFFT - 1 ) );
}

void HarmonyTracker::process( AudioFrame &frame )
{
    int          write = m_chromaWrite;
    float *const ring = m_chromaRing.data();
    for ( const float mono : frame.mono )
    {
        ring[write] = mono;
        write = ( write + 1 ) & ( ChromaFFT - 1 );
    }
    m_chromaWrite = write;

    // ---- Chroma vector ----
    // The chroma comes from its own 8192-point FFT every 4th block (computeChroma()); between, the last one
    // is held, so the smoothing below keeps its time constants per block.
    frame.longNew = ++m_chromaBlock >= 4;
    if ( frame.longNew )
    {
        m_chromaBlock = 0;
        computeChroma( frame );
        frame.longRe = m_chromaRe.data();
        frame.longIm = m_chromaIm.data();
    }
    for ( int i = 0; i < 12; ++i )
    {
        m_smoothedChroma[i] = 0.92f * m_smoothedChroma[i] + 0.08f * frame.chroma[i];
        m_hcdfChroma[i] = 0.975f * m_hcdfChroma[i] + 0.025f * frame.chroma[i];
    }
    // The full 12-bin chroma vector (smoothed, L1-normalised) goes out too -- for scenes that
    // display the harmony structurally (Planet4D pitch-class hypersphere).
    std::copy( m_smoothedChroma, m_smoothedChroma + 12, frame.out.chroma );

    key( frame );
    change( frame );
    hue( frame );
}

void HarmonyTracker::computeChroma( AudioFrame &frame )
{
    const float sampleRate = static_cast<float>( frame.sampleRate );
    const int   N = ChromaFFT;
    for ( int i = 0; i < N; ++i )
    {
        m_chromaRe[i] = m_chromaRing[( m_chromaWrite + i ) & ( N - 1 )] * m_chromaWin[i];
        m_chromaIm[i] = 0.f;
    }
    radix2fft( m_chromaRe.data(), m_chromaIm.data(), N );

    // Magnitudes in amplitude units: a sine of amplitude A peaks at A * N / 4 under a Hann window.
    const int k_lo = std::max( 2, static_cast<int>( 55.f * N / sampleRate ) );
    const int k_hi = std::min( N / 2 - 2, static_cast<int>( 5000.f * N / sampleRate ) );
    auto      mag = [this, N]( int k )
    { return std::sqrt( m_chromaRe[k] * m_chromaRe[k] + m_chromaIm[k] * m_chromaIm[k] ) * ( 4.f / N ); };
    float peak_max = 0.f;
    for ( int k = k_lo; k <= k_hi; ++k )
        peak_max = std::max( peak_max, mag( k ) );

    float chroma[12] = {};
    if ( peak_max > 1e-5f )
    {
        float prev = mag( k_lo - 1 ), cur = mag( k_lo );
        for ( int k = k_lo; k <= k_hi; ++k )
        {
            const float next = mag( k + 1 );
            if ( cur > prev && cur >= next && cur > 0.01f * peak_max )
            {
                // The peak's true frequency and height: a parabola through the log magnitudes of its three bins.
                const float a = std::log( prev + 1e-9f ), b = std::log( cur + 1e-9f ), c = std::log( next + 1e-9f );
                const float den = a - 2.f * b + c;
                const float d = den < 0.f ? std::clamp( 0.5f * ( a - c ) / den, -0.5f, 0.5f ) : 0.f;
                const float f = ( static_cast<float>( k ) + d ) * sampleRate / static_cast<float>( N );
                const float amp = std::exp( b - 0.25f * ( a - c ) * d );
                const float w = std::log1p( 10.f * amp );
                // Its pitch class as a real number; the two nearest classes share it by a cos^2 window of 4/3
                // semitones (a partial right between two classes counts for both, a little).
                float pc = std::fmod( 69.f + 12.f * std::log2( f / 440.f ), 12.f );
                if ( pc < 0.f )
                    pc += 12.f;
                const float lo = std::floor( pc ), frac = pc - lo;
                const int   c0 = static_cast<int>( lo ) % 12, c1 = ( c0 + 1 ) % 12;
                auto        wgt = []( float dist )
                {
                    if ( dist >= 2.f / 3.f )
                        return 0.f;
                    const float cs = std::cos( 1.57079633f * dist * 1.5f );
                    return cs * cs;
                };
                chroma[c0] += w * wgt( frac );
                chroma[c1] += w * wgt( 1.f - frac );
            }
            prev = cur;
            cur = next;
        }
    }
    float sum = 1e-6f;
    for ( float v : chroma )
        sum += v;
    for ( int i = 0; i < 12; ++i )
        frame.chroma[i] = chroma[i] / sum;
}

void HarmonyTracker::key( AudioFrame &frame )
{
    // ---- Key/Mode (Krumhansl-Kessler 1982 profiles) ----
    // The smoothed chroma is compared against the KK major and minor profiles
    // in all 12 transpositions.

    // Krumhansl-Kessler key profiles (original 1982 tonal hierarchy ratings)
    static const float MajorKK[12] = {
        6.35f, 2.23f, 3.48f, 2.33f, 4.38f, 4.09f,
        2.52f, 5.19f, 2.39f, 3.66f, 2.29f, 2.88f };
    static const float MinorKK[12] = {
        6.33f, 2.68f, 3.52f, 5.38f, 2.60f, 3.53f,
        2.54f, 4.75f, 3.98f, 2.69f, 3.34f, 3.17f };

    // PEARSON correlation, not a raw dot product. The Krumhansl-Schmuckler
    // algorithm mean-centres both vectors, and that is not pedantry: the
    // profiles have large means (they sum to 41.8 and 44.5), so a dot
    // product against any broadly-spread chroma is dominated by
    // profileMean x chromaSum and the major/minor ratio collapses to the
    // constant 41.8/(41.8+44.5) = 0.484. Measured over 80 tracks the old
    // ratio sat at 0.489..0.490 for EVERYTHING -- happy pop and funeral
    // doom alike. Mean-centring removes the shared offset, which is the
    // whole point of the original algorithm.
    float c_mean = 0.f;
    for ( int i = 0; i < 12; ++i )
        c_mean += m_smoothedChroma[i];
    c_mean /= 12.f;
    float c_var = 1e-9f;
    for ( int i = 0; i < 12; ++i )
    {
        const float d = m_smoothedChroma[i] - c_mean;
        c_var += d * d;
    }
    // Profile deviations and their variances are compile-time constants.
    static float s_maj_dev[12], s_min_dev[12], s_maj_var = 0.f, s_min_var = 0.f;
    static bool  s_profiles_ready = false;
    if ( !s_profiles_ready )
    {
        float m_m = 0.f, m_n = 0.f;
        for ( int i = 0; i < 12; ++i )
        {
            m_m += MajorKK[i];
            m_n += MinorKK[i];
        }
        m_m /= 12.f;
        m_n /= 12.f;
        for ( int i = 0; i < 12; ++i )
        {
            s_maj_dev[i] = MajorKK[i] - m_m;
            s_maj_var += s_maj_dev[i] * s_maj_dev[i];
            s_min_dev[i] = MinorKK[i] - m_n;
            s_min_var += s_min_dev[i] * s_min_dev[i];
        }
        s_profiles_ready = true;
    }
    float best_major = -1e9f, best_minor = -1e9f;
    float best_any = -1e9f;
    int   best_t = 0;
    for ( int t = 0; t < 12; ++t )
    {
        float maj_cov = 0.f, min_cov = 0.f;
        for ( int i = 0; i < 12; ++i )
        {
            const float d = m_smoothedChroma[i] - c_mean;
            maj_cov += d * s_maj_dev[( i - t + 12 ) % 12];
            min_cov += d * s_min_dev[( i - t + 12 ) % 12];
        }
        const float maj_corr = maj_cov / std::sqrt( c_var * s_maj_var );
        const float min_corr = min_cov / std::sqrt( c_var * s_min_var );
        if ( maj_corr > best_major )
            best_major = maj_corr;
        if ( min_corr > best_minor )
            best_minor = min_corr;
        if ( std::max( maj_corr, min_corr ) > best_any )
        {
            best_any = std::max( maj_corr, min_corr );
            best_t = t;
        }
    }
    // Major or minor is decided at the TONIC THIRD, not by which profile
    // correlates best. The profile contest cannot work: C major and A minor
    // contain the same pitches, so the best match over all transpositions is
    // always a relative pair and the difference collapsed to ~0.49 on all 80
    // corpus tracks, twice (dot product AND Pearson). What actually differs
    // between C major and C minor is one semitone: E versus Eb. So find the
    // tonic from the best profile match, then compare the chroma weight on
    // the major third against the minor third above it.
    const float c_m3 = m_smoothedChroma[( best_t + 4 ) % 12];
    const float cm3 = m_smoothedChroma[( best_t + 3 ) % 12];
    float       raw_mode = 0.5f + 0.5f * ( c_m3 - cm3 ) / ( c_m3 + cm3 + 1e-9f );
    // Very slow smoothing (~3 s) so mode reflects atmosphere, not noise.
    // (This block runs every 10 ms analysis block: the 0.03 it once had made
    // ~0.3 s, and the 277 shaders that tint by mode -- the chain labs turn
    // their colour field by up to a third of the hue circle -- wobbled with
    // a near-chance estimate several times a second.)
    m_sMode = 0.9967f * m_sMode + 0.0033f * raw_mode;

    // Key clarity: with proper Pearson correlations the best match IS the
    // measure -- +1 means the chroma matches a key profile exactly, ~0
    // means no key explains it. The old "peak above mean, divided by the
    // peak" form is unstable now that correlations are signed: best_any can
    // legitimately sit near 0 (atonal), where that division explodes.
    float raw_clarity = std::max( 0.f, std::min( best_any, 1.f ) );
    m_sKeyClarity = 0.97f * m_sKeyClarity + 0.03f * raw_clarity;
    frame.out.musicalMode = m_sMode;
    frame.out.keyClarity = m_sKeyClarity;
}

void HarmonyTracker::change( AudioFrame &frame )
{
    // ---- Harmonic Change (HCDF, Harte 2006) ----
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
        float c = m_hcdfChroma[n];
        tc[0] += c * std::sin( static_cast<float>( n ) * 7.f * P / 6.f );
        tc[1] += c * std::cos( static_cast<float>( n ) * 7.f * P / 6.f );
        tc[2] += c * std::sin( static_cast<float>( n ) * 3.f * P / 2.f );
        tc[3] += c * std::cos( static_cast<float>( n ) * 3.f * P / 2.f );
        tc[4] += 0.5f * c * std::sin( static_cast<float>( n ) * 2.f * P / 3.f );
        tc[5] += 0.5f * c * std::cos( static_cast<float>( n ) * 2.f * P / 3.f );
    }
    float        hcdf = 0.f;
    const float *then = m_tonalRing[m_tonalPos]; // the oldest centroid: 400 ms ago once the ring is full
    for ( int i = 0; i < 6; ++i )
    {
        const float d = m_tonalFill < HcdfSpan ? 0.f : tc[i] - then[i];
        hcdf += d * d;
    }
    for ( int i = 0; i < 6; ++i )
        m_tonalRing[m_tonalPos][i] = tc[i];
    m_tonalPos = ( m_tonalPos + 1 ) % HcdfSpan;
    if ( m_tonalFill < HcdfSpan )
        ++m_tonalFill;
    hcdf = std::min( std::sqrt( hcdf ) * HcdfGain, 1.f ); // normalise to ~[0,1]
    m_sHCDF = 0.85f * m_sHCDF + 0.15f * hcdf;
    frame.out.harmonicChange = m_sHCDF;
}

void HarmonyTracker::hue( AudioFrame &frame )
{
    // ---- Chroma hue: harmonic "colour" = circular mean of the chroma on the circle of fifths ----
    // Maps the music's harmonic centre onto the colour wheel (0..1), so the key /
    // harmony drives a consistent global hue shift.  Uses the slow smoothed chroma.
    // Pitch class i sits at 2*pi * (7*i mod 12) / 12 -- the fifths circle, the
    // projection tc[0]/tc[1] of the HCDF in change().  Until 16.10.2026 it was the
    // chromatic circle (2*pi * i / 12), on which a key's notes spread around the
    // whole wheel: the major profile's vector was 0.015 long (0.204 on the fifths
    // circle), a triad's 0.17 (0.64), so in broadband music noise steered the
    // angle more than the key, and I-IV-V moved the hue by up to 150 degrees
    // (C 135, F 285, G 345 degrees; on the fifths circle 45, 15 and 75).  Now
    // related keys are neighbouring colours, and every key has a new colour.
    float ch_sin = 0.f, ch_cos = 0.f;
    for ( int i = 0; i < 12; ++i )
    {
        float ang = 6.28318530718f * static_cast<float>( ( 7 * i ) % 12 ) / 12.f;
        ch_sin += m_smoothedChroma[i] * std::sin( ang );
        ch_cos += m_smoothedChroma[i] * std::cos( ang );
    }
    // Smooth the hue VECTOR (not the angle) — this drifts the colour slowly and
    // continuously, even through the wheel's wrap-around, instead of jumping;
    // and a weak (atonal) vector weighs little, so the hue then holds instead
    // of wandering.
    m_hueCos = 0.99f * m_hueCos + 0.01f * ch_cos;
    m_hueSin = 0.99f * m_hueSin + 0.01f * ch_sin;
    float chroma_hue = std::atan2( m_hueSin, m_hueCos ) * 0.15915494f; // /(2π) → -0.5..0.5
    if ( chroma_hue < 0.f )
        chroma_hue += 1.f; // → 0..1
    frame.out.chromaHue = chroma_hue;
}
