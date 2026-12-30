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
#include <memory>
#include <string>
#include <utility>
#include <vector>
#include "stdinc.h"
#include "Uniform.h"
#include "AudioFeatures.h"
#include "ExprEval.h"
#include "Modulation.h"
#include "MusicPatch.h"
#include "PlaceProbe.h"
#include "LabScene.h"

struct ProgramFiles; // shader_setup.h

class ActLab;
class ChainLab;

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
        m_solidBodies = -1;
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
    /**  Reads the scene through in a thread of its own, before it is due.
     *
     * @return
     *   True if fragmentFile() costs nothing now; else ask again on a later frame.
     **/
    bool prepareAhead() const;
    /**  The files its program is built from (prepareAhead() first, or this reads the scene through).
     *
     * @return
     *   The files, as its builder takes them.
     **/
    virtual ProgramFiles programFiles() const;
    /**  Has the programs built that it runs besides its own: a chain lab's passes.
     *
     * @param all  Every one of them; else those it needs for its first picture. (in)
     *
     * @return
     *   True when they are there (or it has none).
     **/
    bool partsAhead( bool all ) const;
    /**  Loads those programs from the disk, one at a time (ChainPasses::loadNext()): for the scene that comes next. **/
    void loadParts() const;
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
     * Which uniforms there are and where their values come from: the table AudioInputs.def.  Shaders that don't
     * declare one get location -1, so the corresponding upload is silently skipped.
     **/
    virtual void applyAudioFeatures( const AudioFeatures &f );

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
    /**  The probability threshold used by useShader().
     *
     * @return
     *   0..1; 0: nothing rolls this entry, only a ship's story calls it (VoyagePlanner).
     **/
    float probability() const { return m_probability; }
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
    /**  Sets where on the long route the scene belongs (the preset's route="...").
     *
     * @param tag  "place:Ship" or "stage:Ship", see VoyagePlanner::addLong(); empty: no part of it. (in)
     **/
    void setRoute( const std::string &tag ) { m_route = tag; }
    /**  The scene's place on the long route.
     *
     * @return
     *   The preset's route attribute; empty when it has none.
     **/
    const std::string &route() const { return m_route; }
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
    /**  Tells the scene how long it will be on screen, so that `sceneProgress` runs evenly through all of it.
     *
     * @param secs  Seconds from now at which its solo ends; below 1 s nothing changes. (in)
     * @param fade  About how long the fade that takes it away lasts, seconds. (in)
     *
     * Called when the scene begins to come in -- before its first frame, the ramp is a straight line then -- and again
     * when it stands alone, with what the scheduler has planned: the same, or a ramp bent without a jump in its value.
     * The solo ends at the share of the way that leaves the rest to the fade (#EndAtLeast .. #EndAtMost): a camera
     * that travels with the progress is still under way when the scene has gone.  Until 26.12.2026 the ramp began with
     * the solo's length rolled from the preset, was bent to the real one after the fade in, and stood at its end for
     * the whole fade out: ships that flew in bursts and then stopped.
     **/
    void setStayIn( float secs, float fade );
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
     * was not it.  The slice lab first takes what it has tried out of sight and found good (ChainLab::leave(),
     * ActLab::leave()).
     *
     * @param soon  The world will show nothing in a few seconds (the lab looks ahead), it still does: the change takes
     * its usual time.  Otherwise it is a short one, for there is nothing to see. (in)
     *
     * @return
     *   Whether the lab could do something: false for a scene that is no chain lab, or while a change is on its way.
     **/
    bool leaveWorld( bool soon = false );
    /**  How fast the scene runs against the show: its clock and the music's way through it.
     *
     * Until it is reset (resetParameters()).  In a kaleidoscope's mirrors a scene's own flight and the mirrors' turning
     * add up; at half its pace the pattern stays calm.
     *
     * @param pace    1: with the show. (in)
     * @param atOnce  True: now; false: within a few seconds, for a scene that is seen. (in)
     **/
    void setPace( float pace, bool atOnce );
    /**  Draws the scene into the bound framebuffer at a size of its own, as LiveChamber does with its guests.
     *
     * The frame's size is the scene's again afterwards, so the same scene can be on screen in the same frame.
     *
     * @param width   The picture's width in pixels. (in)
     * @param height  Its height. (in)
     * @param time    The show's clock, seconds. (in)
     * @param photos  The photos' cross-fade, 1: the first alone. (in)
     * @param audio   The music. (in)
     **/
    void drawSized( int width, int height, float time, float photos, const AudioFeatures &audio );

    /** Its numbers stay as written: the music does not modulate them (before its first compile). */
    void keepConstants()
    {
        m_modPrepared = true;
    }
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
    /** No GL context (the scene plan run, ScheduleSim.h): a chain lab's walk host is read from its source
     * (`uniform float walkHost`, `// @chainclasses`) instead of the linked program.
     **/
    static bool M_Headless;
    /// Whether every compiled formula is logged ("Expr OK"): KALEIDO_EXPR_LOG, or the editor; otherwise a preset
    /// logs one summary line.
    static bool M_ExprLog;
    /// Formulas compiled so far in this process (for the presets' summary lines).
    static int M_ExprCompiled;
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
    static float M_PhotoBMix;
    /** AudioFeatures::drive of this frame (RenderPipeline::paint()): how fast the clocks of the 2D scenes run. */
    static float M_Drive;
    static float M_PhotoLives; ///< `photoLives`: 1 while a running picture stands in for the photos
                               ///< (RenderPipeline::bindPhotos()).
    /** `pastAt`: how the last seconds of that picture lie in `texPast` (LiveChamber::bindPast()): x the newest layer, y
     * how far the time has gone on to the next one 0..1, z the layers filled (0: no past is kept), w a step's seconds.
     **/
    static float M_PastAt[4];
    /** `worldAt`: which of the photo's worlds PhotoWorlds.frag draws, a number its proportions are taken from (both
     * 0..1), and how many of its own heights the picture shows across and up (LiveChamber::drawWorld()). */
    static float     M_WorldAt[4];
    static bool M_SecondLives; ///< A picture stands in for the second photo as well (RenderPipeline::bindPhotos()).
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
    /** `photoWhole`: 1 where that subject lies whole between the photo's left and right edge, 0 where one cuts it: such
     * a subject cannot stand by itself in front of a picture (tex0 (x) / tex1 (y)).
     **/
    static float M_PhotoWhole[2];
    /** `endlessAmt`: how much of its tile (EndlessPhotos.h) a photo shows beyond its edge, 0..1, for tex0, tex1 and the
     * second photo's two slots; 0: mirrored at the edge.
     **/
    static float M_EndlessAmt[4];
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
     *   Changes ChainMemory::M_ClassTaste.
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
    /**  Whether this flat scene lights bodies of its own with the material library (Tools/scenegen/mat_lib.glsl).
     *
     * @return
     *   True for a scene whose source calls matFinish() (read once, then cached).
     *
     * Its light is its own and it has no pale photo to deepen: Present.frag leaves the tone-down off it (clearTone).
     * Reset on recompile.
     **/
    bool litMaterial();
    /**  Whether this scene shows solid bodies: a loaded model, or things of a lit material
     * (Tools/scenegen/mat_lib.glsl).
     *
     * @return
     *   True for a mesh scene and for one with litMaterial().
     *
     * The host damps the time echo over these (RenderPipeline::m_solidUp): a sharp-edged body has no larger,
     * half-transparent twin, so the echo reads as dirt on the picture.
     **/
    bool showsSolidBodies();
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
    /**  True while this effect is a chain lab walking with the music (ChainLab).
     *
     * @return
     *   True while the walk is active.
     *
     * The scheduler then leaves the music's cues to the effect: a section change
     * or a drop walks the chain on instead of cutting to another scene, so one lab
     * can carry a whole set.
     **/
    bool walksWithMusic() const;
    /**  What the first frame on screen decides without GL (the scene plan run, ScheduleSim.h): whether this
     * activation's chain walks (ChainLab decides it from the rolled knobs once the program runs).  Needs M_Headless.
     **/
    void simulateWalk();
    /** A new song: a walking lab forgets the looks and tilts it gave the last song's sections. */
    void forgetSections();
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
    /**  Whether this scene is a laboratory that can show its photo whole and hand it on to another one (LabJourney.h).
     *
     * @return
     *   True for the flat chain lab that plays in acts and for the labs whose looks come from labActs() (read once,
     * then cached).  GL-free, like isWalkingLab().
     **/
    bool canStandWhole();
    /**  What a journey through several labs asks of this one now; the lab reads it with its next frame.
     *
     * @param s  The wish. (in)
     **/
    void setStand( const LabStand &s ) { m_stand = s; }
    /**  Whether the lab shows its photo whole, as setStand() asked.
     *
     * @return
     *   True if so; false for a scene that is no such lab.
     **/
    bool standsWhole() const;
    /**  How far the lab has gone back to the whole photo on a journey through several labs.
     *
     * @return
     *   0 its looks .. 1 the photo alone; 0 off a journey and for every other scene.
     **/
    float labWholeness() const;
    /**  How often this lab's picture in the second photo's place may have become another one (ChainLab::pictureTurn()).
     *
     * @return
     *   The number; 0 for every other scene.
     **/
    int pictureTurn() const;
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
     * [32] [warm N]" line: field size, steps per second, 32 for RGBA32F, steps taken before the field is first seen)
     * is drawn into a ping-pong pair of RGBA16F (or 32F)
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
    int              m_stateWarm = 0;          ///< Steps taken together with the seed ("// @state ... warm N").
    bool             m_stateReset = true;      ///< Seed the field anew (activation, size change).
    GLint            m_statePassUni = -1;      ///< Location of "statePass".
    GLint            m_stateTexUni = -1;       ///< Location of "texState".
    GLint            m_stateFrameUni = -1;     ///< Location of "stateFrame".
    GLint            m_stateResUni = -1;       ///< Location of "stateRes".
    GLint            m_stateFracUni = -1;      ///< Location of "stateFrac".
    GLint            m_statePrevUni = -1;      ///< Location of "texStatePrev" (-1: the scene shows only the newest).
    static const int StateUnit = 37;           ///< Texture unit of texState.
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
    std::string m_route;        ///< The scene's place on the long route (route="..."); empty when not given.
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
    int m_usesSceneDepth = -1; ///< Cached usesSceneDepth() result (-1 = not yet read from the source file).
    int              m_solidBodies = -1;    ///< Cached litMaterial() result (-1 = not yet read from the source file).
    int m_usesFrameParts = -1;     ///< Cached usesFrameParts() result (-1 = not yet read from the source file).
    std::vector<int> m_gradeModes; ///< Grades this entry may wear (1 faded, 2 grey, 3 sepia), from the preset attribute
                                   ///< grade="...".
    int m_gradeMode = 0;                    ///< Grade rolled for the current activation (0 = none).

    // ---- the laboratories: the chain labs and the 3D chains' flight (ChainLab.h), the labs with acts (ActLab.h) ----
    /**  Makes a variant of this scene's program (ChainVariants.h) the one it is drawn with, and looks its uniforms up
     * again.
     *
     * @param prog  The program, linked. (in)
     **/
    void bindProgram( GLuint prog );
    /** Finds out which laboratory this scene is, if any: once per program, from the uniforms it takes. */
    void findLabs();
    /**  This scene in this frame, as its laboratory sees it.
     *
     * @return
     *   The program, the clocks, the music, the photos and the knobs.
     **/
    LabScene labScene() const;
    /**  The chain lab of this scene, made at the first call.
     *
     * @return
     *   The lab.  For a scene that is none it shows nothing and does nothing.
     **/
    ChainLab   &chainLab();
    std::string m_compileFile; ///< Engine/ChainPass/Final_NAME.frag when this lab runs its chain as passes
                               ///< (ChainSource::passesFile()); empty: the fragment file itself.
    std::unique_ptr<ChainLab> m_chainLab;     ///< The chain lab this scene is (chainLab()); null for any other.
    std::unique_ptr<ActLab>   m_actLab;       ///< The lab with acts this scene is; null for any other.
    GLuint                    m_labProg = 0;  ///< The program findLabs() has looked at.
    unsigned m_labSeed = 1u; ///< What a lab rolls by itself begins with this number: hashed per activation
                             ///< (resetParameters()), not drawn with rand().
    int      m_walkingLab = -1;               ///< isWalkingLab(): -1 = not decided yet, 0 = no, 1 = yes.
    int      m_standsWhole = -1;              ///< canStandWhole(): -1 = not decided yet, 0 = no, 1 = yes.
    LabStand m_stand;                         ///< setStand()

    // ---- the modulation (Modulation.h, ShaderModScan.h) ----
    /**  Decides once which knobs and constants of this scene may move, and writes the program's source with its
     * moving constants (cache/modsrc) -- called from fragmentFile(), so the background build compiles that file.
     **/
    void prepareModulation() const;
    struct ModPlanS;
    /**  Gathers what the scene itself knows of its numbers; reads no file.
     *
     * @return
     *   The plan; null if the scene has no source of its own.
     **/
    std::shared_ptr<ModPlanS> planModulation() const;
    /**  Everything between the plan and taking it over (readModulation(), judgeModulation()).  Touches nothing but the
     * plan and its files, so that a thread can do it; the last thing it sets is ModPlanS::judged.
     *
     * @param p  The plan. (in,out)
     **/
    static void settleModulation( ModPlanS &p );
    /**  Reads the scene's sources, and what an earlier session found out about them.
     *
     * @param p  The plan. (in,out)
     *
     * @return
     *   False if the sources are to be judged (judgeModulation()).
     **/
    static bool readModulation( ModPlanS &p );
    /**  Reads the source through and writes the one with moving constants.
     *
     * @param p  The plan. (in,out)
     **/
    static void judgeModulation( ModPlanS &p );
    /**  Takes over what was found out.
     *
     * @param p  The judged plan. (in)
     **/
    void adoptModulation( const ModPlanS &p ) const;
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
    float                             knobRest( size_t k, float &need ) const;
    mutable bool                      m_modPrepared = false; ///< prepareModulation() ran.
    mutable std::shared_ptr<ModPlanS> m_modPlan;             ///< What prepareAhead() has given to its thread.
    mutable std::string               m_modFile;             ///< The rewritten source ("" = the scene's own file).
    mutable std::string m_modShape; ///< The same for the vertex stage of a scene with a geometry of its own.
    static constexpr int              ModSlots = 12;         ///< Numbers of a shader that can move at most.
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
    mutable uint32_t m_modOwn = 0u;   ///< The voices the scene shows itself (musicpatch::ownVoices()).
    uint32_t         m_drumsDim = 0u; ///< The drums that only light the scene up (placeprobe::drumsAsLight()).
    musicpatch::Patch                           m_musicPatch;     ///< Which voice plays which place.
    AuditionS                                   m_audition;       ///< What the places do.
    int m_probeDraws = 0;                                ///< Draws of this activation until probePlaces() is due.
    mutable std::shared_ptr<placeprobe::SceneS> m_probe; ///< The scene for the bench, until it has been measured.

    int m_usesMandelbrot = -1;  ///< Cached usesMandelbrot() result (-1 = not yet queried): the deep-zoom Mandelbrot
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
        GLint  L[192];     /**< Uniform location per AudioLocE enum value (index AL_*), -1 where the program lacks that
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
    float m_lastSceneTime = 0.f; ///< sceneTime as uploaded this frame (a laboratory's passes need the same value).
    float m_lastInterp = 1.f;    ///< `interpolation` as uploaded this frame (setUniforms()): KALEIDO_KNOB_LOG.
    // The effect's clocks relative to its activation (17.10.2026).  The program's clock and the music's accumulators
    // grow without bound; as floats they lose the frame step in a long show (`time` after four days at 60 Hz ran in
    // 31-ms steps, after eight it stood still).  An effect now sees each of them as the time since its activation
    // plus a base rolled per activation: small and exact for as long as the show runs, a fresh moment at every
    // activation as before.
    double m_clockT0 = -1.0e300; ///< The program time at the activation's first frame (sentinel: not yet).
    double m_clockA0 = -1.0e300; ///< audioAdvanceD at the activation's first frame (sentinel: not yet).
    float  m_pace = 1.f;         ///< How fast the scene runs against the show (setPace()).
    float  m_paceTo = 1.f;       ///< Where #m_pace is going.
    float  m_run = 1.f; ///< How fast its clocks run this frame: #m_pace, times the music for a 2D scene (M_Drive).
    int    m_onMusic = -1;       ///< 1: the music drives its clocks (a 2D scene), 0: not, -1: not asked yet.
    float  m_tempo = 1.f;        ///< The scene's own factor on that (Engine/pace.tsv, placeprobe::tempo()).
    double m_rampLag = 0.;       ///< What the ramp's clock has lost against the show's: only #m_pace slows it.
    float  m_rampNow = 0.f;      ///< The clock of sceneProgress this frame: `time` as it would be without the music.
    double m_paceT = -1.0e300;   ///< The program time of the last frame drawn (sentinel: none).
    double m_paceA = -1.0e300;   ///< audioAdvanceD of the last frame (sentinel: none).
    double m_paceR = 0.;         ///< audioRotPhaseD of the last frame.
    double m_paceH = 0.;         ///< harmAdvanceD of the last frame.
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
    static constexpr float EndAtLeast = 0.86f;   ///< The ramp has come at least this far when the solo ends ...
    static constexpr float EndAtMost = 0.985f;   ///< ... and at most this far (setStayIn()).
    float                  m_endAt = 0.f; ///< The ramp's value at the end of the solo; 0: not told yet (setStayIn()).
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
            out[i] = m_rig2[i] * ( 1.f - labWholeness() );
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
