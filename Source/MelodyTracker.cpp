/*****************************************************************************\
 *                              MelodyTracker
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Implementation of the pitch search on the harmonic product spectrum.
 *
 *  @author René Weller
 */

#include "MelodyTracker.h"

#include <algorithm>
#include <cmath>

void MelodyTracker::process( AudioFrame &frame )
{
    const float ( &mags )[FFTHalf] = frame.mags;

    // ---- Dominant Pitch – Harmonic Product Spectrum (HPS) ----
    // Multiply the magnitude spectrum by downsampled-by-2, -3, -4 copies.
    // The fundamental frequency of a harmonic tone produces the highest product
    // because all its harmonics reinforce at the same point.
    // Search range: 60..1200 Hz (covers bass drone through soprano melody).
    {
        const int bin_lo = std::max(
            3, static_cast<int>( 60.f * static_cast<float>( FFTSize ) / static_cast<float>( frame.sampleRate ) ) );
        const int bin_hi = std::min(
            FFTHalf / 4 - 1,
            static_cast<int>( 1200.f * static_cast<float>( FFTSize ) / static_cast<float>( frame.sampleRate ) ) + 1 );
        // Voicing: the product spectrum's peak against its median over the search range, in log units -- a clear
        // harmonic series stands 18-26 above it, a dense mix about 8, drums about 2 with transients to 14.
        // Smoothed over ~0.2 s (the transients go) and held by hysteresis (on above 10, off below 7).
        auto voicing = [&mags]( int lo, int hi, float best )
        {
            float lg[512];
            int   n = 0;
            for ( int k = lo; k < hi && k * 4 < FFTHalf && n < 512; ++k )
                lg[n++] = std::log( mags[k] * mags[k * 2] * mags[k * 3] * mags[k * 4] + 1e-30f );
            if ( n < 3 )
                return 0.f;
            std::nth_element( lg, lg + n / 2, lg + n );
            return std::max( 0.f, std::log( best + 1e-30f ) - lg[n / 2] );
        };
        float max_hps = -1.f;
        int   pitch_bin = bin_lo;
        for ( int k = bin_lo; k < bin_hi; ++k )
        {
            if ( k * 4 >= FFTHalf )
                break;
            float hps = mags[k] * mags[k * 2] * mags[k * 3] * mags[k * 4];
            if ( hps > max_hps )
            {
                max_hps = hps;
                pitch_bin = k;
            }
        }
        m_voiceDom += 0.05f * ( voicing( bin_lo, bin_hi, max_hps ) - m_voiceDom );
        m_domVoiced = m_domVoiced ? m_voiceDom > 7.f : m_voiceDom > 10.f;
        float pitch_hz = static_cast<float>( pitch_bin ) * static_cast<float>( frame.sampleRate )
                         / static_cast<float>( FFTSize );
        // Log-normalise 60..1200 Hz → 0..1
        float pitch_norm = ( std::log2( pitch_hz + 1.f ) - std::log2( 61.f ) )
                           / ( std::log2( 1201.f ) - std::log2( 61.f ) );
        pitch_norm = std::max( 0.f, std::min( pitch_norm, 1.f ) );
        // Slow smoothing — HPS can octave-jump frame to frame, and several shaders
        // use the pitch for hue/scale; this keeps those colour/size changes gradual.
        // Without a clear pitch it holds (it used to sink toward 0 on silence and
        // follow the drums' "pitch" otherwise).
        if ( m_domVoiced )
            m_sPitch = 0.97f * m_sPitch + 0.03f * pitch_norm;

        // MELODY: the same product spectrum, searched only from 150 Hz up.
        // Below that the bass line owns the strongest harmonic series and
        // the dominant pitch above follows it -- measured: with a loud bass
        // 34 % of frames sat under 0.15 and 1 % in the lead's range, so the
        // melody ring drew the root, not the tune.  Its own smoothed value,
        // same 0..1 scale, so a scene can pick either.
        {
            const int bin_lo2 = std::max( bin_lo, static_cast<int>( 150.f * static_cast<float>( FFTSize )
                                                                    / static_cast<float>( frame.sampleRate ) ) );
            float     best_m = -1.f;
            int       bin_m = bin_lo2;
            for ( int k = bin_lo2; k < bin_hi; ++k )
            {
                if ( k * 4 >= FFTHalf )
                    break;
                float hps = mags[k] * mags[k * 2] * mags[k * 3] * mags[k * 4];
                if ( hps > best_m )
                {
                    best_m = hps;
                    bin_m = k;
                }
            }
            float hz_m = static_cast<float>( bin_m ) * static_cast<float>( frame.sampleRate )
                         / static_cast<float>( FFTSize );
            float norm_m = ( std::log2( hz_m + 1.f ) - std::log2( 61.f ) )
                           / ( std::log2( 1201.f ) - std::log2( 61.f ) );
            norm_m = std::max( 0.f, std::min( norm_m, 1.f ) );
            m_voiceMel += 0.05f * ( voicing( bin_lo2, bin_hi, best_m ) - m_voiceMel );
            m_melVoiced = m_melVoiced ? m_voiceMel > 7.f : m_voiceMel > 10.f;
            // The uniform follows the tune smoothly while one sounds and holds otherwise (no jump for a picture);
            // the ring gets the note itself: the median of the last five raw pitches (a step, not a glissando),
            // or 0 while no melody sounds (a pen-up for the trace).
            if ( m_melVoiced )
            {
                m_sMelody = 0.97f * m_sMelody + 0.03f * norm_m;
                m_melodyRaw[m_melodyRawIdx] = norm_m;
                m_melodyRawIdx = ( m_melodyRawIdx + 1 ) % 5;
                float sorted[5];
                std::copy( m_melodyRaw, m_melodyRaw + 5, sorted );
                std::nth_element( sorted, sorted + 2, sorted + 5 );
                m_melodyNote = std::max( 0.03f, sorted[2] );
            }
            else
                m_melodyNote = 0.f;
        }
    }

    // ---- Delta-pitch: melodic activity (rate of dominant-pitch change) ----
    float d_pitch = std::fabs( m_sPitch - m_prevPitch );
    m_prevPitch = m_sPitch;
    m_sDeltaPitch = 0.85f * m_sDeltaPitch + 0.15f * std::min( d_pitch * 25.f, 1.f );

    frame.out.dominantPitch = m_sPitch;
    frame.out.melodyPitch = m_sMelody;
    frame.out.melodyConf = std::clamp( ( m_voiceMel - 7.f ) / 3.f, 0.f, 1.f );
    frame.out.melodyNote = m_melodyNote;
    frame.out.deltaPitch = m_sDeltaPitch;
}
