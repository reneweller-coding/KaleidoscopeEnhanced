/*****************************************************************************\
 *                              Waveform
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Implementation of the waveform's downsampling.
 *
 *  @author René Weller
 */

#include "Waveform.h"

#include <algorithm>
#include <cmath>

void Waveform::process( AudioFrame &frame )
{
    int write = m_waveWritePos;
    for ( const float mono : frame.mono )
    {
        m_waveRing[write] = mono;
        write = ( write + 1 ) & ( WaveRing - 1 );
    }
    m_waveWritePos = write;

    // ---- Waveform downsample for `audioWave[64]` ----
    // Average the rolling mono ring (oldest -> newest = m_waveWritePos onward)
    // into 64 points; normalise with a decaying |peak| so the wave stays
    // visible at any volume; light temporal smoothing against block jitter.
    const int NP = AudioFeatures::WavePoints;
    const int grp = WaveRing / NP; // 32 samples/point
    float     pts[AudioFeatures::WavePoints];
    float     peak = 1e-4f;
    for ( int p = 0; p < NP; ++p )
    {
        float acc = 0.f;
        int   base = ( m_waveWritePos + p * grp ) & ( WaveRing - 1 );
        for ( int k = 0; k < grp; ++k )
            acc += m_waveRing[( base + k ) & ( WaveRing - 1 )];
        pts[p] = acc / static_cast<float>( grp );
        peak = std::max( peak, std::fabs( pts[p] ) );
    }
    m_waveRef = std::max( m_waveRef * 0.995f, peak );
    m_waveRef = std::max( m_waveRef, 0.02f ); // silence floor
    for ( int p = 0; p < NP; ++p )
    {
        float v = std::max( -1.f, std::min( 1.f, pts[p] / m_waveRef ) );
        m_sWave[p] = 0.35f * m_sWave[p] + 0.65f * v;
    }
    std::copy( m_sWave, m_sWave + NP, frame.out.wave );
}
