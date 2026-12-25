//---------------------------------------------------------------------------
//                              AudioDsp
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  The two pieces of signal processing that several stages of the audio analysis share: the FFT and the one-pole
 *  low-pass.
 *
 *  @author René Weller
 */

#ifndef AUDIODSP_H
#define AUDIODSP_H

/**  In-place radix-2 FFT, forward (Cooley-Tukey, decimation in time).
 *
 * @param re  Real parts, @p n of them: the windowed samples; receives those of the transform X[0..n-1]. (in,out)
 * @param im  Imaginary parts: zero for real samples; receives those of the transform. (in,out)
 * @param n   Length; must be a power of two. (in)
 *
 * The magnitude of bin k is sqrt( re[k]^2 + im[k]^2 ), its frequency k * sampleRate / n.  A real signal's spectrum is
 * conjugate-symmetric, X[n-k] = conj( X[k] ), so only the bins 0..n/2 say something.
 **/
void radix2fft( float *re, float *im, int n );

/**  Coefficient of a one-pole low-pass for a cutoff and a sample rate.
 *
 * @param cutoffHz    Cutoff frequency in Hz. (in)
 * @param sampleRate  Sample rate in Hz. (in)
 *
 * @return
 *   a = exp( -2 pi cutoff / rate ), for y[n] = a * y[n-1] + ( 1 - a ) * x[n]; the larger, the slower.
 **/
float onePole( float cutoffHz, int sampleRate );

#endif // AUDIODSP_H
