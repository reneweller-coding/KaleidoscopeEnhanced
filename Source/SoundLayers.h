//---------------------------------------------------------------------------
//                              SoundLayers
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  The layers a sound is made of, learnt from its last forty seconds.
 *
 *  @author René Weller
 */

#ifndef SOUNDLAYERS_H
#define SOUNDLAYERS_H

#include "AudioFrame.h"

/**  Takes the sound apart into five layers that come and go, and says how loud, how bright and how tonal each is.
 *
 * A listener: nothing in the analysis reads what it finds.
 *
 * Fixed bands cut a pad in two and add a bass to a drum.  Here the layers are learnt: the last forty seconds, four
 * spectra a second in 40 bands (dB over each band's own floor), are written as the sum of five spectra times five
 * levels, none of them negative (non-negative matrix factorisation), and every quarter of a second one sweep of HALS
 * (Cichocki and Phan 2009) improves on the last.  Because it goes on from where it stood, a layer keeps its number as
 * long as it lives.  One that carries nothing, or says the same as another, fades out and is born again where the
 * others leave most of the sound unexplained.
 *
 * In:  AudioFrame::longRe, longIm, longNew (HarmonyTracker).
 * Out: published: soundLayerLevel, soundLayerBright, soundLayerTonal, the first #Layers places of each.
 **/
class SoundLayers
{
public:
    static constexpr int Layers = 5; ///< Of the AudioFeatures::SoundLayerPlaces.

    /** Five layers side by side over the spectrum. */
    SoundLayers() { reset(); }
    /**  Listens to one block.
     *
     * @param frame  The block, after HarmonyTracker. (in,out)
     **/
    void process( AudioFrame &frame );
    /** A new song: the layers fade out and are learnt anew. */
    void newSong() { m_restart = true; }

private:
    static constexpr int   Bands = 40;      ///< Bands of a spectrum, on a log scale ...
    static constexpr float LowHz = 40.f;    ///< ... from here ...
    static constexpr float HighHz = 8000.f; ///< ... to here.
    static constexpr int   Rows = 160;      ///< Spectra kept: forty seconds.
    static constexpr float RowSecs = 0.25f; ///< Seconds of sound in one.
    static constexpr int   LongBins = 4096; ///< Bins of the long spectrum.

    /** Forgets everything. */
    void reset();
    /**  A band's lower edge.
     *
     * @param band  The band, 0..Bands. (in)
     *
     * @return
     *   Hz.
     **/
    static float edge( int band );
    /**  An amplitude in dB, no lower than 60 under the loudest band.
     *
     * @param amplitude  The amplitude. (in)
     *
     * @return
     *   dB.
     **/
    float dB( float amplitude ) const;
    /**  The product of two spectra.
     *
     * @param u  One, Bands values. (in)
     * @param v  The other. (in)
     *
     * @return
     *   Their inner product.
     **/
    static float dot( const float *u, const float *v );
    /**  How much each layer's spectrum has in common with each other's.
     *
     * @param gram  The inner products. (out)
     **/
    void grams( float ( &gram )[Layers][Layers] ) const;
    /**  Sweeps of coordinate descent for the levels that explain one spectrum best, none negative.
     *
     * @param gram    grams()'s result. (in)
     * @param right   The spectrum times each layer's. (in)
     * @param levels  The levels: where to begin, and the result. (in,out)
     * @param sweeps  How many. (in)
     **/
    static void solve( const float ( &gram )[Layers][Layers], const float *right, float *levels, int sweeps );
    /**  A quarter of a second is over: one step of learning.
     *
     * @param hz  Width of a bin of the long spectrum. (in)
     **/
    void learn( float hz );
    /** The spectra from the levels of all rows, and back to unit length. */
    void improveSpectra();
    /** A layer that carries nothing, or the same as another one, fades out and is born where the sound is unexplained.
     */
    void renew();
    /**  Gives a layer the strongest stretch of what the others leave over.
     *
     * @param layer  The layer. (in)
     **/
    void bear( int layer );
    /**  How much each band is made of tones: they stand out of their neighbourhood in the long spectrum, noise does
     * not.
     *
     * @param hz  Width of a bin of the long spectrum. (in)
     **/
    void measureTones( float hz );
    /**  Where each layer lies, how tonal it is, and the range of its level.
     *
     * @param row  The newest row. (in)
     **/
    void describe( int row );

    // ---- the sound ----
    float m_sum[Bands];     ///< The running row: the bands' amplitudes, summed.
    int   m_parts;          ///< Spectra in it.
    float m_secs;           ///< Seconds in it.
    float m_fast[Bands];    ///< The bands over a tenth of a second.
    float m_top;            ///< The loudest band's amplitude, sinking over a minute.
    float m_long[LongBins]; ///< The long spectrum's power over about a second.
    float m_tones[Bands];   ///< measureTones()'s result, 0..1.
    // ---- the last forty seconds ----
    float m_rows[Rows][Bands];    ///< The bands in dB (ring).
    float m_over[Rows][Bands];    ///< The same over each band's floor.
    float m_levels[Layers][Rows]; ///< Each layer's level in them.
    float m_floor[Bands];         ///< Each band's floor: its 5th percentile, dB.
    int   m_row;                  ///< Next row.
    int   m_count;                ///< Rows filled.
    // ---- the layers ----
    float m_spectrum[Layers][Bands]; ///< What a layer sounds like, unit length.
    float m_now[Layers];             ///< Its level now, dB times unit spectrum.
    float m_low[Layers];             ///< The level's 10th percentile ...
    float m_high[Layers];            ///< ... and its 92nd: its own range.
    float m_shown[Layers];           ///< Its level in that range, 0..1.
    float m_alive[Layers];           ///< How far it has faded in, 0..1.
    float m_bright[Layers];          ///< See AudioFeatures::soundLayerBright.
    float m_tonal[Layers];           ///< See AudioFeatures::soundLayerTonal.
    float m_weak[Layers];            ///< Seconds for which it has not been worth its place.
    bool  m_leaving[Layers];         ///< It fades out.
    bool  m_born[Layers];            ///< It is new: its range and place are taken over, not eased.
    float m_patience;                ///< How much longer than at first a layer may be weak: grows with every birth.
    float m_sinceBirth;              ///< Seconds since the last one.
    bool  m_restart = false;         ///< A new song has begun: fade out, then forget.
};

#endif // SOUNDLAYERS_H
