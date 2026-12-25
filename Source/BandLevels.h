//---------------------------------------------------------------------------
//                              BandLevels
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  The first stage of the audio analysis: how loud the music is, in six bands and as a whole, and what the bands say
 *  about the sound's colour.
 *
 *  @author René Weller
 */

#ifndef BANDLEVELS_H
#define BANDLEVELS_H

#include "AudioFrame.h"

/**  Six bands, level, gain, and the descriptors that need no spectrum.
 *
 * The bands are the differences of adjacent one-pole low-passes:
 *   LP( 60 Hz)               -> sub-bass   (physical rumble, 20-60 Hz)
 *   LP(150 Hz) - LP( 60 Hz)  -> bass       (drone body / kick, 60-150 Hz)
 *   LP(500 Hz) - LP(150 Hz)  -> low mid    (harmonic warmth, 150-500 Hz)
 *   LP(2k  Hz) - LP(500 Hz)  -> mid        (melody / texture, 0.5-2 kHz)
 *   LP(6k  Hz) - LP(2k  Hz)  -> upper mid  (metallic edge, 2-6 kHz)
 *   mono       - LP(6k  Hz)  -> high       (air / shimmer, 6k+ Hz)
 *
 * In:  the block's mono samples; the last block's ambientFactor (the bands' release) and AudioFrame::hold (the
 *      descriptors stand still in silence).
 * Out: AudioFrame::rms, smooth, band, gain; published: the bands' and the whole's level with the gain, rawLevel
 *      without it, bassRel / midRel / trebRel, spectralFlux, fluxVariance, spectralCentroid, sharpness,
 *      spectralFlatness, zeroCrossingRate, logAttackTime.
 **/
class BandLevels
{
public:
    /** A new song: the gain adapts quickly for the next 5 s. */
    void newSong() { m_agcFastBlocks = 500; }

    /**  Measures one block.
     *
     * @param frame  The block. (in,out)
     **/
    void process( AudioFrame &frame );

private:
    /**  Samples to bands: the filters, each band's RMS, its attack and release and its place on the decibel scale; the
     * level of the whole; the zero crossings.
     *
     * @param frame  The block. (in,out)
     **/
    void split( AudioFrame &frame );
    /**  The descriptors that follow from the bands: sharpness, centroid, flatness, attack.
     *
     * @param frame  The block, after split(). (in,out)
     **/
    void describe( AudioFrame &frame );
    /**  The automatic gain, the levels with it, and each register against its own usual level.
     *
     * @param frame  The block, after split(). (in,out)
     **/
    void normalise( AudioFrame &frame );
    /**  How much the bands rise from block to block, and how unevenly.
     *
     * @param frame  The block, after split(). (in,out)
     **/
    void change( AudioFrame &frame );

    // ---- 5 one-pole IIR low-pass filter states (mono) ----
    float m_lp60 = 0.f;  ///< LP filter state at  60 Hz cutoff.
    float m_lp150 = 0.f; ///< LP filter state at 150 Hz cutoff.
    float m_lp500 = 0.f; ///< LP filter state at 500 Hz cutoff.
    float m_lp2k = 0.f;  ///< LP filter state at 2000 Hz cutoff.
    float m_lp6k = 0.f;  ///< LP filter state at 6000 Hz cutoff.

    // ---- Smoothed band energies (one-pole attack/release IIR), linear RMS ----
    float m_sSubBass = 0.f;  ///< Smoothed 20–60 Hz band energy (linear RMS).
    float m_sBass = 0.f;     ///< Smoothed 60–150 Hz band energy (linear RMS); beat detection target.
    float m_sLowMid = 0.f;   ///< Smoothed 150–500 Hz band energy (linear RMS).
    float m_sMid = 0.f;      ///< Smoothed 500–2k Hz band energy (linear RMS).
    float m_sUpperMid = 0.f; ///< Smoothed 2k–6k Hz band energy (linear RMS).
    float m_sHigh = 0.f;     ///< Smoothed 6k+ Hz band energy (linear RMS).

    // ---- Descriptors ----
    float m_prevLevel = 0.f;   ///< Previous overall level (for rise-rate / attack detection).
    float m_attackAccum = 0.f; ///< Smoothed attack sharpness; see AudioFeatures::logAttackTime.
    float m_sZCR = 0.f;        ///< Smoothed zero-crossing rate; see AudioFeatures::zeroCrossingRate.
    float m_sSFM = 0.f;        ///< Smoothed spectral flatness; see AudioFeatures::spectralFlatness.
    float m_sSharpness = 0.f;  ///< Smoothed Zwicker-style sharpness; see AudioFeatures::sharpness.

    // ---- Automatic gain control ----
    float m_loudnessRef = 0.10f; ///< Slow loudness reference for AGC (keeps visuals volume-independent).
    int   m_agcFastBlocks = 0;   ///< Blocks the gain still adapts quickly after a song began (5 s).

    /** MilkDrop-style relative band levels: instant / slow-average ratio per register (bass / mid / treble), ~1.0 =
     * as loud as usual.
     *
     * The slow EMA (~5 s, #m_relSlow) is the "usual"; the ratio (#m_sRel) is
     * lightly smoothed.
     **/
    float m_relSlow[3] = { 0.2f, 0.2f, 0.2f };
    float m_sRel[3] = { 1.0f, 1.0f, 1.0f }; ///< Smoothed relative band levels; see
                                            ///< AudioFeatures::bassRel/midRel/trebRel.

    // ---- Spectral flux state (6 previous-frame band values) ----
    float m_prevSubBass = 0.f;  ///< Previous block's normalised subBass level (for flux delta).
    float m_prevBass = 0.f;     ///< Previous block's normalised bass level (for flux delta).
    float m_prevLowMid = 0.f;   ///< Previous block's normalised lowMid level (for flux delta).
    float m_prevMid = 0.f;      ///< Previous block's normalised mid level (for flux delta).
    float m_prevUpperMid = 0.f; ///< Previous block's normalised upperMid level (for flux delta).
    float m_prevHigh = 0.f;     ///< Previous block's normalised high level (for flux delta).
    float m_sFlux = 0.f;        ///< Smoothed 6-band spectral-flux accumulator.
    /** Length of #m_fluxHistory: ~1 s of spectral-flux samples. */
    static constexpr int FluxHistLen = 100;
    float m_fluxHistory[FluxHistLen] = {}; ///< Ring of recent spectral-flux values, for the flux-variance
                                           ///< ("restlessness") measure.
    int   m_fluxIdx = 0;                                  ///< Next write index into #m_fluxHistory.
    float m_sFluxVar = 0.f; ///< Smoothed flux variance ("restlessness"); see AudioFeatures::fluxVariance.
};

#endif // BANDLEVELS_H
