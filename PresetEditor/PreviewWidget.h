//---------------------------------------------------------------------------
//                              PreviewWidget
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  Live preview widget: renders one texture shader folded through one combine shader, exactly as the main app's
 *  two-pass pipeline does, but with a single fixed selection and a synthesized (animated) set of audio uniforms so
 *  that audio-reactive shaders still move.
 *
 *  Two texture-shader paths live here side by side.  type="normal" keeps the
 *  original self-contained pipeline: QOpenGLShaderProgram + QOpenGLFramebuffer-
 *  Object + QOpenGLFunctions, no EffectShader.  type="scene3d" hands off to
 *  Scene3DPreview, which renders a REAL Scene3DShader (procedural geometry,
 *  shadow map, order-independent transparency) through the engine's own Qt-
 *  free rendering core.  The two never mix GL bindings in this file — see
 *  Scene3DPreview.h for why that would be a silent, hard-to-find bug.
 *
 *  @author René Weller
 */

#pragma once

#include <QtOpenGLWidgets/QOpenGLWidget>
#include <QtGui/QOpenGLFunctions>
#include <QtCore/QElapsedTimer>
#include <QtCore/QString>
#include <vector>
#include <memory>

#include "../Source/AudioFeatures.h"
#include "../Source/CfxTypes.h"
#include "../Source/FrameParts.h"
#include "../Source/PhotoDepth.h"
#include "ComputeFXPreview.h"
#include "Scene3DPreview.h"

class QOpenGLShaderProgram;
class QOpenGLFramebufferObject;
class QOpenGLTexture;
class QOpenGLVertexArrayObject;
class ExprProgram;

/** @class PreviewWidget
 *
 * Live OpenGL preview pane rendering one texture shader through one combine shader.
 *
 * Owns the whole editor preview pipeline: compiles/links both shaders each
 * time the selection changes (or, for type="scene3d", hands the texture
 * stage off to an owned Scene3DPreview instance), redraws at ~60 fps via a
 * QTimer, and drives every audio-reactive uniform from either a synthesized
 * Beat/Drone profile or a precomputed WAV AudioFeatures timeline, so shaders
 * animate sensibly with no live audio device attached. It also implements
 * the headless probe-render path main.cpp drives via
 * --render/--transcheck/--cfxcheck (paintGL() plus the inherited
 * QOpenGLWidget::grabFramebuffer()), so this one class serves both the
 * interactive GUI and the command-line self-tests.
 **/
class PreviewWidget : public QOpenGLWidget, protected QOpenGLFunctions
{
    Q_OBJECT
public:
    /**  Construct the preview widget for one project.
     *
     * @param projectRoot  Filesystem root every shader/config path is resolved against. (in)
     * @param parent       Optional Qt parent widget. (in)
     **/
    explicit PreviewWidget( const QString &projectRoot, QWidget *parent = nullptr );
    /** Destroys GL resources (shader programs, FBOs, sample textures, VBO/VAO) with the context current. */
    ~PreviewWidget() override;

    /**  Select the texture (pass-1) shader to preview.
     *
     * @param fileName      Bare .frag filename, resolved against the project root. (in)
     * @param type          "normal" (original 2D texture-shader path) or "scene3d". (in)
     * @param geom          scene3d geometry kind (points/cubes/ribbon/grid/quads/patches/scatter/...); unused for
     *                      type="normal". (in)
     * @param stateBytes    scene3d persistent-state buffer size in bytes, for compute-driven generators; unused for
     *                      type="normal". (in)
     * @param shadowExtent  scene3d shadow-map world-space half-extent; unused for type="normal". (in)
     *
     * type/geom/stateBytes/shadowExtent only matter for type="scene3d"; the
     * defaults keep every existing call site (self-tests, --render) on the
     * original type="normal" path unchanged.
     **/
    void setTextureShader( const QString &fileName, const QString &type = "normal",
                           const QString &geom = QString(), int stateBytes = 0,
                           double shadowExtent = 0.0 );
    /**  Select the combine (pass-2) shader to preview.
     *
     * @param fileName  Bare .frag filename, resolved against the project root. (in)
     **/
    void setCombineShader( const QString &fileName );
    /**  Reload the two sample images used as tex0/tex1 from a directory.
     *
     * @param dir  Directory to scan for images; empty selects the procedural gradient fallback. (in)
     **/
    void setImageDirectory( const QString &dir );
    /**  Use two named image files as tex0/tex1 instead of the first two of the image directory.
     *
     * A measurement must not depend on which two photos happen to sort first in a folder that grows.
     *
     * @param first   File for tex0; empty returns to the directory. (in)
     * @param second  File for tex1. (in)
     **/
    void setImageFiles( const QString &first, const QString &second );

    /** Synthesized music profile driving the preview's audio uniforms.
     *
     * Beat  = 120 BPM kicks/onsets, audioAmbient = 0.
     * Drone = no transients, slow swells, audioAmbient = 1.
     * Lets an author check how a shader responds to each kind of music.
     **/
    enum MusicModeE
    {
        BEAT = 0,
        DRONE = 1
    };
    /**  Switch the synthetic audio profile and repaint.
     *
     * @param m  New profile (Beat or Drone). (in)
     **/
    void setMusicMode( MusicModeE m )
    {
        m_mode = m;
        update();
    }
    /**  The currently selected synthetic audio profile.
     *
     * @return
     *   The currently selected synthetic audio profile.
     **/
    MusicModeE musicMode() const { return m_mode; }

    /**  Install a REAL audio preview: a feature timeline precomputed by the actual AudioAnalyzer from a WAV.
     *
     * @param tl  Feature snapshots in playback order. (in)
     *
     * One snapshot per 10 ms. While set, it replaces the synthetic music
     * profile; playback loops. An empty vector switches back to the
     * synthetic profile.
     **/
    void setAudioTimeline( std::vector<AudioFeatures> tl );
    /**  True while a WAV timeline installed via setAudioTimeline() is active.
     *
     * @return
     *   True while a WAV timeline installed via setAudioTimeline() is active.
     **/
    bool hasAudioTimeline() const
    {
        return !m_timeline.empty();
    }

    /** Live per-activation parameter override (editor slider): uniform #name pinned to #value (uploaded as an int
     * when #isInt).
     **/
    struct ParamOverride
    {
        QString name;
        float   value;
        bool    isInt;
    };
    /** @var QString PreviewWidget::ParamOverride::name
     *  Uniform name the override pins (as declared in the shader and in Komplett.xml). */
    /** @var float PreviewWidget::ParamOverride::value
     *  Value to upload each frame; already mapped from the slider position into the parameter's [minV,maxV] range by
     * EditorWindow::pushParamOverrides(). */
    /** @var bool PreviewWidget::ParamOverride::isInt
     *  True if the parameter is declared `<int>`: #value is rounded and uploaded via setUniformValue(int) instead of as
     * a float. */
    /**  Install live per-activation parameter overrides (editor sliders).
     *
     * @param ov  Overrides to apply; replaces any previously installed set. (in)
     *
     * Applied after the built-in defaults each frame, so the sliders tune the actual look.
     **/
    void setParamOverrides( QVector<ParamOverride> ov )
    {
        m_overrides = std::move( ov );
        update();
    }

    /**  Install the formula-layer entries of the SELECTED preset entry.
     *
     * @param exprs  (uniform name, formula source text) pairs. (in)
     *
     * Uniform name -> formula pairs, incl. audio-mapping overrides
     * (`<expr name="audioKick">`). The 2D path applies them after the
     * synthetic audio uniforms; the scene3d path forwards them into the real
     * Scene3DShader, so the preview follows the same override-by-name order
     * as the shipped engine.
     **/
    void setSceneExprs( QVector<QPair<QString, QString>> exprs );

    /**  Evaluate a compiled formula-layer program against the synthesized Beat/Drone audio profile at the CURRENT
     * preview time.
     *
     * @param prog  Compiled formula program to evaluate. (in)
     *
     * @return
     *   The formula's result at the current preview time.
     *
     * Uses the same variable mapping EffectShader.cpp uses at runtime, so
     * the editor's live formula readout matches what the shipped app would
     * compute. Deliberately always uses the SYNTHETIC profile, even when a
     * WAV timeline is loaded: synthFeatures() is pure/side-effect-free,
     * while timelineFeatures() advances playback envelope state and is only
     * safe to call once per frame — not safe for evaluating several formula
     * rows on every editor timer tick. seed1-3 aren't part of AudioFeatures
     * (EffectShader rolls them once per scene ACTIVATION); fixed constants
     * are used here, since the editor preview has no activation concept to
     * roll them from.
     **/
    float evalExpr( const ExprProgram &prog ) const;

    // ---- Transition TEST BENCH ----
    /**  Configure the transition test bench.
     *
     * @param style   Transition style index to exercise, or < 0 to disable the test bench. (in)
     * @param fixedD  Pinned progress in [0,1], or < 0 to sweep automatically. (in)
     *
     * style >= 0: the combine gets transStyle=style and the interpolation is
     * SWEPT slowly (triangle, ~10 s round trip) instead of the fixed 1.0 —
     * slow-motion inspection of one transition.  fixedD in [0,1] pins the
     * progress instead (headless --transcheck). style < 0 = normal preview.
     **/
    void setTransTest( int style, float fixedD = -1.f )
    {
        m_transStyle = style;
        m_transFixedD = fixedD;
        update();
    }
    /**  Pin the preview clock (deterministic frames for --transcheck / --render --time).
     *
     * @param t  Fixed time in seconds, or < 0 to use the live wall clock. (in)
     **/
    void setFixedTime( float t )
    {
        m_fixedTime = t;
        update();
    }

signals:
    /**  Emitted whenever the current selection's compile status or log changes.
     *
     * @param text  Human-readable status text (compile/link error log, or "<file>  OK"). (in)
     **/
    void statusChanged( const QString &text ); // compile logs / current selection

protected:
    /**  One-time GL setup: functions, clear colour, fullscreen quad VAO/VBO, initial sample images, and
     * Scene3DPreview's glcore function pointers.
     **/
    void initializeGL() override;
    /**  Renders one frame: (re)compiles any dirty shader, runs the texture pass (2D or scene3d), the 2D camera rig,
     * then the combine pass into the widget's own framebuffer.
     **/
    void paintGL() override;
    /**  Qt resize notification.
     *
     * @param w  New widget width (unused: the render FBO is instead resized lazily in paintGL()). (in)
     * @param h  New widget height (unused, see @p w). (in)
     **/
    void resizeGL( int w, int h ) override;

private:
    /**  Compile and link a fullscreen-quad fragment shader against the fixed vertex shader.
     *
     * @param fileName  Bare .frag filename; searched under Scene2D/, FX/, Engine/, then the project root. (in)
     * @param log       Receives the compiler/linker error log on failure (left untouched on success). (out)
     *
     * @return
     *   The newly linked program, or nullptr on failure (in which case @p log is set).
     *
     * Shaders live in subfolders since the 2026-07 reorg (Scene / Combine /
     * Blend); bare filenames are resolved by searching them (root last, for
     * throwaway probe shaders).
     **/
    QOpenGLShaderProgram *compile( const QString &fileName, QString &log );
    /**  Test-bench interpolation value for the current mode.
     *
     * @return
     *   1.0 in normal preview (texture pass fully visible); otherwise the swept or pinned transition progress.
     **/
    float testInterpolation() const; // test-bench interpolation (1.0 = normal)
    /**  Set every uniform any of the effect shaders might declare.
     *
     * @param p  Program to upload uniforms into; must already be bound. (in)
     *
     * Unused ones resolve to location -1 and are silently ignored, so one
     * call works for all shaders. Editor slider values override the
     * per-activation params (after defaults), and the scene's formula layer
     * is applied last.
     **/
    void applyCommonUniforms( QOpenGLShaderProgram *p );
    /**  Apply the editor's per-activation slider overrides (see setParamOverrides()) on top of the built-in defaults.
     *
     * @param p  Program to upload uniforms into; must already be bound. (in)
     **/
    void applyParamOverrides( QOpenGLShaderProgram *p );
    /**  Apply the selected entry's formula layer on top of the synthetic audio uniforms.
     *
     * @param p  Program to upload uniforms into; must already be bound. (in)
     *
     * Mirrors the engine's override-by-name order in
     * EffectShader::applyAudioFeatures, so an `<expr name="audioKick">` shows
     * the same takeover here that it performs in the shipped host.
     **/
    void applySceneExprs( QOpenGLShaderProgram *p );
    /**  Draw the baked fullscreen NDC quad as a triangle strip.
     *
     * @param p  Bound program whose uniforms are assumed already set (unused otherwise — the quad's VAO carries its
     *           own attribs). (in)
     **/
    void drawFullscreenQuad( QOpenGLShaderProgram *p );
    /**  Sets the photo-depth uniforms (photoDepthAmt, photoFocus, photoSubject) from the sample images' depth, as
     * the app does per photo slot (Source/PhotoDepth.h).
     *
     * @param p  Bound program. (in)
     **/
    void setDepthUniforms( QOpenGLShaderProgram *p );
    /**  (Re)create the tex0/tex1 sample textures #m_img0/#m_img1 from #m_imageDir.
     *
     * Deletes any previous textures, then takes the first two image files
     * (\*.jpg, \*.jpeg, \*.png, \*.bmp; sorted by name) of the directory; a single
     * file is used for both, an empty directory (or none) yields the
     * procedural gradient of makeTexture(). Must run with the GL context
     * current (called from paintGL() while #m_imagesDirty); clears the flag.
     **/
    void loadImages(); // (re)create m_img0/m_img1 (GL thread)
    /**  Cuts the fade's two sides into parts for a transition that moves them (FrameParts), as the app does at the
     *   start of a fade, and binds the maps.
     *
     * @param oldTex  The frame of the first pass, the old scene. (in)
     * @param w       Its width, pixels. (in)
     * @param h       Its height, pixels. (in)
     *
     * The cut is made once per sweep: when the transition or the scene changes, and each time the progress comes back
     * to its start.  It is waited for, so a headless render has it.
     **/
    void cutFrames( GLuint oldTex, int w, int h );
    /**  Load an image file into a GL texture, or synthesize a colourful gradient if it can't be loaded.
     *
     * @param path   Image file path; empty or unloadable falls back to the procedural gradient. (in)
     * @param depth  What the texture knows about its depth: the photo's depth map goes into its alpha channel exactly
     *               as in the app (Source/PhotoDepth.h). (out)
     *
     * @return
     *   The newly created texture's GL object name.
     **/
    GLuint makeTexture( const QString &path, PhotoDepth::Info &depth ); // from file, or gradient fallback
    // A synthetic AudioFeatures snapshot at time t, matching the same Beat/
    // Drone math applyCommonUniforms already uses for the 2D path -- kept as
    // an independent small copy rather than a shared refactor of the proven
    // 2D uniform code (see Scene3DPreview.h's design note).  Only the fields
    // that matter for a typical 3D scene are filled; the rest keep the
    // struct's own neutral defaults (valence/arousal/musicPresence, ...).
    /**  Build a synthetic AudioFeatures snapshot at time @p t for the scene3d path.
     *
     * @param t  Preview time in seconds. (in)
     *
     * @return
     *   A pure, side-effect-free feature snapshot suitable for a single frame at time @p t.
     **/
    AudioFeatures synthFeatures( float t ) const;
    // WAV-timeline counterpart; advances the m_tl* envelope members (not const).
    /**  WAV-timeline counterpart of synthFeatures(): advances the m_tl* envelope/phase members.
     *
     * @return
     *   The current smoothed, host-integrated feature snapshot (falls back to synthFeatures() when no timeline is
     *   loaded).
     **/
    AudioFeatures timelineFeatures();

    QString m_root;    ///< Project root every shader/config path is resolved against.
    QString m_vertSrc; ///< Fixed fullscreen-quad vertex shader source (kVert).

    QString m_texFile = "Kaleidoscope.frag"; ///< Selected texture (pass-1) shader filename.
    QString m_combFile = "FxPlain.frag";     ///< Selected combine (pass-2) shader filename.
    /** Texture (pass-1) shader needs a (re)compile: set by setTextureShader() and setSceneExprs(); consumed (and
     * cleared) by paintGL()'s lazy recompile.
     **/
    bool m_texDirty = true, m_combDirty = true; ///< Combine (pass-2) shader needs a (re)compile: set by
                                                ///< setCombineShader(); consumed (and cleared) by paintGL()'s lazy
                                                ///< recompile.

    // scene3d texture-shader path.
    QString m_texType = "normal";   ///< "normal" (2D texture-shader path) or "scene3d".
    QString m_texGeom;              ///< scene3d geometry kind, forwarded to Scene3DPreview::setShader().
    int     m_texStateBytes = 0;    ///< scene3d persistent-state buffer size in bytes, forwarded to
                                    ///< Scene3DPreview::setShader().
    double m_texShadowExtent = 0.0; ///< scene3d shadow-map world-space half-extent, forwarded to
                                    ///< Scene3DPreview::setShader().
    Scene3DPreview m_scenePreview;  ///< Owns the real Scene3DShader render path when m_texType == "scene3d".

    QString     m_imageDir;    ///< Directory to load tex0/tex1 sample images from; empty means the procedural fallback.
    QStringList m_imageFiles;  ///< Two named files for tex0/tex1 (setImageFiles()); empty: the directory decides.
    bool m_imagesDirty = true; ///< Set by setImageDirectory(); consumed (and cleared) by loadImages() in paintGL().
    MusicModeE  m_mode = BEAT;        ///< Currently selected synthetic audio profile.

    QOpenGLShaderProgram *m_texProg = nullptr;  ///< Compiled texture (pass-1) shader program (type="normal" path only).
    QOpenGLShaderProgram *m_combProg = nullptr; ///< Compiled combine (pass-2) shader program.

    // Compute-FX dispatch for the 2D path (see paintGL): which kinds m_texProg
    // declares (recomputed whenever it's recompiled), and the wall-clock dt/
    // now these stateful sims step on -- independent of m_fixedTime, which
    // pins the shader's "time" uniform for reproducible --render grabs but
    // must not freeze the sims' own phase accumulators (see .cpp).
    ComputeFXPreview m_cfx;                           ///< Compute-FX dispatch wrapper for the 2D texture-shader path.
    bool m_cfxReady = false; ///< Whether m_cfx.init() has run yet (deferred until a shader first declares a compute-FX
                             ///< sampler).
    unsigned int m_cfxMask = 0; ///< Bitmask of CfxKindE values (1u << k) that m_texProg declares samplers for.
    float m_cfxPrevTime = -1.f; ///< Last real wall-clock time (seconds) compute-FX sims were stepped at; < 0 means "not
                                ///< yet stepped".
    FrameParts                m_frameParts;           ///< The two sides of the fade cut into parts (cutFrames()).
    QString                   m_partsKey;             ///< What the present cut was made of.
    bool                      m_partsAtStart = false; ///< The last frame stood at the start of the fade.
    QOpenGLFramebufferObject *m_fbo = nullptr; ///< Pass-1 (texture-shader) render target, resized to match the widget
                                               ///< each frame.
    /** tex0 sample image texture (GL object name, owned; 0 until loadImages() ran); bound on units 0 and 7 and
     * passed to the compute-FX and scene3d paths.
     **/
    GLuint m_img0 = 0, m_img1 = 0; ///< tex1 sample image texture (GL object name, owned); the same image as #m_img0
                                   ///< when the directory holds only one file.
    PhotoDepth::Info          m_img0Depth; ///< #m_img0's depth (photoDepthAmt.x, photoFocus.xy, photoSubject.xy).
    PhotoDepth::Info          m_img1Depth; ///< #m_img1's depth (photoDepthAmt.y, photoFocus.zw, photoSubject.zw).
    GLuint                    m_vbo = 0;           ///< Fullscreen-quad vertex buffer (NDC positions).
    QOpenGLVertexArrayObject *m_quadVAO = nullptr; ///< Vertex array object with the quad's aPos attribute baked in (a
                                                   ///< core-profile context needs a bound VAO to draw); owned, created
                                                   ///< in initializeGL(), bound by drawFullscreenQuad().

    QElapsedTimer m_clock; ///< Wall clock driving m_time whenever the preview time is not pinned via setFixedTime().
    float         m_time = 0.f; ///< Current preview time in seconds (live wall-clock value, or the pinned m_fixedTime).
    /** Width #m_fbo was last allocated at, in device pixels; paintGL() reallocates the FBO when the widget size
     * differs, and it feeds the "resolution" uniform.
     **/
    int m_fbW = 0, m_fbH = 0; ///< Height #m_fbo was last allocated at, in device pixels (see #m_fbW).

    QVector<ParamOverride> m_overrides; ///< Editor slider values installed by setParamOverrides(); uploaded by
                                        ///< applyParamOverrides() after the built-in defaults every frame.
    struct SceneExpr
    {
        QString                      name;
        QString                      formula;
        std::shared_ptr<ExprProgram> prog;
    }; ///< One formula-layer entry: uniform name, source text, and its compiled program (null if the formula failed to
    ///< compile).
    /** @var QString PreviewWidget::SceneExpr::name
     *  Uniform (or audio-mapping such as "audioKick") the formula drives. */
    /** @var QString PreviewWidget::SceneExpr::formula
     *  Formula source text as it appears in the preset's `<expr>` element; compared by setSceneExprs() to skip a no-op
     * reinstall. */
    /** @var std::shared_ptr<ExprProgram> PreviewWidget::SceneExpr::prog
     *  Compiled program for #formula, shared with nothing else; null when the formula failed to compile, in which case
     * the entry is skipped rather than breaking the preview. */
    QVector<SceneExpr> m_sceneExprs; ///< Formula layer of the selected preset entry (see setSceneExprs()); applied by
                                     ///< applySceneExprs() on the 2D path, forwarded to Scene3DPreview::addExpr() on
                                     ///< the scene3d path.

    // 2D CAMERA RIG preview parity: mirrors RenderPipeline::rig2Transform for
    // the 2D path -- rig2* formulas rotate/zoom/pan the pass-1 frame before
    // the combine samples it.  Returns srcTex unchanged when no rig2 formula
    // is active.
    /**  2D CAMERA RIG preview parity: mirrors RenderPipeline::rig2Transform for the 2D path.
     *
     * @param srcTex  Pass-1 colour texture to transform. (in)
     * @param w       Framebuffer width in pixels. (in)
     * @param h       Framebuffer height in pixels. (in)
     *
     * @return
     *   @p srcTex unchanged when no rig2 formula is active; otherwise the transformed texture (m_fboRig's colour
     *   attachment).
     *
     * rig2* formulas of the selected entry rotate/zoom/pan the pass-1 frame
     * before the combine samples it.
     **/
    GLuint                    rig2Apply( GLuint srcTex, int w, int h );
    QOpenGLFramebufferObject *m_fboRig = nullptr;  ///< Render target for rig2Apply()'s transform pass.
    QOpenGLShaderProgram     *m_rigProg = nullptr; ///< Compiled Rig2D.frag program, lazily compiled on first use (see
                                                   ///< m_rigProgTried).
    bool m_rigProgTried = false; ///< Whether compiling m_rigProg has already been attempted (so a failed compile is not
                                 ///< retried every frame).
    float m_rig2Acc[4] = { 0.f, 0.f, 0.f, 0.f };   ///< Integrated rig2*V (rate-channel) accumulators: roll, zoom, x, y.
    float m_rig2LastT = -1.0e9f;                   ///< Preview time m_rig2Acc was last integrated at.

    // Transition test bench state (see setTransTest/setFixedTime).
    int   m_transStyle = -1;    ///< Transition style under test, or < 0 for normal preview.
    float m_transFixedD = -1.f; ///< Pinned transition progress in [0,1], or < 0 to sweep automatically.
    float m_fixedTime = -1.f;   ///< Pinned preview clock in seconds, or < 0 to use the live wall clock.

    // WAV feature timeline playback (real-analyzer preview).
    std::vector<AudioFeatures> m_timeline; ///< Precomputed per-10ms AudioFeatures snapshots from a WAV; empty means the
                                           ///< synthetic profile is active.
    QElapsedTimer m_wavClock;              ///< Wall clock driving timeline playback; restarted by setAudioTimeline().
    float         m_tlPrevT = 0.f;         ///< for dt
    float         m_tlPhase = 0.f;         ///< host-style integrated rotation phase
    float         m_tlAdvance = 0.f;       ///< host-style integrated travel
    /** Peak-hold envelope of the timeline's beatDecay (exponential decay, 0.30 s time constant); [0,1]. */
    float m_tlBeatEnv = 0.f, m_tlBeat = 0.f; ///< Slew-limited (6/s) follower of #m_tlBeatEnv; uploaded as the audioBeat
                                             ///< uniform / beatDecay field.
    /** Peak-hold envelope of onsetStrength (0.22 s time constant); [0,1]. */
    float m_tlOnsetEnv = 0.f, m_tlOnset = 0.f; ///< Slew-limited (7/s) follower of #m_tlOnsetEnv; uploaded as audioOnset
                                               ///< / onsetStrength.
    /** Peak-hold envelope of the downbeat accent (0.45 s time constant); [0,1]. */
    float m_tlDownEnv = 0.f, m_tlDown = 0.f; ///< Slew-limited (5/s) follower of #m_tlDownEnv; uploaded as the downbeat
                                             ///< field.
    /** Peak-hold envelope of the kick onset (0.24 s time constant); [0,1]. */
    float m_tlKickEnv = 0.f, m_tlKick = 0.f; ///< Slew-limited (7/s) follower of #m_tlKickEnv; uploaded as the onsetKick
                                             ///< field.
    /** Peak-hold envelope of the snare onset (0.20 s time constant); [0,1]. */
    float m_tlSnareEnv = 0.f, m_tlSnare = 0.f; ///< Slew-limited (7/s) follower of #m_tlSnareEnv; uploaded as the
                                               ///< onsetSnare field.
    /** Peak-hold envelope of the hat onset (0.14 s time constant); [0,1]. */
    float m_tlHatEnv = 0.f, m_tlHat = 0.f; ///< Slew-limited (8/s) follower of #m_tlHatEnv; uploaded as the onsetHat
                                           ///< field.
    /** overallLevel smoothed with a 1.5 s time constant; the swell is (fast - slow) * 4, clamped to [0,1]. */
    float m_tlLvlFast = 0.f, m_tlLvlSlow = 0.f; ///< overallLevel smoothed with an 8 s time constant (the swell's
                                                ///< reference level, see #m_tlLvlFast).
    float m_tlBeatPhase = 0.f;                  ///< integrated beat phase (0..1, wraps once per beat)
private:
    /** Not copyable (CGVR template: copy constructor and assignment are always declared). */
    PreviewWidget( const PreviewWidget & ) = delete;
    /**  Not assignable; see the copy constructor.
     *
     * @return
     *   Nothing: the operator is deleted, so no call compiles.
     **/
    PreviewWidget &operator=( const PreviewWidget & ) = delete;
};
