//---------------------------------------------------------------------------
//                              PresentPass
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  Final present/composite pass: photosensitivity limiter, GPU auto-exposure, bloom, and Present.frag (upscale,
 *  mood grade, virtual camera, stereo reprojection, title reveal, lyrics/artist overlays, time-direction effects).
 *
 *  @author René Weller
 */

#ifndef PRESENTPASS_H
#define PRESENTPASS_H

// Final present pass, split out of RenderPipeline (refactor 3/4, part b).
//
// Tasks (unchanged from the old tail of paint()):
//  - photosensitivity limiter: the mean frame luminance (coarse mip, read back
//    only every 3rd frame) limits how fast the OVERALL brightness may rise
//    (~2.0 luma/s); the scale can only darken, never brighten.
//  - GPU percentile auto-exposure (CfxHistogram.comp -> SSBO binding point 3,
//    read by Present.frag directly - no CPU sync).
//  - two-pass Gaussian bloom at quarter resolution.
//  - Present.frag: upscale from render to display resolution, mood grade,
//    virtual camera, stereo reprojection, light show, CAS sharpening,
//    blackout/break/fade dimming and the title reveal.
//
// Fail-safe as always: if the setup fails, ready() stays false and the
// caller renders the combine result straight to the screen.
//
// Qt-free (a RendererCore building block): the title is handed over as
// finished RGBA pixels (the Qt text rendering stays with the caller).

#include "glcore.h"
#include "AudioFeatures.h"
#include "MusicLight.h"

/** @class PresentPass
 *
 * The final present/composite stage of the render pipeline.
 *
 * PresentPass owns everything that used to live at the tail of
 * RenderPipeline::paint(): the photosensitivity brightness limiter, the GPU
 * percentile auto-exposure compute pass, a two-pass quarter-resolution
 * Gaussian bloom, a frame-history ring (for time-echo/rewind), and finally
 * Present.frag itself, which upscales the render-resolution result to
 * display resolution while applying the mood grade, virtual camera, stereo
 * reprojection, CAS sharpening, title reveal, and lyrics/artist overlays.
 * setup() is idempotent and fail-safe: if any part of it fails, ready()
 * stays false and the caller is expected to render the combine result
 * straight to the screen instead of calling run(). The class is Qt-free (a
 * RendererCore building block) — the title/lyrics/artist images arrive as
 * already-rendered RGBA pixel buffers; Qt text rendering stays with the
 * caller.
 **/
class PresentPass
{
public:
    /**  Spatial spread of the last measured frame (0 = flat surface).
     *
     * @return
     *   Spatial spread of the last measured frame (0 = flat surface).
     *
     * Falls out of the exposure's existing 64-pixel readback, so it costs
     * nothing.  A live number for the one question a rendered scan takes
     * four minutes to answer: is this scene showing anything at all?
     **/
    float liveStructure() const
    {
        m_liveWanted = true;
        return m_liveStd;
    }
    /**  The slewed blackout level the picture is dimmed by.
     *
     * @return
     *   0 = lit, 1 = black.
     **/
    float blackLevel() const { return m_blackSmooth; }
    /**  Asks for (or stops) the picture's mean colour, read from the top mip without a stall (OSC /color/mean).
     *
     * @param on  Whether it is wanted. (in)
     **/
    void setMeanColourWanted( bool on ) { m_wantMean = on; }
    /**  The picture's mean colour as last read: the scene's picture before grade and blackout, 6..12 frames old.
     *
     * @param rgb  The colour, 0..1 per channel (black until the first read). (out)
     *
     * @return
     *   True once a colour has been read.
     **/
    bool meanColour( float rgb[3] ) const
    {
        for ( int i = 0; i < 3; ++i )
            rgb[i] = m_mean[i];
        return m_meanKnown;
    }
    /**  Asks for (or stops) the picture guard's tiny picture (PictureGuard.h): the mip whose long side is at most
     * GuardSide texels, read like the mean colour -- into one of two pixel-pack buffers every 6th frame, mapped 12
     * frames later, so nothing waits.
     *
     * @param on  Whether it is wanted. (in)
     **/
    void setGuardWanted( bool on ) { m_wantGuard = on; }
    /** The guard's sample: the longest side of the mip it reads, in texels. */
    static const int GuardSide = 16;
    /**  The guard's newest sample: the scene's picture before exposure, grade and blackout, 6..12 frames old.
     *
     * @param w  Its width in texels. (out)
     * @param h  Its height. (out)
     *
     * @return
     *   The texels, rgb interleaved, 0..1 (w * h of them); null before the first read.
     **/
    const float *guardSample( int &w, int &h ) const
    {
        w = m_guardW;
        h = m_guardH;
        return m_guardSeq ? m_guardRgb : nullptr;
    }
    /**  How many guard samples have come back so far: a new number is a new sample.
     *
     * @return
     *   The count.
     **/
    unsigned guardSeq() const { return m_guardSeq; }
    /**  Asks for (or stops) the continuity watch's picture (ContinuityWatch.h): the mip whose long side is at most
     * WatchSide texels, EVERY frame, through a ring of three pixel-pack buffers -- the one read three frames ago is
     * mapped, so nothing waits.
     *
     * @param on  Whether it is wanted. (in)
     **/
    void setWatchWanted( bool on ) { m_wantWatch = on; }
    /** The watch's sample: the longest side of the mip it reads, in texels (30 x 17 at 1080p). */
    static const int WatchSide = 32;
    /**  The watch's newest sample: the scene's picture before exposure, grade and blackout, three frames old.
     *
     * @param w  Its width in texels. (out)
     * @param h  Its height. (out)
     *
     * @return
     *   The texels, rgb interleaved, 0..1 (w * h of them); null before the first read.
     **/
    const float *watchSample( int &w, int &h ) const
    {
        w = m_watchW;
        h = m_watchH;
        return m_watchSeq ? m_watchRgb : nullptr;
    }
    /**  How many watch samples have come back so far: a new number is a new sample.
     *
     * @return
     *   The count.
     **/
    unsigned watchSeq() const { return m_watchSeq; }
    /**  Mean absolute change against the previous measured frame.
     *
     * @return
     *   Mean absolute change against the previous measured frame.
     **/
    float liveMotion() const
    {
        m_liveWanted = true;
        return m_liveMotion;
    }

    /**  Create the final FBO, the present/bloom shader programs, and the bloom FBOs.
     *
     * @param renderW      Render-resolution width (source resolution, before display upscale). (in)
     * @param renderH      Render-resolution height. (in)
     * @param internalFmt  GL internal format matching the rest of the pipeline's offscreen textures. (in)
     * @param fmt          GL pixel format matching the rest of the pipeline's offscreen textures. (in)
     * @param type         GL pixel data type matching the rest of the pipeline's offscreen textures. (in)
     *
     * Idempotent, safe to call every frame during startup.
     **/
    void setup( int renderW, int renderH,
                GLenum internalFmt, GLenum fmt, GLenum type );

    /**  Resize the final and bloom textures to a new render resolution, without recreating programs.
     *
     * @param renderW      New render-resolution width. (in)
     * @param renderH      New render-resolution height. (in)
     * @param internalFmt  GL internal format (as passed to setup()). (in)
     * @param fmt          GL pixel format (as passed to setup()). (in)
     * @param type         GL pixel data type (as passed to setup()). (in)
     *
     * Only touches textures already allocated by setup().
     **/
    void resize( int renderW, int renderH,
                 GLenum internalFmt, GLenum fmt, GLenum type );

    /**  True once setup() succeeded; run() is a no-op otherwise.
     *
     * @return
     *   True once setup() succeeded; run() is a no-op otherwise.
     **/
    bool ready() const { return m_safetyReady; }
    /**  Combine target: the final FBO (when ready), else the caller must render straight into its default FBO.
     *
     * @return
     *   The intermediate framebuffer object.
     *
     * The intermediate FBO the combine pass should render into when ready() (else render straight to the default
     * FBO).
     **/
    GLuint targetFbo() const
    {
        return m_fboFinal;
    }
    /**  The mipmapped final-frame texture backing targetFbo().
     *
     * @return
     *   The mipmapped final-frame texture backing targetFbo().
     **/
    GLuint finalTex() const { return m_texFinal; }

    // ---- Title reveal ----
    /**  Upload a finished RGBA8 title image and restart the reveal clock.
     *
     * @param rgba  Pointer to tightly packed RGBA8 pixel data. (in)
     * @param w     Image width in pixels. (in)
     * @param h     Image height in pixels. (in)
     **/
    void setTitleImage( const void *rgba, int w, int h );
    /**  Set the title reveal animation style and its per-reveal random seed.
     *
     * @param style  Style index consumed by Present.frag's title-reveal branch. (in)
     * @param seed   Per-reveal random seed forwarded to the shader. (in)
     **/
    void setTitleStyle( int style, float seed )
    {
        m_titleStyle = style;
        m_titleSeed = seed;
    }
    /**  Advance the title reveal clock by wall-clock time (keeps playing through freeze/stop).
     *
     * @param dtWall  Wall-clock seconds elapsed since the last call. (in)
     **/
    void advanceTitle( float dtWall ) { m_titleAge += dtWall; }

    // ---- Lyrics/artist-image overlay (the Qt side delivers finished pixels) ----
    /**  Upload/replace the lyrics overlay image (RGBA8, caller-rendered).
     *
     * @param rgba  Pointer to tightly packed RGBA8 pixel data. (in)
     * @param w     Image width in pixels. (in)
     * @param h     Image height in pixels. (in)
     **/
    void setLyricsImage( const void *rgba, int w, int h );
    /**  Upload/replace the artist-image overlay (RGBA8, caller-rendered).
     *
     * @param rgba  Pointer to tightly packed RGBA8 pixel data. (in)
     * @param w     Image width in pixels. (in)
     * @param h     Image height in pixels. (in)
     **/
    void setArtistImage( const void *rgba, int w, int h );
    /**  Overrides the artist-image corner slot with an EXTERNALLY-owned GL texture (a video frame) instead of the
     * CPU-uploaded m_artistTex, for the music-video PiP feature.
     *
     * @param texId  GL texture id to bind for this and subsequent frames (owned by the caller, e.g. VideoPiP -- NOT
     *               deleted by PresentPass), or 0 to clear the override and fall back to the normal artist-image
     *               texture. (in)
     *
     * Call every frame while a video is active (the id can change frame to frame as the video
     * decoder produces new frames) and with 0 once it stops, so the corner reverts to the
     * ordinary artist-image rotation. Reuses the exact same corner position/blend GLSL in
     * Present.frag (artistTex/artistAlpha/artistAspect) -- from the shader's point of view this
     * is just a different texture, so no shader change was needed.
     **/
    void setArtistExternalTexture( GLuint texId );

    /** Per-frame inputs to run(); everything here still belongs to the pipeline/RenderPipeline's statics, not to
     * PresentPass itself.
     **/
    struct Inputs
    {
        GLuint source = 0;    ///< Finished frame to present (trail-pass output), at render resolution; also what the
                              ///< history ring captures and the limiter measures.
        GLuint targetFbo = 0; ///< Destination FBO for the final upscaled draw (usually the QOpenGLWidget default FBO).
        /** Render (source) width in pixels. */
        int renderW = 0, renderH = 0; ///< Render (source) height in pixels.
        /** Display (destination) width in pixels. */
        int                  displayW = 0, displayH = 0; ///< Display (destination) height in pixels.
        const AudioFeatures *fx = nullptr; ///< Already-gated audio features (bereits gegatete audioFx) driving the mood
                                           ///< grade/beat visuals; run() is a no-op if null.
        float dtFrame = 0.f; ///< Frame delta time in seconds, possibly break-scaled (as before); drives the limiter's
                             ///< per-second rise budget.
        /** True while the scheduler is cross-fading between scenes.
         *
         *  The auto-exposure adapts FAST during a fade and slowly otherwise.
         *  Only the scheduler can supply this: a luminance-based cut detector
         *  is blind to a crossfade by construction (the median moves ~2% per
         *  frame) and would meanwhile misfire on strobes inside one scene.
         **/
        bool sceneFade = false;
        /** True only while the scheduler's cross-fade itself runs (no post-fade tail).
         *
         * Gates the exposure's fast MEASUREMENT: during the tail only the gain may still move fast to finish its walk
         * -- the measurement must already be slow again, or a beat flash landing in the tail yanks the exposure and
         * reads as the scene abruptly dimming a moment after the change.
         **/
        bool sceneFadeStrict = false;
        /** True for exactly ONE frame: the first after a scene fade ends.
         *
         *  The exposure's percentile EMAs snap to this frame's raw values. The
         *  fade-time fast smoothing can only ever track the MIX, and the mix
         *  reaches the new scene's statistics in its very last moment -- left
         *  to the slow standing tau, the measurement then crept toward the new
         *  scene for seconds, and the gain visibly dimmed the picture after the
         *  change (worst arriving from a near-black scene, where the gain sits
         *  pinned). This frame is 100%% the new scene, so its raw percentiles
         *  are the honest measurement.
         **/
        bool expoSnap = false;
        /** Length in seconds of the scene fade that runs or has just ended (its tail), 0 otherwise.
         *
         *  The fast exposure of a fade was made for a cut: the destination is measured from the fade's first frame
         *  and the gain travels at 2 to 2.5 per second, so it has arrived after half a second -- inside a fade of
         *  0.8 s, where everything changes anyway.  A calm preset fades for 8 to 10 s (its floor), and there the
         *  same half second fell on the fade's first moments, with the outgoing scene still filling the frame:
         *  its brightness halved or doubled in a dozen frames (36 -> 17 and 63 -> 120 of 255 in the measured show,
         *  Tools/fade_screen.py, 02.12.2026), and at the fade's end the snap of the measurement and the fast tail
         *  moved it once more (41 -> 54 in four frames).  From 4 s on a fade is no cut: the measurement keeps its
         *  standing pace, the gain its standing rates, and the gain is spread over the time that is left
         *  (fadeLeft) so that it arrives with the fade's end; below 1.5 s everything is as before, in between
         *  the two are blended.
         **/
        float fadeSecs = 0.f;
        float fadeLeft = 0.f; ///< Seconds left of the running scene fade (0 outside one, and in its tail).
        /** During a scene fade: the INCOMING scene's own composite.
         *
         *  The auto-exposure measures this instead of the presented mix while
         *  a fade runs. Measuring the mix cannot work by construction: its
         *  median is dominated by the outgoing scene until the fade's last
         *  moments, so for a bright scene arriving over a dark one the wanted
         *  gain stays pinned at maxGain almost to the end and the whole
         *  correction lands in the final tenth -- fast makes it a visible
         *  crash, slow makes it a visible crawl, and both were reported.
         *  Measuring the destination makes the gain glide across the whole
         *  fade. 0 outside fades (measure in.source as always).
         **/
        unsigned int fadeMeasureTex = 0;
        float        dtWall = 0.f;     ///< Wall-clock frame delta time (drives blackout slew and history-ring cadence).
        double       globalTime = 0.0; ///< The show's seconds.
        float        chasePhase = 0.f; ///< Chase-light phase uniform.
        // Virtual camera (direction layer, computed by the caller)
        float camZoom = 1.f,
              /**< Virtual-camera zoom factor (1 = none), computed by the caller's director layer. */ camRot = 0.f,
              /**< Virtual-camera roll in radians (small). */ camOffX = 0.f,
              /**< Virtual-camera horizontal drift/shake offset in uv units. */ camOffY = 0.f; ///< Virtual-camera
                                                                                               ///< vertical drift/shake
                                                                                               ///< offset in uv units.
        bool  stereoPacked = false; ///< True if the source frame already holds a packed stereo pair.
        int   stereoMode = 0;       ///< Stereo output mode (e.g. off/SBS/TB/anaglyph) forwarded to Present.frag.
        float stereoDepth = 1.f;    ///< Stereo depth/separation strength.
        // Dimming channels
        bool  blackout = false;  ///< VJ blackout ('b') or the rest mode: slewed to full black.
        float dim = 1.f;         ///< The sleep timer's steady dimming, 1 = full brightness .. 0.
        float breakSmooth = 0.f; ///< Smoothed "break" dim amount (music breakdown).
        float fadeOutEnv = 0.f;  ///< Detected song fade-out envelope; dims the picture slightly.
        // Look knobs
        float moodStrength = 1.f;  ///< Scales how far the mood-grade uniforms deviate from neutral.
        float lightShow = 0.f;     ///< Lightshow/chase-lamp intensity uniform.
        bool  strictLight = false; ///< Strict light protection: half the rise rate, lamps and titles without pulses.
        float renderScale = 1.f;   ///< Render-to-display scale factor; drives the CAS sharpening amount when < 1.
        // Lyrics overlay (alpha 0 = off; HlV0 < 0 = no karaoke highlight)
        float lyricsAlpha = 0.f;    ///< Lyrics overlay opacity (0 = off).
        float lyricsScrollV = 0.f;  ///< Lyrics vertical scroll position.
        float lyricsAspect = 1.f;   ///< Lyrics image aspect ratio.
        float lyricsHlV0 = -1.f;    ///< Karaoke highlight band start V (< 0 = no highlight).
        float lyricsHlV1 = -1.f;    ///< Karaoke highlight band end V.
        float lyricsHlProg = 0.f;   ///< Karaoke highlight progress 0..1 across the band.
        float lyricsUScale = 1.f;   ///< Nominal / actual lyrics-texture width (<=1); keeps text size stable when the
                                    ///< texture was widened for an overflowing line.
        float lyricsFocusV0 = -1.f; ///< Vertical band of the line currently being read (-1 = none); the horizontal
                                    ///< marquee applies only here.
        float lyricsFocusV1 = -1.f; ///< End of the focused line's vertical band.
        float lyricsScrollU = 0.f;  ///< Horizontal marquee offset (texture-U units) for the focused line.
        // Artist-image overlay
        float artistAlpha = 0.f;  ///< Artist-image overlay opacity (0 = off).
        float artistAspect = 1.f; ///< Artist image aspect ratio.
        // ---- Time direction (frame history ring) ----
        // rewindSecs > 0: show the ring frame from N seconds ago instead of
        // the live picture (drop rewind / break scrub); rewindMix blends.
        float rewindSecs = 0.f; ///< Seconds back in the history ring to show instead of the live frame.
        float rewindMix = 0.f;  ///< Blend amount for the rewound frame (drop-rewind / break-scrub).
        // Time echo: a ghost layer from echoDelay seconds ago (screen blend).
        float echoAmt = 0.f;    ///< Time-echo ghost-layer blend amount.
        float echoDelay = 1.4f; ///< Time-echo delay in seconds (looked up in the history ring).
        // Build-up "held breath": desaturate + dim + vignette 0..1.
        float breath = 0.f; ///< "Held breath" build-up effect: desaturate + dim + vignette, 0..1.
        // Scene grade (preset attribute grade="fade,grey,sepia"): mode (0 off, 1 faded,
        // 2 grey, 3 sepia) and weight of the outgoing (A) and incoming (B) scene;
        // the weights already carry the scene cross-fade (no jump).
        float gradeModeA = 0.f; ///< Grade of the outgoing/solo scene (0 none, 1 faded, 2 grey, 3 sepia).
        float gradeAmtA = 0.f;  ///< Its weight (texInterp while fading, 1 solo).
        float gradeModeB = 0.f; ///< Grade of the incoming scene during a fade.
        float gradeAmtB = 0.f;  ///< Its weight (1 - texInterp).
        // CinemaScope letterbox 0..1 (bars of ~11% of the frame height each at 1).
        float letterbox = 0.f; ///< CinemaScope letterbox amount 0..1 (bars ~11% of frame height at 1).
        // Bass shockwave: an expanding distortion ring.
        float shockR = 9.f;   ///< Bass-shockwave ring radius.
        float shockAmp = 0.f; ///< Bass-shockwave distortion amplitude.
        // Kinetics: seconds since the active karaoke line changed.
        float lyricsLineAge = 999.f; ///< Seconds since the active karaoke line last changed (drives a "slam" kinetic
                                     ///< accent).
        // Cover palette (dominant artist-image colours) + strength.
        float paletteAmt = 0.f;                ///< Strength of the cover-art palette grade.
        float paletteA[3] = { 0.f, 0.f, 0.f }; ///< Dominant cover-art color A (RGB).
        float paletteB[3] = { 0.f, 0.f, 0.f }; ///< Dominant cover-art color B (RGB).
        // 2.5D parallax: depth texture of the active scene + strength (slewed).
        GLuint sceneDepthTex = 0; ///< Active scene's depth texture for 2.5D parallax (0 = none).
        float  depthPar = 0.f;    ///< Parallax strength (slewed by the caller).
        float nearZ = 0.5f; ///< Near-plane distance (world units) of the scene camera, used to linearise sceneDepthTex.
        float farZ = 220.f; ///< Far-plane distance (world units) of the scene camera, used to linearise sceneDepthTex.
        // The photo's depth (26.11.2026, plan T3): a 2D scene that passes it on (`// @depth`) in sceneDepthTex.
        float depthParPhoto = 0.f;        ///< Parallax strength on the photo's depth (slewed by the caller; 0 = none).
        float stereoPhoto = 0.f; ///< Share of the photo's real depth in the stereo's depth (slewed; 0 = the old guess).
        float photoWin[2] = { 0.f, 1.f }; ///< Window depth of the photo's near end (depth 1) and far end (depth 0).
        // rays (27.11.2026): light shafts through the photo's depth, read from sceneDepthTex like the parallax.
        const MusicLight::Out *music = nullptr; ///< The music's light (MusicLight.h); null = none.

        float raysP = 0.f; ///< Strength of the light shafts through a photo's depth (slewed by the caller; 0 = off).
    };

    /**  Run the full present sequence: history capture, brightness limiter, auto-exposure, bloom, then Present.frag
     * at display resolution.
     *
     * @param in  Frame inputs; no-op if !ready() or in.fx is null. (in)
     **/
    void run( const Inputs &in );

private:
    /**  The light block's measuring hook (KALEIDO_LIGHT_STATS, Tools/light_stats.py): how much of the frame the
     * present pass takes sits at the upper limit, how much lies above it, and how much glow that light gives.
     *
     * @param in     This frame's inputs: the source texture and its size. (in)
     * @param scale  The factor that decodes the source: 1 for a plain run, 4 for the measurement copies of
     *               Tools/light_stats.py, whose scenes write a quarter of their light without the final clamp. (in)
     *
     * Reads the source back (a sync: for measuring runs only) and prints one line per frame to stderr, `[light]
     * f=<frame> n=<pixels>` and the shares of the pixels whose brightest channel reaches 0.995 (clip), 1.05 (over),
     * 2 (over2), whose luma reaches 1.05 (lover), whose darkest channel reaches 0.995 (white); the mean luma above 1
     * (exc); the bloom's bright pass as it is (b8: the colour clamped to 1, as an 8-bit target holds it) and as it
     * would be with the light kept (bh); the mean luma of the clamped colour; the 99.9th percentile (p999) and the
     * maximum of the brightest channel.
     **/
    void logLightStats( const Inputs &in, float scale );

    /**  The frame as the photosensitivity limiter measures it with 16-bit intermediates (Engine/LightMeasure.frag):
     * each pixel at most 1, as an 8-bit target holds it, plus the glow its light above 1 adds beyond the 8-bit
     * frame's -- mipmapped, so the limiter's mips average what the viewer sees.
     *
     * @param in  This frame's inputs: the source texture, its size and the audio the glow's weight follows. (in)
     *
     * @return
     *   The measure frame (m_measureTex), or the source itself where the shader did not build.
     *
     * Averaged at 16 bit as it is, a dense field of lights above 1 read as a bright area that the present pass's
     * roll-off never shows (ParticleTunnelFlight tripped the flash hazard in 48 of 400 logged frames and was dimmed
     * to 0.35, against none at 8 bit); clamped alone, it missed the glow that light adds and that pulses with the
     * beat.  A frame without light above 1 is measured exactly as an 8-bit one.  One pass and one mipmap generation a
     * frame, only with the switch (docs/engine-internals-69-light.md) -- at a quarter of the frame's size since
     * 27.11.2026, each texel the mean of its 4 x 4 measured pixels (what the frame-sized target's level 2 held; the
     * limiter reads levels far above it): 0.08 -> 0.02 ms and 50 -> 3 MB at 2880 x 1620.  KALEIDO_MEASURE_FULL=1 keeps
     * the frame-sized target, to compare.  m_measureShift says how many levels the target lacks against the frame.
     **/
    GLuint measureTexture( const Inputs &in );

    /**  (Re)allocate the mipmapped final-frame texture at the given size.
     *
     * @param w            Texture width. (in)
     * @param h            Texture height. (in)
     * @param internalFmt  GL internal format. (in)
     * @param fmt          GL pixel format. (in)
     * @param type         GL pixel data type. (in)
     *
     * Mipmaps give the brightness limiter a cheap whole-frame average
     * luminance to sample (via a small mip level) without a full-resolution
     * readback.
     **/
    void updateFinalTexture( int w, int h, GLenum internalFmt, GLenum fmt, GLenum type );

    static const GLenum Attach = GL_COLOR_ATTACHMENT0; ///< Color attachment point used by every FBO in this class.

    // ---- Finaler FBO + Present-Programm ----
    GLuint m_fboFinal = 0;                                ///< Final intermediate FBO (targetFbo()).
    GLuint m_texFinal = 0;                                ///< Mipmapped final-frame texture backing m_fboFinal.
    GLuint m_presentProgId = 0;                           ///< Present.frag shader program.
    GLint  m_presentTexUni = -1;                          ///< Uniform location: source frame texture ("tex").
    GLint  m_presentResUni = -1;                          ///< Uniform location: display resolution ("resolution").
    GLint  m_presentScaleUni = -1;                        ///< Uniform location: combined brightness scale ("scale").
    GLint  m_presentMusicUni[7] = { -1, -1, -1, -1, -1, -1, -1 }; ///< Uniform locations: "musicHit", "musicLean", "musicWaveA",
                                                          ///< "musicWaveB", "musicPart".
    GLint m_presentCentroidUni = -1; ///< Uniform location: audio spectral centroid ("audioCentroid").
    GLint m_presentValenceUni = -1;                       ///< Uniform location: audio valence ("audioValence").
    GLint m_presentArousalUni = -1; ///< Uniform location: audio arousal ("audioArousal"); canon: arousal drives
                                    ///< saturation.
    GLint m_presentLevelUni = -1;                         ///< Uniform location: audio overall level ("audioLevel").
    GLint m_presentFluxUni = -1;                          ///< Uniform location: audio spectral flux ("audioFlux").
    GLint m_presentHueUni = -1;                           ///< Uniform location: audio chroma hue ("audioChromaHue").
    GLint m_presentBeatUni = -1;                          ///< Uniform location: beat decay envelope ("audioBeat").
    GLint m_presentDownbeatUni = -1;                      ///< Uniform location: downbeat pulse ("audioDownbeat").
    GLint m_presentOnsetUni = -1;                         ///< Uniform location: onset strength ("audioOnset").
    GLint m_presentTimeUni = -1;                          ///< Uniform location: global shader time ("time").
    GLint m_presentEdgeUni = -1;                          ///< Uniform location: "edgeDrift".
    GLint m_presentChaseUni = -1;                         ///< Uniform location: chase-light phase ("audioChase").
    GLint m_presentLampsUni = -1;                         ///< Uniform location: lightshow intensity ("lightShow").
    GLint m_presentStrictUni = -1; ///< Uniform location: strict light protection ("strictLight").
    GLint m_presentOldHueUni = -1; ///< Uniform location: the pre-26.11.2026 RGB hue drift ("oldHue").
    GLint m_presentSwellUni = -1;                         ///< Uniform location: audio swell ("audioSwell").
    GLint m_presentBarPhaseUni = -1;                      ///< Uniform location: bar phase ("audioBarPhase").
    GLint m_presentBloomTexUni = -1;                      ///< Uniform location: bloom texture ("bloomTex").
    GLint m_presentUseBloomUni = -1;                      ///< Uniform location: bloom-enabled flag ("useBloom").
    GLint m_presentCamZoomUni = -1;                       ///< Uniform location: virtual-camera zoom ("camZoom").
    GLint m_presentCamRotUni = -1;                        ///< Uniform location: virtual-camera rotation ("camRot").
    GLint m_presentCamOffUni = -1;                        ///< Uniform location: virtual-camera offset ("camOff").
    GLint m_presentTitleTexUni = -1;                      ///< Uniform location: title image texture ("titleTex").
    GLint m_presentTitlePhaseUni = -1;  ///< Uniform location: title reveal phase 0..1, 2 = off ("titlePhase").
    GLint m_presentTitleAspectUni = -1; ///< Uniform location: title image aspect ratio ("titleAspect").
    GLint m_presentTitleStyleUni = -1;  ///< Uniform location: title reveal style index ("titleStyle").
    GLint m_presentTitleSeedUni = -1;                     ///< Uniform location: title reveal random seed ("titleSeed").
    GLint m_presentStereoModeUni = -1;                    ///< Uniform location: stereo output mode ("stereoMode").
    GLint m_presentStereoDepthUni = -1; ///< Uniform location: stereo depth/separation ("stereoDepth").
    GLint m_presentStereoSrcUni = -1;   ///< Uniform location: source-already-packed-stereo flag ("stereoSource").

    // ---- Limiter/exposure state ----
    float m_prevMeanLum = -1.f; ///< Mean luminance of the previous limiter sample, the reference the rise limit is
                                ///< measured against (< 0 = not yet initialised).
    float m_liveStd = 0.f;                ///< Spatial spread of the same 64-pixel sample: 'is there anything to see'.
    float m_liveMotion = 0.f;             ///< Mean |delta| against the previous sample: 'is anything moving'.
    float m_prevSample[64] = {};          ///< Previous frame's luma sample, for m_liveMotion.
    bool  m_havePrevSample = false; ///< True once m_prevSample holds a real sample; until then m_liveMotion reports 0
                                    ///< instead of a bogus delta against zeros.
    bool         m_safetyReady = false;   ///< True once setup() succeeded (gates run() and ready()).
    int          m_safetyFrame = 0;    ///< Frame counter (the CPU path's every 3rd frame, the statistics' every 15th).
    mutable bool m_liveWanted = false; ///< The 'i' overlay asked for liveStructure()/liveMotion() (read from the GPU).
    float m_lastSafetyScale = 1.f;     ///< Brightness scale from the last luminance sample, reused on skipped frames.
    float m_safetyAccumDt = 0.f; ///< Accumulated dtFrame since the last luminance sample (keeps the per-second rise
                                 ///< limit correct).
    bool   m_wantMean = false;            ///< setMeanColourWanted()
    bool   m_meanKnown = false;           ///< A mean colour has been read.
    bool   m_meanPending[2] = {};         ///< The pixel-pack buffer holds a read not yet taken.
    GLuint m_meanPbo[2] = {};             ///< Two pixel-pack buffers, taken in turn every 6th frame (no stall).
    int    m_meanFrame = 0;               ///< Frames counted for the read.
    float  m_mean[3] = {};                ///< The last mean colour read.
    float m_blackSmooth = 0.f; ///< Slewed blackout level 0..1 (geslewter Blackout-Pegel): follows Inputs::blackout at a
                               ///< wall-clock rate and multiplies the brightness scale by (1 - level).
    GLuint m_autoExpBuf = 0;              ///< SSBO (bind point 3): { exposure, p50, p98 } from CfxHistogram.comp, then
                                          ///< the limiter's { limScale, prevMean, liveStd, liveMotion, frameCount,
                                          ///< prevSample[64], the flashing areas' cells and their reversal ages }
                                          ///< from SafetyLimit.comp; read directly by Present.frag.
    GLuint m_autoExpProg = 0;             ///< CfxHistogram.comp compute program (0 if unavailable).
    GLuint m_histBinsBuf = 0;             ///< SSBO (bind point 4): the frame's 256-bin histogram, summed by the work
                                          ///< groups of CfxHistogram.comp's stage 0, read and cleared by its stage 1.
    GLuint m_limitProg = 0;               ///< SafetyLimit.comp compute program (0: the CPU readback path).
    bool   m_autoExpTried = false; ///< True once auto-exposure program creation has been attempted (tried only once).

    bool     m_wantGuard = false;                        ///< setGuardWanted()
    bool     m_guardPending[2] = {};                     ///< The guard's pixel-pack buffer holds a read not yet taken.
    GLuint   m_guardPbo[2] = {}; ///< The guard's two pixel-pack buffers (RGBA float, GuardSide^2).
    int      m_guardDims[2][2] = {};                     ///< The size of the level each buffer's read took.
    int      m_guardFrame = 0;                           ///< Frames counted for the guard's read.
    int      m_guardW = 0;                               ///< guardSample(): width.
    int      m_guardH = 0;                               ///< guardSample(): height.
    unsigned m_guardSeq = 0;                             ///< guardSeq()
    float    m_guardRgb[GuardSide * GuardSide * 3] = {}; ///< guardSample(): the texels.
    bool     m_wantWatch = false;                        ///< setWatchWanted()
    bool     m_watchPending[3] = {};                     ///< The watch's pixel-pack buffer holds a read not yet taken.
    GLuint   m_watchPbo[3] = {}; ///< The watch's three pixel-pack buffers (RGBA float, WatchSide^2).
    int      m_watchDims[3][2] = {};                     ///< The size of the level each buffer's read took.
    unsigned m_watchFrame = 0;                           ///< Frames counted for the watch's ring.
    int      m_watchW = 0;                               ///< watchSample(): width.
    int      m_watchH = 0;                               ///< watchSample(): height.
    unsigned m_watchSeq = 0;                             ///< watchSeq()
    float    m_watchRgb[WatchSide * WatchSide * 3] = {}; ///< watchSample(): the texels.

    // ---- Bloom ----
    GLuint m_texBloom[2] = { 0, 0 }; ///< Ping-pong bloom textures (quarter resolution).
    GLuint m_fboBloom[2] = { 0, 0 }; ///< FBOs backing m_texBloom.
    GLuint m_bloomProgId = 0;        ///< BloomBlur.frag shader program.
    GLint  m_bloomTexUni = -1;       ///< Uniform location: bloom source texture ("tex").
    GLint  m_bloomResUni = -1;       ///< Uniform location: bloom pass resolution ("resolution").
    GLint  m_bloomDirUni = -1;       ///< Uniform location: blur direction ("dir").
    GLint  m_bloomThreshUni = -1;    ///< Uniform location: bright-pass threshold ("threshold").
    bool   m_bloomReady = false;     ///< True once the bloom FBOs/program were created successfully.
    /** Bloom texture width (render width / 4, floor 8). */
    int m_bloomW = 0, m_bloomH = 0; ///< Bloom texture height (render height / 4, floor 8).

    // ---- Titel-Reveal ----
    GLuint m_titleTex = 0;      ///< Uploaded title image texture.
    float  m_titleAge = 999.f;  ///< Seconds since setTitleImage() (reveal clock; large = inactive).
    float  m_titleAspect = 4.f; ///< Title image aspect ratio.
    int    m_titleStyle = 0;    ///< Title reveal style index.
    float  m_titleSeed = 0.f;   ///< Title reveal random seed.

    // ---- Frame history ring (time echo / drop rewind) ----
    // 2D array texture (one-third resolution, RGBA8) with the last ~3 s of
    // the finished picture, ~30 captures/s by FBO blit.  Fails SOFT: without
    // the GL entry points m_histReady stays false and echo/rewind are simply
    // invisible.
    /**  Blit the current source frame into the next slot of the frame-history ring, at a fixed ~1/30 s wall-clock
     * cadence.
     *
     * @param sourceTex  Freshly rendered frame texture to capture. (in)
     * @param renderW    Render width (used to derive the ring's one-third resolution). (in)
     * @param renderH    Render height (used to derive the ring's one-third resolution). (in)
     * @param dtWall     Wall-clock seconds since the last call; accumulated against the fixed ~30 Hz capture
     *                   cadence. (in)
     *
     * Soft-fails: if the required GL entry points (glTexImage3D,
     * glFramebufferTextureLayer, glBlitFramebuffer) are missing, m_histReady
     * stays false and every caller of the ring (rewind/echo) becomes a no-op.
     * Lazily (re)allocates the GL_TEXTURE_2D_ARRAY when the derived
     * one-third resolution changes.
     **/
    void captureHistory( GLuint sourceTex, int renderW, int renderH, float dtWall );
    /**  Convert a "seconds back" offset into a ring layer index, clamped to what the ring currently holds.
     *
     * @param secs  Seconds back in time to look up. (in)
     *
     * @return
     *   Layer index into the history-ring array texture.
     **/
    float            historyLayerBack( float secs ) const; // seconds back -> layer index
    static const int HistLayers = 96; ///< Number of ring layers: ~3.2 s of history at the fixed 30 Hz capture cadence.
    GLuint           m_histTex = 0;                        ///< GL_TEXTURE_2D_ARRAY holding the ring's frames.
    GLuint m_histFboDst = 0; ///< Blit destination FBO, re-attached to the current ring layer of m_histTex before each
                             ///< capture.
    GLuint m_histFboSrc = 0; ///< Blit source FBO, attached to the fresh frame texture being captured.
    /** Ring texture width (render width / 3, floor 32); a change reallocates the array texture. */
    int m_histW = 0, m_histH = 0;      ///< Ring texture height (render height / 3, floor 32).
    int m_histHead = 0;                ///< Next write slot (ring head), 0..HistLayers-1.
    int m_histCount = 0; ///< Number of filled slots so far (<= HistLayers); bounds how far back historyLayerBack() may
                         ///< reach.
    float m_histAccum = 0.f; ///< Wall-clock seconds accumulated since the last capture; a capture happens once it
                             ///< reaches 1/30 s.
    bool  m_histReady = false;         ///< True once the required GL entry points were confirmed present.
    bool  m_histTried = false;         ///< True once availability has been checked (checked only once).
    GLint m_presentHistTexUni = -1; ///< Uniform location: history-ring array sampler ("histTex", always bound to unit
                                    ///< 5).
    GLint m_presentRewindUni = -1;     ///< Uniform location: rewind as vec2( mix, layer ) ("rewind").
    GLint m_presentEchoUni = -1;       ///< Uniform location: time-echo as vec2( amount, layer ) ("echo").
    GLint m_presentBreathUni = -1;     ///< Uniform location: "held breath" amount ("breath").
    GLint m_presentGradeUni = -1; ///< Uniform location: scene grade ("sceneGrade": mode A, weight A, mode B, weight B).
    GLint m_presentDropUni = -1;       ///< Uniform location: drop pulse ("audioDrop").
    GLint m_presentLetterUni = -1;     ///< Uniform location: letterbox amount ("letterbox").
    GLint m_presentShockUni = -1;      ///< Uniform location: bass shockwave as vec2( radius, amplitude ) ("shock").
    GLint m_presentLineAgeUni = -1;    ///< Uniform location: karaoke line age ("lyricsLineAge").
    GLint m_presentPalAUni = -1;       ///< Uniform location: cover palette color A ("paletteA").
    GLint m_presentPalBUni = -1;       ///< Uniform location: cover palette color B ("paletteB").
    GLint m_presentPalAmtUni = -1;     ///< Uniform location: cover palette strength ("paletteAmt").
    GLint m_presentSceneDepthUni = -1; ///< Uniform location: scene depth sampler ("sceneDepth", always bound to unit
                                       ///< 6).
    GLint  m_presentDepthParUni = -1;  ///< Uniform location: parallax strength ("depthPar").
    GLint  m_presentNearFar2Uni = -1;  ///< Uniform location: near/far plane distances ("nearFar2").
    GLint  m_presentHdrUni = -1;       ///< Uniform location: 16-bit intermediates ("hdrBuffers").
    bool   m_hdr = false;              ///< The intermediates are RGBA16F (setup()): the source may hold light above 1.
    GLuint m_measureTex = 0;           ///< measureTexture(): the mipmapped RGBA16F frame the limiter reads (HDR only).
    GLuint m_measureFbo = 0;           ///< measureTexture(): the FBO that draws into m_measureTex.
    GLuint m_measureProg = 0; ///< measureTexture(): Engine/LightMeasure.frag (0 = not built; the source is read).
    bool   m_measureTried = false;     ///< measureTexture(): the program was asked for (once).
    /** Width m_measureTex was allocated at. */
    int   m_measureW = 0, m_measureH = 0; ///< Height m_measureTex was allocated at.
    int   m_measureShift = 0; ///< Mip levels m_measureTex lacks against the frame (2: a quarter of its size; 0: full).
    GLint m_presentPhParUni = -1;         ///< Uniform location: parallax strength on a photo's depth ("depthParPhoto").
    GLint m_presentPhStereoUni = -1; ///< Uniform location: the photo's depth's share in the stereo ("stereoPhoto").
    GLint m_presentPhWinUni = -1;         ///< Uniform location: the photo's near/far window depths ("photoDepthWin").
    GLint m_presentRaysUni = -1;          ///< Uniform location: light shafts through a photo's depth ("raysP";
                                          ///< rays, 27.11.2026).

    // ---- Lyrics / artist image ----
    GLuint m_lyricsTex = 0;               ///< Uploaded lyrics overlay texture.
    GLuint m_artistTex = 0;               ///< Uploaded artist-image overlay texture.
    GLuint m_artistExternalTex = 0; ///< Set via setArtistExternalTexture(); 0 = no override (use m_artistTex), else a
                                    ///< caller-owned texture (video PiP frame) shown in its place.
    GLint m_presentLyricsTexUni = -1;     ///< Uniform location: lyrics texture ("lyricsTex").
    GLint m_presentLyricsAlphaUni = -1;   ///< Uniform location: lyrics opacity ("lyricsAlpha").
    GLint m_presentLyricsScrollUni = -1;  ///< Uniform location: lyrics scroll position ("lyricsScrollV").
    GLint m_presentLyricsAspectUni = -1;  ///< Uniform location: lyrics image aspect ratio ("lyricsAspect").
    GLint m_presentLyricsHlUni = -1;      ///< Uniform location: karaoke highlight band + progress ("lyricsHl").
    GLint m_presentLyricsUScaleUni = -1;  ///< Uniform location: nominal/actual texture width ratio ("lyricsUScale").
    GLint m_presentLyricsFocusUni = -1;   ///< Uniform location: focused-line vertical band ("lyricsFocusV").
    GLint m_presentLyricsScrollUUni = -1; ///< Uniform location: focused-line horizontal marquee offset
                                          ///< ("lyricsScrollU").
    GLint m_presentArtistTexUni = -1;     ///< Uniform location: artist-image texture ("artistTex").
    GLint m_presentArtistAlphaUni = -1;   ///< Uniform location: artist-image opacity ("artistAlpha").
    GLint m_presentArtistAspectUni = -1;  ///< Uniform location: artist-image aspect ratio ("artistAspect").
public:
    /** Default construction, which the declared copy operations would otherwise suppress. */
    PresentPass() = default;

private:
    /** Not copyable (CGVR template: copy constructor and assignment are always declared). */
    PresentPass( const PresentPass & ) = delete;
    /**  Not assignable; see the copy constructor.
     *
     * @return
     *   Nothing: the operator is deleted, so no call compiles.
     **/
    PresentPass &operator=( const PresentPass & ) = delete;
};

#endif
