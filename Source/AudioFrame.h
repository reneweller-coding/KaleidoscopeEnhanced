//---------------------------------------------------------------------------
//                              AudioFrame
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  One block of audio on its way through the analysis: its samples, what the stages have measured, and the
 *  AudioFeatures it will publish.  AudioAnalyzer::processBlock() hands it from stage to stage, and at the end to the
 *  listeners.
 *
 *  A stage is a class of its own, free of Qt and OpenGL, that keeps the state it needs between blocks and has one
 *  function that matters, process( AudioFrame & ).  Its inputs are the fields it reads here, its outputs the ones it
 *  writes: what other stages work with lies in the frame itself, what the shaders get in AudioFrame::out.
 *
 *  @author René Weller
 */

#ifndef AUDIOFRAME_H
#define AUDIOFRAME_H

#include "AudioFeatures.h"

#include <cstddef>
#include <vector>

/**  One analysis block (about 10 ms) and everything known about it.
 *
 * The analyser keeps one frame for its whole life, and nothing in it is cleared between blocks.  A stage that runs
 * before the one that writes a value therefore finds the value of the block before -- the analysis feeds back into
 * itself in a dozen places (a beat is judged by how ambient the music was a moment ago), and every place that reads
 * such a value says "the last block's".  Do not move a stage without looking for these words: the order of
 * processBlock() is part of the result.
 **/
struct AudioFrame
{
    /** Length of the spectrum's FFT: 2048 samples, 43 ms and 23.4 Hz a bin at 48 kHz.  A power of two. */
    static constexpr int FFTSize = 2048;
    /** Bins of the FFT of a real signal (FFTSize / 2 + 1). */
    static constexpr int FFTHalf = FFTSize / 2 + 1;
    /** The six bands of BandLevels: indices into #rms, #smooth and #band. */
    enum Band
    {
        SubBass,  ///< 20-60 Hz, sub-bass rumble.
        Bass,     ///< 60-150 Hz, the kick and a drone's body.
        LowMid,   ///< 150-500 Hz, harmonic warmth.
        Mid,      ///< 500-2k Hz, melody and texture.
        UpperMid, ///< 2k-6k Hz, metallic and scraping.
        High,     ///< 6k Hz and up, air and shimmer.
        BandCount ///< Their number.
    };

    // ---- the block itself (begin()) ----
    const float       *data = nullptr;     ///< Its samples, interleaved; valid only while the block is processed.
    int                frames = 0; ///< Sample frames in it: 480 offline (10 ms at 48 kHz), live what WASAPI hands over.
    int                channels = 0;       ///< Channels of #data, 1 or 2.
    int                sampleRate = 48000; ///< In Hz, 44100 or 48000 (AudioAnalyzer::ingest() halves higher ones).
    std::vector<float> mono;               ///< Its samples mixed to one channel, #frames of them.
    float              seconds = 0.f;      ///< Its length: the time step of everything that counts in seconds.
    double             time = 0.0;         ///< Seconds analysed so far, this block included.
    bool               newSong = false;    ///< A new song began with this block (AudioAnalyzer::beginSong()).

    // ---- BandLevels ----
    float rms[BandCount] = {};    ///< The bands' level in this block alone, linear.
    float smooth[BandCount] = {}; ///< The same with attack and release, linear.
    float band[BandCount] = {};   ///< #smooth in decibels, -60..0 dB mapped to 0..1, before the gain.
    float gain = 1.f;             ///< The automatic gain that makes the published levels independent of the volume.

    // ---- BeatDetector ----
    float onsetRate = 0.f;   ///< Onsets a second (leaky, ~3 s): how percussive the music is.
    bool  wasSilent = false; ///< It has been silent long enough for a new track to begin.

    // ---- BeatGrid ----
    float rhythm = 0.f; ///< How rhythmic, 0..1, before a tapped tempo or an external clock raises the published one.
    float odfEnvMean = 0.f; ///< Mean of the onset function over ~4 s (diagnostics: KALEIDO_SPEECH_DEBUG).
    float odfEnvStd = 0.f;  ///< Its standard deviation (the same).

    // ---- SpectrumAnalysis ----
    float mags[FFTHalf] = {}; ///< Magnitudes of the FFT of the last #FFTSize samples; a sine of amplitude A peaks at A
                              ///< * FFTSize / 4.
    float energy = 0.f;                             ///< Their sum of squares.
    float hold = 1.f;       ///< How far a spectral descriptor may follow its raw value: 1 with sound, 0 in silence.
    float similarity = 1.f; ///< This spectrum against the last one's: ~0.8 held notes, ~0.3 a beat (leaky).
    float bands[AudioFeatures::SpectrumBands] = {}; ///< 32 bands, 40 Hz to 16 kHz on a log scale: their RMS magnitude,
                                                    ///< linear.
    float bandMax = 0.f;                            ///< The loudest of them.
    float odf = 0.f;       ///< Onset function: how far the bands rise above their own recent peaks.
    float superFlux = 0.f; ///< Onset function of the tempo: SuperFlux, the rise of the log spectrum.
    float groupOdf[3] = {};                         ///< #odf of the kick's, the snare's and the hat's bands alone.
    float rise[3] = {};                             ///< The rise of the log spectrum since the last block, a bin's
                                                    ///< mean, 35-150, 300-2500 and 7k-14k Hz: kick, snare, hats.
    float roughRaw = 0.f; ///< Roughness before its measured range is mapped to 0..1 (diagnostics).

    // ---- DrumHits ----
    float hits[3] = {}; ///< Envelopes of the hits in the three band groups (kick, snare, hat), 0..1, decaying.

    // ---- HarmonyTracker ----
    float        chroma[12] = {};  ///< The twelve pitch classes (C .. B, sum 1) as measured last, unsmoothed.
    const float *longRe = nullptr; ///< The long spectrum (8192 samples, Hann), real part: made every fourth block.
    const float *longIm = nullptr; ///< Its imaginary part.
    bool         longNew = false;  ///< It was made in this block.

    /** What the block publishes.  A field keeps its value until its stage writes it again, as everything here. */
    AudioFeatures out;

    /**  Takes a new block in: its samples, their mono mix, its length and the clock.
     *
     * @param samples   Interleaved samples. (in)
     * @param count     Sample frames. (in)
     * @param channelCount  Channels per frame. (in)
     * @param rate      Sample rate in Hz. (in)
     **/
    void begin( const float *samples, int count, int channelCount, int rate )
    {
        data = samples;
        frames = count;
        channels = channelCount;
        sampleRate = rate;
        seconds = static_cast<float>( frames ) / static_cast<float>( rate > 1 ? rate : 1 );
        time += static_cast<double>( frames ) / static_cast<double>( rate > 1 ? rate : 1 );
        newSong = false;
        mono.resize( static_cast<size_t>( frames ) );
        for ( int i = 0; i < frames; ++i )
        {
            float sum = 0.f;
            for ( int c = 0; c < channels; ++c )
                sum += data[i * channels + c];
            mono[i] = sum / static_cast<float>( channels );
        }
    }
};

#endif // AUDIOFRAME_H
