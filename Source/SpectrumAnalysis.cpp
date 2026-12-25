/*****************************************************************************\
 *                              SpectrumAnalysis
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Implementation of the FFT stage: bands, onset functions and the descriptors of the spectrum's shape.
 *
 *  @author René Weller
 */

#include "SpectrumAnalysis.h"
#include "AudioDsp.h"

#include <algorithm>
#include <cmath>
#include <cstring>

SpectrumAnalysis::SpectrumAnalysis()
{
    // Precompute Hann window for FFT:  w[i] = 0.5 · (1 - cos(2π·i/(N-1)))
    // Reduces spectral leakage from block edges.
    for ( int i = 0; i < FFTSize; ++i )
        m_fftWin[i] = 0.5f
                      * ( 1.f
                          - std::cos( 2.f * 3.14159265358979f * static_cast<float>( i )
                                      / static_cast<float>( FFTSize - 1 ) ) );
}

void SpectrumAnalysis::process( AudioFrame &frame )
{
    // Feed ring buffer for FFT (circular, FFTSize = 2048 samples)
    int write = m_ringWrite;
    for ( const float mono : frame.mono )
    {
        m_ringBuf[write] = mono;
        write = ( write + 1 ) % FFTSize;
    }
    m_ringWrite = write;
    transform( frame );
    bands( frame );
    onsets( frame );
    shape( frame );
}

void SpectrumAnalysis::transform( AudioFrame &frame )
{
    float ( &mags )[FFTHalf] = frame.mags;

    // Linearise ring buffer: oldest sample first → in-place FFT input.
    // After the loop in process(), m_ringWrite points to the slot that
    // will be overwritten NEXT, so (m_ringWrite + i) % FFTSize gives sample i
    // in chronological order (oldest i=0, newest i=FFTSize-1).
    for ( int i = 0; i < FFTSize; ++i )
    {
        int src = ( m_ringWrite + i ) % FFTSize;
        m_fftRe[i] = m_ringBuf[src] * m_fftWin[i]; // apply Hann window
        m_fftIm[i] = 0.f;
    }
    radix2fft( m_fftRe, m_fftIm, FFTSize );

    // Compute magnitude spectrum for k = 0 .. FFTHalf-1.
    // (The upper half k > FFTHalf is conjugate-symmetric; discard it.)
    float total_mag_sq = 1e-10f;
    for ( int k = 0; k < FFTHalf; ++k )
    {
        float mag = std::sqrt( m_fftRe[k] * m_fftRe[k] + m_fftIm[k] * m_fftIm[k] );
        mags[k] = mag;
        total_mag_sq += mag * mag;
    }
    frame.energy = total_mag_sq;

    // The descriptors' hold (03.12.2026, see BandLevels::describe()): this frame's energy against its own running
    // level, a follower that rises within a fifth of a second and falls over five.  Free from 30 dB under it, held
    // at 40. (The level of the dB-mapped, smoothed bands -- the first attempt -- takes a third of a second to fall
    // after the sound has gone; rolloff, spread and roughness read this frame's magnitudes and had run to their
    // empty-spectrum values by then: the self-test's rolloff went from 0.06 to 0.82 in a second of silence.)
    m_magRef += ( total_mag_sq > m_magRef ? 0.05f : 0.002f ) * ( total_mag_sq - m_magRef );
    frame.hold = std::clamp( std::log10( total_mag_sq / std::max( m_magRef, 1e-12f ) ) + 4.f, 0.f, 1.f );
    // ... and held while the energy collapses from one frame to the next (to a quarter: held; three quarters and
    // more: free).  A sound that is cut off slides out of the FFT window over four blocks, and what is left of it
    // in those frames is a click -- broadband: the spread read twice its value on them.  A note that rings out
    // loses less than that a block; a hat that is gone in 30 ms keeps the reading of its onset.
    frame.hold *= std::clamp( ( total_mag_sq / std::max( m_magPrev, 1e-12f ) - 0.25f ) / 0.5f, 0.f, 1.f );
    m_magPrev = total_mag_sq;

    // ---- HPSS-inspired harmonicity (see AudioFrame::similarity) ----
    // Cosine similarity of this frame's magnitude spectrum vs. the previous one.
    // This measures CONTENT (harmonic-sustained vs. percussive-transient), which
    // is what actually separates drone/ambient music from beat music — unlike
    // the old loudness-variance test, which misfiled steady full-mix electronic
    // music as "ambient".  (Cheap stand-in for full median-filter HPSS.)
    {
        float dot = 0.f, na = 1e-9f, nb = 1e-9f;
        for ( int k = 1; k < FFTHalf; ++k )
        {
            dot += mags[k] * m_prevMags[k];
            na += mags[k] * mags[k];
            nb += m_prevMags[k] * m_prevMags[k];
        }
        if ( total_mag_sq > 1e-6f ) // silence: hold (nothing to classify)
        {
            float sim = dot / std::sqrt( na * nb );
            if ( sim < frame.similarity )
                frame.similarity = 0.70f * frame.similarity + 0.30f * sim; // dip fast
            else
                frame.similarity = 0.995f * frame.similarity + 0.005f * sim; // recover slow
        }

        std::memcpy( m_prevMags, mags, sizeof( mags ) );
    }
}

void SpectrumAnalysis::bands( AudioFrame &frame )
{
    const float ( &mags )[FFTHalf] = frame.mags;

    // ---- 32-band log-spaced spectrum for the analyzer effects ----
    // Group the FFT magnitudes into perceptually-spaced bands (~40 Hz..16 kHz)
    // and self-normalise with a decaying-peak reference so the loudest band sits
    // near 1.0 and the rest scale under it (a lively, volume-independent analyzer).
    const int   NB = AudioFeatures::SpectrumBands;
    const float f_lo = 40.f, f_hi = 16000.f;
    const float bin_hz = static_cast<float>( frame.sampleRate ) / static_cast<float>( FFTSize );
    float       frame_max = 1e-6f;
    for ( int b = 0; b < NB; ++b )
    {
        float f0 = f_lo * std::pow( f_hi / f_lo, static_cast<float>( b ) / static_cast<float>( NB ) );
        float f1 = f_lo * std::pow( f_hi / f_lo, static_cast<float>( b + 1 ) / static_cast<float>( NB ) );
        int   k0 = std::max( 1, static_cast<int>( f0 / bin_hz ) );
        int   k1 = std::min( FFTHalf - 1, std::max( k0 + 1, static_cast<int>( f1 / bin_hz ) ) );
        float acc = 0.f;
        int   cnt = 0;
        for ( int k = k0; k < k1; ++k )
        {
            acc += mags[k] * mags[k];
            ++cnt;
        }
        frame.bands[b] = ( cnt > 0 ) ? std::sqrt( acc / static_cast<float>( cnt ) ) : 0.f;
        frame_max = std::max( frame_max, frame.bands[b] );
    }
    m_specRef = std::max( m_specRef * 0.98f, frame_max ); // slow-decaying peak
    m_specRef = std::max( m_specRef, 1e-4f );             // floor → silence stays low
    frame.bandMax = frame_max;

    for ( int b = 0; b < NB; ++b )
    {
        float v = std::min( frame.bands[b] / m_specRef, 1.f );
        v = std::pow( v, 0.6f );                             // lift mid bands for visibility
        m_sSpectrum[b] = 0.55f * m_sSpectrum[b] + 0.45f * v; // fast attack, mild smoothing
    }
    std::copy( m_sSpectrum, m_sSpectrum + NB, frame.out.spectrum );
}

void SpectrumAnalysis::onsets( AudioFrame &frame )
{
    const float ( &mags )[FFTHalf] = frame.mags;
    const float ( &raw )[AudioFeatures::SpectrumBands] = frame.bands;
    const int   NB = AudioFeatures::SpectrumBands;
    const float frame_max = frame.bandMax;

    // FFT-based onset detection function:
    // per-band flux against a PEAK-HOLD reference (max of the last ~200 ms,
    // exponential release).  Close partials in a drone genuinely beat: their
    // interference redistributes band energy every hop, so plain frame-to-
    // frame flux "fires" on perfectly steady material.  Against the recent
    // per-band MAXIMUM, a steady oscillation stays below its own peak
    // (ODF = 0) and only genuinely NEW energy — a kick, a snare, a fresh
    // layer — rises above it.
    {
        float pos = 0.f, ref = 1e-6f;
        float pos_g[3] = { 0.f, 0.f, 0.f };
        float ref_g[3] = { 1e-6f, 1e-6f, 1e-6f };
        for ( int b = 0; b < NB; ++b )
        {
            float r = m_bandRef32[b];
            float d = raw[b] - r;
            int   g = ( b < 8 ) ? 0 : ( b < 20 ) ? 1
                                                 : 2; // kick / snare / hat bands
            if ( d > 0.f )
            {
                pos += d;
                pos_g[g] += d;
            }
            ref += r;
            ref_g[g] += r;
            m_bandRef32[b] = std::max( raw[b], r * 0.985f ); // ~650 ms release: slow
            // enough that beating drone partials stay under their recent peak
            // (a kick still exceeds its half-decayed reference many times over)
        }
        frame.odf = ( frame_max > 1e-4f ) ? ( pos / ref ) : 0.f;
        // The same per band group: what DrumHits listens to.
        for ( int g = 0; g < 3; ++g )
            frame.groupOdf[g] = ( frame_max > 1e-4f ) ? ( pos_g[g] / ref_g[g] ) : 0.f;
    }

    // SuperFlux (Boeck & Widmer 2013): the log-compressed spectrum's rise over the PREVIOUS frame widened
    // by a maximum filter across three bins -- vibrato and beating partials stay under their neighbours'
    // maximum, onsets do not.  30 Hz .. 16 kHz, amplitude units (a sine of amplitude A peaks at A N / 4).
    {
        const int   k_lo = std::max( 1, 30 * FFTSize / frame.sampleRate );
        const int   k_hi = std::min( FFTHalf - 2, 16000 * FFTSize / frame.sampleRate );
        const float to_amp = 4.f / FFTSize;
        float       cur[FFTHalf];
        for ( int k = k_lo - 1; k <= k_hi + 1; ++k )
            cur[k] = std::log1p( 100.f * mags[k] * to_amp );
        float flux = 0.f;
        for ( int k = k_lo; k <= k_hi; ++k )
            flux += std::max( 0.f,
                              cur[k] - std::max( m_sfPrev[k - 1], std::max( m_sfPrev[k], m_sfPrev[k + 1] ) ) );
        frame.superFlux = flux / static_cast<float>( k_hi - k_lo + 1 );

        // The same rise not widened, in the three registers a rhythm is made of: for GrooveTracker.  On thirteen
        // pieces the hits it foresees from this come true more often (F 82) than with the widened one (76) or with
        // #AudioFrame::groupOdf (70): a hit is to be seen in every bar, vibrato and beating partials are not what the
        // bars have in common.
        static constexpr float Register[3][2] = { { 35.f, 150.f }, { 300.f, 2500.f }, { 7000.f, 14000.f } };
        const float            bin_hz = static_cast<float>( frame.sampleRate ) / FFTSize;
        for ( int d = 0; d < 3; ++d )
        {
            const int from = std::max( k_lo, static_cast<int>( std::ceil( Register[d][0] / bin_hz ) ) );
            const int to = std::min( k_hi, static_cast<int>( Register[d][1] / bin_hz ) );
            float     sum = 0.f;
            for ( int k = from; k <= to; ++k )
                sum += std::max( 0.f, cur[k] - m_sfPrev[k] );
            frame.rise[d] = to >= from ? sum / static_cast<float>( to - from + 1 ) : 0.f;
        }
        std::copy( cur + k_lo - 1, cur + k_hi + 2, m_sfPrev + k_lo - 1 );
    }
}

void SpectrumAnalysis::shape( AudioFrame &frame )
{
    const float ( &mags )[FFTHalf] = frame.mags;
    const float total_mag_sq = frame.energy;
    const float rate = static_cast<float>( frame.sampleRate ); // read once: the roughness asks for it 2000 times

    // ---- Spectral Rolloff ----
    // Find the bin below which 85% of total spectral energy lies.
    // Low rolloff: dark sub-bass drone.  High rolloff: cymbals / bright pads.
    {
        float cum_mag_sq = 0.f;
        int   r_bin = FFTHalf - 1;
        for ( int k = 1; k < FFTHalf; ++k )
        {
            cum_mag_sq += mags[k] * mags[k];
            if ( cum_mag_sq >= 0.85f * total_mag_sq )
            {
                r_bin = k;
                break;
            }
        }
        float roll_hz = static_cast<float>( r_bin ) * static_cast<float>( frame.sampleRate )
                        / static_cast<float>( FFTSize );
        float roll_norm = std::min( roll_hz / ( static_cast<float>( frame.sampleRate ) * 0.5f ), 1.f );
        m_sRolloff += 0.05f * frame.hold * ( roll_norm - m_sRolloff );
    }

    // ---- Spectral Spread (standard deviation around FFT centroid) ----
    // Narrow spread: pure sine / single drone tone.  Wide: full-band noise.
    {
        float w_sum = 0.f, m_sum = 1e-6f;
        for ( int k = 1; k < FFTHalf; ++k )
        {
            float f = static_cast<float>( k ) * rate / static_cast<float>( FFTSize );
            w_sum += f * mags[k];
            m_sum += mags[k];
        }
        float cent_hz = w_sum / m_sum;

        float var_sum = 0.f;
        for ( int k = 1; k < FFTHalf; ++k )
        {
            float f = static_cast<float>( k ) * rate / static_cast<float>( FFTSize );
            float d = f - cent_hz;
            var_sum += d * d * mags[k];
        }
        float spread_norm = std::min( std::sqrt( var_sum / m_sum ) / 5000.f, 1.f );
        m_sSpread += 0.05f * frame.hold * ( spread_norm - m_sSpread );
    }

    // ---- Roughness (sensory dissonance, Plomp-Levelt / Sethares) ----
    // Beating between nearby partials creates roughness.  For each bin we sum the
    // dissonance contribution of a few higher neighbours, weighted by the
    // amplitude product and the Plomp-Levelt curve.  Restricted to the musical
    // band and a small window so it stays real-time.
    {
        const int r_lo = std::max(
            2, static_cast<int>( 50.f * static_cast<float>( FFTSize ) / static_cast<float>( frame.sampleRate ) ) );
        const int r_hi = std::min( FFTHalf - 1, static_cast<int>( 5000.f * static_cast<float>( FFTSize )
                                                                  / static_cast<float>( frame.sampleRate ) ) );
        const int r_win = 10;
        float     rough = 0.f;
        for ( int k = r_lo; k < r_hi; ++k )
        {
            float ak = mags[k];
            if ( ak < 1e-6f )
                continue;
            float fk = static_cast<float>( k ) * rate / static_cast<float>( FFTSize );
            float s = 0.24f / ( 0.0207f * fk + 18.96f ); // critical-band scaling
            int   j_hi = std::min( k + r_win, r_hi - 1 );
            for ( int j = k + 1; j <= j_hi; ++j )
            {
                float fj = static_cast<float>( j ) * rate / static_cast<float>( FFTSize );
                float x = s * ( fj - fk );
                float d = std::exp( -3.5f * x ) - std::exp( -5.75f * x ); // dissonance
                rough += ak * mags[j] * d;
            }
        }
        // The old scale (ratio * 4, clamped at 1) saturated on every track of
        // an 80-track corpus -- the clamp WAS the output. Keep the raw ratio
        // for the debug trace and map through a measured range instead.
        frame.roughRaw = rough / ( total_mag_sq + 1e-6f );
        // Anchors are the p10/p90 of per-track medians over the 80-track corpus
        // (0.241 / 0.399): consonant pop sits near 0, distorted metal near 1.
        float raw_rough = std::max( 0.f, std::min( ( frame.roughRaw - 0.24f ) / 0.16f, 1.f ) );
        m_sRoughness += 0.07f * frame.hold * ( raw_rough - m_sRoughness );
    }

    frame.out.spectralRolloff = m_sRolloff;
    frame.out.spectralSpread = m_sSpread;
    frame.out.roughness = m_sRoughness;
}
