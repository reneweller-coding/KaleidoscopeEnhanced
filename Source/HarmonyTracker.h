//---------------------------------------------------------------------------
//                              HarmonyTracker
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  The music's harmony: the twelve pitch classes, key and mode, how strongly the harmony changes, and its colour.
 *
 *  @author René Weller
 */

#ifndef HARMONYTRACKER_H
#define HARMONYTRACKER_H

#include "AudioFrame.h"

#include <vector>

/**  Chroma, key clarity, mode, harmonic change, hue.
 *
 * In:  the block's mono samples (the chroma has its own, longer FFT).
 * Out: AudioFrame::chroma; published: chroma (smoothed), keyClarity, musicalMode, harmonicChange, chromaHue.
 **/
class HarmonyTracker
{
public:
    /** Allocates the chroma's FFT and computes its window. */
    HarmonyTracker();
    /**  Listens to one block.
     *
     * @param frame  The block. (in,out)
     **/
    void process( AudioFrame &frame );

private:
    /**  Which key explains the chroma, how well, and whether it is major or minor (Krumhansl and Kessler 1982).
     *
     * @param frame  The block. (in,out)
     **/
    void key( AudioFrame &frame );
    /**  How far the harmony has moved in the last 400 ms (HCDF, Harte 2006).
     *
     * @param frame  The block. (in,out)
     **/
    void change( AudioFrame &frame );
    /**  The harmony's colour: the chroma's place on the circle of fifths.
     *
     * @param frame  The block. (in,out)
     **/
    void hue( AudioFrame &frame );

    // ---- the chroma's own, longer FFT (computeChroma()) ----
    /** Window of the chroma's FFT: 8192 samples, 5.9 Hz a bin at 48 kHz (the 2048-point FFT's 23 Hz bin is wider
     * than a semitone below ~400 Hz, and filed a C major triad in octave 3 as C#, F#, A#).
     **/
    static constexpr int ChromaFFT = 8192;
    std::vector<float>   m_chromaRing;    ///< The last ChromaFFT mono samples, circular (on the heap: an analyzer may
                                          ///< live on the stack).
    int                m_chromaWrite = 0; ///< Next write index in m_chromaRing.
    std::vector<float> m_chromaRe;        ///< FFT working buffer, real part.
    std::vector<float> m_chromaIm;        ///< FFT working buffer, imaginary part.
    std::vector<float> m_chromaWin;       ///< Hann window of ChromaFFT points.
    int                m_chromaBlock = 0; ///< Blocks since the last chroma FFT (it runs every 4th, 40 ms).
    /**  The chroma of the last ChromaFFT samples, into AudioFrame::chroma.
     *
     * @param frame  The block: its sample rate, and where the chroma goes. (in,out)
     *
     * Spectral peaks from 55 Hz to 5 kHz (within 40 dB of the strongest), their frequency interpolated
     * parabolically on the log magnitude, their weight mildly compressed (log(1 + 10 * amplitude); on the chord
     * track 1, 10, 30 and 100 measured alike), each spread over its two nearest pitch classes with a cos^2 window of
     * 4/3 semitones (HPCP, Gomez 2006).  Peaks instead of every bin: the old sum filed every bin's leakage and noise
     * into a class, and the number of bins per class ran from 12 (E) to 25 (C#).
     **/
    void  computeChroma( AudioFrame &frame );
    float m_smoothedChroma[12] = {}; ///< Smoothed 12-bin chroma vector (C .. B), L1-normalised.

    // ---- key and mode ----
    float m_sKeyClarity = 0.f; ///< Smoothed key clarity (Krumhansl-Kessler best-vs-mean); see
                               ///< AudioFeatures::keyClarity.
    float m_sMode = 0.5f;      ///< Smoothed musical mode, 0 = minor/dark .. 1 = major/bright; see
                               ///< AudioFeatures::musicalMode.

    // ---- harmonic change ----
    static const int HcdfSpan = 40; ///< HCDF compares the tonal centroid with the one this many blocks ago (400 ms).
    float m_hcdfChroma[12] = {};    ///< The chroma behind HCDF: L1-normalised, smoothed over ~0.4 s (a kick or a
                                    ///< passing note averages out, a chord stays).
    /// Scale of the HCDF distance to ~0..1, calibrated on Tools/make_chord_wav.py: 3.3 for the old all-bins
    /// chroma; 1.3 since the peak chroma of 16.10.2026 (24 of 38 changes seen, 4 false alarms; 3.3 saturated it).
    static constexpr float HcdfGain = 1.3f;
    float m_tonalRing[HcdfSpan][6] = {}; ///< The last HcdfSpan Harte 6-D tonal centroids (ring, for HCDF).
    int                    m_tonalPos = 0;                ///< Next write slot of m_tonalRing (its oldest entry).
    int                    m_tonalFill = 0;               ///< Entries of m_tonalRing written so far (up to HcdfSpan).
    float m_sHCDF = 0.f; ///< Smoothed harmonic change detection function; see AudioFeatures::harmonicChange.

    // ---- hue ----
    /** Smoothed chroma-hue VECTOR (cosine component).
     *
     * Smoothing the vector (not the angle) lets the harmony→hue drift slowly
     * without the angle jumping across the colour-wheel wrap-around → no
     * abrupt colour changes.
     **/
    float m_hueCos = 0.f;
    float m_hueSin = 0.f; ///< Smoothed chroma-hue vector (sine component); see #m_hueCos.
};

#endif // HARMONYTRACKER_H
