/*****************************************************************************\
 *                              StereoImage
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Implementation of the stereo width, the bands per channel and the balance.
 *
 *  @author René Weller
 */

#include "StereoImage.h"
#include "AudioDsp.h"

#include <algorithm>
#include <cmath>

void StereoImage::process( AudioFrame &frame )
{
    // Stereo per-channel 3-band split (low <250 Hz, mid 250-2500 Hz, high >2500 Hz)
    const float a_st_lo = onePole( 250.f, frame.sampleRate );
    const float a_st_hi = onePole( 2500.f, frame.sampleRate );

    float      acc_stereo_side = 0.f, acc_stereo_mid = 0.f; // for stereo width
    float      acc_st_lo[2] = { 0.f, 0.f }, acc_st_mid[2] = { 0.f, 0.f }, acc_st_hi[2] = { 0.f, 0.f };
    const bool stereo = frame.channels >= 2;
    // The block and the filters' states in locals: a member would have to go through memory at every sample.
    const float *const data = frame.data;
    const int          frames = frame.frames, channels = frame.channels;
    float              lp_l[2] = { m_lpStL[0], m_lpStL[1] }, lp_r[2] = { m_lpStR[0], m_lpStR[1] };

    for ( int i = 0; i < frames; ++i )
    {
        // Per-channel samples (R falls back to L for mono → mirrored spectrum).
        const float L = data[i * channels + 0];
        const float R = stereo ? data[i * channels + 1] : L;

        // Stereo width: energy of the side (L-R) vs. mid (L+R) signal.
        if ( stereo )
        {
            float side = 0.5f * ( L - R );
            float mid_s = 0.5f * ( L + R );
            acc_stereo_side += side * side;
            acc_stereo_mid += mid_s * mid_s;
        }

        // Stereo-separated spectrum: cheap 3-band split per channel (2 LPs each).
        lp_l[0] = a_st_lo * lp_l[0] + ( 1.f - a_st_lo ) * L;
        lp_l[1] = a_st_hi * lp_l[1] + ( 1.f - a_st_hi ) * L;
        lp_r[0] = a_st_lo * lp_r[0] + ( 1.f - a_st_lo ) * R;
        lp_r[1] = a_st_hi * lp_r[1] + ( 1.f - a_st_hi ) * R;
        const float lo_l = lp_l[0], mi_l = lp_l[1] - lp_l[0], hi_l = L - lp_l[1];
        const float lo_r = lp_r[0], mi_r = lp_r[1] - lp_r[0], hi_r = R - lp_r[1];
        acc_st_lo[0] += lo_l * lo_l;
        acc_st_mid[0] += mi_l * mi_l;
        acc_st_hi[0] += hi_l * hi_l;
        acc_st_lo[1] += lo_r * lo_r;
        acc_st_mid[1] += mi_r * mi_r;
        acc_st_hi[1] += hi_r * hi_r;
    }
    std::copy( lp_l, lp_l + 2, m_lpStL );
    std::copy( lp_r, lp_r + 2, m_lpStR );
    const float inv = ( frames > 0 ) ? 1.f / static_cast<float>( frames ) : 0.f;

    // ---- Stereo width: RMS(side) / (RMS(mid) + RMS(side)) ----
    float raw_width = 0.f;
    if ( acc_stereo_mid > 1e-9f )
    {
        float rms_side = std::sqrt( acc_stereo_side * inv );
        float rms_mid = std::sqrt( acc_stereo_mid * inv );
        raw_width = rms_side / ( rms_mid + rms_side + 1e-6f );
    }
    m_sStereoWidth = 0.90f * m_sStereoWidth + 0.10f * std::min( raw_width * 2.f, 1.f );

    // ---- Stereo per-channel band levels (AGC-normalised, lightly smoothed) ----
    {
        auto sm_ch = []( float &s, float v )
        { s = 0.7f * s + 0.3f * v; };
        for ( int ch = 0; ch < 2; ++ch )
        {
            sm_ch( m_sStBand[ch][0], std::min( std::sqrt( acc_st_lo[ch] * inv ) * frame.gain, 1.f ) );
            sm_ch( m_sStBand[ch][1], std::min( std::sqrt( acc_st_mid[ch] * inv ) * frame.gain, 1.f ) );
            sm_ch( m_sStBand[ch][2], std::min( std::sqrt( acc_st_hi[ch] * inv ) * frame.gain, 1.f ) );
        }
    }

    // ---- Stereo balance (plan 26.11.2026, I2): where the weight of the sound sits, -1 left .. +1 right ----
    // The band levels above follow every hit (about 30 ms); a picture that leans left or right with them flickers.
    // The balance averages the channels' energy difference and their sum over about a second, so a loud block
    // weighs more than a quiet one, and in silence both fade together towards the centre.
    {
        const float el = ( acc_st_lo[0] + acc_st_mid[0] + acc_st_hi[0] ) * inv;
        const float er = ( acc_st_lo[1] + acc_st_mid[1] + acc_st_hi[1] ) * inv;
        const float k = 1.f
                        - std::exp( -static_cast<float>( frame.frames )
                                    / static_cast<float>( std::max( frame.sampleRate, 1 ) ) );
        m_balNum += ( ( er - el ) - m_balNum ) * k;
        m_balDen += ( ( er + el ) - m_balDen ) * k;
        if ( m_balDen < 1e-20f ) // no denormals after a long silence
            m_balNum = m_balDen = 0.f;
        // A second, plain stage (about 0.6 s) on the ratio: when the drums come in 20 dB louder, the energy-weighted
        // averages swing within one 50-ms step (measured: 0.37 on the screening music with the lead panned left).
        const float k2 = 1.f
                         - std::exp( -static_cast<float>( frame.frames )
                                     / ( 0.6f * static_cast<float>( std::max( frame.sampleRate, 1 ) ) ) );
        m_balSmooth += ( std::clamp( m_balNum / ( m_balDen + 1e-10f ), -1.f, 1.f ) - m_balSmooth ) * k2;
    }

    frame.out.stereoWidth = m_sStereoWidth;
    frame.out.stereoLowL = m_sStBand[0][0];
    frame.out.stereoMidL = m_sStBand[0][1];
    frame.out.stereoHighL = m_sStBand[0][2];
    frame.out.stereoLowR = m_sStBand[1][0];
    frame.out.stereoMidR = m_sStBand[1][1];
    frame.out.stereoHighR = m_sStBand[1][2];
    frame.out.stereoBalance = m_balSmooth;
}
