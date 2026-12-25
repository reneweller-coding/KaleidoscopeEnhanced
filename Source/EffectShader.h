//---------------------------------------------------------------------------
//                              EffectShader
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  Base class for every 2D texture-effect / FX-overlay shader: owns one compiled GLSL program, its uniform
 *  bindings, and the solo/interpolation timing state shared by all effect and kaleidoscope-family subclasses.
 *
 *  @author René Weller
 */

#ifndef EFFECT_SHADER_H
#define EFFECT_SHADER_H

#include <QtGui/qopengl.h>
#include <string>
#include <map>
#include <set>
#include <array>
#include <chrono>
#include <random>
#include "stdinc.h"
#include "Uniform.h"
#include "AudioFeatures.h"
#include "ExprEval.h"
#include "Modulation.h"
#include "MusicPatch.h"
#include "PlaceProbe.h"
#include "PictureGuard.h"
#include "LabActs.h"

/** @class EffectShader
 *
 * Common base for all 2D-plane (fullscreen-quad) effect shaders.
 *
 * Wraps exactly one compiled GLSL fragment/vertex program together with the
 * "randomised parameter" (Uniform) list that drives its per-activation variety,
 * the solo/interpolation timing state that decides how long an effect stays on
 * screen before the next one fades in, the per-frame audio-feature uniform
 * uploads (applyAudioFeatures), and an optional formula layer (addExpression)
 * that lets a preset script uniform values from live audio without touching
 * the shader source. Compilation is lazy: prepare() only records the render
 * size, and the actual GL program build happens on first use via
 * ensureCompiled(), so a preset with many shaders starts instantly instead of
 * blocking on dozens of compiles up front. The subclasses
 * (TextureEffectKaleidoscopeBase for the classic kaleidoscope, Scene3DShader
 * for the real 3D scenes) chain into its
 * initUniforms()/setUniforms()/resetParameters() to add their own uniform
 * locations and randomised parameters on top.
 **/
class EffectShader
{
public:
    /**  Minimal default constructor.
     *
     * Only sets the vertex shader filename; the timing ranges (solo/interpolation),
     * fragment shader filename and rolled m_timeSolo/m_timeInterpolation are left
     * untouched (m_shProgId is still zeroed via its in-class initializer). Rarely
     * used directly - most call sites go through one of the parameterized
     * constructors below.
     **/
    EffectShader();
    /**  Construct with solo/interpolation timing ranges but no fragment shader path.
     *
     * @param minTimeSolo           Minimum seconds this effect stays solo (no interpolation) once activated. (in)
     * @param maxTimeSolo           Maximum seconds this effect stays solo once activated. (in)
     * @param minTimeInterpolation  Minimum seconds spent cross-fading into/out of this effect. (in)
     * @param maxTimeInterpolation  Maximum seconds spent cross-fading into/out of this effect. (in)
     *
     * Used by subclasses that set m_fragmentShaderFilename themselves after the base
     * constructor runs. Rolls the initial m_timeSolo/m_timeInterpolation via
     * getInterpolatedTime() and sets m_complexity = 1, m_probability = 1.0.
     **/
    EffectShader( unsigned int minTimeSolo, unsigned int maxTimeSolo, unsigned int minTimeInterpolation,
                  unsigned int maxTimeInterpolation );
    /**  Construct with an explicit fragment shader file and timing ranges.
     *
     * @param filenameFragmentShader  Path to the fragment shader source this effect compiles. (in)
     * @param minTimeSolo             Minimum seconds this effect stays solo once activated. (in)
     * @param maxTimeSolo             Maximum seconds this effect stays solo once activated. (in)
     * @param minTimeInterpolation    Minimum seconds spent cross-fading into/out of this effect. (in)
     * @param maxTimeInterpolation    Maximum seconds spent cross-fading into/out of this effect. (in)
     *
     * Heap-allocates and copies @p filenameFragmentShader into m_fragmentShaderFilename
     * (owned for the lifetime of the object; never freed, matching the other raw
     * char* filename members in this class). Clears m_uniforms and rolls the initial
     * m_timeSolo/m_timeInterpolation via getInterpolatedTime().
     **/
    EffectShader( const std::string &filenameFragmentShader, unsigned int minTimeSolo, unsigned int maxTimeSolo,
                  unsigned int minTimeInterpolation, unsigned int maxTimeInterpolation );
    /**  Destructor.
     *
     * Deletes the compiled shader program via cleanShaderPrograms().
     **/
    virtual ~EffectShader();


    // virtual void initUniforms(int width, int height) = 0; // initialize GLSL - shader programs
    // virtual void setUniforms( float time, float interpolation, GLint texPointUni1, GLint m_texPointUni2 ) = 0; //
    // setting uniforms
    /**  Re-roll this effect's randomised parameters for its next activation.
     *
     * Re-rolls m_timeSolo/m_timeInterpolation, tells every registered Uniform to
     * reset itself against a "life" budget of (solo + 2*interpolation) seconds, and
     * draws fresh per-activation formula-layer seeds (m_exprSeeds). Subclasses
     * override this to additionally re-roll their own extra parameters (speed,
     * sides, power, ...), always chaining to EffectShader::resetParameters() first.
     **/
    virtual void resetParameters();
    /**  Draws the effect's fullscreen quad.
     *
     * Base implementation just calls drawWindow().
     **/
    virtual void draw(); // draw scene
    /**  Activates this effect's shader program for rendering.
     *
     * Lazily compiles the program on first call via ensureCompiled(), then makes it
     * current with glUseProgram().
     **/
    virtual void enableShader(); // draw scene

    /** Tells every registered Uniform to (re)start its interpolation timer/state. */
    void startInterpolators();

    /**  Deletes the compiled GL shader program (glDeleteProgram).
     *
     * Does not zero m_shProgId.
     **/
    void cleanShaderPrograms(); // delete shaders


    /**  Compiles the vertex+fragment shader and resolves all common uniform locations.
     *
     * @param width   Render target width in pixels, stored in m_width. (in)
     * @param height  Render target height in pixels, stored in m_height. (in)
     *
     * The expensive step of the lazy-compile scheme: loads/compiles the program via
     * setShaders(), resolves the shared uniforms (tex0, tex1, resolution, time,
     * interpolation), then lets every registered Uniform resolve its own location.
     * Subclasses override this to chain to the base implementation and then resolve
     * their own extra uniform locations.
     **/
    virtual void initUniforms( int width, int height ); // initialize GLSL - shader programs

    // ---- Lazy compilation ----
    // prepare() only records the render size (no GL); the expensive compile
    // runs on first use (ensureCompiled, called from enableShader) or during
    // the host's per-frame warm-up.  A 70-shader preset therefore starts
    // instantly instead of blocking for seconds.
    /**  Records the render target size without touching GL (front half of lazy compile).
     *
     * @param width   Render target width in pixels. (in)
     * @param height  Render target height in pixels. (in)
     **/
    void prepare( int width, int height )
    {
        m_width = width;
        m_height = height;
    }
    /**  Compiles the shader program on first use; no-op if already compiled.
     *
     * Calls the (possibly overridden) initUniforms(), marks the program ready, and
     * invalidates every "usesXxx" capability cache (m_usesSim, m_usesFluid, ...) so
     * they get freshly re-queried against the newly compiled program.
     **/
    void ensureCompiled()
    {
        if ( m_glReady )
            return;
        initUniforms( m_width, m_height ); // virtual: derived locations too
        m_glReady = true;
        m_plainBuild = !m_modPrepared;
        m_usesSim = m_usesFluid = m_usesSmoke3D = m_usesSSM = m_usesPhysarum = -1;
        m_usesSpectro = m_usesShadow = m_usesShadow2 = m_usesOit = m_usesBake = -1;
        m_usesMandelbrot = -1;
        m_usesSceneLod = -1;
        m_usesSceneDepth = -1;
        m_usesFrameParts = -1;
    }
    /**  The fragment shader file (for background builds).
     *
     * @return
     *   The fragment shader file (for background builds).
     **/
    const char *fragmentFile() const
    {
        if ( m_compileFile.empty() && !m_fragmentShaderFilename.empty() )
            prepareModulation(); // decided once: the source with its moving constants, or the file itself
        return !m_compileFile.empty()             ? m_compileFile.c_str()
               : !m_modFile.empty()               ? m_modFile.c_str()
               : m_fragmentShaderFilename.empty() ? nullptr
                                                  : m_fragmentShaderFilename.c_str();
    }
    /**  The vertex shader file, with its moving constants if it has any (a scene with a geometry of its own).
     *
     * @return
     *   The file.
     **/
    const char *vertexFile() const
    {
        fragmentFile();
        return ( m_modShape.empty() ? m_vertexShaderFilename : m_modShape ).c_str();
    }
    /**  Whether fragmentFile() is decided already.  The first call reads the scene through (prepareModulation()), which
     * takes milliseconds: who only asks around, over all the scenes of a preset, asks this first.
     *
     * @return
     *   True if fragmentFile() costs nothing.
     **/
    bool prepared() const { return m_modPrepared || !M_ModOn || !m_compileFile.empty(); }
    /**  Whether this effect comes from a file.
     *
     * @return
     *   False for a program built from source in memory.
     **/
    bool hasFile() const { return !m_compileFile.empty() || !m_fragmentShaderFilename.empty(); }
    /**  True if this effect builds with plain setShaders() (fullscreen fragment only); background builds apply only
     * to those.
     *
     * @return
     *   True for EffectShader itself; subclasses with their own program setup return false.
     **/
    virtual bool plainFragment() const { return true; }
    /** What an effect draws, and so what of it may move (prepareModulation()). */
    enum BodyE
    {
        FLAT,  ///< A picture: one fragment shader.
        RIGID, ///< Models: their surface may move, but not their shape, their size or their place.
        SOFT   ///< A geometry that is computed: its shape may move too.
    };
    /**  What this effect draws.
     *
     * @return
     *   FLAT; a scene with a geometry of its own something else.
     **/
    virtual BodyE body() const { return FLAT; }
    /**  True once ensureCompiled() has successfully built the GL program.
     *
     * @return
     *   True once ensureCompiled() has successfully built the GL program.
     **/
    bool isCompiled() const { return m_glReady; }
    /**  Whether the program was built while the modulation was switched off, and it is on now: its numbers cannot move
     * until it is built again (RenderPipeline::trimProgramResidency()).
     *
     * @return
     *   True for such a program.
     **/
    bool outdated() const { return m_glReady && m_plainBuild && M_ModOn && m_compileFile.empty(); }

    // Hot-reload (dev aid): recompile this effect's fragment shader from disk.
    // Not-yet-compiled (lazy) programs are left alone — their eventual compile
    // reads the new source anyway.
    /**  Development aid: recompiles this effect's fragment shader from disk.
     *
     * Deletes the current program and forces ensureCompiled() to rebuild it. If the
     * effect was never compiled yet (lazy), this is a no-op - its eventual first
     * compile will read the updated source anyway.
     **/
    void reloadShader()
    {
        const bool ready = m_glReady;
        // cleanShaderPrograms() now resets the ids and m_glReady itself, which is
        // what makes the following ensureCompiled() rebuild instead of returning.
        if ( ready )
            cleanShaderPrograms();
        forgetModulation(); // its numbers stood in the old source (that of a program not built yet, or let go, as well)
        if ( ready )
            ensureCompiled();
    }

    // Update the reported render-target resolution without recompiling the shader
    // or touching any GL objects.  Used on window resize.
    /**  Updates the reported render-target resolution without recompiling or touching GL.
     *
     * @param width   New render target width in pixels. (in)
     * @param height  New render target height in pixels. (in)
     **/
    void setSize( int width, int height )
    {
        m_width = width;
        m_height = height;
    }

    /**  Uploads the common per-frame uniforms (textures, resolution, time, interpolation) and every registered
     * randomised Uniform's current value.
     *
     * @param time           Absolute animation time in seconds, uploaded as the `time` uniform. (in)
     * @param interpolation  Current cross-fade weight, uploaded as the `interpolation` uniform. (in)
     * @param texLoc1        Texture unit bound to the `tex0` sampler. (in)
     * @param texLoc2        Texture unit bound to the `tex1` sampler. (in)
     *
     * Also stores @p time into m_exprTime for the formula layer, and re-rolls
     * m_timeSolo/m_timeInterpolation at the end of the call. Subclasses override this
     * to chain to the base implementation and then upload their own extra uniforms.
     **/
    virtual void setUniforms( double time, float interpolation, GLint texLoc1, GLint texLoc2 ); // setting uniforms
    /**  Checks glGetError() and prints any pending OpenGL error to stderr.
     *
     * @param label  Short tag identifying the call site, included in the printed message. (in)
     **/
    virtual void checkGLErrors( const char *label ); // check and print gl errors to stderr

    /**  Registers a randomised float Uniform with the given value range.
     *
     * @param name  GLSL uniform name to bind once the program is compiled. (in)
     * @param minf  Lower bound of the range the Uniform will roll values from. (in)
     * @param maxf  Upper bound of the range the Uniform will roll values from. (in)
     **/
    void addUniform( const std::string &name, float minf, float maxf );
    /**  Registers a randomised int Uniform with the given value range.
     *
     * @param name  GLSL uniform name to bind once the program is compiled. (in)
     * @param minf  Lower bound of the range the Uniform will roll values from. (in)
     * @param maxf  Upper bound of the range the Uniform will roll values from. (in)
     **/
    void addUniform( const std::string &name, int minf, int maxf );
    /**  Registers a randomised boolean Uniform activated with a given probability.
     *
     * @param name  GLSL uniform name to bind once the program is compiled. (in)
     * @param pro   Probability (0..1) that the Uniform rolls "true" on each reset. (in)
     **/
    void addUniform( const std::string &name, float pro );

    // FORMULA LAYER (the MilkDrop lesson): attach a per-frame expression that
    // is evaluated against the live audio features and uploaded as the float
    // uniform `name` — presets can script mappings without shader edits.
    // Evaluated in applyAudioFeatures AFTER the random params, so a formula
    // deliberately overrides a <float> of the same name.
    /**  Attaches a per-frame scripted expression that drives a float uniform.
     *
     * @param name     GLSL uniform name the compiled expression's result is uploaded to. (in)
     * @param formula  Expression source text, evaluated against the ExprVars variable set. (in)
     *
     * Compiles @p formula into an ExprProgram and, if it compiles successfully,
     * appends it to m_exprs; evaluated every frame in applyAudioFeatures() AFTER the
     * random Uniform params, so a formula on the same uniform name deliberately
     * overrides the corresponding `<float>` entry. Also re-rolls the three
     * m_exprSeeds values available to formulas as seed1/seed2/seed3.
     **/
    void addExpression( const std::string &name, const std::string &formula );

    /**  Uploads all audio-reactive uniforms (levels, onsets, spectrum, sim samplers, shadow/OIT/depth state,
     * formula-layer results, 2D camera rig) that this shader's program declares.
     *
     * @param f  Current frame's audio analysis snapshot. (in)
     *
     * Called AFTER setUniforms() has run, while the shader program is still active.
     *
     * Motion is delivered as pre-integrated, continuous phase offsets
     * (audioPhase / audioAdvance from RenderPipeline::paint) rather than by scaling
     * the speed/speedTunnel uniforms.  Scaling those used to remap the whole
     * time*speed phase per-frame and caused violent flicker; the base speeds are
     * now left untouched so they advance smoothly.
     *
     * Shaders that don't declare a given audio uniform get location -1, so the
     * corresponding upload is silently skipped.
     **/
    virtual void applyAudioFeatures( const AudioFeatures &f );

    // Fill the ExprVars variable array (ExprVars::V_COUNT floats) from an
    // AudioFeatures snapshot.  Shared by the formula layer in
    // applyAudioFeatures and by Scene3DShader::runGenerator's audio-override
    // pass, so a formula sees IDENTICAL variable semantics in both — two
    // copies of this mapping would drift, and a mapping that behaves
    // differently in the compute stage than in the fragment stage is the
    // kind of bug a screenshot can't explain.
    /**  Fills the ExprVars variable array from an AudioFeatures snapshot.
     *
     * @param f        Audio analysis snapshot to read features from. (in)
     * @param timeVal  Current animation time, written into ExprVars::V_TIME. (in)
     * @param seeds    Three per-activation random seeds, written into V_SEED1..V_SEED3. (in)
     * @param v        Destination array of at least ExprVars::V_COUNT floats. (in)
     *
     * Shared by the formula layer (applyAudioFeatures) and Scene3DShader's generator
     * audio-override pass, so a formula sees IDENTICAL variable semantics in both -
     * duplicating this mapping would risk the two paths silently drifting apart.
     **/
    static void fillExprVars( const AudioFeatures &f, float timeVal,
                              const float seeds[3], float *v );

    /**  KALEIDO_UNIFORM_LOG: writes the frame's line -- the audio uniforms applyAudioFeatures() uploaded since
     * the last one -- and starts the next.  Nothing without the log.
     *
     * @param seconds  The frame's time on the frame clock. (in)
     **/
    static void flushUniformLog( double seconds );

    /**  Registers a randomised float Uniform whose min/max bounds themselves interpolate between two ranges over time
     * (BASE_TYPE_INTERPOLATOR_FLOAT).
     *
     * @param name                 GLSL uniform name to bind once the program is compiled. (in)
     * @param interpolatorMinMinf  Lower bound of the range the interpolated minimum is drawn from. (in)
     * @param interpolatorMinMaxf  Upper bound of the range the interpolated minimum is drawn from. (in)
     * @param interpolatorMaxMinf  Lower bound of the range the interpolated maximum is drawn from. (in)
     * @param interpolatorMaxMaxf  Upper bound of the range the interpolated maximum is drawn from. (in)
     **/
    void addUniformInterpolator( const std::string &name, float interpolatorMinMinf,
                                 float interpolatorMinMaxf,
                                 float interpolatorMaxMinf,
                                 float interpolatorMaxMaxf );

    /**  The currently rolled solo duration (seconds) for this effect.
     *
     * @return
     *   The currently rolled solo duration (seconds) for this effect.
     **/
    unsigned int getTimeSolo() const;
    /**  Rolls the solo and the interpolation duration anew within the entry's ranges, and nothing else.
     *
     * resetParameters() and every setUniforms() do it too.  The scheduler calls it for an entry that keeps running
     * into a new solo (SceneScheduler: nothing to fade to) -- without a draw in between (the scene plan run,
     * Kaleidoscope.exe --schedule) its solo would otherwise stay on one roll for hours.
     **/
    void rollTimes()
    {
        m_timeSolo = getInterpolatedTime( m_minTimeSolo, m_maxTimeSolo );
        m_timeInterpolation = getInterpolatedTime( m_minTimeInterpolation, m_maxTimeInterpolation );
    }
    /**  The entry's solo range, as the preset gave it (absent or 0: 20..90 s).
     *
     * @return
     *   Shortest solo in seconds.
     **/
    unsigned int minTimeSolo() const { return m_minTimeSolo; }
    /**  See minTimeSolo().
     *
     * @return
     *   Longest solo in seconds (getTimeSolo() rolls below it).
     **/
    unsigned int maxTimeSolo() const { return m_maxTimeSolo; }
    /**  The currently rolled interpolation (cross-fade) duration (seconds) for this effect.
     *
     * @return
     *   The currently rolled interpolation (cross-fade) duration (seconds) for this effect.
     **/
    unsigned int getTimeInterpolation() const;

    /**  Sets the scene's restlessness, the busyness the scheduler matches against the music's arousal.
     *
     * @param complexity  1..10 from the preset's complexity attribute -- measured since 17.10.2026 (motion on
     *                    coarse blocks and edge strength, Tools/sync_scene_measures.py), not the GPU cost, which is
     *                    gpuMs. (in)
     **/
    void setComplexity( unsigned int complexity )
    {
        m_complexity = complexity;
    };
    /**  The scene's restlessness (setComplexity()).
     *
     * @return
     *   1..10: calm .. busy.
     **/
    unsigned int getComplexity() const
    {
        return m_complexity;
    };
    /**  Sets the probability threshold used by useShader().
     *
     * @param probability  The new threshold. (in)
     **/
    void setProbability( float probability )
    {
        m_probability = probability;
    };
    /**  Sets the scene's show value (Tools/preset_fit.tsv's interest, which the generator writes into the preset).
     *
     * @param interest  0..10; 0 when the preset does not say. (in)
     **/
    void setInterest( int interest ) { m_interest = interest; }
    /**  The scene's show value: how spectacular and filmic it is, 0..10 (0 when the preset does not say).
     *
     * @return
     *   The interest from the preset entry.
     **/
    int interest() const { return m_interest; }
    /**  Sets where in a space journey the scene belongs, and with which ship (the preset's voyage="...").
     *
     * @param tag  "stage:Ship[,...]", see VoyagePlanner::add(); empty: no part of a journey. (in)
     **/
    void setVoyage( const std::string &tag ) { m_voyage = tag; }
    /**  The scene's place in a space journey.
     *
     * @return
     *   The preset's voyage attribute; empty when it has none.
     **/
    const std::string &voyage() const { return m_voyage; }
    /**  Sets the scene's measured GPU time (the preset's gpuMs, written by Tools/sync_scene_measures.py).
     *
     * @param ms  Milliseconds a frame at 1920 x 1080 (the whole pipeline, measured in the screening); 0 = unknown. (in)
     **/
    void setGpuMs( float ms ) { m_gpuMs = ms > 0.f ? ms : 0.f; }
    /**  The scene's measured GPU time, the start value of the adaptive resolution before the scene was seen live.
     *
     * @return
     *   Milliseconds a frame at 1920 x 1080; 0 when the preset does not say.
     **/
    float gpuMs() const { return m_gpuMs; }
    /**  True with probability m_probability (Bernoulli draw); used to decide whether this effect activates.
     *
     * @return
     *   True with probability m_probability (Bernoulli draw); used to decide whether this effect activates.
     **/
    bool useShader() const;

    // True if this effect's fragment shader samples the reaction-diffusion field
    // (declares the "texSim" uniform).  Cached on first query.  Lets the host run
    // the GPU simulation only while an effect that displays it is on screen.
    /**  True if this effect's compiled fragment shader declares the "texSim" (reaction-diffusion) sampler.
     *
     * @return
     *   True if this effect's compiled fragment shader declares the "texSim" (reaction-diffusion) sampler. Cached
     *   after first query; false if not yet compiled.
     **/
    bool usesSim();
    /**  True if this scene is STAGED: it reads `sceneProgress` or its rig formulas use `progress`.
     *
     * @return
     *   True if the scene is staged, false otherwise.
     *
     * Before the first compile the answer comes from the source text (sourceUsesProgress()), after it from the program;
     * both are cached.
     **/
    bool usesProgress();
    bool sourceUsesProgress() const;
    /**  Re-time the progress ramp so progress reaches 0.95 in @p secs from now, continuously (no jump in the current
     * value).
     *
     * @param secs  Seconds from now at which progress should reach 0.95; below 1 s nothing changes. (in)
     *
     * The origin used is #m_progressT0, NOT #m_activationTime, so `sceneTime` is untouched -- the 19 scenes that fly on
     * it would cut otherwise.
     **/
    void setClimaxIn( float secs );
    /**  Re-time the progress ramp so progress reaches 1 in @p secs from now -- the end of the solo the scheduler has
     * actually planned -- continuously (no jump in the current value).
     *
     * @param secs  Seconds from now at which the solo ends; below 1 s nothing changes. (in)
     **/
    void setStayIn( float secs );
    /**  Lets the scene start in the middle of its story: its next activation begins at this progress.
     *
     * @param p  Progress 0..1 at which the scene comes in. (in)
     *
     * For a cut that lands on a scene's event (a drop that goes to the jump of a space journey).  Holds for one
     * activation, and must be set before its first frame.  `sceneTime` starts at 0 as always.
     **/
    void enterAt( float p ) { m_enterAt = p < 0.f ? 0.f : ( p > 0.9f ? 0.9f : p ); }

    // Same for the fluid simulation ("texFluid" uniform, unit 8).
    /**  True if this effect's compiled fragment shader declares the "texFluid" sampler (fluid simulation, unit 8).
     *
     * @return
     *   True if this effect's compiled fragment shader declares the "texFluid" sampler (fluid simulation, unit 8).
     *   Cached after first query.
     **/
    bool usesFluid();

    // Same for the volumetric smoke/fire simulation ("texSmoke3D" uniform, unit 9).
    /**  True if this effect's compiled fragment shader declares the "texSmoke3D" sampler (volumetric smoke/fire, unit
     * 9).
     *
     * @return
     *   True if this effect's compiled fragment shader declares the "texSmoke3D" sampler (volumetric smoke/fire,
     *   unit 9). Cached after first query.
     **/
    bool usesSmoke3D();

    // Same for the self-similarity matrix ("texSSM" uniform, unit 10).
    /**  True if this effect's compiled fragment shader declares the "texSSM" sampler (self-similarity matrix, unit
     * 10).
     *
     * @return
     *   True if this effect's compiled fragment shader declares the "texSSM" sampler (self-similarity matrix, unit
     *   10). Cached after first query.
     **/
    bool usesSSM();
    /**  True if this effect's compiled fragment shader declares the "texSpectro" sampler (scrolling spectrogram
     * history).
     *
     * @return
     *   True if this effect's compiled fragment shader declares the "texSpectro" sampler (scrolling spectrogram
     *   history). Cached after first query. Virtual so subclasses may special-case it.
     **/
    virtual bool usesSpectro();

    // Same for the Physarum trail map ("texPhysarum" uniform, unit 11).
    /**  True if this effect's compiled fragment shader declares the "texPhysarum" sampler (Physarum trail map, unit
     * 11).
     *
     * @return
     *   True if this effect's compiled fragment shader declares the "texPhysarum" sampler (Physarum trail map, unit
     *   11). Cached after first query.
     **/
    bool usesPhysarum();
    // Bit k set = this shader declares CfxInfoTable[k].sampler (compute-FX sims).
    /**  Bitmask over CfxKindE; bit k is set when this shader declares CfxInfoTable[k]'s sampler uniform.
     *
     * @return
     *   Bitmask over CfxKindE; bit k is set when this shader declares CfxInfoTable[k]'s sampler uniform. Resolved
     *   (and each found sampler's texture unit bound) once per compiled program.
     **/
    unsigned int cfxMask();

    // The fragment-shader file this effect uses (for the debug overlay).
    /**  Leaves the world on screen because it shows nothing (RenderPipeline::updateEmptyLab()): a lab that plays in
     * acts goes on to its next act, the 3D lab turns its fold core to none, and its space to the plain lattice if that
     * was not it.  The slice lab first takes what it has tried out of sight and found good (stepTrial()).
     *
     * @param soon  The world will show nothing in a few seconds (stepTrial()), it still does: the change takes its
     * usual time.  Otherwise it is a short one, for there is nothing to see. (in)
     *
     * @return
     *   Whether the lab could do something: false for a scene that is no chain lab, or while a change is on its way.
     **/
    bool leaveWorld( bool soon = false );
    /**  The fragment shader filename this effect compiles from, or "?" if none is set.
     *
     * @return
     *   The fragment shader filename this effect compiles from, or "?" if none is set. Used by the debug overlay.
     **/
    const char *fragmentName() const
    {
        return m_fragmentShaderFilename.empty() ? "?" : m_fragmentShaderFilename.c_str();
    }

    // True for REAL 3D scenes (Scene3DShader): geometry + perspective camera.
    // The host uses this for the true-stereo path (per-eye rendering).
    /**  False for this base class / all 2D effects; overridden to return true only by real 3D scenes (Scene3DShader)
     * so the host can select the per-eye stereo render path.
     *
     * @return
     *   False for this base class / all 2D effects; overridden to return true only by real 3D scenes
     *   (Scene3DShader) so the host can select the per-eye stereo render path.
     **/
    virtual bool is3D() const { return false; }
    /**  Whether this 2D scene passes the photo's depth on: its fragment source has a line `// @depth` (26.11.2026,
     * plan T2; Tools/scenegen DEPTH_LIB) and writes gl_FragDepth from the photo's depth on every path.
     *
     * @return
     *   True for such a scene once its program is built; draw() then runs it with the depth test on (GL_ALWAYS) and
     *   the depth writes on, and the host treats its depth buffer as real (depthValid, parallax, stereo).
     *
     * Read from the file the program was built from (the chain runner's final pass for a chain lab), cached per
     * program, so a hot reload is seen.
     **/
    bool writesDepth();
    /**  The light cap of this scene with 16-bit intermediates: a line `// @hdrcap <X>` in its fragment source.
     *
     * @return
     *   X (above 0) for such a scene: the host keeps every pixel of its finished frame at most X
     *   (RenderPipeline::capSceneLight(), Engine/HdrCap.frag); 0 for every other scene.  An 8-bit frame is never
     *   touched.  Read with writesDepth()'s scan, cached per program.
     **/
    float hdrCap();
    /**  Whether this scene shows a loaded model -- a single recognisable solid object rather than an abstract field.
     *
     * @return
     *   false for everything except a GEOM_MESH Scene3DShader.
     *
     *  The host damps the time echo for these. That echo screen-blends the
     *  frame from ~1.4 s ago at 4.5 % larger scale, which on an abstract scene
     *  reads as a dreamy after-image and on a solid object reads as a
     *  rendering fault: a chrome torus does not have a bigger, half-transparent
     *  twin, so the eye files it as a defect rather than an effect.
     **/
    virtual bool isMeshScene() const { return false; }

    /** @name Asynchronous mesh warm-up
     *  A GEOM_MESH scene's first activation used to load its model
     *  synchronously on the render thread -- measured at 200-700 ms per model
     *  (see the MESHLOAD log line), felt as the early-minutes stutter. The
     *  host asks these two hooks instead: while the incoming scene of a fade
     *  reports meshWarmupPending(), the host requests the warm-up (a worker
     *  thread does the file/decode work) and holds the fade clock at its
     *  start, so the outgoing scene simply keeps playing until the model is
     *  ready and the fade then runs in full. Non-mesh shaders never pend.
     *  @{ */
    /**  Whether this scene still needs its model loaded before it can be faded in.
     *
     * @return
     *   Always false here; a GEOM_MESH Scene3DShader returns true until the worker has published its assets.
     **/
    virtual bool meshWarmupPending() const { return false; }
    /**  Kicks off the asynchronous model load (file read/decode on a worker thread).
     *
     * No-op here; idempotent for mesh scenes, so the host may call it every frame while meshWarmupPending() holds.
     **/
    virtual void requestMeshWarmup() {}
    /**  GL half of a finished warm-up: if the worker has published this scene's assets and the VBO is still unbuilt,
     * upload now (a few ms).
     *
     * @return
     *   True if an upload happened -- the caller counts it as this frame's one warm-up step.
     **/
    virtual bool finishMeshWarmup() { return false; }

    /**  Does this effect currently hold an uploaded mesh (vertex buffer plus material textures)?
     *
     * @return
     *   True only for a mesh scene whose GL residency can be given back; false for every other kind.
     **/
    virtual bool meshResident() const { return false; }
    /**  Frees this effect's uploaded mesh so the memory goes back to the driver.
     *
     * The scene reloads asynchronously the next time it is drawn. The caller must
     * make sure the scene is neither on screen nor fading in.
     **/
    virtual void releaseMesh() {}
    /**  Does this effect hold the built geometry of a procedural 3D scene (every 3D kind but a mesh)?
     *
     * @return
     *   True only for a procedural 3D scene whose vertex buffers can be given back; false for every other kind.
     **/
    virtual bool geometryResident() const { return false; }
    /**  Frees a procedural 3D scene's geometry (vertex buffer, VAO, a generator's buffers); its programs stay.
     *
     * The scene builds it again on its next draw (a few ms). The caller must make sure the scene is neither on
     * screen nor fading in.
     **/
    virtual void releaseGeometry() {}
    /** @} */

    // The 3D projection's clip planes, shared so a depth-reading effect can
    // linearise what it samples.  They live here rather than in Scene3DShader
    // because the CONSUMER is the combine stage, which knows nothing about
    // scenes — and a copy of these numbers that drifts out of step with the
    // projection would silently distort every depth-based effect.
    static constexpr float SceneNear = 0.5f; ///< Shared 3D projection near clip plane, for linearising sampled depth
                                             ///< in a combine-stage effect.
    static constexpr float SceneFar = 220.f; ///< Shared 3D projection far clip plane, for linearising sampled depth in
                                             ///< a combine-stage effect.
    // tan(55 degrees / 2).  Together with near/far and the aspect this is
    // everything needed to rebuild a view-space position from a depth sample,
    // which is what separates real screen-space occlusion from a fake one.
    static constexpr float SceneTanHalfFovY = 0.52056705f; ///< tan(55 deg / 2); with near/far and aspect, enough to
                                                           ///< reconstruct a view-space position from a depth sample.

    // Whether each texture-effect FBO's depth attachment holds real geometry
    // this frame (set by RenderPipeline; [0] = tex0's scene, [1] = tex1's).
    static float M_DepthValid[2]; ///< Per-slot (tex0/tex1) flag: whether that FBO's depth attachment holds real 3D
                                  ///< geometry this frame. Set by RenderPipeline.

    // ---- shadow mapping ----
    // A scene cannot simply be re-projected by the engine: every scene places
    // its OWN camera before applying projM, so substituting a light matrix for
    // projM would light the scene from a direction that ignores that placement.
    // The depth pass is therefore a CONTRACT the scene opts into: while
    // shadowPass is 1 it must project its world position with lightM instead,
    // and its fragment shader must return immediately.
    //
    // lightM covers a fixed 2*ShadowExtent cube at the origin.  A scene that
    // wants shadows keeps its geometry inside it — an automatically fitted box
    // would have to be refitted every frame from bounds the host never sees.
    // Default half-width of the light's box; a scene overrides it with the
    // shadowExtent attribute when its own scale differs.
    static constexpr float ShadowExtent = 60.f; ///< Default half-width of the light's shadow box (a scene may override
                                                ///< via shadowExtent()).
    /**  The half-width of the shadow light's box for this scene; default is ShadowExtent, overridden by scenes whose
     * own scale differs.
     *
     * @return
     *   The half-width of the shadow light's box for this scene; default is ShadowExtent, overridden by scenes
     *   whose own scale differs.
     **/
    virtual float shadowExtent() const { return ShadowExtent; }
    /** Review span in seconds while a Test* preset is loaded, 0 outside it.
     *
     * sceneProgress normalises over the ROLLED solo span, which review mode then caps its display time below -- so a
     * staged scene only ever showed the first third of its arc on the very bench meant to judge it.
     * SceneScheduler::setReviewMode() owns this value.
     **/
    static float M_ReviewSolo;
    /** True in the app (main.cpp): chain labs with Engine/ChainPass/Final_NAME.frag run as passes; the editor keeps
     * the uber-shaders.
     **/
    static bool M_ChainRunner;
    /** No GL context (the scene plan run, ScheduleSim.h): a chain lab's walk host is read from its source
     * (`uniform float walkHost`, `// @chainclasses`) instead of the linked program.
     **/
    static bool M_Headless;
    /// Whether every compiled formula is logged ("Expr OK"): KALEIDO_EXPR_LOG, or the editor; otherwise a preset
    /// logs one summary line.
    static bool M_ExprLog;
    /// Formulas compiled so far in this process (for the presets' summary lines).
    static int M_ExprCompiled;
    /** The 2D chain runner's resolution relative to the frame (ini "chainScale", 0.5..1; KALEIDO_CHAIN_SCALE): below
     * 1 the chain passes run on a coarser grid and the lab's last pass reads them bilinearly (not across seams).
     **/
    static float M_ChainScale;
    /** The drawing preset's floor on scene fades (timeSceneFadeMin, seconds; 0 = not a calm preset), set every frame by
     * the pipeline that draws (each preset has its own pipeline, so not where the preset is read).
     * A walking chain lab in a calm preset changes like the scenes around it: every stage fade at least this long,
     * never hurried past the music's normal speed, and no turn on a drop (02.12.2026: in Ambient and SpaceAmbient the
     * labs, 35-40 % of the screen time, swapped their whole map in 4 s on every section and in 1.5 s on a drop, up
     * to 2.5 times faster still -- the "abrupt transitions" the user saw, while every scene fade kept its 8 s).
     **/
    static float M_CalmFadeMin;
    /** The modulation (Modulation.h, docs/engine-internals.md (74)): on for the show (RenderPipeline::loadSettings(),
     * ini "modulation", env KALEIDO_MOD), off in the editor, the tools and a frozen comparison run. */
    static bool M_ModOn;
    /** The user's amount of modulation (ini "modAmount", env KALEIDO_MOD set to the amount): 1 as the presets ask. */
    static float M_ModUser;
    /** The drawing preset's amount and speed of modulation (preset attributes modAmount, modRate), set every frame by
     * the pipeline that draws. */
    static float M_ModAmount;
    static float M_ModRate; ///< See M_ModAmount.
    /** The music as voices (MusicPatch.h), set every frame by the pipeline that draws; null (the editor, the tools): no
     * scene is played by the music. */
    static const musicpatch::Voices *M_Voices;
    /** The user's amount of the music patch (ini "musicPlay", env KALEIDO_MUSIC_PLAY): how far the music moves the
     * scenes' knobs and constants, 0 nothing, 1 as the presets ask, up to 2. */
    static float M_MusicPlay;
    /**  The modulation of this activation in words (the log, the remote).
     *
     * @return
     *   "knob sizeP <- lorenz.0 (40 %), const 2 (6.0 in main) <- lorenz.1 (+-12 %)", or "" without routes.
     **/
    std::string modInfo() const;
    /**  What the music plays in this activation, in words (the log).
     *
     * @return
     *   "kick -> knob glowP (0.12, calm 0.20), melody -> const 6.0 in main (-0.08, calm -0.08)", or "" without routes.
     **/
    std::string musicInfo() const;
    /** Supersampling of the sparkling chain classes (ini "chainSupersample", KALEIDO_CHAIN_SS=0 off): their chain
     * passes run on a doubled grid and the last pass averages four photo samples; only at chainScale 1.
     **/
    static bool M_ChainSS;
    /** KALEIDO_FREEZE_TIME (set by RenderPipeline): the scene time every effect shows in a comparison run; < 0: off. */
    static float M_FreezeTime;
    /** The host's VJ freeze this frame (set by RenderPipeline): the chain walk and the 3D chains' flight stand
     * still.
     **/
    static bool M_Frozen;
    /** A comparison run's fixed frames (set by RenderPipeline): the step every scene's own field (the state pass)
     * takes this frame, so the field evolves exactly the same in every run before the frame freezes; < 0: none.
     **/
    static float M_FixedDt;
    /** How fast the scene time runs this frame against the wall clock (set by RenderPipeline): 1 normally, down
     * to 0.05 while the music holds its breath (applyTransportModifiers()).  Below #StateHoldRate the scenes' own
     * fields take no steps: at a twentieth of the pace a field of 120 steps a second took one whole step every
     * fifth frame, and the held picture twitched (04.12.2026).
     **/
    static float M_TimeRate;
    /** The time rate below which a scene's own field stands still (#M_TimeRate). */
    static constexpr float StateHoldRate = 0.3f;
    /** The second photo's fade between its two slots this frame (set by RenderPipeline::updateImageState()): the
     * `photoBMix` every scene that declares it receives, 0 = slot 0 (unit PhotoBUnit), 1 = slot 1 (PhotoBUnit + 1).
     **/
    static float     M_PhotoBMix;
    static const int PhotoBUnit = 38; ///< Units of the second photo's slots: texPhotoB0 here, texPhotoB1 one up.
    /** The photo's depth (26.11.2026, PhotoDepth.h; set by RenderPipeline::updateImageState()): `photoDepthAmt`,
     * 1 where the photo in tex0 (x) / tex1 (y) carries a depth map in its alpha channel, else 0 (alpha is 255 then).
     * A shader mixes it with `interpolation` like the colour.
     **/
    static float M_PhotoDepthAmt[2];
    /** The parts of the photos in tex0 and tex1 along their own outlines (PhotoParts.h), 0 where none are known: the
     * chain labs' pieces of the group motif read them. **/
    static GLuint M_PhotoPartsTex[2];
    /** `photoFocus`: the subject centre of the photo in tex0 (xy) and tex1 (zw), texture coordinates; the picture's
     * centre (0.5, 0.5) where it was not measured.
     **/
    static float M_PhotoFocus[4];
    /** `photoSubject`: depth threshold (subject = depth >= it) and confidence 0..1 of the photo in tex0 (xy) and
     * tex1 (zw); (1, 0) where not measured.
     **/
    static float M_PhotoSubject[4];
    /** The distances a photo's depth is laid on (plan T2): x for depth 1 (near), y for depth 0 (far), in the units
     * of the shared projection (SceneNear .. SceneFar).  Between them the depth is linear in inverse distance -- in
     * window depth -- as the maps are (relative inverse depth, stretched per photo).  KALEIDO_DEPTH_RANGE="near,far"
     * overrides it for a calibration run.
     **/
    static float M_PhotoDepthDist[2];
    /** Per scene slot (the active scene's tex0 / the next one's tex1 in the combine stage): 1 where that scene's
     * depth is a photo's (a 2D scene with `// @depth`), 0 for a 3D scene or none -- `depthPhoto`, so a depth effect
     * can be quieter on a photo than in a room (set by RenderPipeline with M_DepthValid).
     **/
    static float M_DepthPhoto[2];
    /** `photoMask`: how well depth >= threshold outlines the subject of the photo in tex0 (x) / tex1 (y), the IoU
     * photo_info.tsv's `mask` column gives (0 without a measure) -- a subject mask (plan M3) is drawn only where it is
     * high; photoSubject's confidence is about the centre alone.
     **/
    static float M_PhotoMask[2];
    /**  The window depth (0..1) of a distance in the shared projection (SceneNear, SceneFar).
     *
     * @param dist  The distance from the camera. (in)
     *
     * @return
     *   The depth-buffer value a 3D scene would write there.
     **/
    static float windowDepth( float dist )
    {
        const float n = SceneNear, f = SceneFar;
        return 0.5f * ( ( f + n ) / ( f - n ) - 2.f * f * n / ( ( f - n ) * dist ) ) + 0.5f;
    }
    /** Score cues live this frame (set by RenderPipeline, CueReceiver.h): the chain walk takes the generator's
     * section and drop counters (M_CueSections, M_CueDrops) instead of the analyser's.
     **/
    static bool M_CueLive;
    static int  M_CueSections; ///< The scheduler's section counter while M_CueLive.
    static int  M_CueDrops;    ///< The scheduler's drop counter while M_CueLive.
    /** Taste per chain class, classTasteKey() -> weight in [0.6, 1.6] (absent: 1).
     *
     * Likes and skips of a chain lab weight the classes it showed; among three targets in the music's region the walk
     * takes one with odds after these weights.  Shared by every lab; RenderPipeline loads and saves it.
     **/
    static std::map<std::string, float> M_ClassTaste;
    /** When each chain class was last on screen: classTasteKey() -> seconds since the epoch (wall clock).
     *
     * The walk weighs its candidate classes by how long ago the viewer saw them (classNovelty() in
     * LongRunVariety.h), so over days every class comes round instead of the music's favourite few.  Shared by every
     * lab; RenderPipeline loads it and stores what changed (M_ClassSeenDirty).
     **/
    static std::map<std::string, double> M_ClassSeen;
    static std::set<std::string>         M_ClassSeenDirty; ///< Keys of M_ClassSeen changed since they were stored.
    /** The walk weighs its candidates by novelty (M_ClassSeen); RenderPipeline turns it off for a scripted run
     * (KALEIDO_SEED ...), which must not depend on the wall clock or the settings file.
     **/
    static bool M_ClassNovelty;
    /**  The taste key of a chain class: "<stage knob>/<class name>" ('/' in the name made '_').
     *
     * @param knob  Stage knob ("chainAP", "coreP", ...). (in)
     * @param cls   Class name from "// @chainclasses". (in)
     *
     * @return
     *   The key, e.g. "chainAP/kaleidoscope".
     **/
    static std::string classTasteKey( const char *knob, const std::string &cls );
    /**  The next chain lab starts on its own roll, not on the chain of the lab going out (a skip or a scene picked by
     * hand: the viewer wants something else).
     *
     * Holds for 5 s.
     *
     * @sideeffects
     *   Changes s_noCarryAt, s_noCarrySet.
     **/
    static void noCarryOver();
    /**  Multiplies the taste of every class this lab shows now (walking stages; 'none' left out), clamped to [0.6,
     * 1.6].
     *
     * @param mul  Factor (a like > 1, a skip < 1). (in)
     *
     * @return
     *   The changed entries (key, new weight), for the caller to persist; empty for anything but a chain lab that
     *   walks or shows a fixed chain.
     *
     * @sideeffects
     *   Changes M_ClassTaste.
     **/
    std::vector<std::pair<std::string, float>> bumpClassTaste( float mul );
    static float M_ShadowExtent; ///< The ACTIVE scene's shadowExtent() (world units, half-width of the light box),
                                 ///< published by RenderPipeline so the shadow receivers and the light matrix use the
                                 ///< same box.
    static float M_ShadowPass;   ///< 1 during light 1's depth-only pass, 0 otherwise; uploaded as the `shadowPass`
                                 ///< uniform.
    static float M_LightM[16]; ///< Light 1's view-projection matrix, column-major; uploaded as `lightM`, recomputed per
                               ///< frame by RenderPipeline::updateLightMatrix().
    static float M_LightDir[3]; ///< Light 1's direction (unit vector towards the light); uploaded as `lightDir`.
    /**  True if this effect's compiled fragment shader declares the "texShadow" sampler (shadow map).
     *
     * @return
     *   True if this effect's compiled fragment shader declares the "texShadow" sampler (shadow map). Cached after
     *   first query. A program that also declares the knob "shadowMapP" (Tools/scenegen/patch_shadow3d.py) counts
     *   only while that knob's rolled value is above 0.
     **/
    bool usesShadow();

    // ---- second, independent shadow-casting light ("studio" two-light setup) ----
    // Same contract as the light above, entirely separate state: a scene opts
    // in by ALSO declaring "texShadow2" (lookup) and, in its .vert, an extra
    // "if (shadowPass2 > 0.5) gl_Position = lightM2 * ..." branch (its OWN
    // depth-only projection) alongside the existing shadowPass branch -- the
    // host cannot add that branch for a scene, since the depth pass IS the
    // scene's own vertex shader running with a different matrix bound. Reuses
    // shadowExtent/shadowTexel (same box, same map resolution as light 1).
    static float M_ShadowPass2;  ///< 1 during light 2's depth-only pass (kept separate from M_ShadowPass so a shader's
                                 ///< .vert can tell which matrix to project with).
    static float M_LightM2[16];  ///< Light 2's view-projection, column-major.
    static float M_LightDir2[3]; ///< Light 2's direction.
    /**  True if this effect's compiled fragment shader declares the "texShadow2" sampler (second shadow map).
     *
     * @return
     *   True if this effect's compiled fragment shader declares the "texShadow2" sampler (second shadow map).
     *   Cached after first query.
     **/
    bool usesShadow2();

    // ---- order-independent transparency ----
    // Same shape of contract as the shadow pass.  oitPass is 0 for the scene's
    // opaque geometry and 1 for its transparent geometry, which is drawn into
    // an accumulation target instead of the frame.
    static float M_OitPass; ///< 0 while rendering opaque geometry, 1 while rendering transparent geometry into the OIT
                            ///< accumulation target.
    /**  True if this effect's compiled fragment shader declares the "oitPass" uniform (order-independent
     * transparency).
     *
     * @return
     *   True if this effect's compiled fragment shader declares the "oitPass" uniform (order-independent
     *   transparency). Cached after first query.
     **/
    bool usesOit();

    // ---- per-scene baked field (X.comp companion, opt-in) ----
    // Unlike ComputeFX's shared, fixed-algorithm simulations (texFlame,
    // texParticles, ...) this is SCENE-OWNED: a 2D effect that ships its own
    // "X.comp" next to "X.frag" gets it compiled and dispatched automatically,
    // writing whatever it wants into a per-instance 3D texture the fragment
    // shader reads back as "texBake" (unit 33) -- e.g. a raymarcher pre-baking
    // its distance field so the per-pixel march samples a texture instead of
    // live-evaluating an expensive SDF at every step. Re-baked periodically
    // (not every frame, see BakeIntervalFrames) rather than once, so slowly
    // audio-morphing parameters stay visibly reactive without paying the bake
    // cost 60 times a second.
    /**  True if this effect's compiled fragment shader declares the "texBake" sampler.
     *
     * @return
     *   True if this effect's compiled fragment shader declares the "texBake" sampler. Cached after first query.
     **/
    bool usesBake();
    /**  True if this effect's compiled fragment shader declares the "texState" sampler: a field of its own that it
     * carries from frame to frame (see stepState()).
     *
     * @return
     *   True if the shader declares and uses "texState". Cached per program.
     **/
    bool usesState();
    /**  True if this effect's compiled fragment shader declares the "texMandelbrot" sampler.
     *
     * @return
     *   True if this effect's compiled fragment shader declares the "texMandelbrot" sampler. Cached after first
     *   query; see ComputeFX::stepMandelbrot() for why this bypasses the generic cfxMask() system.
     **/
    bool usesMandelbrot();
    /**  True if this effect samples its input image at explicit mip levels (`textureLod(tex0` in its source).
     *
     * @return
     *   True if the source calls textureLod on tex0 (read once, then cached).
     *
     * For an overlay/FX shader the input is the finished scene frame, which has no
     * mip chain of its own; RenderPipeline::renderOverlayPass() builds one only
     * while an FX that asks for it is on screen (FxChain: a rolled transform chain
     * squeezes the frame and shimmers without mips).  Read from the source file
     * once and cached; reset on recompile.
     **/
    bool usesSceneLod();
    /**  True if this shader reads the depth of both scenes of a fade (`texDepth1` in its source).
     *
     * @return
     *   True if the source names texDepth1 (read once, then cached).
     *
     * An overlay that does draws its effect once for each scene of a fade, each through that scene's own depth, and
     * mixes the two by `interpolation`; RenderPipeline::renderOverlayPass() hands it the fade's weight for that.
     * Read from the source file once and cached; reset on recompile.
     **/
    bool usesSceneDepth();
    /**  Whether this transition moves the parts of the two scenes (the group `motif`).
     *
     * @return
     *   True if the source names texPartsA (read once, then cached; reset on recompile).
     *
     * RenderPipeline then cuts both scenes at the fade's start (FrameParts) and holds the fade until the maps are
     * there.
     **/
    bool usesFrameParts();
    /**  Sets the colour grades this entry may wear: the preset attribute grade="fade,grey,sepia".
     *
     * @param list  Comma-separated grade names (fade, grey, sepia). (in)
     *
     * One of them is rolled per activation (resetParameters()) and applied to the
     * finished frame by Present.frag -- how a colourful scene takes its place in a
     * dark preset such as Noir.  Unknown words are ignored; an empty list means no grade.
     **/
    void setGradeModes( const std::string &list );
    /**  The grade rolled for the current activation: 0 none, 1 faded, 2 grey, 3 sepia.
     *
     * @return
     *   The grade rolled for the current activation: 0 none, 1 faded, 2 grey, 3 sepia.
     **/
    int gradeMode() const { return m_gradeMode; }
    /**  True while this effect is a chain lab walking with the music (see stepChainWalk()).
     *
     * @return
     *   True while the walk is active.
     *
     * The scheduler then leaves the music's cues to the effect: a section change
     * or a drop walks the chain on instead of cutting to another scene, so one lab
     * can carry a whole set.
     **/
    bool walksWithMusic() const { return m_walk.active; }
    /**  What the first frame on screen decides without GL (the scene plan run, ScheduleSim.h): whether this
     * activation's chain walks (EffectShader::stepChainWalk() decides it from the rolled knobs once the program
     * runs).  Needs M_Headless.
     **/
    void simulateWalk();
    /**  True if this entry is a chain lab that walks every time it runs: its shader takes the host's walk and the
     * entry rolls morphP only where the walk is on.
     *
     * @return
     *   True for a walking chain lab (read once, then cached).
     *
     * GL-free, so the scheduler can sort the labs out at load time (SceneScheduler::setLabShare()): the shader file
     * declares `uniform float walkHost` and lists its classes (`// @chainclasses`), and the entry's morphP range
     * starts at the walk threshold (0.5; 0.15 for a lab that runs its chain as passes).
     **/
    bool isWalkingLab();
    /**  The chain lab's current chain in words, one line per stage, for the shader-info overlay (key v).
     *
     * @return
     *   Lines separated by '\n', or an empty string.
     *
     * Reads the "// @chainclasses <knob> name|name|..." lines the generator writes
     * into every chain lab (Tools/scenegen/chain_classes.py -- the classes in the
     * shader's energy order) and names what each stage shows now: the rolled knob,
     * or, while the lab walks, the shown class and the one it fades to with the
     * fade's progress.  Frozen likes (ChainLike*) have constants instead of knobs;
     * those are read from the source.  Empty for every other shader.
     **/
    std::string chainInfo();

    // ---- Song-structure memory ----
    // Snapshot / restore of all rolled per-activation parameter values, so a
    // recognised section (chorus #2 = chorus #1) replays the exact same look.
    /**  Captures the current value of every registered Uniform.
     *
     * @return
     *   One float per Uniform in m_uniforms, in registration order.
     *
     * Used for song-structure memory: snapshotting a recognised section (e.g. chorus
     * #1) lets a later matching section (chorus #2) restore the exact same rolled look.
     **/
    std::vector<float> snapshotParameters() const
    {
        std::vector<float> v;
        v.reserve( m_uniforms.size() );
        for ( const Uniform *u : m_uniforms )
            v.push_back( u->snapshotValue() );
        return v;
    }
    /**  Restores every registered Uniform's value from a prior snapshotParameters() call.
     *
     * @param v  Snapshot values, applied in registration order; extra/missing entries are ignored. (in)
     **/
    void restoreParameters( const std::vector<float> &v )
    {
        for ( size_t i = 0; i < m_uniforms.size() && i < v.size(); ++i )
            m_uniforms[i]->restoreValue( v[i] );
    }
    /**  The rolled value of every registered Uniform together with its name.
     *
     * @return
     *   (name, value) per Uniform in m_uniforms, in registration order.
     *
     * Used to remember a liked roll (key 'f'): for the chain-lab scenes the rolled
     * knobs ARE the scene -- which transforms make up the chain -- so writing them
     * down is what lets a good roll become a fixed, named entry later.
     **/
    std::vector<std::pair<std::string, float>> namedParameters() const
    {
        std::vector<std::pair<std::string, float>> v;
        v.reserve( m_uniforms.size() );
        for ( const Uniform *u : m_uniforms )
            v.emplace_back( u->getName(), u->snapshotValue() );
        return v;
    }

    /**  The current value of one rolled parameter, by name (rays, 27.11.2026: a preset knob the present pass reads).
     *
     * @param name  The parameter's name as in the preset. (in)
     * @param def   The value where this entry has no such parameter. (in)
     *
     * @return
     *   The rolled value, or def.
     **/
    float namedParameter( const char *name, float def ) const
    {
        for ( const Uniform *u : m_uniforms )
            if ( u->getName() == name )
                return u->snapshotValue();
        return def;
    }

    // ---- Mood tags (config attribute mood="dark,calm,...") ----
    /** Bitmask flags parsed from a preset's mood="..." config attribute. */
    enum MoodFlagsE
    {
        MOOD_DARK = 1,
        MOOD_BRIGHT = 2,
        MOOD_CALM = 4,
        MOOD_AGGRESSIVE = 8
    };
    /**  Sets the MoodFlagsE bitmask parsed from this effect's config.
     *
     * @param f  MoodFlagsE bits (MOOD_DARK, MOOD_BRIGHT, MOOD_CALM, MOOD_AGGRESSIVE), or-ed together. (in)
     **/
    void setMoodFlags( unsigned int f )
    {
        m_moodFlags = f;
    }
    /**  The MoodFlagsE bitmask parsed from this effect's config (0 = untagged/neutral).
     *
     * @return
     *   The MoodFlagsE bitmask parsed from this effect's config (0 = untagged/neutral).
     **/
    unsigned int moodFlags() const
    {
        return m_moodFlags;
    }
    /**  Transitions only: the shortest scene fade this transition may run in (seconds, 0 = no floor).
     *
     * @param s  Shortest fade in seconds; negative values count as 0. (in)
     *
     * With a confident rhythm the scheduler clamps every fade to four beats
     * (2 s at 120 BPM). A cross-fade is fine at that; a transition that
     * sweeps rings, spirals and caustics across the frame changes the picture
     * up to thirty times as much over the same progress, and at two seconds
     * that reads as frantic. The floor is measured per transition
     * (PresetEditor --transprofile, total variation) and written into the
     * catalogue as minFade="...".
     **/
    void setMinFade( float s ) { m_minFade = s > 0.f ? s : 0.f; }
    /**  The fade floor in seconds (0 = none).
     *
     * @return
     *   The fade floor in seconds (0 = none).
     **/
    float minFade() const { return m_minFade; }

protected:
    /**  Rolls a random duration uniformly between two bounds.
     *
     * @param minTime  Lower bound (inclusive). (in)
     * @param maxTime  Upper bound (exclusive unless equal to minTime). (in)
     *
     * @return
     *   minTime when minTime == maxTime, otherwise a value in [minTime, maxTime).
     *
     * Guards against the case minTime == maxTime, which would otherwise make
     * `rand() % (maxTime - minTime)` divide by zero.
     **/
    unsigned int getInterpolatedTime( unsigned int minTime, unsigned int maxTime );
    /** Clears the framebuffer and draws the shared fullscreen triangle (core-profile VAO from RenderPipeline.cpp). */
    void drawWindow();

    unsigned int m_width;  ///< Combine width: render target width in pixels, as last set by
                           ///< prepare()/initUniforms()/setSize().
    unsigned int m_height; ///< Combine height: render target height in pixels, as last set by
                           ///< prepare()/initUniforms()/setSize().

    // Shader and Uniforms
    // = 0 HERE, not only in the default ctor: the file-loading ctor never
    // touched it, so it held stack garbage until initUniforms() -- harmless
    // for years, until addUniform()'s late-registration path started testing
    // it BEFORE the GL loader ran (garbage nonzero -> glGetUniformLocation
    // through a still-NULL glcore pointer -> instant 0xC0000005 at startup).
    GLuint m_shProgId = 0;    ///< Id of shader program. 0 until ensureCompiled() runs. In-class-initialized to avoid
                              ///< stale garbage being read by late addUniform() calls.
    GLint m_texPointUni1;     ///< Location of the `tex0` sampler uniform.
    GLint m_texPointUni2;     ///< Location of the `tex1` sampler uniform.
    GLint m_texSizeRcpUni;    ///< Location of the `resolution` uniform (render target width/height).
    GLint m_timeUni;          ///< Location of the `time` uniform.
    GLint m_interpolationUni; ///< Interpolation between the Combines: location of the `interpolation` uniform
                              ///< (cross-fade weight).

    // ---- per-scene baked field (see usesBake() above) ----
    std::string m_bakeCompFilename; ///< Path to this scene's optional X.comp bake shader (sibling of the fragment file,
                                    ///< derived in the constructor); the file need not exist.
    GLuint m_bakeProg = 0; ///< Compiled companion compute program (0 = none, or compilation failed/not yet attempted).
    bool   m_bakeTried = false; ///< True once compilation has been attempted (attempted only once; a missing/broken
                                ///< X.comp is a permanent soft-fail, not retried every frame).
    GLuint m_bakeTex = 0; ///< GL_TEXTURE_3D the compute shader writes and the fragment shader samples as "texBake"
                          ///< (unit 33).
    int m_bakeFrame = 0;  ///< Frames since attach; modulo BakeIntervalFrames decides whether THIS frame re-bakes.
    AudioFeatures m_lastAudioForBake; ///< This frame's features, cached by applyAudioFeatures() so stepBake() -- called
                                      ///< from draw(), which takes no audio parameter -- has them.
    static const int BakeRes = 96;           ///< Cube resolution of the baked 3D texture (96^3 texels).
    static const int BakeIntervalFrames = 1; ///< Re-bake every N frames.  1: every 6th frame, as until 02.12.2026,
                                             ///< the shape moved in steps of six frames (the jump screening measured
                                             ///< them), and a bake of 96^3 texels costs little beside the per-pixel
                                             ///< march that samples it.
    /**  Lazily compiles the companion X.comp (if present) and allocates the 3D texture backing "texBake".
     *
     * Attempted once; soft-fails (usesBake() draws will silently see an all-zero field) if there is no companion file
     * or it fails to compile.
     **/
    void ensureBakeProg();
    /**  Dispatches the bake compute program on the BakeIntervalFrames cadence and binds the result to texture unit
     * 33.
     *
     * @param time   Global shader time, passed through to the compute shader as "time". (in)
     * @param audio  This frame's audio features (see m_lastAudioForBake), for whatever audio-driven parameters the
     *               specific bake shader reads. (in)
     **/
    void stepBake( float time, const AudioFeatures &audio );

    // ---- per-scene state (see usesState()) ----
    /**  Advances this scene's own field and binds it for the frame (17.10.2026).
     *
     * A scene that declares "uniform sampler2D texState" and "uniform int statePass" (and a "// @state W H RATE
     * [32]" line: field size, steps per second, 32 for RGBA32F) is drawn into a ping-pong pair of RGBA16F (or 32F)
     * textures with statePass = 1, reading its last state from texState, RATE times a second (steps accumulated over
     * sceneTime, at most 8 a frame for a field of 512K cells, up to 64 for small ones, none while the clock stands);
     * then the frame is drawn as usual with statePass = 0 and texState holding the newest state. The same program,
     * uniforms and photos serve both passes, so the step sees the music the frame sees. stateFrame counts the steps
     * since the activation (0: seed the field), stateFrac is the share of the next step already due (for motion
     * between two steps), stateRes is the field's size.
     * Cellular automata, pattern-forming equations and a photo carried by a flow live here.
     **/
    void             stepState();
    bool             m_writesDepth = false;    ///< writesDepth() for m_writesDepthProg.
    GLuint           m_writesDepthProg = 0;    ///< Program m_writesDepth belongs to (0: not yet read).
    float            m_hdrCap = 0.f;           ///< hdrCap() for m_writesDepthProg.
    int              m_usesState = -1;         ///< -1 not yet known, 0 no state, 1 the shader carries a state.
    GLuint           m_stateUsesProg = 0;      ///< Program m_usesState and the locations below belong to.
    GLuint           m_stateTex[2] = { 0, 0 }; ///< The ping-pong pair (RGBA16F, repeat, linear).
    GLuint           m_stateFbo = 0;           ///< Framebuffer the step draws into.
    int              m_stateCur = 0;           ///< Which of the pair holds the newest state.
    int              m_stateW = 0;             ///< Field width ("// @state W H RATE"; 0: half the render size).
    int              m_stateH = 0;             ///< Field height.
    float            m_stateRate = 60.f;       ///< Steps per second.
    bool             m_stateF32 = false;       ///< RGBA32F instead of RGBA16F ("// @state W H RATE 32").
    float            m_stateAcc = 0.f;         ///< Fraction of a step carried to the next frame.
    float            m_stateLastT = 0.f;       ///< sceneTime of the last step decision.
    float            m_stateFrame = 0.f;       ///< Steps since the activation.
    bool             m_stateReset = true;      ///< Seed the field anew (activation, size change).
    GLint            m_statePassUni = -1;      ///< Location of "statePass".
    GLint            m_stateTexUni = -1;       ///< Location of "texState".
    GLint            m_stateFrameUni = -1;     ///< Location of "stateFrame".
    GLint            m_stateResUni = -1;       ///< Location of "stateRes".
    GLint            m_stateFracUni = -1;      ///< Location of "stateFrac".
    GLint            m_statePrevUni = -1;      ///< Location of "texStatePrev" (-1: the scene shows only the newest).
    static const int StateUnit = 37;           ///< Texture unit of texState.
    static const int ChainPrevUnit = 49;       ///< Texture unit of texPrev3 (3D labs: the coordinates one frame ago).
    static const int StatePrevUnit = 48;       ///< Texture unit of texStatePrev: the field one step before, so a
                                               ///< scene can show mix( prev, newest, stateFrac ) -- a field stepped
                                               ///< 20 times a second otherwise changes in steps (DeJongNebula).

    std::string m_vertexShaderFilename; ///< Path to the vertex shader source (always "..\\standard.vert" in practice).
    std::string m_fragmentShaderFilename; ///< Path to this effect's fragment shader source.



    unsigned int m_timeSolo;          ///< Currently rolled "stay solo" duration in seconds, re-rolled by
                                      ///< resetParameters()/setUniforms().
    unsigned int m_timeInterpolation; ///< Currently rolled cross-fade duration in seconds, re-rolled by
                                      ///< resetParameters()/setUniforms().

    unsigned int m_minTimeSolo;          ///< Lower bound for rolling m_timeSolo.
    unsigned int m_maxTimeSolo;          ///< Upper bound for rolling m_timeSolo.
    unsigned int m_minTimeInterpolation; ///< Lower bound for rolling m_timeInterpolation.
    unsigned int m_maxTimeInterpolation; ///< Upper bound for rolling m_timeInterpolation.

    unsigned int m_complexity; ///< Visual-complexity weight used by preset selection.

    float       m_probability;  ///< Threshold used by useShader() to decide whether this effect activates.
    int         m_interest = 0; ///< Show value from the preset entry (interest="..."), 0..10; 0 when not given.
    std::string m_voyage;       ///< The scene's place in a space journey (voyage="..."); empty when not given.
    float       m_gpuMs = 0.f;  ///< Measured GPU time a frame at 1080p (gpuMs="..."); 0 when not given.

    int m_usesSim = -1;      ///< Cached usesSim() result: -1 = not yet queried, 0/1 = the compiled program does (not)
                             ///< declare `texSim`.
    int m_usesProgress = -1; ///< Cached usesProgress() result: -1 = not yet queried; 1 = reads `sceneProgress` or a rig
                             ///< formula uses `progress`.
    bool m_exprUsesProgress = false; ///< Set by addExpression() while the rig formulas are parsed when one references
                                     ///< `progress`; feeds usesProgress().
    int m_srcUsesProgress = -1;      ///< Cached sourceUsesProgress() result for the not-yet-compiled case: -1 = not yet
                                     ///< read, 0/1 = the source does (not) use `sceneProgress`.
    int m_usesFluid = -1;   ///< Cached usesFluid() result (-1 = not yet queried), same scheme as m_usesSim: the fluid
                            ///< field, `texFluid`.
    int m_usesSmoke3D = -1; ///< Cached usesSmoke3D() result (-1 = not yet queried): the volumetric smoke/fire field,
                            ///< `texSmoke3D`.
    int m_usesSSM = -1;     ///< Cached usesSSM() result (-1 = not yet queried): the self-similarity matrix, `texSSM`.
    int m_usesSpectro = -1; ///< Cached usesSpectro() result (-1 = not yet queried): the scrolling spectrogram history,
                            ///< `texSpectro`.
    int m_usesShadow = -1;  ///< Cached usesShadow() result (-1 = not yet queried): the shadow map, `texShadow`; 2 =
                            ///< behind the knob `shadowMapP`.
    int m_usesShadow2 = -1; ///< Cached usesShadow2() result (-1 = not yet queried): the second, independent shadow map,
                            ///< `texShadow2`.
    int m_usesOit = -1;  ///< Cached usesOit() result (-1 = not yet queried): order-independent transparency, `oitPass`.
    int m_usesBake = -1; ///< Cached usesBake() result (-1 = not yet queried): the per-scene baked-field texture,
                         ///< `texBake`.
    int              m_usesSceneLod = -1;   ///< Cached usesSceneLod() result (-1 = not yet read from the source file).
    int m_usesSceneDepth = -1;     ///< Cached usesSceneDepth() result (-1 = not yet read from the source file).
    int m_usesFrameParts = -1;     ///< Cached usesFrameParts() result (-1 = not yet read from the source file).
    std::vector<int> m_gradeModes; ///< Grades this entry may wear (1 faded, 2 grey, 3 sepia), from the preset attribute
                                   ///< grade="...".
    int m_gradeMode = 0;                    ///< Grade rolled for the current activation (0 = none).

    static const int WalkStages = 10; ///< Walk stages: A..D, the look, space, core, body, the stage order, the pieces.
    /** One world of a chain lab that plays in acts (stepActs()): the classes its stages show, the seeds of its pieces
     * and the photo it is made of.
     **/
    struct ChainWorld
    {
        int   kind = 0;                   ///< Kind of world (kWorldName in EffectShader.cpp).
        float x0[WalkStages] = {};        ///< Knob value shown per walk stage.
        float x1[WalkStages] = {};        ///< Fade target per walk stage.
        float f[WalkStages] = {};         ///< Fade progress 0..1 per walk stage.
        float fadeDur[WalkStages] = {};   ///< Fade length per walk stage, seconds.
        bool  fading[WalkStages] = {};    ///< Stage is fading to x1.
        float pieceW[4] = { 0, 0, 1, 0 }; ///< Uniform pieceW: the cut's seed, the view shown, the next one, how far.
        float photoB = 0.f;               ///< 1: the world shows the second photo (texPhotoB0/1) instead of the first.
        float tube[4] = { 0, 0, 0, 0 }; ///< The tunnel lab's tube: sides (0 round), roundness of the corners, turn per
                                        ///< unit of the way, depth of the ribs.
        float farLight = 1.f;             ///< The tunnel lab's light at the far end.
        float hall[2] = { 0.f, 0.f }; ///< A tunnel among the flat worlds: how far it widens into halls, where the first
                                      ///< one lies.
        float tubeSeed = 0.f;             ///< ... and the seed of its way.
        float whole = 0.f;                ///< How far the world has joined into the whole photo, 0..1 (stepRest()).
    };

    /** Host side of the chain lab's walk (uniforms walkA..walkD, walkS, walkHost).
     *
     * The shader alone cannot let the music choose where a stage walks: it has no
     * memory, so a target taken from the current audio could change mid-fade.
     * Here each stage (A..D, the look S, and in the 3D lab space/core/body) keeps
     * the knob value it shows, its
     * target and the fade progress; the music decides when a stage walks (a new
     * section, a drop, a harmonic change, or its hold time running out -- shorter
     * the more energy) and where to (the classes are ordered calm..energetic in
     * the shader, the smoothed arousal picks the region).  A returning section
     * (chorus #2) walks back to the chain it had the first time.
     **/
    struct ChainWalk
    {
        bool  active = false;      ///< Walk mode rolled (morphP >= 0.5) and the shader takes host walks.
        bool  pending = true;      ///< Reset due (activation); done lazily once the program exists.
        float x0[WalkStages] = {}; ///< Knob value shown per stage (A, B, C, D, look, space, core, body).
        float x1[WalkStages] = {};                                             ///< Fade target per stage.
        float f[WalkStages] = {};                                              ///< Fade progress 0..1 per stage.
        float fadeDur[WalkStages] = {};                                        ///< Fade length per stage, seconds.
        float hold[WalkStages] = {}; ///< Seconds since the stage last changed.
        bool  fading[WalkStages] = {};                                         ///< Stage is fading to x1.
        int   lastSection = -1; ///< Last seen AudioFeatures::sectionCount (-1 = not yet).
        int   lastDrop = -1;                                                   ///< Last seen AudioFeatures::dropCount.
        bool  cueLive = false; ///< M_CueLive at the previous step (a switch re-adopts the counters).
        float energy = 0.5f;                                                   ///< Slowly smoothed arousal (8 s).
        float energyFast = 0.5f; ///< Arousal smoothed over ~1 s: drives the walk's speed.
        float fluxS = 0.f;       ///< Spectral flux smoothed over ~0.5 s: bursts hurry a fade.
        float rate = 1.f;        ///< Current music speed of the walk (fades and holds), 0.25 .. 2.5.
        float harmCool = 0.f;    ///< Cooldown for harmonic-change walks, seconds.
        float rest = 0.f; ///< Seconds the chain still stands after its last fade (24 (1 - energy)^2: long in calm
                          ///< music); hold, harmonic and phrase walks wait for it, sections and drops do not.
        float lastPhrase = -1.f; ///< AudioFeatures::phrasePos of the previous frame (-1 = not yet): its wrap is an
                                 ///< 8-bar boundary.
        int   phraseN = 0;       ///< Phrase boundaries seen: odd ones bring a new variant, even ones a new transform.
        float next[WalkStages] = {}; ///< 3D lab: a structure stage's next target, picked ahead (its geometry forged
                                     ///< meanwhile).
        bool                                         hasNext[WalkStages] = {}; ///< next[s] is valid.
        float endHold = 0.f;    ///< 3D lab: seconds a finished structure fade has held for the next phrase boundary.
        float tiltA = 0.f;      ///< Direction of the time tilt (radians, eased toward tiltTarget; uniform tiltA).
        float tiltTarget = 0.f; ///< The current section's tilt direction.
        std::map<int, float> sectionTilt; ///< Tilt direction per section id: a returning section returns to it.
        std::map<int, std::array<float, WalkStages>> sectionLook; ///< Look per section id: a returning section returns
                                                                  ///< to it.
        std::chrono::steady_clock::time_point last;                            ///< Wall clock of the previous step.
        bool                                  hasLast = false;                 ///< last is valid.
        std::minstd_rand rng; ///< Own random stream (keeps the scene's rand() stream untouched per frame).
        /** @name The acts (23.12.2026)
         *  A lab with the piece stage plays in acts: worlds of different kinds follow each other, at times two of them
         *  stand in one picture (stepActs()).
         *  @{ */
        bool                               acts = false;               ///< This activation plays in acts.
        bool                               skins = false; ///< A 3D lab: its surface plays in acts (nextSkin()).
        std::vector<std::pair<int, float>> todo;          ///< 3D labs: the stage walks still to come, one by one.
        std::array<float, WalkStages>      skin = {};                  ///< 3D labs: where these walks lead.
        float                              skinW[4] = { 0, 0, 1, 0 };  ///< 3D labs: pieceW of the pieces to come.
        float                              skinAge = 0.f; ///< 3D labs: seconds of music time since nextSkin().
        int                                actN = 0;      ///< Acts begun so far (runChainPasses() sees a new one).
        ChainWorld                         old;                        ///< The world going out while phase is not 0.
        int                                kind = 0;                   ///< Kind of the current world.
        float pieceW[4] = { 0, 0, 1, 0 }; ///< The current world's pieceW (ChainWorld::pieceW).
        float photoB = 0.f;               ///< The current world's photo (ChainWorld::photoB).
        float glideWait = 12.f;           ///< Seconds until the pieces glide on to their next view.
        float age = 0.f;                  ///< Seconds of music time the current world has been on.
        bool  empty = false;              ///< The current world shows nothing: the next one comes now (leaveWorld()).
        bool  hurry = false;              ///< ... and comes quickly: the picture is empty already.
        int   phase = 0;                  ///< 0 one world, 1 the mask opens, 2 two worlds stand, 3 it opens fully.
        float mask = 1.f;                 ///< How far the current world covers the old one, 0..1.
        float maskFrom = 0.f;             ///< Mask at the start of its move (phase 1 and 3).
        float maskTo = 1.f;               ///< Mask at the end of its move: 1, or about a half for two worlds.
        float maskU = 0.f;                ///< Progress of the move 0..1; in phase 2 the seconds the two have stood.
        float                              maskDur = 7.f;              ///< Length of the move, seconds.
        float                              stand = 30.f;               ///< Seconds two worlds stand side by side.
        int maskKind = 0; ///< Kind of the mask (acField() in Tools/scenegen/act_lib.glsl).
        float                              maskSeed = 0.f;             ///< Seed of the mask.
        float                              maskEdge = 0.2f;            ///< Width of its edge.
        float tube[4] = { 0, 0, 0, 0 }; ///< The current section's tube in the tunnel lab (ChainWorld::tube).
        float farLight = 1.f;           ///< The light at its far end (ChainWorld::farLight).
        float hall[2] = { 0.f, 0.f };   ///< The current tunnel's halls (ChainWorld::hall).
        float                              tubeSeed = 0.f;             ///< The seed of its way (ChainWorld::tubeSeed).
        int   restPhase = 0; ///< The photo whole between two worlds: 0 no, 1 the world joins, 2 whole, 3 it breaks up.
        float restU = 0.f;   ///< Progress of phase 1 and 3, 0..1; in phase 2 the seconds it has stood.
        float                              restDur = 5.f;              ///< Length of phase 1 and 3, seconds.
        float                              restHold = 4.f;             ///< How long the photo stays whole, seconds.
        bool   restLast = false; ///< The last change of worlds went through the whole photo.
        float  whole = 0.f;      ///< How far the current world is the whole photo, 0..1 (ChainWorld::whole).
        float  ahead = 0.f;      ///< Tunnel lab: how far ahead of the camera the coming section begins.
        float  approach = 1.f;   ///< Tunnel lab: units a second it comes nearer at least.
        double way = 0.0;        ///< Tunnel lab: how far the flight had got at the last step.
        std::map<int, ChainWorld> sectionWorld; ///< World per section id: a returning section brings its world back.
        /** @} */
    } m_walk; ///< The walk of this activation (chain labs only).

    /** The textures one run of the chain works in (runChainPasses()): the lab's own are members of the shader, the
     * worlds tried out of sight have a second set (swapTargets()).
     **/
    struct ChainTargets
    {
        GLuint cpTex[8] = {};        ///< m_cpTex
        GLuint cpFbo[8] = {};        ///< m_cpFbo
        GLuint piTex[3] = {};        ///< m_piTex
        GLuint piFbo[3] = {};        ///< m_piFbo
        GLuint pvTex[2] = {};        ///< m_pvTex
        GLuint pvFbo[2] = {};        ///< m_pvFbo
        GLuint tbTex = 0;            ///< m_tbTex
        GLuint tbFbo = 0;            ///< m_tbFbo
        int    cpW = 0;              ///< m_cpW
        int    cpH = 0;              ///< m_cpH
        int    pvW = 0;              ///< m_pvW
        int    pvH = 0;              ///< m_pvH
        int    last[2] = { -1, -1 }; ///< m_cpLast
        int    act = 0;              ///< m_cpAct
        double lastAt = 0.0;         ///< m_cpLastAt
        /** @name The 3D labs' own (runChain3D()). */
        /** @{ */
        GLuint gbTex[2] = {};             ///< m_gbTex
        GLuint gbFbo = 0;                 ///< m_gbFbo
        GLuint stTex = 0;                 ///< m_stTex
        GLuint stFbo = 0;                 ///< m_stFbo
        int    last3[3] = { -1, -1, -1 }; ///< m_cpLast3
        float  hide = 0.f;                ///< m_geomHide
        float  hideT = 0.f;               ///< m_geomHideT
        /** @} */
    };
    /** The worlds a lab tries out of sight (24.12.2026, stepTrial()).
     *
     * A chain can turn the photo into nothing -- so many tiny copies that every spot has the photo's mean colour, or
     * one even patch of it -- and which one does depends on the photo and on the moment.  So the next world is rolled
     * while the current one plays, drawn tiny with the photos on screen for several moments to come, and rolled again
     * when nothing is to be seen.  The world on screen is drawn a few seconds ahead of itself the same way: when it is
     * about to go empty the next one comes in time.
     *
     * The slice lab has two searches: for the next surface on the world as it stands (next), and for the next step of
     * the world itself -- another space, fold core or body (form), which takes a geometry program of its own.  Both are
     * looked at with the photo on screen alone: these labs do not show the second one.
     **/
    struct WorldTrial
    {
        /** What is being looked at. */
        enum class JobE
        {
            NONE, ///< Nothing.
            NEXT, ///< The next world, at all moments, with both photos.
            BACK, ///< A world that has just come back with its section.
            FORM, ///< A 3D lab's next space, fold core or body.
            SHOWN ///< The world on screen, some seconds ahead.
        };
        static constexpr int   W = 240;                    ///< Width of the tiny picture.
        static constexpr int   H = 136;                    ///< Its height.
        static constexpr int   Level = 4;                  ///< The mip read back: 15 x 8.
        static constexpr int   Texels = 15 * 8;            ///< Texels of that mip.
        static constexpr int   Moments = 6;                ///< Moments a new world is looked at, 0 to 60 seconds ahead.
        static constexpr int   Looks = 2 * Moments;        ///< Looks at most: every moment with both photos.
        static constexpr int   AtOnce = 4;                 ///< Rolls tried in one frame, where there is no time ahead.
        static constexpr float Ahead = 11.f;       ///< Seconds the world on screen is looked at ahead of itself.
        static constexpr float FadesOut3D = 0.07f; ///< The same in a 3D lab: a cut in a carpet of crumbs still has
                                                   ///< some.
        static constexpr float FadesOut = 0.055f;          ///< Structure under which it is about to show nothing.
        ChainWorld             next;                       ///< The next world.
        ChainWorld             best;                       ///< The best roll of the search.
        ChainWorld             what;                       ///< The world of the job.
        WorldJudge             judge;                      ///< Decides about the rolls.
        JobE                   job = JobE::NONE;           ///< What is being looked at.
        bool                   have = false;               ///< next is rolled.
        bool                   settled = false;            ///< next may be shown.
        bool                   ok[2] = { true, true };     ///< Which photo shows next.
        bool                   bestOk[2] = { true, true }; ///< The same of best.
        bool                   back = false;  ///< A world came back with its section and is to be looked at.
        bool                   shows = false; ///< next was found to show something (not only the best of a bad lot).
        int                    form = -1;     ///< Structure stage the 3D lab's world changes next, -1: none rolled.
        float                  formTo = 0.f;               ///< Its new value.
        float                  formBest = 0.f;             ///< The best roll of that search.
        WorldJudge             formJudge;                  ///< Decides about those rolls.
        bool                   formSettled = false;        ///< formTo may be shown.
        bool                   formShows = false;          ///< formTo was found to show something.
        float                  sinceForm = 0.f;            ///< Seconds since formTo was looked at.
        float                  Eb = 0.5f;                  ///< The music's energy next was rolled for.
        int                    drawn = 0;                  ///< Looks drawn in this job.
        int                    looks = 0;                  ///< Looks the job has.
        int                    waited = 0; ///< Frames since the last look: the graphics card is done by then.
        int                    low = 0;    ///< Looks in a row that found the world on screen about to go empty.
        float                  sinceNext = 0.f;            ///< Seconds since next was looked at.
        float                  sinceShown = 0.f;           ///< Seconds since the world on screen was looked at.
        float                  rateA = 0.f;                ///< audioAdvance a second, smoothed.
        float                  rateR = 0.f;                ///< audioRotPhase a second, smoothed.
        float                  lastA = 0.f;                ///< audioAdvance of the last frame.
        float                  lastR = 0.f;                ///< audioRotPhase of the last frame.
        double                 at = -1.0;                  ///< The engine's clock at the last step, -1: none yet.
        double                 worst = 0.0; ///< The longest step since the last log line, ms (KALEIDO_TRIAL_LOG).
        GLuint                 tex = 0;                    ///< The tiny picture (RGBA16F with mips).
        GLuint                 fbo = 0;                    ///< Its framebuffer.
        GLuint                 pbo = 0;                    ///< The looks' mips, read back some frames later.
        ChainTargets           targets;                    ///< The chain's textures for it.
    } m_trial;                                             ///< The worlds tried out of sight.

    // ---- the labs that play in acts (LabActs.h, stepLabActs()) ----
    LabActs       m_lab;                        ///< Which looks the lab shows.
    LabActs::JobS m_labJob;                     ///< What is being looked at.
    bool          m_labBusy = false;            ///< m_labJob is on its way.
    int           m_labDrawn = 0;               ///< Looks of it drawn.
    int           m_labLooks = 0;               ///< Looks it has.
    int           m_labWaited = 0;              ///< Frames since the last one: the graphics card is done by then.
    bool          m_labFirst = true;            ///< No frame drawn since the activation.
    float         m_labStart = 0.f;             ///< Where in its first act the lab starts, 0..1.
    float         m_labMix = 1.f;               ///< The photos' cross-fade in the last frame.
    float         m_labMixRate = 0.f;           ///< How fast it runs, a second.
    GLuint        m_labProg = 0;                ///< The program m_labLoc belongs to.
    GLint         m_labLoc[3] = { -1, -1, -1 }; ///< labClock, labSection, labRolls.
    bool          m_labPinned = false;          ///< The preset holds the lab on some class (labPin): nothing is tried.

    // ---- the modulation (Modulation.h, ShaderModScan.h) ----
    /**  Decides once which knobs and constants of this scene may move, and writes the program's source with its
     * moving constants (cache/modsrc) -- called from fragmentFile(), so the background build compiles that file.
     **/
    void prepareModulation() const;
    /**  Moves this frame's knobs and constants (the program bound): wires the activation on its first frame, steps
     * the modulators, uploads.
     *
     * @param f  The frame's music. (in)
     **/
    void applyModulation( const AudioFeatures &f );
    /** Switched off: what is bent goes back within a second. */
    void restModulation();
    /** Finds the places in the program that is bound, if it is another one. */
    void locateModulation();
    /** Uploads the knobs and constants as they stand (m_modKnobX, m_modConstNow). */
    void uploadModulation() const;
    /** The source is another one: everything about its numbers is decided anew. */
    void forgetModulation();
    /**  Where a free knob stands by itself.
     *
     * @param k  Its index in m_modKnobs. (in)
     *
     * @return
     *   -1..1 of its range.
     **/
    float knobAt( size_t k ) const;
    /**  Where a free knob rests when it needs room to both sides: as near as can be to where it stands by itself, but
     * off the ends of its range and off the places where the picture jumps.
     *
     * @param k     Its index in m_modKnobs. (in)
     * @param need  The room, halves of its range; cut to what there is. (in,out)
     *
     * @return
     *   -1..1 of its range.
     **/
    float                knobRest( size_t k, float &need ) const;
    mutable bool         m_modPrepared = false; ///< prepareModulation() ran.
    mutable std::string  m_modFile;             ///< The rewritten source ("" = the scene's own file).
    mutable std::string  m_modShape; ///< The same for the vertex stage of a scene with a geometry of its own.
    static constexpr int ModSlots = 12;         ///< Numbers of a shader that can move at most.
    /** What each constant may do, and what it does (PlaceProbe.h). */
    mutable std::vector<placeprobe::KnownS::NumberS> m_modConstWay;
    /** What each free knob may do (as m_modKnobs). */
    mutable std::vector<placeprobe::KnownS::KnobS> m_modKnobWay;
    static constexpr int             ModDriftSlots = 6; ///< The best of them, which the drift may choose from.
    mutable int                      m_modConsts = 0;   ///< Constant slots in the program (kmodC_), at most ModSlots.
    int                              m_modConstsOn = 0; ///< Those of this activation: none if the program lacks them.
    bool                             m_plainBuild = false; ///< The program was built with the modulation off.
    mutable std::vector<std::string> m_modConstText;       ///< Per slot: the literal and where it stands (modInfo()).
    mutable std::vector<int>         m_modKnobs;           ///< The knobs free to move (indices into m_uniforms).
    modulation::Bank                 m_modBank;            ///< The modulators of this activation.
    modulation::Patch                              m_modPatch;                    ///< Its wiring.
    uint32_t m_modSeed = 1u; ///< The activation's seed (from the clocks' hash, not rand()).
    bool                                           m_modWired = false;            ///< The activation is wired.
    float                                          m_modLastT = 0.f;              ///< sceneTime at the last step.
    float                                          m_modStart = 0.f;              ///< sceneTime of the wiring.
    GLuint                                         m_modProg = 0; ///< Program the locations below belong to.
    GLint                                          m_modConstLoc = -1;            ///< Location of kmodC_.
    std::vector<GLint>                             m_modKnobLoc; ///< Locations of the free knobs (as m_modKnobs).
    std::vector<float> m_modKnobX;    ///< How far each free knob is moved now (halves of its range).
    std::vector<float> m_modKnobRoom; ///< How far drift and music may move it at the most just now.
    float                                          m_modConstNow[ModSlots] = {};  ///< kmodC_ as uploaded last.
    float m_modConstLeft[ModSlots] = {}; ///< What was left of an earlier movement when it was wired: it dies away.
    std::vector<float>                             m_modKnobLeft;                 ///< The same for the knobs.

    // ---- the music patch (MusicPatch.h): the scene as an instrument ----
    /** A pair of tiny pictures drawn and not read yet, or still to be drawn. */
    struct LookPairS
    {
        int      place = 0;    ///< The place moved in it.
        bool     deep = false; ///< Moved as far as the music may, not a little.
        float    step = 0.f;   ///< How far it was moved to either side.
        unsigned pair = 0;     ///< Its number (Audition).
        int      frame = 0;    ///< The draw it was made in.
    };
    /** The audition of an activation. */
    struct AuditionS
    {
        std::vector<musicpatch::PlaceS> places;         ///< The places, with what was found so far.
        std::vector<LookPairS>          todo;           ///< Pairs still to be drawn, the next one last.
        std::vector<LookPairS>          flying;         ///< Pairs drawn, the oldest first.
        int                             frame = 0;      ///< Draws since the activation.
        int                             turn = 0;       ///< Second looks so far.
        int                             next = 0;       ///< The place looked at again last.
        int                             nextPlayed = 0; ///< The same among those that play.
        float                           again = 0.f;    ///< sceneTime of the next second look.
        bool                            on = false;     ///< The music plays this activation.
        bool                            begun = false;  ///< The first looks are all read.
    };
    /**  Prepares the audition of an activation: which places there are. */
    void startAudition();
    /**  One draw of the audition: draws a pair of tiny pictures out of sight, reads another (the scene's program bound,
     * every uniform and texture set).  Its first looks take about a second; then a place is looked at again every few
     * seconds, for the picture changes. */
    void stepAudition();
    /**  Uploads one place moved away from where it is now.
     *
     * @param p         The place. (in)
     * @param x         How far, 0 or more. (in)
     * @param side      1 up, -1 down, 0 not at all. (in)
     * @param farthest  As far as the music may ever take it: from where it would rest then, not from where it is.
     *                  (in)
     *
     * @return
     *   How far it really went, with its sign: a knob ends at its range.
     **/
    float movePlace( const musicpatch::PlaceS &p, float x, int side, bool farthest ) const;
    /**  Reads the oldest pair and draws its conclusion. */
    void judgeLookPair();
    /**  The measuring run (PlaceProbe.h): hands the scene to the bench. */
    void probePlaces();
    /**  Draws the scene once more, into a target out of sight that is bound: its uniforms and textures are set.
     *
     * @param values  It writes values, not colours: one thing over the other, nothing is added up. (in)
     **/
    virtual void paintBench( bool values );
    /**  Builds the geometry as it is at another moment, for a scene whose geometry a program makes. */
    virtual void                                buildBench( float, float ) {}
    mutable uint32_t m_modOwn = 0u; ///< The voices the scene shows itself (musicpatch::ownVoices()).
    musicpatch::Patch                           m_musicPatch;     ///< Which voice plays which place.
    AuditionS                                   m_audition;       ///< What the places do.
    int m_probeDraws = 0;                                ///< Draws of this activation until probePlaces() is due.
    mutable std::shared_ptr<placeprobe::SceneS> m_probe; ///< The scene for the bench, until it has been measured.

public:
    /** A new song: a walking lab forgets the looks and tilts it gave the last song's sections. */
    void forgetSections()
    {
        m_walk.sectionLook.clear();
        m_walk.sectionTilt.clear();
    }

protected:
    /** Camera host of the 3D chains (uniform camHost): the flight position and the gaze.
     *
     * The flight is integrated here -- time plus the music's advance, times a
     * speed per gaze -- so a gaze can slow the flight (floating) without the
     * camera jumping, which a closed-form position in the shader cannot.  The
     * gaze holds 2-5 minutes, then pans 40-60 s to another one; wall-clock
     * time only, the camera never follows the audio.
     **/
    struct ChainCam
    {
        bool                                  pending = true;  ///< Reset due (activation).
        float                                 z = 0.f;         ///< Flight position along the path.
        int                                   g0 = 0;          ///< Gaze shown (see gazeAngles in the shader).
        int                                   g1 = 0;          ///< Gaze panned to.
        float                                 f = 0.f;         ///< Pan progress 0..1 (0 = holding g0).
        float                                 panDur = 50.f;   ///< Pan length, seconds.
        float                                 hold = 0.f;      ///< Seconds on g0 so far.
        float                                 holdDur = 200.f; ///< How long g0 stays before the next pan.
        float                                 lastAdv = 0.f;   ///< audioAdvance of the previous frame.
        bool                                  hasLast = false; ///< last/lastAdv valid.
        std::chrono::steady_clock::time_point last;            ///< Wall clock of the previous step.
        std::minstd_rand                      rng;             ///< Own random stream.
        unsigned                              seed = 1u;       ///< Its seed, hashed per activation (resetParameters()).
    } m_cam;                                                   ///< The camera of this activation (3D chains only).
    GLuint m_camProg = 0;                                      ///< Program the camera locations belong to.
    GLint  m_camHostLoc = -1;                                  ///< camHost (-1: no camera host).
    GLint  m_camZLoc = -1;                                     ///< camZ, the flight position.
    GLint  m_camGazeLoc = -1;                                  ///< camGaze (shown, panned to, pan).
    /**  Advances the 3D chains' camera (flight and gaze) and uploads it (program must be bound).
     *
     * @param f  This frame's audio features (the flight speed and gaze follow them). (in)
     **/
    void stepChainCam( const AudioFeatures &f );
    /**  Moves the flight on by a stretch of time.
     *
     * @param dt     Seconds. (in)
     * @param d_adv  How far the music's advance went in it. (in)
     **/
    void flyChainCam( float dt, float d_adv );
    /** Uploads the camera (program must be bound). */
    void uploadChainCam() const;
    // ---- Specialised variants of the chain labs ----
    // One lab shader holds every class; the GPU reserves registers for the
    // heaviest branch on every pixel.  A variant with the classes on screen
    // built in runs 2.5-6x faster (3D lab: 5.1 -> 1.3 ms for the same world).
    std::map<std::string, std::vector<int>> m_chainOrd; ///< Stage knob -> branch per position, from "// @chainord".
    GLuint m_genericProg = 0; ///< The generic program while a variant is bound (0: none bound).
    std::string                             m_specBound;            ///< Defines of the bound variant ("" = generic).
    std::string m_specNextKey; ///< Variant to bind at the start of the next frame (enableShader).
    GLuint                                  m_specNext = 0;         ///< Its program.
    std::map<std::string, GLuint>           m_specProgs; ///< Built variants this effect holds a reference to.
    std::vector<std::string>                m_specLru;              ///< Their keys, least recently wanted first.
    float m_specWait = 0.f;       ///< Seconds a fade has been held for a variant (timeout 4 s).
    bool  m_specOff = false;      ///< Variants given up for this activation (timeout / failure).
    float m_walkMorph = 0.f;      ///< morphP of this activation (the shader walks on its own at 0.15..0.5).
    bool  m_walkProgSwap = false; ///< The last program change was a variant switch: the walk keeps its state.
    bool  m_specRevert = false;   ///< Back to the generic program at the start of the next frame.
    /**  The defines of the variant for a walk state (stage classes shown and faded to); "" if not specialisable.
     *
     * @param x0      Knob value shown per walk stage (indexed like kWalkKnob). (in)
     * @param x1      Knob value each fading stage fades to. (in)
     * @param fading  Whether each stage is fading. (in)
     *
     * @return
     *   "#define SPEC_<stage>0 <branch>" lines for both ends of every stage, or "" if the lab has no "// @chainord"
     *   table.
     **/
    std::string specDefines( const float *x0, const float *x1, const bool *fading ) const;
    /**  Makes `prog` this effect's program and re-resolves the base uniform locations (program must be usable).
     *
     * @param prog  The GL program to use from now on. (in)
     **/
    void bindProgram( GLuint prog );
    /**  Drops every variant (back to the generic program); with release, also frees them.
     *
     * @param release  Also delete the variant programs (true), or only stop using them (false). (in)
     **/
    void dropVariants( bool release );
    // ---- Chain runner: the lab's chain as one small pass per transform ----
    std::string m_compileFile; ///< Engine/ChainPass/Final_NAME.frag when this lab runs its chain as passes (else
                               ///< null: the fragment file itself).
    GLuint m_tbTex = 0;        ///< Where the chain starts on a tunnel's wall, per pixel (RGBA32F; Tube.frag).
    GLuint m_tbFbo = 0;                                      ///< Its framebuffer.
    GLuint m_piTex[3] = {}; ///< Per world (3D labs: per plane) the pieces' joint distance, light and photo share
                            ///< (RGBA16F), made on use.
    GLuint m_piFbo[3] = {}; ///< Their framebuffers (the coordinate texture of the pass is attached as target 0).
    GLuint m_pvTex[2] = {}; ///< Per world the chain coordinate one frame ago, on a quarter of the picture's grid
                            ///< (RG32F).
    GLuint m_pvFbo[2] = {};                                  ///< Their framebuffers.
    int    m_pvW = 0;                                        ///< Width of m_pvTex.
    int    m_pvH = 0;                                        ///< Height of m_pvTex.
    int    m_cpLast[2] = { -1, -1 };      ///< Per world the texture of m_cpTex its last coordinate is in, -1: none.
    int    m_cpLast3[3] = { -1, -1, -1 }; ///< The same per projection plane (3D labs; m_pvTex[0], side by side).
    int    m_cpAct = 0;                                      ///< ChainWalk::actN when m_cpLast was written.
    double m_cpLastAt = 0.0;                                 ///< When that was, seconds of the engine's clock.
    GLuint m_cpFbo[8] = {};                                  ///< Framebuffers of the coordinate textures.
    GLuint m_cpTex[8] = {}; ///< Coordinate textures (ping-pong plus fade temporaries; 5 for the flat labs, 8 RGBA32F
                            ///< for the 3D lab).
    int m_cpW = 0;          ///< Their width (the chain grid: the viewport times chainScale, or the bake square).
    int                                   m_cpH = 0;         ///< Their height.
    int m_chainBake = 0; ///< > 0: the chain is baked over [0,1]^2 at this size ("// @chainbake N" in the final shader).
    bool m_chain3D = false; ///< "// @chain3d": the 3D lab's deferred passes (geometry, three plane chains, shading).
    std::string m_geomSrc;  ///< Engine/ChainPass/Geom_NAME.frag: the geometry pass, world classes as \#if selections.
    GLuint                                m_gbFbo = 0;       ///< The 3D lab's G-buffer framebuffer.
    GLuint m_gbTex[2] = {}; ///< Its targets: hit point + distance, normal + AO (RGBA32F).
    GLuint m_stFbo = 0;     ///< The 3D lab's start target (a plane's chain input and time offset).
    std::chrono::steady_clock::time_point m_chainUsed;       ///< When this lab last ran its chain (idle labs free their
                                                             ///< textures).
    /** Frees the chain runner's textures and framebuffers (GL context current); the next run allocates them again. */
    void freeChainTextures();
    /** Frees the textures the chain works in at the moment (freeChainTextures() does it for both sets). */
    void freeTargets();
    /**  Exchanges the textures the chain works in with another set.
     *
     * @param t  The other set; holds the current ones afterwards. (in,out)
     **/
    void swapTargets( ChainTargets &t );
    /** Marks this lab's chain textures as used now and frees those of labs idle for 25 s (GL context current). */
    void retireIdleChains();

public:
    /** Frees the chain textures of every lab idle for 25 s (once per frame, GL context current). */
    static void retireIdleChainTextures();

protected:
    GLuint m_stTex = 0;       ///< Its texture (RGBA32F; the chain textures are RG32F).
    float  m_geomWait = 0.f;  ///< Seconds a structure fade has waited for its geometry variant.
    float  m_geomHide = 0.f;  ///< 1 while the 3D lab has no geometry program (fog), falling to 0 over ~1 s after.
    float  m_geomHideT = 0.f; ///< The scene time m_geomHide was last stepped at.
    /**  The geometry program for a walk state (world 0 = shown, world 1 = faded to); 0 while the helper builds it.
     *
     * @param x0      Knob value shown per walk stage (indexed like kWalkKnob). (in)
     * @param x1      Knob value each fading stage fades to. (in)
     * @param fading  Whether each stage is fading. (in)
     *
     * @return
     *   The program, or 0 while it is being built or if the lab has no world stages.
     **/
    GLuint geomProgram( const float *x0, const float *x1, const bool *fading );
    /**  The 3D lab's passes (see runChainPasses).
     *
     * @param f  This frame's audio features (the walk and the camera follow them). (in)
     **/
    void             runChain3D( const AudioFeatures &f );
    std::vector<int> m_permCodes;           ///< The 24 stage orders (base-4 digits), from "int permCode(int i)".
    float            m_lastSceneTime = 0.f; ///< sceneTime as uploaded this frame (the passes need the same value).
    float            m_lastInterp = 1.f; ///< `interpolation` as uploaded this frame (setUniforms()): KALEIDO_KNOB_LOG.
    /**  Runs this frame's chain as passes and binds the result as texChain (program must be bound; restores the GL
     * state it touches).
     *
     * @param f  This frame's audio features (the walk follows them). (in)
     **/
    void                                            runChainPasses( const AudioFeatures &f );
    int m_chainParsed = -1; ///< chainInfo(): -1 = source not read yet, 0 = no chain classes, 1 = parsed.
    std::map<std::string, std::vector<std::string>> m_chainClasses; ///< Stage knob -> class names (energy order), from
                                                                    ///< "// @chainclasses".
    std::map<std::string, float>            m_chainConsts;  ///< Knobs frozen as constants (ChainLike*): name -> value.
    std::map<std::string, std::vector<int>> m_chainOpening; ///< Stage knob -> positions of its classes streaming into
                                                            ///< an opening, from "// @chainopening".
    std::vector<int> m_plainMaps;   ///< Positions of the maps (stage A) too plain to be an act's world alone, from
                                    ///< "// @chainplain chainAP".
    std::vector<int> m_pieceGroups; ///< Sizes of the piece stage's class groups (cut, space, nested, whole, motif),
                                    ///< from
                                    ///< "// @chaingroups pieceP".
    std::map<std::string, std::vector<int>> m_chainSS; ///< Stage knob -> positions of its classes that sparkle most
                                                       ///< (supersampled), from "// @chainss".
    /**  Whether a stage A..D shows, or fades to, a class of m_chainSS (the runner then supersamples).
     *
     * @return
     *   True if such a class is on screen or fading in.
     **/
    bool chainWantsSS() const;
    /** Reads the chain lab's "// @chainclasses" / "// @chainopening" lines and frozen knobs once (m_chainParsed). */
    void parseChainSource();
    /**  Whether knob value x of stage s (0..3 = A..D) picks a class streaming into an opening
     * (chain_classes.OPENING).
     *
     * @param s  Walk stage, 0..3 for A..D. (in)
     * @param x  Knob value 0..1. (in)
     *
     * @return
     *   True if the class at x has an opening, false otherwise or without an opening table.
     **/
    bool opensAt( int s, float x ) const;
    /**  The nearest class of stage s without an opening (energy order), same sub-variant; x if there is none.
     *
     * @param s  Walk stage, 0..3 for A..D. (in)
     * @param x  Knob value 0..1. (in)
     *
     * @return
     *   A knob value for the nearest closed class, keeping x's sub-variant; x itself if there is none.
     **/
    float closedClass( int s, float x ) const;
    /**  How poor the 3D lab's world at the structure knob values looks from the lab's camera: its share of rays
     * into the haze, its share of pixels on a fine-grained carpet, or a stretch of the flight in haze, whichever is
     * worst (Engine/chain3d_worlds.tsv, measured by Tools/chain3d_world_probe.py); for the slice lab the share of its
     * cut drawn out into stripes, ground to grain or crumbled (Engine/chain3d_slices.tsv).  Above 0.4 (WorldLine) the
     * world counts as poor.
     *
     * @param x  Knob value per walk stage, as m_walk.x0; only the structure stages 5..7 are read. (in)
     *
     * @return
     *   The poorness 0..1; 0 for any shader but the two 3D labs, without the table, if the lab's class lists no longer
     *   match it, or with KALEIDO_NO_WORLD_FILTER set.
     **/
    float worldPoorness( const float *x ) const;
    /**  How poor the flat labs' chain at the stage knob values A..D looks: the larger of its predicted share of
     * mush (the photo mip-averaged to one colour or a grain) and of blur, from the classes' terms in
     * Engine/chain2d_classes.tsv (a fit by Tools/chain2d_probe.py); above 0.5 the chain counts as poor.
     *
     * @param x  Knob value per walk stage, as m_walk.x0; only the stages 0..3 (A..D) are read. (in)
     *
     * @return
     *   The predicted poorness; 0 for any shader but ChainLab2D and FxChain, without the table, if the lab's class
     *   lists no longer match it, or with KALEIDO_NO_CHAIN_FILTER set.
     **/
    float chainPoorness( const float *x ) const;
    /**  The taste weight (M_ClassTaste) of the class knob value x picks on walk stage s; 1 without one.
     *
     * @param s  Walk stage, 0..3 for A..D. (in)
     * @param x  Knob value 0..1. (in)
     *
     * @return
     *   The weight, 1 if the class has none or the lab has no class table.
     **/
    float classTaste( int s, float x ) const;
    /**  The novelty weight (classNovelty() of M_ClassSeen) of the class knob value x picks on walk stage s.
     *
     * @param s    Walk stage index (as kWalkKnob). (in)
     * @param x    Knob value 0..1. (in)
     * @param now  The wall clock, seconds since the epoch. (in)
     *
     * @return
     *   0.2 for a class on screen right now .. 1 for one not seen for six hours (or never); 1 without a class table
     *   or with M_ClassNovelty off.
     **/
    float classNoveltyAt( int s, float x, double now ) const;
    float m_walkLo[WalkStages] = {}; ///< Lower end of the range the entry allows each walk stage (its float knob
                                     ///< range).
    float m_walkHi[WalkStages] = { 1.f, 1.f, 1.f, 1.f, 1.f, 1.f, 1.f, 1.f, 1.f, 1.f }; ///< Upper end of that range.
    int   m_walkingLab = -1; ///< isWalkingLab(): -1 = not decided yet, 0 = no, 1 = yes.
    int   m_seenPos[WalkStages] = { -1, -1, -1, -1, -1,
                                    -1, -1, -1, -1, -1 };      ///< Class position each stage showed when it was last
                                                               ///< stamped into M_ClassSeen (-1: not yet).
    std::chrono::steady_clock::time_point m_seenAt;            ///< When the classes on screen were last all stamped.
    bool                                  m_seenValid = false; ///< m_seenAt is valid (reset per activation).
    GLuint                                m_walkProg = 0;      ///< Program the walk locations belong to.
    GLint m_walkLoc[WalkStages] = { -1, -1, -1, -1, -1,
                                    -1, -1, -1, -1, -1 }; ///< Locations of walkA..walkD, walkS, walkSpace, walkCore,
                                                          ///< walkBody (-1 = stage absent).
    GLint m_walkHostLoc = -1;                             ///< Location of walkHost (-1: not a chain lab).
    GLint m_tiltALoc = -1;                                ///< Location of tiltA (the time tilt's direction).
    GLint m_pieceWLoc = -1; ///< Location of pieceW in the lab's own program (-1: the passes take it).
    /** Re-reads the rolled knobs into the walk state (called lazily after an activation). */
    void resetChainWalk();
    /**  Sets the stage knobs to the classes the chain lab fading out shows (by class name; see s_lastChain in
     * EffectShader.cpp).
     *
     * @sideeffects
     *   Changes s_noCarrySet.
     **/
    void carryChainOver();
    bool m_walkCarried[WalkStages] = {}; ///< Stage knob taken over from the lab fading out at this activation.
    /**  Advances the walk by one frame from the music and uploads the walk uniforms (program must be bound).
     *
     * @param audio  This frame's audio features; with live score cues their section and drop counts replace the
     *               analyser's. (in)
     *
     * @sideeffects
     *   Changes M_ClassSeen.
     **/
    void stepChainWalk( const AudioFeatures &audio );
    /**  Starts stage @p s fading to knob value @p target over @p dur seconds (no-op while that stage already fades: a
     * fade never changes its destination).
     *
     * @param s       Walk stage index (as kWalkKnob). (in)
     * @param target  Knob value to fade to, clamped to 0..0.999. (in)
     * @param dur     Fade duration in seconds. (in)
     **/
    void startWalk( int s, float target, float dur );
    /**  A target for walk stage s: on the calm..energetic scale of its classes near the music's energy, inside the
     * range the preset entry allows, weighted by taste and novelty, and none that makes a poor chain or world.
     *
     * @param s    Walk stage index (as kWalkKnob). (in)
     * @param Eb   The music's energy 0..1, raised by a build-up. (in)
     * @param now  The wall clock, seconds since the epoch. (in)
     *
     * @return
     *   The knob value 0..1; in a lab that plays in acts never 'none' for the stages A..D.
     **/
    float pickWalk( int s, float Eb, double now );
    /**  Whether the current world shows a transform on stage s (class 0 is 'none'); only such stages walk in an act.
     *
     * @param s  Walk stage, 0..3 for A..D. (in)
     *
     * @return
     *   True if the stage shows a class other than 'none'.
     **/
    bool stageOn( int s ) const;
    /**  The kind of the next world: from a shuffled bag, so no kind returns before all the others were shown.
     *
     * @return
     *   The kind, 0..6.
     *
     * @sideeffects
     *   Changes s_worldBag.
     **/
    int nextWorldKind();

    /**  A new surface for the bodies of a 3D lab: one of the kinds of world of the flat labs (one map, a flow, a mirror
     * chain, the photo cut into pieces ...), with only the stages that kind is made of.  The walk gets there stage by
     * stage (stepSkin()).
     *
     * @param back     The surface to bring back (a returning section), or null for a new one. (in)
     * @param Eb       The music's energy 0..1, raised by a build-up. (in)
     * @param now      The wall clock, seconds since the epoch. (in)
     * @param at_once  Show it at once (the activation's first). (in)
     **/
    void nextSkin( const std::array<float, WalkStages> *back, float Eb, double now, bool at_once );

    /**  One frame of a 3D lab's surface: starts the next walk to the new surface, moves the pieces on.
     *
     * @param f            The frame's audio features. (in)
     * @param dt           Seconds since the last frame. (in)
     * @param Eb           The music's energy 0..1, raised by a build-up. (in)
     * @param phrase_turn  An 8-bar boundary passed. (in)
     * @param now          The wall clock, seconds since the epoch. (in)
     **/
    void stepSkin( const AudioFeatures &f, float dt, float Eb, bool phrase_turn, double now );

    /**  The pieces glide on to their next view: at a phrase boundary, or when they have stood long enough.
     *
     * @param step         Seconds of music time since the last frame. (in)
     * @param phrase_turn  An 8-bar boundary passed. (in)
     **/
    void glidePieces( float step, bool phrase_turn );
    /**  Makes a new world of a kind the current one (m_walk): its classes, its order, its seeds and its photo.
     *
     * @param kind  Kind of world (kWorldName in EffectShader.cpp). (in)
     * @param Eb    The music's energy 0..1, raised by a build-up. (in)
     * @param now   The wall clock, seconds since the epoch. (in)
     **/
    void buildWorld( int kind, float Eb, double now );
    /**  Gives the current world of the tunnel lab its tube (m_walk.tube) and the light at its far end.
     **/
    void buildTube();
    /**  The current world as a ChainWorld.
     *
     * @return
     *   A copy of the walk's stage values, seeds and photo.
     **/
    ChainWorld shownWorld() const;
    /**  Rolls a world without showing it: the walk stays as it is, only its random stream moves on.
     *
     * @param kind  Kind of world (kWorldName in EffectShader.cpp). (in)
     * @param Eb    The music's energy 0..1, raised by a build-up. (in)
     * @param now   The wall clock, seconds since the epoch. (in)
     *
     * @return
     *   The world.
     **/
    ChainWorld rollWorld( int kind, float Eb, double now );
    /**  Makes a world the current one, standing still (no stage fades).
     *
     * @param c  The world. (in)
     **/
    void setWorld( const ChainWorld &c );
    /**  Logs the current world and remembers its classes: it is about to be seen.
     *
     * @param now  The wall clock, seconds since the epoch. (in)
     **/
    void announceWorld( double now );
    /**  The world to show next: the one tried out of sight, or one rolled and tried now if there is none.
     *
     * @param Eb   The music's energy 0..1, raised by a build-up. (in)
     * @param now  The wall clock, seconds since the epoch. (in)
     *
     * @return
     *   The world; m_trial.ok says which photo shows it.
     **/
    ChainWorld takeWorld( float Eb, double now );
    /**  Whether this is the lab that shows a cut through the 3D worlds.
     *
     * @return
     *   True for ChainSlice3D.
     **/
    bool isSliceLab() const { return m_fragmentShaderFilename.find( "ChainSlice3D" ) != std::string::npos; }
    /**  Whether this lab tries its worlds out of sight: it plays in acts, and no test hook asks for fixed worlds.
     *
     * Of the two 3D labs only the slice lab does: the flight through the worlds was never empty in 45 minutes measured,
     * and there a trial only rolled good worlds again.
     *
     * @return
     *   False also with KALEIDO_NO_CHAIN_FILTER or KALEIDO_NO_TRIAL set.
     **/
    bool triesWorlds() const;
    /**  Whether the passes a world needs are built; those that are not go to the front of the queue (warmPasses()).
     *
     * @param c  The world. (in)
     *
     * @return
     *   True when drawing the world builds nothing.
     **/
    bool worldBuilt( const ChainWorld &c );
    /**  Draws a world tiny and out of sight, as it will look in a while, and asks for it to be read back.
     *
     * @param c      The world. (in)
     * @param ahead  Seconds from now. (in)
     * @param photo  0 the first photo, 1 the second. (in)
     * @param slot   Which look of the job it is. (in)
     **/
    void drawLook( const ChainWorld &c, float ahead, float photo, int slot );
    /** The GL state a look out of sight changes. */
    struct LookStateS
    {
        GLint     viewport[4] = {};   ///< The viewport.
        GLint     drawFb = 0;         ///< The framebuffer drawn into.
        GLint     readFb = 0;         ///< The one read from.
        GLint     activeTex = 0;      ///< The active texture unit.
        GLint     vao = 0;            ///< The vertex array.
        GLint     pack = 0;           ///< The buffer pixels are read into.
        GLboolean blend = GL_FALSE;   ///< Blending.
        GLboolean depth = GL_FALSE;   ///< The depth test.
        GLboolean scissor = GL_FALSE; ///< The scissor test.
    };
    /**  Keeps the GL state for endLook(), and makes the tiny picture if there is none yet.
     *
     * @param s  The state. (out)
     **/
    void beginLook( LookStateS &s );
    /**  Draws the last pass (its program and uniforms are set) into the tiny picture and asks for it to be read back.
     *
     * @param slot  Which look of the job it is. (in)
     **/
    void shootLook( int slot );
    /**  Puts back the state beginLook() kept.
     *
     * @param s  The state. (in)
     **/
    void endLook( const LookStateS &s );
    /**  One frame of a lab that plays in acts (labActs(), LabActs.h): its clock and rolls go to the shader, and the
     * looks to come are tried out of sight.  Nothing for any other shader.  At the end of applyAudioFeatures(): every
     * uniform is set.
     *
     * @param f  The frame's music. (in)
     **/
    void stepLabActs( const AudioFeatures &f );
    /**  Draws one look of the job in m_labJob, and puts the uniforms back.
     *
     * @param f   The frame's music. (in)
     * @param i   Which one: a moment with the first photo, or with the other. (in)
     **/
    void drawActLook( const AudioFeatures &f, int i );
    /** Reads the looks of the job in m_labJob back and hands them to m_lab. */
    void judgeActLook();
    /** Uploads the lab's clock, sections and rolls (labClock, labSection, labRolls). */
    void putLabActs();
    /**  How much there is to see in a look (PictureGuard::structure()).
     *
     * @param slot  Which look. (in)
     *
     * @return
     *   The structure; waits for the graphics card if it is not done yet.
     **/
    float readLook( int slot );
    /**  Draws the job's next look; true when all are drawn.
     *
     * @return
     *   Whether there was nothing left to draw.
     **/
    bool drawNextLook();
    /**  Judges the next world by the looks at it, and rolls another one if need be.
     *
     * @param Eb   The music's energy 0..1, raised by a build-up. (in)
     * @param now  The wall clock, seconds since the epoch. (in)
     **/
    void judgeNext( float Eb, double now );
    /** Ends the search: the best world seen is the next one, with the photo that shows it. */
    void takeBest();
    /**  A 3D lab's world once everything under way has arrived: its structure, and the surface it is walking to.
     *
     * @return
     *   The world, no stage fading.
     **/
    ChainWorld comingWorld() const;
    /**  Whether the geometry program of a 3D lab's world is there; asks the helper for it if not.
     *
     * @param c  The world, no stage fading. (in)
     *
     * @return
     *   True when it can be drawn.
     **/
    bool formBuilt( const ChainWorld &c );
    /**  The structure stage a 3D lab changes next: the one that has stood longest.
     *
     * @return
     *   5 .. 7, or -1 while one of them changes (or the shader has none).
     **/
    int nextForm() const;
    /**  Whether the trial still looks for a structure stage's next value: a change that is due waits for it.
     *
     * @param s  Structure stage 5 .. 7. (in)
     *
     * @return
     *   False once a value is found, and where nothing is tried.
     **/
    bool formPending( int s ) const;
    /**  Prepares the look at a 3D lab's next structure; rolls one if there is none.
     *
     * @param Eb   The music's energy 0..1, raised by a build-up. (in)
     * @param now  The wall clock, seconds since the epoch. (in)
     *
     * @return
     *   True if the job is set.
     **/
    bool beginForm( float Eb, double now );
    /**  Judges a 3D lab's next structure by the looks at it, and rolls another one if need be.
     *
     * @param least  The least structure of the looks. (in)
     * @param Eb     The music's energy 0..1, raised by a build-up. (in)
     * @param now    The wall clock, seconds since the epoch. (in)
     **/
    void judgeForm( float least, float Eb, double now );
    /**  Target of a walk: for a 3D lab's structure the one tried out of sight, else a fresh roll (pickWalk()).
     *
     * @param s    Walk stage. (in)
     * @param Eb   The music's energy 0..1, raised by a build-up. (in)
     * @param now  The wall clock, seconds since the epoch. (in)
     *
     * @return
     *   The knob value to walk to.
     **/
    float takeWalk( int s, float Eb, double now );
    /** One frame of the trials (WorldTrial): at most one look drawn, and the finished looks judged. */
    void stepTrial();
    /**  Brings a new world in behind a mask: the current one becomes the old one, the new one starts at mask 0.
     *
     * @param to    The world that comes. (in)
     * @param back  It returns with its section of the music. (in)
     * @param dur   Length of the change in seconds. (in)
     * @param two   Whether the mask stops half way, so that two worlds stand in the picture for a while. (in)
     * @param now   The wall clock, seconds since the epoch. (in)
     **/
    void beginAct( const ChainWorld &to, bool back, float dur, bool two, double now );
    /**  Advances a rest between two worlds by one frame: the world joins into the whole photo, the photo stands for a
     * few seconds, and a new world breaks it up again.  The worlds change while both are the same whole photo.
     *
     * @param step         The frame's time, paced by the music, seconds. (in)
     * @param Eb           The music's energy 0..1, raised by a build-up. (in)
     * @param section      Whether a new section of the music began. (in)
     * @param drop         Whether a drop fell. (in)
     * @param phrase_turn  Whether a phrase began. (in)
     * @param now          The wall clock, seconds since the epoch. (in)
     **/
    void stepRest( float step, float Eb, bool section, bool drop, bool phrase_turn, double now );
    /**  Advances the acts by one frame: when the next world comes (a music section, a drop, a phrase boundary once the
     * world has stood its time), the mask between two worlds, and the glide of the pieces to their next view.
     *
     * @param f            This frame's audio features. (in)
     * @param dt           Seconds since the last frame (0 while the picture is frozen). (in)
     * @param Eb           The music's energy 0..1, raised by a build-up. (in)
     * @param section      A new music section began. (in)
     * @param drop         A drop hit. (in)
     * @param phrase_turn  An 8-bar boundary passed. (in)
     * @param now          The wall clock, seconds since the epoch. (in)
     **/
    void stepActs( const AudioFeatures &f, float dt, float Eb, bool section, bool drop, bool phrase_turn, double now );
    int  m_usesMandelbrot = -1; ///< Cached usesMandelbrot() result (-1 = not yet queried): the deep-zoom Mandelbrot
                                ///< field texture, `texMandelbrot`.
    int m_usesPhysarum = -1;    ///< Cached usesPhysarum() result (-1 = not yet queried): the Physarum trail map,
                                ///< `texPhysarum`.
    unsigned int m_cfxMask = 0; ///< Compute-FX sampler bits (see cfxMask()); cached result, resolved once per compiled
                                ///< program (see m_cfxProg).
    GLuint m_cfxProg = 0; ///< Program the mask was resolved for: id m_cfxMask was last computed for; mismatch triggers
                          ///< re-resolution in cfxMask().

    bool m_glReady = false; ///< Lazy compile: true once initUniforms() has built the GL program; every uses*() query
                            ///< answers false (without caching) while this is unset, and cleanShaderPrograms() clears
                            ///< it.

    // Cached audio-uniform locations: applyAudioFeatures used to do ~45
    // glGetUniformLocation string lookups per shader per FRAME.  Cached per
    // program id (auto-refreshes after recompile / hot reload).
    // Sized with headroom over AL_COUNT — the array is indexed by the enum, so
    // it has to stay ahead of it as uniforms are added.
    /** Per-program cache of all audio-uniform locations, avoiding ~45 glGetUniformLocation string lookups per shader
     * per frame.
     **/
    struct AudioLocCache
    {
        GLuint progId = 0; /**< Program id the locations were resolved for; 0 = never resolved. */
        GLint  L[128];     /**< Uniform location per AudioLocE enum value (index AL_*), -1 where the program lacks that
                              uniform; only the first AL_COUNT entries are filled (EffectShader.cpp asserts it fits:
                              at 96 the photo depth's uniforms of 26.11.2026 ran past the end). */
    };
    AudioLocCache m_audioLocs; ///< applyAudioFeatures()'s location cache; auto-refreshes when m_shProgId changes
                               ///< (recompile/hot reload).

    /** A scene's own "power" uniform (superellipse/distortion exponent, e.g.
     * Kaleidoscope.frag/DarkAmbientTunnel.frag's polar fold shape) is a plain per-frame value with no
     * time-integrated state, so -- unlike speed/ speedTunnel (see applyAudioFeatures()'s big comment on why those
     * are NOT touched here) -- it is safe to modulate live: re-scaled by AudioFeatures::powerScale every frame via
     * Uniform::setGLValueScaled(), on top of whatever value that scene's own `<float name="power">` range rolled
     * for this activation.
     *
     * Resolved by name alongside the AL_* cache above (nullptr if this program has no "power" uniform).
     **/
    Uniform *m_powerUniform = nullptr;

    // Formula-layer expressions (uniform name -> compiled program).
    /** One compiled formula-layer expression bound to a target uniform name. */
    struct ExprEntry
    {
        std::string name;       ///< Target GLSL uniform name.
        ExprProgram prog;       ///< Compiled expression program, evaluated against ExprVars each frame.
        GLint       loc = -1;   ///< Cached uniform location for `name`, for the program identified by progId.
        GLuint      progId = 0; ///< Program id `loc` was resolved for; mismatch triggers re-resolution.
    };
    std::vector<ExprEntry> m_exprs;          ///< All formula-layer expressions registered via addExpression().
    float m_exprTime = 0.f; ///< The `time` uploaded this frame (relative to the activation, see m_clockT0); read by
                            ///< the formula layer.
    // The effect's clocks relative to its activation (17.10.2026).  The program's clock and the music's accumulators
    // grow without bound; as floats they lose the frame step in a long show (`time` after four days at 60 Hz ran in
    // 31-ms steps, after eight it stood still).  An effect now sees each of them as the time since its activation
    // plus a base rolled per activation: small and exact for as long as the show runs, a fresh moment at every
    // activation as before.
    double m_clockT0 = -1.0e300; ///< The program time at the activation's first frame (sentinel: not yet).
    double m_clockA0 = -1.0e300; ///< audioAdvanceD at the activation's first frame (sentinel: not yet).
    double m_clockR0 = 0.0;      ///< audioRotPhaseD at the activation's first frame.
    double m_clockH0 = 0.0;      ///< harmAdvanceD at the activation's first frame.
    /** Rolls where the clocks start and what the modulation does: from the shader, the activation count and a run salt.
     */
    void          rollClocks();
    bool          m_clocksRolled = false;        ///< rollClocks() has run.
    float         m_clockBaseT = 0.f; ///< `time` at the activation's first frame (0..600 s, rolled per activation).
    float         m_clockBaseA = 0.f;            ///< `audioAdvance` at the activation's first frame (0..40).
    float         m_clockBaseR = 0.f;            ///< `audioPhase` at the activation's first frame (0..100 rad).
    AudioFeatures m_audioSeen; ///< This frame's features as the effect sees them (its clocks relative), for the
                               ///< second programs (a 3D scene's generator).
    float m_exprSeeds[3] = { 0.5f, 0.5f, 0.5f }; ///< Re-rolled per activation: random seeds exposed to formulas as
                                                 ///< seed1/seed2/seed3; re-rolled by resetParameters()/addExpression().

    // ---- sceneProgress: 0 at activation, 1 at the end of the solo period ----
    // For scenes that stage a ONE-SHOT event rather than a loop -- a ship
    // passing the camera, an approach and dock, a descent into an atmosphere.
    // Those need to know how far through their own screen time they are;
    // everything else the engine offers is either absolute (`time`) or
    // periodic, and neither can place a beginning, a middle and an end.
    //
    // Normalised against the solo length CAPTURED AT ACTIVATION, not the live
    // m_timeSolo: setUniforms() re-rolls that every single frame, so dividing
    // by it would make the progress jitter instead of advancing evenly.
    GLint m_progressUni = -1;  ///< Location of the `sceneProgress` uniform (-1 if the shader doesn't declare it).
    GLint m_sceneTimeUni = -1; ///< Location of the `sceneTime` uniform: seconds since THIS activation. `time` runs
                               ///< since program start and grows without bound.
    float m_advanceAtReset = -1.0e9f; ///< audioAdvance at the first frame after the activation; `sceneAdvance` is the
                                      ///< difference to it.
    unsigned m_activations = 0;       ///< Appearances of this scene since program start; part of the scene seed under
                                      ///< KALEIDO_SEED.
    float m_soloAtReset = 0.f;        ///< Seconds the ramp of sceneProgress takes from #m_progressT0 on: m_timeSolo as
                                      ///< it stood at the last resetParameters(), or what bendProgress() was given.
    float m_activationTime = -1.0e9f; ///< `time` at the first setUniforms() after activation; sentinel means "not yet
                                      ///< seen".
    int m_secCur = -1, /**< Slot id of the current song section, uploaded as `audioSectionId`; -1 = nothing seen since
                          activation. */
        m_secPrev = -1,
        /**< Slot id of the section before the current one, uploaded as `audioSectionPrev`; equals m_secCur on the first
           sight after activation. */
        m_secCount = -1; ///< Section memory for the shader (audioSectionId/Prev/Count); -1 = nothing seen since
                         ///< activation.
    float m_secKnown = 0.f;                      ///< 1 if the current section was recognised as returning.
    float m_secKnownPrev = 0.f; ///< audioSectionKnown as shown at the last change: the upload eases from it to
                                ///< m_secKnown over the section's first 4 s.
    double m_secT0 = 0.0;                        ///< steady_clock seconds of the last section change (audioSectionAge).
    float  m_enterAt = 0.f;                      ///< Progress this activation starts at (enterAt()).
    float  m_progressT0 = -1.0e9f; ///< Origin of the sceneProgress ramp; equals m_activationTime unless setClimaxIn()
                                   ///< re-timed the arc.
    static constexpr float RampEaseFrom = 0.96f; ///< From here on the ramp of sceneProgress runs out softly towards 1.
    bool m_rampBent = false; ///< False: the ramp is a straight line from 0 to 1.  True: bendProgress() has laid it
                             ///< anew.
    float m_rampP0 = 0.f;                        ///< The bent ramp's value where it begins.
    float m_rampV0 = 0.f;                        ///< Its rate there, per second.
    float m_rampV1 = 0.f;                        ///< The rate it goes over to, per second.
    float m_rampTau = 1.f;                       ///< How fast it does: the time constant, in seconds.

    /**  The ramp behind `sceneProgress` at a moment: 0 at the activation, 1 at the end of the solo, and on beyond that.
     *
     * @param t     The moment, on the clock of #m_exprTime. (in)
     * @param rate  If given: how fast it grows there, per second. (out)
     *
     * @return
     *   The ramp, not yet softened at its end (see #RampEaseFrom).
     **/
    float progressRamp( float t, float *rate = nullptr ) const;
    /**  Lays the ramp anew from here on, without a step in its value or in its speed.
     *
     * @param target  Its value in @p secs. (in)
     * @param secs    Seconds from now; below 1 s nothing changes. (in)
     * @param limit   Nothing changes either if the ramp has come this far already. (in)
     **/
    void  bendProgress( float target, float secs, float limit );
    float m_sceneProgress = 0.f; ///< Cached 0..1 progress, also readable by subclasses for CPU-side staging.

    // 2D CAMERA RIG state (formulas rig2Roll/rig2Zoom/rig2X/rig2Y + the
    // host-integrated rig2…V rates), evaluated in applyAudioFeatures and
    // consumed by RenderPipeline's Engine/Rig2D.frag transform pass.
    bool m_rig2Active = false; ///< True once any rig2* formula (absolute or rate) is present; enables the Rig2D
                               ///< transform pass.
    float m_rig2[4] = { 0.f, 0.f, 0.f, 0.f };    ///< Roll zoom x y: current 2D camera rig transform {roll, zoom, panX,
                                                 ///< panY}, consumed via rig2().
    float m_rig2Acc[4] = { 0.f, 0.f, 0.f, 0.f }; ///< Host-integrated accumulator for the rig2*V rate formulas (roll,
                                                 ///< zoom, panX, panY).
    float m_rig2LastT = -1.0e9f; ///< m_exprTime at the last rig2 rate integration step, used to compute dt and guard
                                 ///< against re-integrating within the same frame.

public:
    /**  Reads the current 2D camera rig transform, if active.
     *
     * @param out  Destination for {roll, zoom, panX, panY}; left untouched when the rig is inactive. (in)
     *
     * @return
     *   False if the 2D rig pass is off (no rig2* formulas registered); true if @p out was filled.
     **/
    bool rig2( float out[4] ) const
    {
        if ( !m_rig2Active )
            return false;
        for ( int i = 0; i < 4; ++i )
            out[i] = m_rig2[i];
        return true;
    }

protected:
    unsigned int m_moodFlags = 0; ///< MoodFlagsE bitmask parsed from the config's mood="..." attribute (0 =
                                  ///< untagged/neutral); the scheduler matches it against the live mood.
    float m_minFade = 0.f; ///< Transitions: shortest fade this transition may run in (seconds); see setMinFade().

    std::vector<Uniform *> m_uniforms; ///< All randomised parameters registered via
                                       ///< addUniform()/addUniformInterpolator(), owned for the lifetime of this effect
                                       ///< (never explicitly deleted).
private:
    /** Not copyable (CGVR template: copy constructor and assignment are always declared). */
    EffectShader( const EffectShader & ) = delete;
    /**  Not assignable; see the copy constructor.
     *
     * @return
     *   Nothing: the operator is deleted, so no call compiles.
     **/
    EffectShader &operator=( const EffectShader & ) = delete;
};


#endif
