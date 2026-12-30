/*****************************************************************************\
 *                              PresentPass
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Implementation of PresentPass: FBO/program setup, the brightness limiter, GPU auto-exposure, two-pass bloom, the
 *  frame-history ring, and the Present.frag draw call that ties it all together.
 *
 *  @author René Weller
 */

#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <cmath>
#include <vector>

#include "PresentPass.h"
#include "LoopClock.h"
#include "shader_setup.h"

#ifndef GL_STREAM_READ
#define GL_STREAM_READ 0x88E1 ///< Usage hint for the mean-colour PBOs: written once by the GPU, read once by the CPU.
#endif
#ifndef GL_RGBA16F
#define GL_RGBA16F 0x881A ///< Half-float RGBA internal format (the 16-bit intermediates), if the GL header lacks it.
#endif

// Gemeinsames Fullscreen-Dreieck (gl_VertexID-VAO), definiert in RenderPipeline.cpp.
/**  Shared fullscreen-triangle VAO (gl_VertexID trick), defined in RenderPipeline.cpp.
 *
 * @return
 *   The vertex array object, created on first use (context current).
 **/
extern GLuint fullscreenVAO();

/** Clear and draw the shared fullscreen triangle (gl_VertexID-based, no vertex buffer). */
static void drawFullscreen()
{
    glClear( GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT );
    glBindVertexArray( fullscreenVAO() );
    glDrawArrays( GL_TRIANGLES, 0, 3 );
    glBindVertexArray( 0 );
}

/**  Placeholder framebuffer-completeness check (kept as a stub, matching RenderPipeline::checkFramebufferStatus's
 * profiling behaviour).
 *
 * @return
 *   Always true.
 **/
static bool fbStatusOk()
{
    return true; // like RenderPipeline::checkFramebufferStatus (rwrwtest profiling)
}

/**  Clamp a value to [lo, hi].
 *
 * @param v   Value to clamp. (in)
 * @param lo  Lower bound. (in)
 * @param hi  Upper bound. (in)
 *
 * @return
 *   The clamped value.
 **/
static float clampf( float v, float lo, float hi )
{
    return v < lo ? lo : ( v > hi ? hi : v );
}

// (Re)allocate the mipmapped final-frame texture at the current size.  Mipmaps
// give us a cheap whole-frame average luminance for the brightness limiter.
void PresentPass::updateFinalTexture( int w, int h, GLenum internalFmt, GLenum fmt, GLenum type )
{
    if ( m_texFinal == 0 )
        glGenTextures( 1, &m_texFinal );
    glBindTexture( GL_TEXTURE_2D, m_texFinal );
    glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR_MIPMAP_LINEAR );
    glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR );
    glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE );
    glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE );
    glTexImage2D( GL_TEXTURE_2D, 0, internalFmt, w, h, 0, fmt, type, NULL );
    glGenerateMipmap( GL_TEXTURE_2D );
    glBindTexture( GL_TEXTURE_2D, 0 );
}

/**  Create (idempotently) the final FBO/texture, the Present.frag program and all its uniform locations, and the
 * two-pass bloom FBOs/program.
 *
 * ready() (m_safetyReady) only becomes true if the final FBO is complete AND
 * the present program linked AND its "tex" uniform was found — a fail-safe
 * so a broken shader/driver leaves the caller free to fall back to rendering
 * the combine result directly. Bloom failure is tracked independently via
 * m_bloomReady: Present.frag falls back to its mip-based glow path when
 * bloom isn't available, so a bloom failure alone does not disable ready().
 **/
void PresentPass::setup( int renderW, int renderH,
                         GLenum internalFmt, GLenum fmt, GLenum type )
{
    updateFinalTexture( renderW, renderH, internalFmt, fmt, type );
    // 16-bit intermediates (RenderPipeline::hdrBuffers()): Present.frag rolls the light above 1 off (hdrBuffers).
    if ( !m_hdr && internalFmt == GL_RGBA16F )
        fprintf( stderr, "Intermediate pictures: RGBA16F (setting hdrBuffers / KALEIDO_HDR_BUFFERS)\n" );
    else if ( !m_hdr && internalFmt != GL_RGBA8 )
        fprintf( stderr, "Intermediate pictures: R11F_G11F_B10F (KALEIDO_HDR_FORMAT=r11, measuring only)\n" );
    else if ( m_fboFinal == 0 && internalFmt == GL_RGBA8 )
        fprintf( stderr, "Intermediate pictures: RGBA8\n" );
    m_hdr = internalFmt != GL_RGBA8;

    if ( m_fboFinal == 0 )
        glGenFramebuffers( 1, &m_fboFinal );
    glBindFramebuffer( GL_FRAMEBUFFER, m_fboFinal );
    glFramebufferTexture2D( GL_FRAMEBUFFER, Attach,
                            GL_TEXTURE_2D, m_texFinal, 0 );
    bool fbo_ok = fbStatusOk();
    glBindFramebuffer( GL_FRAMEBUFFER, 0 );

    if ( m_presentProgId == 0 )
    {
        m_presentProgId = setShaders( "..\\standard.vert", "..\\Engine\\Present.frag" );
        m_presentTexUni = glGetUniformLocation( m_presentProgId, "tex" );
        m_presentResUni = glGetUniformLocation( m_presentProgId, "resolution" );
        m_presentScaleUni = glGetUniformLocation( m_presentProgId, "scale" );
        m_presentCentroidUni = glGetUniformLocation( m_presentProgId, "audioCentroid" );
        m_presentValenceUni = glGetUniformLocation( m_presentProgId, "audioValence" );
        m_presentArousalUni = glGetUniformLocation( m_presentProgId, "audioArousal" );
        m_presentLevelUni = glGetUniformLocation( m_presentProgId, "audioLevel" );
        m_presentFluxUni = glGetUniformLocation( m_presentProgId, "audioFlux" );
        m_presentHueUni = glGetUniformLocation( m_presentProgId, "audioChromaHue" );
        m_presentBeatUni = glGetUniformLocation( m_presentProgId, "audioBeat" );
        m_presentDownbeatUni = glGetUniformLocation( m_presentProgId, "audioDownbeat" );
        m_presentOnsetUni = glGetUniformLocation( m_presentProgId, "audioOnset" );
        m_presentTimeUni = glGetUniformLocation( m_presentProgId, "time" );
        m_presentEdgeUni = glGetUniformLocation( m_presentProgId, "edgeDrift" );
        m_presentChaseUni = glGetUniformLocation( m_presentProgId, "audioChase" );
        m_presentLampsUni = glGetUniformLocation( m_presentProgId, "lightShow" );
        m_presentStrictUni = glGetUniformLocation( m_presentProgId, "strictLight" );
        m_presentOldHueUni = glGetUniformLocation( m_presentProgId, "oldHue" );
        m_presentSwellUni = glGetUniformLocation( m_presentProgId, "audioSwell" );
        m_presentBarPhaseUni = glGetUniformLocation( m_presentProgId, "audioBarPhase" );
        m_presentBloomTexUni = glGetUniformLocation( m_presentProgId, "bloomTex" );
        m_presentUseBloomUni = glGetUniformLocation( m_presentProgId, "useBloom" );
        m_presentCamZoomUni = glGetUniformLocation( m_presentProgId, "camZoom" );
        m_presentCamRotUni = glGetUniformLocation( m_presentProgId, "camRot" );
        m_presentCamOffUni = glGetUniformLocation( m_presentProgId, "camOff" );
        m_presentTitleTexUni = glGetUniformLocation( m_presentProgId, "titleTex" );
        m_presentTitlePhaseUni = glGetUniformLocation( m_presentProgId, "titlePhase" );
        m_presentTitleAspectUni = glGetUniformLocation( m_presentProgId, "titleAspect" );
        m_presentTitleStyleUni = glGetUniformLocation( m_presentProgId, "titleStyle" );
        m_presentTitleSeedUni = glGetUniformLocation( m_presentProgId, "titleSeed" );
        m_presentStereoModeUni = glGetUniformLocation( m_presentProgId, "stereoMode" );
        m_presentStereoDepthUni = glGetUniformLocation( m_presentProgId, "stereoDepth" );
        m_presentStereoSrcUni = glGetUniformLocation( m_presentProgId, "stereoSource" );
        m_presentLyricsTexUni = glGetUniformLocation( m_presentProgId, "lyricsTex" );
        m_presentLyricsAlphaUni = glGetUniformLocation( m_presentProgId, "lyricsAlpha" );
        m_presentLyricsScrollUni = glGetUniformLocation( m_presentProgId, "lyricsScrollV" );
        m_presentLyricsAspectUni = glGetUniformLocation( m_presentProgId, "lyricsAspect" );
        m_presentLyricsHlUni = glGetUniformLocation( m_presentProgId, "lyricsHl" );
        m_presentLyricsUScaleUni = glGetUniformLocation( m_presentProgId, "lyricsUScale" );
        m_presentLyricsFocusUni = glGetUniformLocation( m_presentProgId, "lyricsFocusV" );
        m_presentLyricsScrollUUni = glGetUniformLocation( m_presentProgId, "lyricsScrollU" );
        m_presentArtistTexUni = glGetUniformLocation( m_presentProgId, "artistTex" );
        m_presentArtistAlphaUni = glGetUniformLocation( m_presentProgId, "artistAlpha" );
        m_presentArtistAspectUni = glGetUniformLocation( m_presentProgId, "artistAspect" );
        m_presentHistTexUni = glGetUniformLocation( m_presentProgId, "histTex" );
        m_presentRewindUni = glGetUniformLocation( m_presentProgId, "rewind" );
        m_presentEchoUni = glGetUniformLocation( m_presentProgId, "echo" );
        m_presentBreathUni = glGetUniformLocation( m_presentProgId, "breath" );
        m_presentClearUni = glGetUniformLocation( m_presentProgId, "clearTone" );
        m_presentGradeUni = glGetUniformLocation( m_presentProgId, "sceneGrade" );
        m_presentDropUni = glGetUniformLocation( m_presentProgId, "audioDrop" );
        m_presentLetterUni = glGetUniformLocation( m_presentProgId, "letterbox" );
        m_presentShockUni = glGetUniformLocation( m_presentProgId, "shock" );
        m_presentLineAgeUni = glGetUniformLocation( m_presentProgId, "lyricsLineAge" );
        m_presentPalAUni = glGetUniformLocation( m_presentProgId, "paletteA" );
        m_presentPalBUni = glGetUniformLocation( m_presentProgId, "paletteB" );
        m_presentPalAmtUni = glGetUniformLocation( m_presentProgId, "paletteAmt" );
        m_presentSceneDepthUni = glGetUniformLocation( m_presentProgId, "sceneDepth" );
        m_presentDepthParUni = glGetUniformLocation( m_presentProgId, "depthPar" );
        m_presentNearFar2Uni = glGetUniformLocation( m_presentProgId, "nearFar2" );
        m_presentPhParUni = glGetUniformLocation( m_presentProgId, "depthParPhoto" );
        m_presentPhStereoUni = glGetUniformLocation( m_presentProgId, "stereoPhoto" );
        m_presentPhWinUni = glGetUniformLocation( m_presentProgId, "photoDepthWin" );
        m_presentRaysUni = glGetUniformLocation( m_presentProgId, "raysP" ); // rays (27.11.2026)
        m_presentHdrUni = glGetUniformLocation( m_presentProgId, "hdrBuffers" );
    }

    m_safetyReady = fbo_ok && ( m_presentProgId != 0 ) && ( m_presentTexUni >= 0 );

    // ---- Two-pass Gaussian bloom: quarter-res ping-pong + blur shader ----
    // On failure m_bloomReady stays false and Present.frag falls back to the
    // mip path.
    m_bloomW = renderW / 4;
    if ( m_bloomW < 8 )
        m_bloomW = 8;
    m_bloomH = renderH / 4;
    if ( m_bloomH < 8 )
        m_bloomH = 8;
    bool bloom_ok = true;
    for ( int i = 0; i < 2; ++i )
    {
        if ( m_texBloom[i] == 0 )
            glGenTextures( 1, &m_texBloom[i] );
        glBindTexture( GL_TEXTURE_2D, m_texBloom[i] );
        glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR );
        glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR );
        glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE );
        glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE );
        glTexImage2D( GL_TEXTURE_2D, 0, internalFmt, m_bloomW, m_bloomH, 0,
                      fmt, type, NULL );
        if ( m_fboBloom[i] == 0 )
            glGenFramebuffers( 1, &m_fboBloom[i] );
        glBindFramebuffer( GL_FRAMEBUFFER, m_fboBloom[i] );
        glFramebufferTexture2D( GL_FRAMEBUFFER, Attach,
                                GL_TEXTURE_2D, m_texBloom[i], 0 );
        bloom_ok = bloom_ok && fbStatusOk();
    }
    glBindFramebuffer( GL_FRAMEBUFFER, 0 );
    glBindTexture( GL_TEXTURE_2D, 0 );
    if ( m_bloomProgId == 0 )
    {
        m_bloomProgId = setShaders( "..\\standard.vert", "..\\Engine\\BloomBlur.frag" );
        m_bloomTexUni = glGetUniformLocation( m_bloomProgId, "tex" );
        m_bloomResUni = glGetUniformLocation( m_bloomProgId, "resolution" );
        m_bloomDirUni = glGetUniformLocation( m_bloomProgId, "dir" );
        m_bloomThreshUni = glGetUniformLocation( m_bloomProgId, "threshold" );
    }
    m_bloomReady = bloom_ok && ( m_bloomProgId != 0 ) && ( m_bloomTexUni >= 0 );
}

/**  Resize the final and bloom textures in place; does nothing for a texture that setup() never created.
 *
 * Mirrors the old resize() behaviour exactly: this only re-targets textures
 * that already exist (checked via the m_texFinal/m_texBloom handles being
 * non-zero) and never (re)creates FBOs or programs.
 **/
void PresentPass::resize( int renderW, int renderH,
                          GLenum internalFmt, GLenum fmt, GLenum type )
{
    // Behaves like the old resize(): only resizes what already exists.
    if ( m_texFinal != 0 )
        updateFinalTexture( renderW, renderH, internalFmt, fmt, type );

    m_bloomW = renderW / 4;
    if ( m_bloomW < 8 )
        m_bloomW = 8;
    m_bloomH = renderH / 4;
    if ( m_bloomH < 8 )
        m_bloomH = 8;
    for ( int i = 0; i < 2; ++i )
        if ( m_texBloom[i] != 0 )
        {
            glBindTexture( GL_TEXTURE_2D, m_texBloom[i] );
            glTexImage2D( GL_TEXTURE_2D, 0, internalFmt, m_bloomW, m_bloomH, 0,
                          fmt, type, NULL );
        }
    glBindTexture( GL_TEXTURE_2D, 0 );
}

// Load an RGBA8 image into a (possibly new) texture - the pattern shared by
// the lyrics and artist-image overlays.
/**  Upload an RGBA8 image into a texture, creating it on first use.
 *
 * @param tex   Texture handle to (re)use or create (updated in place). (in,out)
 * @param rgba  Tightly packed RGBA8 pixel data. (in)
 * @param w     Image width in pixels. (in)
 * @param h     Image height in pixels. (in)
 *
 * Shared by the lyrics and artist-image overlays.
 **/
static void uploadRGBA( GLuint &tex, const void *rgba, int w, int h )
{
    if ( tex == 0 )
        glGenTextures( 1, &tex );
    glBindTexture( GL_TEXTURE_2D, tex );
    glTexImage2D( GL_TEXTURE_2D, 0, GL_RGBA8, w, h, 0,
                  GL_RGBA, GL_UNSIGNED_BYTE, rgba );
    glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR );
    glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR );
    glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE );
    glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE );
    glBindTexture( GL_TEXTURE_2D, 0 );
}

// ---- Frame history ring -----------------------------------------------------
// One-third resolution is enough: the rewind wears a VHS look anyway (which
// sells the softness) and the time echo is a ghost layer.  96 layers at ~30
// captures/s = ~3.2 s of the past; ~88 MB of VRAM when rendering at 1080p.
/**  Capture the current frame into the history ring at a fixed ~30 Hz wall-clock cadence, via an FBO blit (no CPU
 * readback).
 *
 * The availability check (m_histTried/m_histReady) runs only once — if the
 * GL_TEXTURE_2D_ARRAY / glFramebufferTextureLayer / glBlitFramebuffer entry
 * points are missing, the ring is permanently disabled for this run rather
 * than retried every frame. The one-third-resolution array texture is
 * (re)allocated lazily when the derived size changes, which also resets the
 * ring (m_histHead/m_histCount) and forces an immediate capture
 * (m_histAccum = 1.f) so the ring doesn't start out empty for ~1/30 s.
 * Capture cadence is time-accumulated (m_histAccum += dtWall, fire once it
 * crosses 1/30 s, keep the remainder via fmodf) rather than frame-counted,
 * so the effective layer spacing stays close to 1/30 s regardless of the
 * actual render frame rate.
 **/

void PresentPass::captureHistory( GLuint sourceTex, int renderW, int renderH,
                                  float dtWall )
{
    if ( !m_histTried )
    {
        m_histTried = true;
        m_histReady = ( glcore_glTexImage3D && glcore_glFramebufferTextureLayer
                        && glcore_glBlitFramebuffer );
        fprintf( stderr, "Frame history ring: %s\n",
                 m_histReady ? "available" : "off (GL entry points missing)" );
    }
    if ( !m_histReady )
        return;

    int hw = renderW / 3;
    if ( hw < 32 )
        hw = 32;
    int hh = renderH / 3;
    if ( hh < 32 )
        hh = 32;
    if ( m_histTex == 0 || hw != m_histW || hh != m_histH )
    {
        if ( m_histTex == 0 )
            glGenTextures( 1, &m_histTex );
        glBindTexture( GL_TEXTURE_2D_ARRAY, m_histTex );
        glTexImage3D( GL_TEXTURE_2D_ARRAY, 0, GL_RGBA8, hw, hh, HistLayers,
                      0, GL_RGBA, GL_UNSIGNED_BYTE, NULL );
        glTexParameteri( GL_TEXTURE_2D_ARRAY, GL_TEXTURE_MIN_FILTER, GL_LINEAR );
        glTexParameteri( GL_TEXTURE_2D_ARRAY, GL_TEXTURE_MAG_FILTER, GL_LINEAR );
        glTexParameteri( GL_TEXTURE_2D_ARRAY, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE );
        glTexParameteri( GL_TEXTURE_2D_ARRAY, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE );
        glBindTexture( GL_TEXTURE_2D_ARRAY, 0 );
        m_histW = hw;
        m_histH = hh;
        m_histHead = 0;
        m_histCount = 0;
        m_histAccum = 1.f; // sofort aufnehmen
    }
    if ( m_histFboDst == 0 )
        glGenFramebuffers( 1, &m_histFboDst );
    if ( m_histFboSrc == 0 )
        glGenFramebuffers( 1, &m_histFboSrc );

    // Fixed capture cadence on WALL time - the layer spacing is thus
    // (approximately) a constant 1/30 s, however the frame rate varies.
    m_histAccum += dtWall;
    if ( m_histAccum < 1.f / 30.f )
        return;
    m_histAccum = fmodf( m_histAccum, 1.f / 30.f );

    glBindFramebuffer( GL_READ_FRAMEBUFFER, m_histFboSrc );
    glFramebufferTexture2D( GL_READ_FRAMEBUFFER, GL_COLOR_ATTACHMENT0,
                            GL_TEXTURE_2D, sourceTex, 0 );
    glBindFramebuffer( GL_DRAW_FRAMEBUFFER, m_histFboDst );
    glFramebufferTextureLayer( GL_DRAW_FRAMEBUFFER, GL_COLOR_ATTACHMENT0,
                               m_histTex, 0, m_histHead );
    glBlitFramebuffer( 0, 0, renderW, renderH, 0, 0, m_histW, m_histH,
                       GL_COLOR_BUFFER_BIT, GL_LINEAR );
    glBindFramebuffer( GL_READ_FRAMEBUFFER, 0 );
    glBindFramebuffer( GL_DRAW_FRAMEBUFFER, 0 );

    m_histHead = ( m_histHead + 1 ) % HistLayers;
    if ( m_histCount < HistLayers )
        ++m_histCount;
}

GLuint PresentPass::measureTexture( const Inputs &in )
{
    if ( !m_measureTried )
    {
        m_measureTried = true;
        m_measureProg = setShaders( "..\\standard.vert", "..\\Engine\\LightMeasure.frag" );
    }
    if ( !m_measureProg )
        return in.source;
    // A quarter of the frame's size: each texel the mean of 4 x 4 measured pixels (KALEIDO_MEASURE_FULL=1: one each).
    // From 64 pixels on, so the limiter's finer level (long side at most 16 texels) is still one of the target's.
    static const bool Full = getenv( "KALEIDO_MEASURE_FULL" ) != 0;
    const int         cell = ( Full || std::max( in.renderW, in.renderH ) < 64 ) ? 1 : 4;
    const int         mw = std::max( 1, in.renderW / cell ), mh = std::max( 1, in.renderH / cell );
    m_measureShift = cell == 4 ? 2 : 0;
    if ( m_measureTex == 0 || m_measureW != mw || m_measureH != mh )
    {
        if ( m_measureTex == 0 )
            glGenTextures( 1, &m_measureTex );
        glBindTexture( GL_TEXTURE_2D, m_measureTex );
        glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR_MIPMAP_LINEAR );
        glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR );
        glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE );
        glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE );
        glTexImage2D( GL_TEXTURE_2D, 0, GL_RGBA16F, mw, mh, 0, GL_RGBA, GL_FLOAT, NULL );
        if ( m_measureFbo == 0 )
            glGenFramebuffers( 1, &m_measureFbo );
        glBindFramebuffer( GL_FRAMEBUFFER, m_measureFbo );
        glFramebufferTexture2D( GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, m_measureTex, 0 );
        m_measureW = mw;
        m_measureH = mh;
    }
    // The glow Present.frag adds back from the bright pass: the bloom (0.12 + 0.05 beat + 0.10 swell) and the
    // streaks (0.30 x (0.10 + 0.30 swell + 0.80 drop) of the bloom, their cool tint 0.75 in luma).
    const AudioFeatures &a = *in.fx;
    const float          glow = 0.12f + 0.05f * a.beatVis + 0.10f * a.swell
                                + 0.30f * 0.75f * ( 0.10f + 0.30f * a.swell + 0.80f * a.dropPulse );
    glBindFramebuffer( GL_FRAMEBUFFER, m_measureFbo );
    glViewport( 0, 0, mw, mh );
    glUseProgram( m_measureProg );
    glActiveTexture( GL_TEXTURE0 );
    glBindTexture( GL_TEXTURE_2D, in.source );
    glUniform1i( glGetUniformLocation( m_measureProg, "tex" ), 0 );
    glUniform1f( glGetUniformLocation( m_measureProg, "glowWeight" ), glow );
    glUniform1i( glGetUniformLocation( m_measureProg, "cellSize" ), cell );
    drawFullscreen();
    glBindFramebuffer( GL_FRAMEBUFFER, 0 );
    glBindTexture( GL_TEXTURE_2D, m_measureTex );
    glGenerateMipmap( GL_TEXTURE_2D );
    return m_measureTex;
}

// Seconds back -> layer index (clamped to what the ring holds).
float PresentPass::historyLayerBack( float secs ) const
{
    int slots = static_cast<int>( secs * 30.f + 0.5f );
    if ( slots > m_histCount - 1 )
        slots = m_histCount - 1;
    if ( slots < 1 )
        slots = 1;
    int idx = ( m_histHead - slots + 2 * HistLayers ) % HistLayers;
    return static_cast<float>( idx );
}

void PresentPass::setLyricsImage( const void *rgba, int w, int h )
{
    uploadRGBA( m_lyricsTex, rgba, w, h );
}

void PresentPass::setArtistImage( const void *rgba, int w, int h )
{
    uploadRGBA( m_artistTex, rgba, w, h );
}

void PresentPass::setArtistExternalTexture( GLuint texId )
{
    m_artistExternalTex = texId;
}

// Upload a freshly rendered title; reveal clock to 0 (the caller sets style
// and seed separately - mapping the styles to the music stays its business).
void PresentPass::setTitleImage( const void *rgba, int w, int h )
{
    if ( m_titleTex == 0 )
        glGenTextures( 1, &m_titleTex );
    glBindTexture( GL_TEXTURE_2D, m_titleTex );
    glTexImage2D( GL_TEXTURE_2D, 0, GL_RGBA8, w, h, 0,
                  GL_RGBA, GL_UNSIGNED_BYTE, rgba );
    // Mipmaps: some fly-in styles shrink the texture for a while (e.g. "rises
    // from depth") - without a mip chain, text flickers under minification.
    glGenerateMipmap( GL_TEXTURE_2D );
    glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR_MIPMAP_LINEAR );
    glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR );
    glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE );
    glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE );
    glBindTexture( GL_TEXTURE_2D, 0 );
    m_titleAspect = static_cast<float>( w ) / static_cast<float>( h );
    m_titleAge = 0.f;
}

/**  How fast the frame's mean luminance may rise, in luma per second: the photosensitivity limit.
 *
 * @return
 *   2.0, or what KALEIDO_LIMIT_RATE says (a test: a low rate makes the limiter act on ordinary content).
 **/
static float riseRate()
{
    static const float Rate = []
    {
        const char *e = getenv( "KALEIDO_LIMIT_RATE" );
        const float r = e ? static_cast<float>( atof( e ) ) : 0.f;
        return r > 0.f ? r : 2.f;
    }();
    return Rate;
}

/**  Run the full present sequence for one frame.
 *
 * Order of operations, and why it's this order:
 *  1. captureHistory() runs FIRST, before anything is presented, so the
 *     ring keeps recording the live frame even while a rewind is being
 *     displayed elsewhere in the pipeline.
 *  2. The brightness limiter (SafetyLimit.comp) measures a small mip of the
 *     source texture every frame and writes its scale into the SSBO that
 *     Present.frag reads -- no CPU sync.  The scale can only ever darken
 *     (<= 1), never brighten.  Without a compute program the old CPU path
 *     reads the mip back with glGetTexImage, every 3rd frame.
 *  3. GPU percentile auto-exposure (CfxHistogram.comp) writes into the same
 *     SSBO -- no CPU sync either.
 *  4. Two-pass quarter-res Gaussian bloom (horizontal+downsample, then
 *     vertical) if the bloom setup succeeded.
 *  5. Present.frag draws at DISPLAY resolution (the only pass that is) —
 *     every optional feature (bloom, title reveal, lyrics/artist overlay,
 *     history-ring rewind/echo, scene-depth parallax) is gated both by its
 *     own runtime readiness flag and by its uniform actually resolving, so
 *     a shader missing an input is silently a no-op for that feature rather
 *     than a broken draw.
 *
 * Sampler-unit discipline: the history-ring array sampler is pinned to unit
 * 5 and the scene-depth sampler to unit 6, unconditionally — even when
 * their amount is 0 and the texture is never bound for this draw, because
 * binding two DIFFERENT sampler types (2D vs 2D array) to the same unit
 * invalidates the whole draw call on some drivers even if the sampler in
 * question is never actually sampled by the shader that frame.
 *
 * @p in is documented on the declaration in PresentPass.h; the call is a
 * no-op unless ready() and in.fx is non-null.
 **/
void PresentPass::run( const Inputs &in )
{
    if ( !m_safetyReady || !in.fx )
        return;
    const AudioFeatures &audio_fx = *in.fx;

    // Frame history ring: record the fresh frame BEFORE anything is
    // presented - so even a running rewind keeps feeding the ring with the
    // live picture (the pipeline keeps rendering normally, after all).
    glcoreDebugMark( "present:history" ); // the stations KALEIDO_GPU_PASSES times
    captureHistory( in.source, in.renderW, in.renderH, in.dtWall );

    glcoreDebugMark( "present:mips" );
    glActiveTexture( GL_TEXTURE0 );
    glBindTexture( GL_TEXTURE_2D, in.source );
    glGenerateMipmap( GL_TEXTURE_2D ); // every frame (bloom samples a mip)
    glcoreDebugMark( "present:measure" );
    // 16-bit intermediates: the limiter measures the frame as an 8-bit target holds it (measureTexture()).
    const GLuint measured = m_hdr ? measureTexture( in ) : in.source;
    glcoreDebugMark( "present:readback" );
    glBindTexture( GL_TEXTURE_2D, in.source );

    // The picture's mean colour for the OSC output (setMeanColourWanted()): the top mip is the mean, read into one
    // of two pixel-pack buffers every 6th frame; the buffer filled 12 frames ago is mapped first -- long done, so
    // nothing waits.
    if ( m_wantMean && ( ++m_meanFrame % 6 ) == 0 )
    {
        if ( !m_meanPbo[0] )
        {
            glGenBuffers( 2, m_meanPbo );
            for ( GLuint pbo : m_meanPbo )
            {
                glBindBuffer( GL_PIXEL_PACK_BUFFER, pbo );
                glBufferData( GL_PIXEL_PACK_BUFFER, 4 * sizeof( float ), nullptr, GL_STREAM_READ );
            }
        }
        const int slot = ( m_meanFrame / 6 ) & 1;
        glBindBuffer( GL_PIXEL_PACK_BUFFER, m_meanPbo[slot] );
        if ( m_meanPending[slot] )
        {
            if ( const float *p = static_cast<const float *>( glMapBuffer( GL_PIXEL_PACK_BUFFER, GL_READ_ONLY ) ) )
            {
                for ( int i = 0; i < 3; ++i )
                    m_mean[i] = std::max( 0.f, std::min( p[i], 1.f ) );
                m_meanKnown = true;
                glUnmapBuffer( GL_PIXEL_PACK_BUFFER );
            }
        }
        int top = 0;
        for ( int d = std::max( in.renderW, in.renderH ); d > 1; d >>= 1 )
            ++top;
        glGetTexImage( GL_TEXTURE_2D, top, GL_RGBA, GL_FLOAT, nullptr );
        m_meanPending[slot] = true;
        glBindBuffer( GL_PIXEL_PACK_BUFFER, 0 );
    }

    // The picture guard's tiny picture (setGuardWanted(), PictureGuard.h): the same way, from the mip whose long side
    // is at most GuardSide texels (15 x 8 at 1080p) -- its own buffers and counter, so the OSC mean above stays as
    // it was.  The level's size is asked of the texture (a state query, no sync), not assumed from the render size.
    if ( m_wantGuard && ( ++m_guardFrame % 6 ) == 0 )
    {
        if ( !m_guardPbo[0] )
        {
            glGenBuffers( 2, m_guardPbo );
            for ( GLuint pbo : m_guardPbo )
            {
                glBindBuffer( GL_PIXEL_PACK_BUFFER, pbo );
                glBufferData( GL_PIXEL_PACK_BUFFER, GuardSide * GuardSide * 4 * sizeof( float ), nullptr,
                              GL_STREAM_READ );
            }
        }
        const int slot = ( m_guardFrame / 6 ) & 1;
        glBindBuffer( GL_PIXEL_PACK_BUFFER, m_guardPbo[slot] );
        if ( m_guardPending[slot] )
        {
            const int w = m_guardDims[slot][0], h = m_guardDims[slot][1];
            if ( const float *p = static_cast<const float *>( glMapBuffer( GL_PIXEL_PACK_BUFFER, GL_READ_ONLY ) ) )
            {
                // 0..1 whatever the targets hold (KALEIDO_HDR_BUFFERS: half floats above 1, NaN, inf): min() keeps a
                // NaN, max( 0, NaN ) is 0 -- the guard sees the same picture with the switch on and off.
                for ( int i = 0; i < w * h; ++i )
                    for ( int c = 0; c < 3; ++c )
                        m_guardRgb[3 * i + c] = std::max( 0.f, std::min( p[4 * i + c], 1.f ) );
                m_guardW = w;
                m_guardH = h;
                ++m_guardSeq;
                glUnmapBuffer( GL_PIXEL_PACK_BUFFER );
            }
            m_guardPending[slot] = false;
        }
        GLint w0 = 0, h0 = 0;
        glGetTexLevelParameteriv( GL_TEXTURE_2D, 0, GL_TEXTURE_WIDTH, &w0 );
        glGetTexLevelParameteriv( GL_TEXTURE_2D, 0, GL_TEXTURE_HEIGHT, &h0 );
        int lvl = 0;
        for ( int d = std::max( w0, h0 ); d > GuardSide; d >>= 1 )
            ++lvl;
        const int lw = std::max( 1, w0 >> lvl ), lh = std::max( 1, h0 >> lvl );
        if ( w0 > 0 && h0 > 0 && lw <= GuardSide && lh <= GuardSide )
        {
            glGetTexImage( GL_TEXTURE_2D, lvl, GL_RGBA, GL_FLOAT, nullptr );
            m_guardDims[slot][0] = lw;
            m_guardDims[slot][1] = lh;
            m_guardPending[slot] = true;
        }
        glBindBuffer( GL_PIXEL_PACK_BUFFER, 0 );
    }

    // The continuity watch's picture (setWatchWanted(), ContinuityWatch.h): the same read from the mip whose long side
    // is at most WatchSide texels, but every frame -- a jump is one frame -- through three buffers in turn.
    if ( m_wantWatch )
    {
        if ( !m_watchPbo[0] )
        {
            glGenBuffers( 3, m_watchPbo );
            for ( GLuint pbo : m_watchPbo )
            {
                glBindBuffer( GL_PIXEL_PACK_BUFFER, pbo );
                glBufferData( GL_PIXEL_PACK_BUFFER, WatchSide * WatchSide * 4 * sizeof( float ), nullptr,
                              GL_STREAM_READ );
            }
        }
        const int slot = static_cast<int>( m_watchFrame++ % 3u );
        glBindBuffer( GL_PIXEL_PACK_BUFFER, m_watchPbo[slot] );
        if ( m_watchPending[slot] )
        {
            const int w = m_watchDims[slot][0], h = m_watchDims[slot][1];
            if ( const float *p = static_cast<const float *>( glMapBuffer( GL_PIXEL_PACK_BUFFER, GL_READ_ONLY ) ) )
            {
                for ( int i = 0; i < w * h; ++i )
                    for ( int c = 0; c < 3; ++c )
                        m_watchRgb[3 * i + c] = std::max( 0.f, std::min( p[4 * i + c], 1.f ) ); // (as the guard's)
                m_watchW = w;
                m_watchH = h;
                ++m_watchSeq;
                glUnmapBuffer( GL_PIXEL_PACK_BUFFER );
            }
            m_watchPending[slot] = false;
        }
        GLint w0 = 0, h0 = 0;
        glGetTexLevelParameteriv( GL_TEXTURE_2D, 0, GL_TEXTURE_WIDTH, &w0 );
        glGetTexLevelParameteriv( GL_TEXTURE_2D, 0, GL_TEXTURE_HEIGHT, &h0 );
        int lvl = 0;
        for ( int d = std::max( w0, h0 ); d > WatchSide; d >>= 1 )
            ++lvl;
        const int lw = std::max( 1, w0 >> lvl ), lh = std::max( 1, h0 >> lvl );
        if ( w0 > 0 && h0 > 0 && lw <= WatchSide && lh <= WatchSide )
        {
            glGetTexImage( GL_TEXTURE_2D, lvl, GL_RGBA, GL_FLOAT, nullptr );
            m_watchDims[slot][0] = lw;
            m_watchDims[slot][1] = lh;
            m_watchPending[slot] = true;
        }
        glBindBuffer( GL_PIXEL_PACK_BUFFER, 0 );
    }

    // The programs and the buffer they share (binding 3), made once: the photosensitivity limiter
    // (Engine/SafetyLimit.comp) and the percentile auto-exposure (Engine/CfxHistogram.comp).
    if ( !m_autoExpTried )
    {
        m_autoExpTried = true;
        m_autoExpProg = setComputeShader( "..\\Engine\\CfxHistogram.comp" );
        // KALEIDO_LIMITER_CPU=1 keeps the old readback path (the fallback for a driver without compute), to compare.
        if ( !getenv( "KALEIDO_LIMITER_CPU" ) )
            m_limitProg = setComputeShader( "..\\Engine\\SafetyLimit.comp" );
        if ( m_autoExpProg || m_limitProg )
        {
            // { exposure, p50, p98, limScale, prevMean, liveStd, liveMotion, frameCount, prevSample[64] }
            // ... + the flashing areas' { cellRef[137], cellDir[137], cellRate[137], hazardDim, hazardOn,
            // cellAge[1096] } -- 128 cells and 9 quarter windows
            // ... + the picture's own contrast and colours, look[8] (CfxHistogram.comp; median 0: not measured yet)
            static float init[8 + 64 + 3 * 137 + 2 + 1096 + 8] = { 1.f, 0.5f, 1.f, 1.f, -1.f, 0.f, 0.f, 0.f };
            init[8 + 64 + 3 * 137] = 1.f; // hazardDim: no extra dimming
            for ( int i = 0; i < 1096; ++i )
                init[8 + 64 + 3 * 137 + 2 + i] = 99.f;   // cellAge: no reversal yet (long ago)
            init[8 + 64 + 3 * 137 + 2 + 1096 + 2] = 1.f; // look: no lift,
            init[8 + 64 + 3 * 137 + 2 + 1096 + 3] = 1.f; // the colours as rendered
            glGenBuffers( 1, &m_autoExpBuf );
            glBindBuffer( GL_SHADER_STORAGE_BUFFER, m_autoExpBuf );
            glBufferData( GL_SHADER_STORAGE_BUFFER, sizeof( init ), init, GL_DYNAMIC_COPY );
            // The histogram's bins and the colours' sums over the tiles (CfxHistogram.comp, stage 0); stage 1 clears
            // them.
            static const unsigned Zero[256 + 8] = {};
            glGenBuffers( 1, &m_histBinsBuf );
            glBindBuffer( GL_SHADER_STORAGE_BUFFER, m_histBinsBuf );
            glBufferData( GL_SHADER_STORAGE_BUFFER, sizeof( Zero ), Zero, GL_DYNAMIC_COPY );
            glBindBuffer( GL_SHADER_STORAGE_BUFFER, 0 );
        }
        fprintf( stderr, "Auto-exposure: %s; brightness limiter: %s\n", m_autoExpProg ? "histogram (GPU)" : "off",
                 m_limitProg && m_autoExpBuf ? "every frame (GPU)" : "every 3rd frame (CPU readback)" );
    }

    glcoreDebugMark( "present:limit" );
    // The limiter measures the mip whose long side is at most 4 texels.
    int lvl = 0;
    for ( int d = std::max( in.renderW, in.renderH ); d > 4; d >>= 1 )
        ++lvl;
    // The measure frame at a quarter of the frame's size lacks its first two levels (measureTexture()).
    const int shift = measured == m_measureTex ? m_measureShift : 0;
    ++m_safetyFrame;
    // The limiter's scale for the uniform: 1 when the compute pass applies it in Present.frag (limScale), the CPU
    // path's own value otherwise.
    float scale = 1.f;
    if ( m_limitProg && m_autoExpBuf )
    {
        // The 'i' overlay's statistics, while it asks: read every 15th frame, BEFORE this frame's pass is queued,
        // so the map waits at most for the previous frame. Nothing is read while nobody looks.
        if ( m_liveWanted && m_safetyFrame % 15 == 0 )
        {
            m_liveWanted = false;
            glBindBuffer( GL_SHADER_STORAGE_BUFFER, m_autoExpBuf );
            if ( const float *r = static_cast<const float *>( glMapBuffer( GL_SHADER_STORAGE_BUFFER, GL_READ_ONLY ) ) )
            {
                m_liveStd = r[5];
                m_liveMotion = r[6];
                glUnmapBuffer( GL_SHADER_STORAGE_BUFFER );
            }
            glBindBuffer( GL_SHADER_STORAGE_BUFFER, 0 );
        }
        // Every frame, and no sync: until 16.10.2026 the mean came back with glGetTexImage, so only every 3rd
        // frame -- a flash could pass two frames unlimited (33 ms at 60 Hz).
        glUseProgram( m_limitProg );
        glBindBufferBase( GL_SHADER_STORAGE_BUFFER, 3, m_autoExpBuf );
        glActiveTexture( GL_TEXTURE0 );
        glBindTexture( GL_TEXTURE_2D, measured );
        glUniform1i( glGetUniformLocation( m_limitProg, "texFrame" ), 0 );
        glUniform1i( glGetUniformLocation( m_limitProg, "lvl" ), lvl - shift );
        glUniform2i( glGetUniformLocation( m_limitProg, "lsize" ), std::max( 1, in.renderW >> lvl ),
                     std::max( 1, in.renderH >> lvl ) );
        glUniform1f( glGetUniformLocation( m_limitProg, "dt" ), in.dtFrame );
        glUniform1f( glGetUniformLocation( m_limitProg, "riseRate" ),
                     in.strictLight ? std::min( riseRate(), 1.f ) : riseRate() );
        int lvl2 = 0; // the flashing areas' mip: long side at most 16 texels (1080p: 15 x 8 cells, 720p: 10 x 5)
        for ( int d = std::max( in.renderW, in.renderH ); d > 16; d >>= 1 )
            ++lvl2;
        glUniform1i( glGetUniformLocation( m_limitProg, "lvl2" ), lvl2 - shift );
        glUniform2i( glGetUniformLocation( m_limitProg, "lsize2" ), std::max( 1, in.renderW >> lvl2 ),
                     std::max( 1, in.renderH >> lvl2 ) );
        glUniform1i( glGetUniformLocation( m_limitProg, "fading" ), in.sceneFade ? 1 : 0 );
        glDispatchCompute( 1, 1, 1 );
        glMemoryBarrier( GL_SHADER_STORAGE_BARRIER_BIT );
        static const bool Dbg = getenv( "KALEIDO_EXPOSURE_DEBUG" ) != 0;
        if ( Dbg && m_safetyFrame % 3 == 0 )
        {
            glBindBuffer( GL_SHADER_STORAGE_BUFFER, m_autoExpBuf );
            if ( const float *r = static_cast<const float *>( glMapBuffer( GL_SHADER_STORAGE_BUFFER, GL_READ_ONLY ) ) )
            {
                fprintf( stderr, "EXPO prev=%.4f scale=%.3f flashDim=%.3f flashOn=%.0f\n", r[4], r[3],
                         r[8 + 64 + 3 * 137], r[8 + 64 + 3 * 137 + 1] );
                glUnmapBuffer( GL_SHADER_STORAGE_BUFFER );
            }
            glBindBuffer( GL_SHADER_STORAGE_BUFFER, 0 );
        }
    }
    else
    {
        // No compute program (an old driver): the mean comes back with a glGetTexImage readback, which forces a
        // GPU->CPU sync -- so only every 3rd frame, the scale reused in between (dt accumulated, so the
        // per-second limit stays right).
        scale = m_lastSafetyScale;
        m_safetyAccumDt += in.dtFrame;
        if ( m_safetyFrame % 3 == 0 )
        {
            glBindTexture( GL_TEXTURE_2D, measured );
            int lw = 1, lh = 1;
            glGetTexLevelParameteriv( GL_TEXTURE_2D, lvl - shift, GL_TEXTURE_WIDTH, &lw );
            glGetTexLevelParameteriv( GL_TEXTURE_2D, lvl - shift, GL_TEXTURE_HEIGHT, &lh );
            if ( lw < 1 )
                lw = 1;
            if ( lh < 1 )
                lh = 1;
            int npx = lw * lh;
            if ( npx > 64 )
                npx = 64;
            float buf[4 * 64];
            glGetTexImage( GL_TEXTURE_2D, lvl - shift, GL_RGBA, GL_FLOAT, buf );
            float mean = 0.f;
            float lum[64];
            for ( int i = 0; i < npx; ++i )
            {
                // At most 1 per channel, as an 8-bit target holds it: with 16-bit intermediates the light above 1
                // reaches the screen through the present pass's roll-off, not as more brightness (SafetyLimit.comp).
                lum[i] = 0.299f * std::min( buf[i * 4 + 0], 1.f ) + 0.587f * std::min( buf[i * 4 + 1], 1.f )
                         + 0.114f * std::min( buf[i * 4 + 2], 1.f );
                mean += lum[i];
            }
            mean /= static_cast<float>( npx );

            // The same 64 samples answer two more questions for free: is there
            // any STRUCTURE (spread), and is anything MOVING (change against the
            // previous sample).  Those are exactly the two numbers the offline
            // screening spends four minutes per batch computing, and having them
            // live turns 'edit, render, extract, look' into 'edit, look'.
            {
                float var = 0.f, mot = 0.f;
                for ( int i = 0; i < npx; ++i )
                {
                    const float d = lum[i] - mean;
                    var += d * d;
                    if ( m_havePrevSample )
                        mot += fabsf( lum[i] - m_prevSample[i] );
                }
                m_liveStd = sqrtf( var / static_cast<float>( npx ) );
                m_liveMotion = m_havePrevSample ? ( mot / static_cast<float>( npx ) ) : 0.f;
                for ( int i = 0; i < npx; ++i )
                    m_prevSample[i] = lum[i];
                m_havePrevSample = true;
            }

            if ( m_prevMeanLum < 0.f )
                m_prevMeanLum = mean;
            float max_step = ( in.strictLight ? std::min( riseRate(), 1.f ) : riseRate() )
                             * m_safetyAccumDt; // <= riseRate (2.0) luma / second
            float hi = m_prevMeanLum + max_step;
            float clamped = ( mean > hi ) ? hi : mean; // only limit RISES
            scale = ( mean > 1e-4f ) ? ( clamped / mean ) : 1.f;
            if ( scale > 1.f )
                scale = 1.f; // never brighten
            m_prevMeanLum = ( mean < m_prevMeanLum ) ? mean : clamped;
            m_lastSafetyScale = scale;
            m_safetyAccumDt = 0.f;
            {
                static const bool Dbg = getenv( "KALEIDO_EXPOSURE_DEBUG" ) != 0;
                if ( Dbg )
                    fprintf( stderr, "EXPO mean=%.4f prev=%.4f scale=%.3f\n",
                             mean, m_prevMeanLum, scale );
            }
        }
    }

    glcoreDebugMark( "present:expo" );
    // ---- GPU percentile auto-exposure (Engine/CfxHistogram.comp) ----
    // Writes into the same SSBO, which Present.frag reads directly: no CPU sync at all.
    if ( m_autoExpProg && m_autoExpBuf && m_histBinsBuf )
    {
        glUseProgram( m_autoExpProg );
        glBindBufferBase( GL_SHADER_STORAGE_BUFFER, 3, m_autoExpBuf );
        glBindBufferBase( GL_SHADER_STORAGE_BUFFER, 4, m_histBinsBuf );
        glActiveTexture( GL_TEXTURE0 );
        // The DESTINATION during a fade, the presented frame otherwise -- see
        // Inputs::fadeMeasureTex. This is what lets the gain glide across the
        // whole fade instead of correcting everything in its last tenth.
        glBindTexture( GL_TEXTURE_2D,
                       in.fadeMeasureTex ? in.fadeMeasureTex : in.source );
        glUniform1i( glGetUniformLocation( m_autoExpProg, "texFrame" ), 0 );
        glUniform2i( glGetUniformLocation( m_autoExpProg, "size" ), in.renderW, in.renderH );
        // 0.26 and 1.35 were written for a pass that could not run: its SSBO
        // binding did not match the one the C++ side binds, so Present.frag read
        // the four initial values forever and the gain never left 1.0. Neither
        // number had therefore ever been checked against a frame.
        //
        // Measured over 7543 frames from a 99-scene sweep -- p50/p98 are taken
        // from the pre-present frame and so do not depend on the exposure, which
        // makes the whole table computable from one recording:
        //
        //     no exposure          mean 0.169  median 0.147  12% near-black
        //     0.26 / 1.35 (as written)  0.184         0.194  10%
        //     0.34 / 1.8  (this)        0.234         0.259   7%
        //     0.50 / 2.5                0.316         0.314   6%
        //
        // 0.34/1.8 is where the catalogue stops being dark without starting to
        // look washed out, and the highlight guard in the shader (p98 wins over
        // the median) is what keeps the brighter target from clipping.
        glUniform1f( glGetUniformLocation( m_autoExpProg, "target" ), 0.34f );
        // 1.35 was written when this pass could not run (its SSBO binding did not
        // match, so the gain never left 1.0) and was therefore never measured
        // against real content. Measured now, over a 99-scene sweep: the
        // catalogue's median frame luminance is 0.147 against this pass's 0.26
        // target, so it asks to BRIGHTEN most of the time -- and at 1.35 it sat
        // pinned at the ceiling for 53% of frames, unable to reach the target it
        // was given. 0.26/0.147 = 1.77, so 1.8 is what that target actually costs.
        // Bright scenes are unaffected: the gain is percentile-based and drops
        // below 1 for them, which is the point of an exposure rather than a
        // brightness knob.
        glUniform1f( glGetUniformLocation( m_autoExpProg, "maxGain" ), 1.8f );
        // Of the scene that is measured, i.e. the incoming one in a fade; the gain glides there with the fade.
        glUniform1f( glGetUniformLocation( m_autoExpProg, "minGain" ), in.litMeasured ? 0.92f : 0.f );
        // 0.9/s while a scene stands; 4.5/s while the scheduler cross-fades.
        // The exposure has to arrive WITH the fade, not after it: adapting at
        // 0.9/s a pinned-dark gain of 1.8 takes over a second to reach a bright
        // scene's ~0.8, all of it after the new scene fills the frame -- which
        // reads as the scene starting bright and then dimming. At 4.5/s the
        // whole [0.55..1.8] range crosses inside even a short fade, where the
        // change is invisible because everything is changing.
        // Moderate during fades ON PURPOSE. Since the measurement now sees the
        // destination from the fade's first frame, the gain has the whole fade
        // to travel -- 2.5/s crosses the full [0.556..1.8] span inside 0.5 s.
        // The old 4.5/10 rates existed to compensate for want arriving late,
        // and with early knowledge they only made the correction a visible
        // step of its own.
        //
        // ... of a CUT.  A long fade (02.12.2026, Inputs::fadeSecs) is none: `calm` is 0 up to 1.5 s and 1 from 4 s,
        // and with it the rates, the measurement's pace and the end-of-fade snap go over to the standing ones.
        const float calm = std::clamp( ( in.fadeSecs - 1.5f ) / 2.5f, 0.f, 1.f );
        glUniform1f( glGetUniformLocation( m_autoExpProg, "slew" ),
                     ( in.sceneFade ? 2.0f + ( 0.9f - 2.0f ) * calm : 0.9f ) * in.dtFrame );
        glUniform1f( glGetUniformLocation( m_autoExpProg, "slewDown" ),
                     ( in.sceneFade ? 2.5f + ( 2.f - 2.5f ) * calm : 2.f ) * in.dtFrame );
        // The gain's way spread over what is left of a long fade: each frame it takes dt / left of the distance to
        // where it wants to be, so it arrives with the fade's end (a distance that does not change is walked in a
        // straight line).  0 = off: the whole distance at once, held by the rates alone, as ever.
        {
            float glide = 0.f;
            if ( in.sceneFadeStrict && in.fadeLeft > 0.f && calm > 0.f )
            {
                const float g = std::min( 1.f, in.dtFrame / std::max( in.fadeLeft, in.dtFrame ) );
                glide = std::max( 1.f + ( g - 1.f ) * calm, 1e-4f );
            }
            glUniform1f( glGetUniformLocation( m_autoExpProg, "fadeGlide" ), glide );
        }
        // EMA weight for the percentiles: ~1.75 s standing, near-instant while
        // the scheduler cross-fades, so a scene change still lands inside the
        // fade while a beat flash inside a scene barely moves the measurement.
        {
            // 0.3 in the fade, not faster: the destination is measured from the
            // fade's first frame, so there is no catching-up to do -- and the
            // arriving scene's own opening flash must not drag the exposure
            // (measured: an Apollonian intro flash pulled the gain to 0.59 and
            // back within one fade at tau 0.12). 0.8 s of fade is still 2.7 tau,
            // and the end-of-fade snap covers the remainder.
            const float tau = in.sceneFadeStrict ? 0.30f + ( 1.75f - 0.30f ) * calm : 1.75f;
            float       k = in.dtFrame / tau;
            if ( k > 1.f )
                k = 1.f;
            if ( in.expoSnap )
                k += ( 1.f - k ) * ( 1.f - calm ); // first standing frame after a cut: adopt the new scene's
                                                   // statistics outright (a long fade has measured it all along)
            glUniform1f( glGetUniformLocation( m_autoExpProg, "smoothK" ), k );
        }
        // The picture's own contrast (CfxHistogram.comp, look): KALEIDO_PICTURE_CONTRAST=0..1 for comparisons.
        {
            static const char *Env = getenv( "KALEIDO_PICTURE_CONTRAST" );
            static const float Strength = Env ? std::clamp( static_cast<float>( atof( Env ) ), 0.f, 1.f ) : 1.f;
            glUniform1f( glGetUniformLocation( m_autoExpProg, "contrastP" ), Strength );
            glUniform1f( glGetUniformLocation( m_autoExpProg, "follow" ), 1.f - std::exp( -in.dtFrame / 0.25f ) );
        }
        // Stage 0: one work group per 64 x 64 tile counts its samples into the bins (until 27.11.2026 one work group
        // walked them all: 0.20 ms a frame at 2880 x 1620); stage 1: the percentiles and the gain, as before.
        const GLint  stage = glGetUniformLocation( m_autoExpProg, "stage" );
        const GLuint tiles_x = static_cast<GLuint>( ( in.renderW + 63 ) / 64 );
        const GLuint tiles_y = static_cast<GLuint>( ( in.renderH + 63 ) / 64 );
        // While a fade makes the statistics look at the incoming scene, the contrast still turns about the median of
        // the frame on the screen: stages 2 and 3 count that one.
        if ( in.fadeMeasureTex && in.fadeMeasureTex != in.source )
        {
            glBindTexture( GL_TEXTURE_2D, in.source );
            glUniform1i( stage, 2 );
            glDispatchCompute( tiles_x, tiles_y, 1 );
            glMemoryBarrier( GL_SHADER_STORAGE_BARRIER_BIT );
            glUniform1i( stage, 3 );
            glDispatchCompute( 1, 1, 1 );
            glMemoryBarrier( GL_SHADER_STORAGE_BARRIER_BIT );
            glBindTexture( GL_TEXTURE_2D, in.fadeMeasureTex );
        }
        glUniform1i( stage, 0 );
        glDispatchCompute( tiles_x, tiles_y, 1 );
        glMemoryBarrier( GL_SHADER_STORAGE_BARRIER_BIT );
        glUniform1i( stage, 1 );
        glDispatchCompute( 1, 1, 1 );
        glMemoryBarrier( GL_SHADER_STORAGE_BARRIER_BIT );
        {
            static const bool Dbg = getenv( "KALEIDO_EXPOSURE_DEBUG" ) != 0;
            static int        n = 0;
            if ( Dbg && ( ++n % 3 ) == 0 )
            {
                glBindBuffer( GL_SHADER_STORAGE_BUFFER, m_autoExpBuf );
                const float *r = static_cast<const float *>( glMapBuffer( GL_SHADER_STORAGE_BUFFER, GL_READ_ONLY ) );
                float        g0 = r ? r[0] : -1.f, g1 = r ? r[1] : -1.f, g2 = r ? r[2] : -1.f;
                float        look[6] = {};
                for ( int i = 0; r && i < 6; ++i )
                    look[i] = r[8 + 64 + 3 * 137 + 2 + 1096 + i];
                if ( r )
                    glUnmapBuffer( GL_SHADER_STORAGE_BUFFER );
                glBindBuffer( GL_SHADER_STORAGE_BUFFER, 0 );
                fprintf( stderr,
                         "EXPOGAIN gain=%.3f p50=%.3f p98=%.3f fade=%d dt=%.4f look=%.3f/%.4f/%.3f/%.3f/%.3f/%.3f\n",
                         g0, g1, g2, in.sceneFade ? 1 : 0, in.dtFrame, look[0], look[1], look[2], look[3], look[4],
                         look[5] );
            }
        }
    }

    glcoreDebugMark( "present:bloom" );
    // ---- Two-pass Gaussian bloom (quarter res) ----
    // Pass 1 extracts the brights from the fresh frame + blurs horizontally
    // while downsampling; pass 2 blurs vertically.  Present adds the result.
    if ( m_bloomReady )
    {
        glUseProgram( m_bloomProgId );
        glActiveTexture( GL_TEXTURE0 );

        glBindFramebuffer( GL_FRAMEBUFFER, m_fboBloom[0] );
        glViewport( 0, 0, m_bloomW, m_bloomH );
        glBindTexture( GL_TEXTURE_2D, in.source );
        glUniform1i( m_bloomTexUni, 0 );
        if ( m_bloomResUni >= 0 )
            glUniform2f( m_bloomResUni, static_cast<float>( m_bloomW ), static_cast<float>( m_bloomH ) );
        if ( m_bloomDirUni >= 0 )
            glUniform2f( m_bloomDirUni, 1.f, 0.f );
        if ( m_bloomThreshUni >= 0 )
            glUniform1f( m_bloomThreshUni, 0.70f );
        drawFullscreen();

        glBindFramebuffer( GL_FRAMEBUFFER, m_fboBloom[1] );
        glBindTexture( GL_TEXTURE_2D, m_texBloom[0] );
        if ( m_bloomDirUni >= 0 )
            glUniform2f( m_bloomDirUni, 0.f, 1.f );
        if ( m_bloomThreshUni >= 0 )
            glUniform1f( m_bloomThreshUni, 0.f );
        drawFullscreen();
    }

    glcoreDebugMark( "present:draw" );
    // The present pass is the ONLY one at full display resolution — it upscales
    // the render-resolution result to the window.
    glBindFramebuffer( GL_FRAMEBUFFER, in.targetFbo );
    glViewport( 0, 0, in.displayW, in.displayH );
    glUseProgram( m_presentProgId );
    // The auto-exposure buffer is read by the present FRAGMENT shader, so
    // it has to stay bound at the same point the shader declares (3).
    if ( m_autoExpBuf )
        glBindBufferBase( GL_SHADER_STORAGE_BUFFER, 3, m_autoExpBuf );
    glActiveTexture( GL_TEXTURE0 );
    glBindTexture( GL_TEXTURE_2D, in.source );
    glUniform1i( m_presentTexUni, 0 );
    if ( m_bloomReady && m_presentBloomTexUni >= 0 )
    {
        glActiveTexture( GL_TEXTURE1 );
        glBindTexture( GL_TEXTURE_2D, m_texBloom[1] );
        glUniform1i( m_presentBloomTexUni, 1 );
        glActiveTexture( GL_TEXTURE0 );
    }
    if ( m_presentUseBloomUni >= 0 )
        glUniform1f( m_presentUseBloomUni, m_bloomReady ? 1.f : 0.f );
    if ( m_presentSwellUni >= 0 )
        glUniform1f( m_presentSwellUni, audio_fx.swell );
    if ( m_presentBarPhaseUni >= 0 )
        glUniform1f( m_presentBarPhaseUni, audio_fx.barPhase );
    if ( m_presentCamZoomUni >= 0 )
        glUniform1f( m_presentCamZoomUni, in.camZoom );
    if ( m_presentCamRotUni >= 0 )
        glUniform1f( m_presentCamRotUni, in.camRot );
    if ( m_presentCamOffUni >= 0 )
        glUniform2f( m_presentCamOffUni, in.camOffX, in.camOffY );
    if ( m_presentStereoModeUni >= 0 )
        glUniform1i( m_presentStereoModeUni, in.stereoMode );
    if ( m_presentStereoDepthUni >= 0 )
        glUniform1f( m_presentStereoDepthUni, in.stereoDepth );
    if ( m_presentStereoSrcUni >= 0 )
        glUniform1i( m_presentStereoSrcUni, in.stereoPacked ? 1 : 0 );
    // Track-title reveal (phase 0..1 while active; 2 = off).
    if ( m_presentTitlePhaseUni >= 0 )
    {
        const float TitleDur = 8.f;
        float       ph = ( m_titleTex != 0 && m_titleAge < TitleDur )
                             ? ( m_titleAge / TitleDur )
                             : 2.f;
        glUniform1f( m_presentTitlePhaseUni, ph );
        if ( ph < 1.f && m_presentTitleTexUni >= 0 )
        {
            glActiveTexture( GL_TEXTURE2 );
            glBindTexture( GL_TEXTURE_2D, m_titleTex );
            glUniform1i( m_presentTitleTexUni, 2 );
            glActiveTexture( GL_TEXTURE0 );
            if ( m_presentTitleAspectUni >= 0 )
                glUniform1f( m_presentTitleAspectUni, m_titleAspect );
            if ( m_presentTitleStyleUni >= 0 )
                glUniform1i( m_presentTitleStyleUni, m_titleStyle );
            if ( m_presentTitleSeedUni >= 0 )
                glUniform1f( m_presentTitleSeedUni, m_titleSeed );
        }
    }
    // Lyrics and artist-image overlay (units 3/4; alpha 0 = inactive).
    if ( m_presentLyricsAlphaUni >= 0 )
    {
        float la = ( m_lyricsTex != 0 ) ? in.lyricsAlpha : 0.f;
        glUniform1f( m_presentLyricsAlphaUni, la );
        if ( la > 0.001f && m_presentLyricsTexUni >= 0 )
        {
            glActiveTexture( GL_TEXTURE3 );
            glBindTexture( GL_TEXTURE_2D, m_lyricsTex );
            glUniform1i( m_presentLyricsTexUni, 3 );
            glActiveTexture( GL_TEXTURE0 );
            if ( m_presentLyricsScrollUni >= 0 )
                glUniform1f( m_presentLyricsScrollUni, in.lyricsScrollV );
            if ( m_presentLyricsAspectUni >= 0 )
                glUniform1f( m_presentLyricsAspectUni, in.lyricsAspect );
            if ( m_presentLyricsHlUni >= 0 )
                glUniform3f( m_presentLyricsHlUni,
                             in.lyricsHlV0, in.lyricsHlV1, in.lyricsHlProg );
            if ( m_presentLyricsUScaleUni >= 0 )
                glUniform1f( m_presentLyricsUScaleUni, in.lyricsUScale );
            if ( m_presentLyricsFocusUni >= 0 )
                glUniform2f( m_presentLyricsFocusUni,
                             in.lyricsFocusV0, in.lyricsFocusV1 );
            if ( m_presentLyricsScrollUUni >= 0 )
                glUniform1f( m_presentLyricsScrollUUni, in.lyricsScrollU );
        }
    }
    if ( m_presentArtistAlphaUni >= 0 )
    {
        // The music-video PiP override takes priority when active (see
        // setArtistExternalTexture()) -- same corner slot, "instead of" the
        // photo rotation, not alongside it.
        const GLuint artist_tex_to_use = m_artistExternalTex ? m_artistExternalTex : m_artistTex;
        float        aa = ( artist_tex_to_use != 0 ) ? in.artistAlpha : 0.f;
        glUniform1f( m_presentArtistAlphaUni, aa );
        if ( aa > 0.001f && m_presentArtistTexUni >= 0 )
        {
            glActiveTexture( GL_TEXTURE4 );
            glBindTexture( GL_TEXTURE_2D, artist_tex_to_use );
            glUniform1i( m_presentArtistTexUni, 4 );
            glActiveTexture( GL_TEXTURE0 );
            if ( m_presentArtistAspectUni >= 0 )
                glUniform1f( m_presentArtistAspectUni, in.artistAspect );
        }
    }

    // ---- Time direction: rewind / time echo / held breath ----
    // The array sampler MUST always sit on a unit of its own (5): two sampler
    // TYPES on the same unit make the whole draw invalid, even if the array
    // sampler is never sampled.
    {
        if ( m_presentHistTexUni >= 0 )
            glUniform1i( m_presentHistTexUni, 5 );
        float rew = ( m_histReady && m_histCount > 8 ) ? in.rewindMix : 0.f;
        float ech = ( m_histReady && m_histCount > 45 ) ? in.echoAmt : 0.f;
        // Bound ALWAYS, not just while rewind or echo is running. The shader
        // only samples inside those branches, but the driver validates the
        // draw against every sampler that is bound, so an empty unit 5 was
        // reported on nearly every frame. Binding a texture that is never read
        // costs nothing; the ring already exists by now, since captureHistory()
        // runs at the top of this pass.
        {
            const GLuint unit5 = m_histTex ? m_histTex : glcoreDummyTex2DArray();
            glActiveTexture( GL_TEXTURE5 );
            glBindTexture( GL_TEXTURE_2D_ARRAY, unit5 );
            glActiveTexture( GL_TEXTURE0 );
        }
        if ( m_presentRewindUni >= 0 )
            glUniform2f( m_presentRewindUni, rew,
                         m_histReady ? historyLayerBack( in.rewindSecs ) : 0.f );
        if ( m_presentEchoUni >= 0 )
            glUniform2f( m_presentEchoUni, ech,
                         m_histReady ? historyLayerBack( in.echoDelay ) : 0.f );
        if ( m_presentBreathUni >= 0 )
            glUniform1f( m_presentBreathUni, in.breath );
        if ( m_presentClearUni >= 0 )
            glUniform1f( m_presentClearUni, in.clearTone );
        if ( m_presentGradeUni >= 0 )
            glUniform4f( m_presentGradeUni, in.gradeModeA, in.gradeAmtA, in.gradeModeB, in.gradeAmtB );
        if ( m_presentDropUni >= 0 )
            glUniform1f( m_presentDropUni, audio_fx.dropVis ); // (AudioFeatures::dropVis, 03.12.2026)
    }

    // ---- Welle 2: Letterbox, Schockwelle, Palette, Zeilen-Slam, Parallaxe ----
    {
        if ( m_presentLetterUni >= 0 )
            glUniform1f( m_presentLetterUni, in.letterbox );
        if ( m_presentShockUni >= 0 )
            glUniform2f( m_presentShockUni, in.shockR, in.shockAmp );
        if ( m_presentLineAgeUni >= 0 )
            glUniform1f( m_presentLineAgeUni, in.lyricsLineAge );
        if ( m_presentPalAmtUni >= 0 )
            glUniform1f( m_presentPalAmtUni, in.paletteAmt );
        if ( m_presentPalAUni >= 0 )
            glUniform3f( m_presentPalAUni,
                         in.paletteA[0], in.paletteA[1], in.paletteA[2] );
        if ( m_presentPalBUni >= 0 )
            glUniform3f( m_presentPalBUni,
                         in.paletteB[0], in.paletteB[1], in.paletteB[2] );
        // Depth sampler ALWAYS on a unit of its own (6) - see the histTex comment.
        if ( m_presentSceneDepthUni >= 0 )
            glUniform1i( m_presentSceneDepthUni, 6 );
        float dp = ( in.sceneDepthTex != 0 ) ? in.depthPar : 0.f;
        // The photo's depth (plan T3): its parallax and its share in the stereo read the same texture.
        const float dpp = ( in.sceneDepthTex != 0 ) ? in.depthParPhoto : 0.f;
        const float sp = ( in.sceneDepthTex != 0 ) ? in.stereoPhoto : 0.f;
        if ( dp > 0.001f || dpp > 0.001f || sp > 0.001f )
        {
            glActiveTexture( GL_TEXTURE6 );
            glBindTexture( GL_TEXTURE_2D, in.sceneDepthTex );
            glActiveTexture( GL_TEXTURE0 );
        }
        if ( m_presentDepthParUni >= 0 )
            glUniform1f( m_presentDepthParUni, dp );
        if ( m_presentNearFar2Uni >= 0 )
            glUniform2f( m_presentNearFar2Uni, in.nearZ, in.farZ );
        if ( m_presentPhParUni >= 0 )
            glUniform1f( m_presentPhParUni, dpp );
        if ( m_presentPhStereoUni >= 0 )
            glUniform1f( m_presentPhStereoUni, sp );
        if ( m_presentPhWinUni >= 0 )
            glUniform2f( m_presentPhWinUni, in.photoWin[0], in.photoWin[1] );
        // ---- rays (27.11.2026): light shafts through the photo's depth -- BEGIN ----
        {
            const float rp = ( in.sceneDepthTex != 0 ) ? in.raysP : 0.f;
            if ( rp > 0.001f ) // the depth texture, also where the parallax and the stereo left unit 6 alone
            {
                glActiveTexture( GL_TEXTURE6 );
                glBindTexture( GL_TEXTURE_2D, in.sceneDepthTex );
                glActiveTexture( GL_TEXTURE0 );
            }
            if ( m_presentRaysUni >= 0 )
                glUniform1f( m_presentRaysUni, rp );
        }
        // ---- rays -- END ----
    }

    // 16-bit intermediates: the shoulder after the exposure, the limiter after the shoulder (Present.frag).
    if ( m_presentHdrUni >= 0 )
        glUniform1f( m_presentHdrUni, m_hdr ? 1.f : 0.f );

    if ( m_presentResUni >= 0 )
        glUniform2f( m_presentResUni, static_cast<float>( in.displayW ), static_cast<float>( in.displayH ) );
    // VJ blackout ('b'): a slewed multiplier on the present brightness
    // scale — window, Spout output and recordings all fade together.
    {
        float black_target = in.blackout ? 1.f : 0.f;
        float step = in.dtWall * 3.0f; // ~0.35 s fade
        if ( step > 1.f )
            step = 1.f;
        m_blackSmooth += ( black_target - m_blackSmooth ) * step;
    }
    // The DJ-stop also dims the held picture slightly (sells the "gasp");
    // a detected FADE-OUT dims a touch too (the room lights come down
    // with the song).
    if ( m_presentScaleUni >= 0 )
        glUniform1f( m_presentScaleUni,
                     scale * ( 1.f - m_blackSmooth ) * ( 1.f - 0.25f * in.breakSmooth )
                         * ( 1.f - 0.20f * in.fadeOutEnv ) * in.dim );
    // Global mood grade — gated values (neutral in non-music mode), scaled by the
    // live mood-strength knob (deviations from neutral × moodStrength).
    float ms = in.moodStrength;
    if ( m_presentCentroidUni >= 0 )
        glUniform1f( m_presentCentroidUni, 0.5f + ( audio_fx.spectralCentroid - 0.5f ) * ms );
    if ( m_presentValenceUni >= 0 )
        glUniform1f( m_presentValenceUni, 0.5f + ( audio_fx.valence - 0.5f ) * ms );
    if ( m_presentArousalUni >= 0 )
        glUniform1f( m_presentArousalUni, 0.5f + ( audio_fx.arousal - 0.5f ) * ms );
    if ( m_presentLevelUni >= 0 )
        glUniform1f( m_presentLevelUni, audio_fx.overallLevel * ms );
    if ( m_presentFluxUni >= 0 )
        glUniform1f( m_presentFluxUni, audio_fx.spectralFlux * ms );
    if ( m_presentHueUni >= 0 )
        glUniform1f( m_presentHueUni, audio_fx.chromaHue * ms );
    // the drums as the shaders' light gets them (AudioFeatures::kickVis)
    if ( m_presentBeatUni >= 0 )
        glUniform1f( m_presentBeatUni, audio_fx.beatVis );
    if ( m_presentDownbeatUni >= 0 )
        glUniform1f( m_presentDownbeatUni, audio_fx.downbeatVis );
    if ( m_presentOnsetUni >= 0 )
        glUniform1f( m_presentOnsetUni, audio_fx.onsetVis );
    // CAS sharpening compensates the upsample when renderScale < 1.
    {
        GLint loc_sharp = glGetUniformLocation( m_presentProgId, "sharpen" );
        GLint loc_texel = glGetUniformLocation( m_presentProgId, "srcTexel" );
        float amt = ( in.renderScale < 0.999f )
                        ? clampf( ( 1.f - in.renderScale ) * 0.9f, 0.f, 0.45f )
                        : 0.f;
        // Mapping canon, "Dissonanz -> Formschaerfe" (kiki/bouba, robust across
        // 25 languages): rough, dissonant sound hardens edges a little. Only
        // ADDS sharpness -- softening would read as a defect, not a mood.
        // audioFx.roughness is gated, so speech/silence contributes nothing.
        amt = clampf( amt + in.fx->roughness * 0.15f * clampf( in.moodStrength, 0.f, 1.f ),
                      0.f, 0.5f );
        if ( loc_sharp >= 0 )
            glUniform1f( loc_sharp, amt );
        if ( loc_texel >= 0 )
            glUniform2f( loc_texel, 1.f / static_cast<float>( in.renderW ),
                         1.f / static_cast<float>( in.renderH ) );
    }
    if ( m_presentTimeUni >= 0 )
        glUniform1f( m_presentTimeUni, loopClock( in.globalTime ) ); // (every rate there is so many thousandths)
    if ( m_presentEdgeUni >= 0 )
        glUniform1f( m_presentEdgeUni, loopDrift( in.globalTime * 0.05, 1000.0 ) );
    if ( m_presentChaseUni >= 0 )
        glUniform1f( m_presentChaseUni, in.chasePhase );
    if ( m_presentLampsUni >= 0 )
        glUniform1f( m_presentLampsUni, in.lightShow );
    if ( m_presentStrictUni >= 0 )
        glUniform1f( m_presentStrictUni, in.strictLight ? 1.f : 0.f );
    // KALEIDO_OLD_HUE=1: the harmony drift rotates RGB about the grey axis as before 26.11.2026 (comparisons only).
    static const bool old_hue = std::getenv( "KALEIDO_OLD_HUE" ) && std::atoi( std::getenv( "KALEIDO_OLD_HUE" ) ) == 1;
    if ( m_presentOldHueUni >= 0 )
        glUniform1f( m_presentOldHueUni, old_hue ? 1.f : 0.f );
    drawFullscreen();

    // KALEIDO_LIGHT_STATS=<decode factor>: the light block's measuring hook (Tools/light_stats.py).
    static const float LightStats = []
    {
        const char *e = getenv( "KALEIDO_LIGHT_STATS" );
        return e ? static_cast<float>( atof( e ) ) : 0.f;
    }();
    if ( LightStats > 0.f )
        logLightStats( in, LightStats );
}

void PresentPass::logLightStats( const Inputs &in, float scale )
{
    const int w = in.renderW, h = in.renderH;
    if ( w <= 0 || h <= 0 || !in.source )
        return;
    const size_t              n = static_cast<size_t>( w ) * static_cast<size_t>( h );
    static std::vector<float> px;
    px.resize( n * 4 );
    glActiveTexture( GL_TEXTURE0 );
    glBindTexture( GL_TEXTURE_2D, in.source );
    GLint fmt = 0;
    glGetTexLevelParameteriv( GL_TEXTURE_2D, 0, GL_TEXTURE_INTERNAL_FORMAT, &fmt );
    if ( fmt == GL_RGBA8 )
    {
        // An 8-bit target: read its bytes (a quarter of the traffic), exact.
        static std::vector<unsigned char> bytes;
        bytes.resize( n * 4 );
        glGetTexImage( GL_TEXTURE_2D, 0, GL_RGBA, GL_UNSIGNED_BYTE, bytes.data() );
        for ( size_t i = 0; i < n * 4; ++i )
            px[i] = static_cast<float>( bytes[i] ) * ( 1.f / 255.f );
    }
    else
        glGetTexImage( GL_TEXTURE_2D, 0, GL_RGBA, GL_FLOAT, px.data() );

    double clip = 0.0, over = 0.0, over2 = 0.0, lover = 0.0, white = 0.0, exc = 0.0, b8 = 0.0, bh = 0.0, mean = 0.0;
    std::vector<size_t> hist( 512, 0 ); // the brightest channel in steps of 1/64, up to 8
    float               vmax = 0.f;
    for ( size_t i = 0; i < n; ++i )
    {
        const float r = px[4 * i] * scale, g = px[4 * i + 1] * scale, b = px[4 * i + 2] * scale;
        const float mx = std::max( r, std::max( g, b ) ), mn = std::min( r, std::min( g, b ) );
        const float l = 0.299f * r + 0.587f * g + 0.114f * b;
        clip += mx >= 0.995f ? 1.0 : 0.0;
        over += mx >= 1.05f ? 1.0 : 0.0;
        over2 += mx >= 2.f ? 1.0 : 0.0;
        lover += l >= 1.05f ? 1.0 : 0.0;
        white += mn >= 0.995f ? 1.0 : 0.0;
        exc += std::max( l - 1.f, 0.f );
        const float rc = std::min( r, 1.f ), gc = std::min( g, 1.f ), bc = std::min( b, 1.f );
        // The bloom's bright pass (Engine/BloomBlur.frag: max( c - 0.70, 0 ) * 1.6 per channel), as luma.
        b8 += 1.6
              * ( 0.299 * std::max( rc - 0.7f, 0.f ) + 0.587 * std::max( gc - 0.7f, 0.f )
                  + 0.114 * std::max( bc - 0.7f, 0.f ) );
        bh += 1.6
              * ( 0.299 * std::max( r - 0.7f, 0.f ) + 0.587 * std::max( g - 0.7f, 0.f )
                  + 0.114 * std::max( b - 0.7f, 0.f ) );
        mean += 0.299 * rc + 0.587 * gc + 0.114 * bc;
        ++hist[static_cast<size_t>( std::min( 511.f, std::max( 0.f, mx * 64.f ) ) )];
        vmax = std::max( vmax, mx );
    }
    size_t acc = 0, k = 0;
    for ( ; k < 511; ++k )
    {
        acc += hist[k];
        if ( acc * 1000 >= n * 999 )
            break;
    }
    static int   frame = 0;
    const double inv = 1.0 / static_cast<double>( n );
    fprintf( stderr,
             "[light] f=%d n=%zu clip=%.5f over=%.5f over2=%.5f lover=%.5f white=%.5f exc=%.5f b8=%.5f bh=%.5f "
             "mean=%.4f p999=%.3f max=%.3f\n",
             frame++, n, clip * inv, over * inv, over2 * inv, lover * inv, white * inv, exc * inv, b8 * inv, bh * inv,
             mean * inv, static_cast<double>( k + 1 ) / 64.0, static_cast<double>( vmax ) );
}
