//---------------------------------------------------------------------------
//                              SpectrumAnalysis
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  The spectrum of the music, block by block: FFT, 32 bands, what is new in them (the onset functions) and the shape's
 *  descriptors.
 *
 *  @author René Weller
 */

#ifndef SPECTRUMANALYSIS_H
#define SPECTRUMANALYSIS_H

#include "AudioFrame.h"

/**  FFT, bands, onset functions, rolloff, spread, roughness.
 *
 * In:  the block's mono samples.
 * Out: AudioFrame::mags, energy, hold, similarity, bands, bandMax, odf, groupOdf, superFlux, rise, roughRaw;
 *      published: spectrum, spectralRolloff, spectralSpread, roughness.
 **/
class SpectrumAnalysis
{
public:
    /** Computes the FFT's window. */
    SpectrumAnalysis();
    /**  Analyses the last 43 ms.
     *
     * @param frame  The block. (in,out)
     **/
    void process( AudioFrame &frame );

private:
    static constexpr int FFTSize = AudioFrame::FFTSize; ///< Window of the FFT: 2048 samples.
    static constexpr int FFTHalf = AudioFrame::FFTHalf; ///< Its bins.

    /**  The FFT: magnitudes, energy, whether there is sound at all, similarity to the last spectrum.
     *
     * @param frame  The block. (in,out)
     **/
    void transform( AudioFrame &frame );
    /**  The 32 bands.
     *
     * @param frame  The block, after transform(). (in,out)
     **/
    void bands( AudioFrame &frame );
    /**  What is new in the spectrum: the onset functions.
     *
     * @param frame  The block, after bands(). (in,out)
     **/
    void onsets( AudioFrame &frame );
    /**  The descriptors of the spectrum's shape: rolloff, spread, roughness.
     *
     * @param frame  The block, after transform(). (in,out)
     **/
    void shape( AudioFrame &frame );

    // ---- FFT (radix-2 Cooley-Tukey, real-valued audio input) ----
    float m_ringBuf[FFTSize] = {}; ///< Circular buffer of most-recent mono samples, feeding the FFT window.
    int   m_ringWrite = 0;         ///< Next write index in #m_ringBuf.

    float m_fftRe[FFTSize] = {};    ///< Real-part working buffer (in-place FFT input/output).
    float m_fftIm[FFTSize] = {};    ///< Imaginary-part working buffer (zero before FFT).
    float m_fftWin[FFTSize] = {};   ///< Precomputed Hann window coefficients (filled in the constructor).
    float m_prevMags[FFTHalf] = {}; ///< Magnitude spectrum from the previous frame (for the similarity).

    // ---- Is there sound? ----
    float m_magRef = 0.f;  ///< The frame's spectral energy, followed up within 0.2 s and down over 5 s: what
                           ///< "there is sound" is measured against (AudioFrame::hold).
    float m_magPrev = 0.f; ///< The frame's spectral energy one block ago (AudioFrame::hold: a collapse holds too).

    // ---- The 32 bands ----
    /** 32-band log-spaced spectrum for the analyzer effects (self-normalised); see AudioFeatures::spectrum. */
    float m_sSpectrum[AudioFeatures::SpectrumBands] = {};
    float m_specRef = 1e-4f; ///< Decaying-peak reference for #m_sSpectrum auto-scaling.

    // ---- Onset functions ----
    /** Per-band peak-hold reference (~650 ms release) of AudioFrame::odf. */
    float m_bandRef32[AudioFeatures::SpectrumBands] = {};
    float m_sfPrev[FFTHalf] = {}; ///< Previous frame's log-compressed magnitudes: SuperFlux compares with them.

    // ---- Shape ----
    float m_sRolloff = 0.5f;  ///< Smoothed spectral rolloff (fraction of Nyquist, 0..1); see
                              ///< AudioFeatures::spectralRolloff.
    float m_sSpread = 0.f;    ///< Smoothed spectral spread, normalised by 5 kHz; see AudioFeatures::spectralSpread.
    float m_sRoughness = 0.f; ///< Smoothed sensory dissonance (Sethares); see AudioFeatures::roughness.
};

#endif // SPECTRUMANALYSIS_H
