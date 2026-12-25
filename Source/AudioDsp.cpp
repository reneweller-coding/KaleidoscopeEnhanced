/*****************************************************************************\
 *                              AudioDsp
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Implementation of the FFT and the one-pole low-pass of the audio analysis.
 *
 *  @author René Weller
 */

#include "AudioDsp.h"

#include <cmath>
#include <utility>

void radix2fft( float *re, float *im, int N )
{
    // ---- Bit-reversal permutation ----
    // Reorders the input array so the butterfly passes work correctly.
    for ( int i = 1, j = 0; i < N; ++i )
    {
        int bit = N >> 1;
        for ( ; j & bit; bit >>= 1 )
            j ^= bit;
        j ^= bit;
        if ( i < j )
        {
            std::swap( re[i], re[j] );
            std::swap( im[i], im[j] );
        }
    }

    // ---- Butterfly stages ----
    // len doubles each iteration: 2 → 4 → 8 → … → N.
    // Each stage computes the DFT of sub-sequences of length len using
    // the DFT results of sub-sequences of length len/2 (Cooley-Tukey).
    for ( int len = 2; len <= N; len <<= 1 )
    {
        const float ang = -2.f * 3.14159265358979f / static_cast<float>( len ); // negative: forward FFT
        const float w_re = std::cos( ang );                                     // twiddle factor increment (real)
        const float w_im = std::sin( ang );                                     // twiddle factor increment (imag)

        for ( int i = 0; i < N; i += len )
        {
            float cur_re = 1.f, cur_im = 0.f; // current twiddle = W^0 = 1
            for ( int j = 0; j < len / 2; ++j )
            {
                // Butterfly:  (u, v) → (u + W^j·v,  u - W^j·v)
                const float u_re = re[i + j];
                const float u_im = im[i + j];
                // W^j · x[i+j+len/2]  (complex multiply)
                const float v_re = re[i + j + len / 2] * cur_re
                                   - im[i + j + len / 2] * cur_im;
                const float v_im = re[i + j + len / 2] * cur_im
                                   + im[i + j + len / 2] * cur_re;
                re[i + j] = u_re + v_re;
                im[i + j] = u_im + v_im;
                re[i + j + len / 2] = u_re - v_re;
                im[i + j + len / 2] = u_im - v_im;
                // Advance twiddle factor:  cur *= W  (complex multiply)
                const float next_re = cur_re * w_re - cur_im * w_im;
                cur_im = cur_re * w_im + cur_im * w_re;
                cur_re = next_re;
            }
        }
    }
}

float onePole( float cutoffHz, int sampleRate )
{
    return std::exp( -2.f * 3.14159265f * cutoffHz / static_cast<float>( sampleRate ) );
}
