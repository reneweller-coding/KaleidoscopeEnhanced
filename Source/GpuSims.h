//---------------------------------------------------------------------------
//                              GpuSims
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  GPU-resident procedural simulations (reaction-diffusion, fluid dye, volumetric smoke/fire, Physarum) plus two
 *  host-computed ring histories (self-similarity matrix, spectrogram), all feeding fixed global sampler units
 *  consumed by the scene/combine shaders.
 *
 *  @author René Weller
 */

#ifndef GPUSIMS_H
#define GPUSIMS_H

// GPU simulations, split out of RenderPipeline (refactor 3/4, 2026-08-14).
//
// Five living fields + two host histories, which effects tap through global
// sampler units:
//   reaction-diffusion (Gray-Scott, 320², RGBA16F ping-pong)  -> "texSim",     unit 7
//   fluid (curl-noise dye advection, 512²)                    -> "texFluid",   unit 8
//   Smoke3D (tiled pseudo-3D fire/smoke atlas 320x256)        -> "texSmoke3D", unit 9
//   SSM (self-similarity matrix, computed on the host, 256²)  -> "texSSM",     unit 10
//   Physarum (1M agents + 1024² trail map)                    -> "texPhysarum",unit 11
//   spectrogram ring (32 bands x 256 rows, filled by host)    -> "texSpectro", unit 28
//
// All GPU sims follow the same fail-safe pattern: if the setup fails, their
// ready flag stays false and the displaying effect degrades visibly but
// without a crash.  The host histories (SSM/spectro) ALWAYS accumulate (cheap,
// and the structure must exist BEFORE the effect appears); texture upload and
// stepping of the GPU sims happen only on demand (the caller does the usesX
// gating and hands over the Demand).
//
// Deliberately Qt-free - this building block belongs to the later RendererCore.

#include "glcore.h"
#include "AudioFeatures.h"

/** @class GpuSims
 *
 * Owns and steps every GPU-resident procedural simulation sampled by the visualizer's shaders.
 *
 * Runs four ping-ponged fullscreen-fragment-shader simulations (Gray-Scott
 * reaction-diffusion, curl-noise fluid-dye advection, tiled pseudo-3D
 * smoke/fire, and a Physarum agent+trail sim) plus two cheap host-computed
 * ring histories (a chroma/spectral self-similarity matrix and a scrolling
 * spectrogram), and binds each one's newest texture to a fixed global
 * sampler unit (7-11, 28) every frame. Every simulation follows the same
 * fail-safe pattern: if its setup fails, its `*Ready` flag stays false and
 * the consuming effect degrades visibly but without crashing. Deliberately
 * kept free of Qt so it can move into a later, Qt-independent RendererCore.
 **/
class GpuSims
{
public:
    /** Per-frame flags telling run() which simulations are actually needed this frame.
     *
     * Filled by the caller from the active (and any cross-fading) effect's
     * usesSim/usesFluid/... flags, so idle simulations are skipped instead
     * of stepped every frame regardless of whether they are visible.
     **/
    struct Demand
    {
        bool rd = false;       ///< Step the Gray-Scott reaction-diffusion sim and bind texSim (unit 7).
        bool fluid = false;    ///< Step the curl-noise fluid/dye sim and bind texFluid (unit 8).
        bool smoke3D = false;  ///< Step the tiled pseudo-3D smoke/fire sim and bind texSmoke3D (unit 9).
        bool physarum = false; ///< Step the Physarum agent/trail sim and bind texPhysarum (unit 11).
        bool ssm = false;      ///< Upload/bind the self-similarity matrix texture (unit 10) if dirty.
        bool spectro = false;  ///< Upload/bind the spectrogram ring texture (unit 28) if rows are pending.
    };

    /** Per-frame pipeline context: integrated time phases plus the image(s) the fluid sim uses as dye.
     *
     * globalTime/audioAdvance are already integrated ("anti-flicker") phase
     * accumulators rather than raw absolute time (see the project-wide
     * audio-reactive phase convention: never multiply absolute time by an
     * audio-varying factor, integrate the rate instead) -- they are meant
     * to be consumed as-is, not scaled further by an audio-varying factor.
     **/
    struct Frame
    {
        double globalTime = 0.0;   ///< Integrated wall-clock phase (see phase convention note above); in double: a
                                   ///< show runs for days, and the shaders get a loopClock() of it (LoopClock.h).
        double audioAdvance = 0.0; ///< Integrated audio-reactive advance phase (bass/onset driven); used for jump-free
                                   ///< wandering flow fields / emitter motion.
        GLuint dyeTexA = 0; ///< Current source image (or live texture) sampled as fluid-sim dye (bound as tex0). Not
                            ///< owned; 0 if none.
        GLuint dyeTexB = 0; ///< Next/incoming source image being cross-faded in as dye (bound as tex1). Not owned; 0 if
                            ///< none.
        float dyeInterp = 1.f;     ///< Cross-fade factor between dyeTexA and dyeTexB (0 = pure A, 1 = pure B).
        float fluidDepth = 0.f; ///< The fluid's depth landscape, 0..1 (plan 27.11. P7; the scene's knob fluidDepthP):
                                ///< 0 = the old step.  run() slews it, so a scene change never switches the flow.
        float depthAmtA = 0.f;     ///< 1 if dyeTexA carries a depth map in its alpha (PhotoDepth::Info::map), else 0.
        float depthAmtB = 0.f;     ///< The same for dyeTexB.
        bool  hold = false;        ///< Freeze (VJ or comparison run): no step, the newest states stay bound.
        float liveFrames = 1.f;    ///< Frames at 120 Hz this frame stands for (RenderPipeline::liveFrames()).
        float stepScale = 1.f; ///< Set by run(): how many 120-Hz frames one scaled step (fluid, Physarum) stands for.
    };

    /**  Creates/validates all GPU simulation resources (FBOs, textures, shader programs).
     *
     * Idempotent: existing GL objects are reused rather than recreated on a
     * repeated call. Requires a current GL context. Called from
     * RenderPipeline::setupSafety() and whenever the GL context is
     * reinitialised.
     **/
    void setupAll();

    /**  Advances one frame: always updates the host histories, steps only the demanded GPU sims, and (re)binds their
     * newest textures to the fixed global sampler units.
     *
     * @param audio  Current audio-reactive feature snapshot driving every sim's parameters. (in)
     * @param dt     Frame delta time in seconds; paces the host histories (SSM/spectrogram). (in)
     * @param need   Which simulations this frame actually requires. (in)
     * @param f      Per-frame pipeline context (integrated phases, dye source images). (in)
     *
     * Leaves GL_TEXTURE0 as the active unit on return, matching the old
     * inline RenderPipeline::paint() code -- the caller's follow-up passes
     * set their own units.
     **/
    void run( const AudioFeatures &audio, float dt, const Demand &need, const Frame &f );

    // ---- Ring bookkeeping for the audioFx uniforms (export BEFORE run()!) ----
    /**  Continuous "now" coordinate of the self-similarity ring, for the audioFx uniform.
     *
     * @return
     *   Head position as a fraction of SSMSize (may be a little below 0; the shaders wrap it).
     *
     * Must be read BEFORE run() advances the ring.  Lags the write head by 1.5 entries and folds in the fraction of
     * the entry under way, as spectroHeadNorm() does: the matrix glides.  Until 02.12.2026 it was the write head
     * itself, and the whole matrix jumped one cell every SSMStride (0.35 s) -- the jump screening counted 51 jump
     * frames in 43 s of SelfSimilarity.
     **/
    float ssmHeadNorm() const
    {
        return ( static_cast<float>( m_ssmHead ) - 1.5f + ssmFrac() ) / static_cast<float>( SSMSize );
    }
    /**  Normalized [0,1] fraction of the self-similarity ring populated so far (continuous, like the head).
     *
     * @return
     *   Fill fraction of SSMSize.
     **/
    float ssmFillNorm() const
    {
        const float n = static_cast<float>( m_ssmCount ) + ( m_ssmCount < SSMSize ? ssmFrac() : 0.f );
        return n / static_cast<float>( SSMSize );
    }
    /**  Continuous "now" T-coordinate of the spectrogram ring, for the audioFx uniform.
     *
     * @return
     *   Normalized [0,1) time coordinate into the spectrogram ring texture.
     *
     * Deliberately lags the write head by 2 rows and folds in the
     * sub-row fraction so the terrain does not visibly jump forward every
     * SpectroStride (~80ms) tick (see the old paint() comments for the
     * original derivation).
     **/
    float spectroHeadNorm() const
    {
        float frac = m_spectroAccum / SpectroStride;
        if ( frac < 0.f )
            frac = 0.f;
        else if ( frac > 1.f )
            frac = 1.f;
        return ( static_cast<float>( m_spectroHead ) - 1.5f + frac ) / static_cast<float>( SpectroH );
    }
    /**  Normalized [0,1] fraction of the spectrogram ring's history populated so far.
     *
     * @return
     *   Fill fraction of SpectroH.
     **/
    float spectroFillNorm() const { return static_cast<float>( m_spectroCount ) / static_cast<float>( SpectroH ); }

private:
    /**  Creates the reaction-diffusion ping-pong FBOs/textures and compiles the Gray-Scott step shader.
     *
     * Idempotent and fail-safe: on any failure m_rdReady stays false.
     **/
    void setupReactionDiffusion();
    /**  Advances the Gray-Scott reaction-diffusion sim by one PDE step into the next ping-pong buffer.
     *
     * @param audio  Current audio features; drives the feed/kill parameter wander and the reagent-injection
     *               trigger. (in)
     **/
    void stepReactionDiffusion( const AudioFeatures &audio );
    /**  Creates the fluid-dye ping-pong FBOs/textures and compiles the curl-noise advection shader.
     *
     * Idempotent and fail-safe: on any failure m_fluidReady stays false.
     **/
    void setupFluid();
    /**  Advances the curl-noise dye advection by one step, blending the current/next source image in as dye.
     *
     * @param audio  Current audio features; drives the swirl impulse and dye-injection amount. (in)
     * @param f      Per-frame context supplying the integrated flow phase and the two dye source textures. (in)
     **/
    void stepFluid( const AudioFeatures &audio, const Frame &f );
    /**  Creates the smoke/fire tiled-atlas ping-pong FBOs/textures and compiles the sim shader.
     *
     * Idempotent and fail-safe: on any failure m_smoke3DReady stays false.
     **/
    void setupSmoke3D();
    /**  Advances the smoke/fire volume by one full frame: a horizontal pass (turbulence/injection) followed by a
     * vertical pass (buoyancy), each its own ping-pong swap.
     *
     * @param audio  Current audio features; drives turbulence and fuel-injection strength. (in)
     * @param f      Per-frame context supplying time and the integrated emitter-wander phase. (in)
     **/
    void stepSmoke3D( const AudioFeatures &audio, const Frame &f );
    /**  Runs one sub-step of the smoke/fire PDE (horizontal or vertical half) into the next ping-pong buffer.
     *
     * @param audio    Current audio features; drives per-cell turbulence and base-cell fuel injection. (in)
     * @param f        Per-frame context (time, integrated emitter-wander phase). (in)
     * @param subStep  Which half of the PDE this pass computes (0 = horizontal turbulence/injection/decay, 1 =
     *                 vertical buoyant rise/cross-cell softening); forwarded to the shader as-is. (in)
     **/
    void stepSmoke3DPass( const AudioFeatures &audio, const Frame &f, float subStep );
    /**  Creates the Physarum agent/trail ping-pong buffers and the three programs (agent update, point-deposit,
     * diffuse -- with an optional GL4.3 compute-shader fast path for diffuse).
     *
     * Idempotent and fail-safe: on any failure m_physReady stays false.
     **/
    void setupPhysarum();
    /**  Advances the Physarum slime-mould sim by one frame: agents sense/turn/move, deposit pheromone points, then
     * the trail map diffuses and evaporates.
     *
     * @param audio  Current audio features; drives agent speed/sensor angle/turn rate/scatter and deposit amount.
     *               (in)
     * @param f      Per-frame context; supplies time to the agent-update shader. (in)
     **/
    void stepPhysarum( const AudioFeatures &audio, const Frame &f );
    /**  How far the self-similarity ring's next entry is under way.
     *
     * @return
     *   0..1: the seconds accumulated toward it over SSMStride.
     **/
    float ssmFrac() const
    {
        const float f = m_ssmAccum / SSMStride;
        return f < 0.f ? 0.f : ( f > 1.f ? 1.f : f );
    }
    /**  Accumulates one row/column of the self-similarity matrix roughly every SSMStride seconds, from a normalized
     * chroma + coarse spectral-shape feature vector.
     *
     * @param a   Current audio features (chroma bins and spectrum) that source the feature vector. (in)
     * @param dt  Frame delta time in seconds; paces the accumulation. (in)
     *
     * Runs unconditionally every frame (cheap, CPU-only) regardless of
     * whether the SelfSimilarity effect is currently visible, so its
     * history already exists (not starting from black) the moment the
     * effect appears.
     **/
    void stepSSM( const AudioFeatures &a, float dt );
    /**  Pushes newly-due rows of the scrolling spectrogram history from the current spectrum.
     *
     * @param a   Current audio features (normalized spectrum bands) that source each new row. (in)
     * @param dt  Frame delta time in seconds; paces row emission. (in)
     *
     * Emits multiple rows in one call (capped at 8) if more than
     * SpectroStride seconds have accumulated (e.g. after a hitch), so
     * scroll speed stays independent of frame rate; a very long stall
     * resyncs instead of catching up.
     **/
    void stepSpectro( const AudioFeatures &a, float dt );
    /** Lazily creates the SSM texture (unit 10) and re-uploads it whole whenever the matrix data is dirty. */
    void bindSSMTexture(); // unit 10: create the texture (lazily) + upload when dirty
    /**  Lazily creates the spectrogram texture (unit 28) and uploads only the rows written since the last upload
     * (split into two uploads if the pending run straddles the ring wrap).
     **/
    void bindSpectroTexture(); // unit 28: likewise, with a partial upload of the new rows

    /**  Clears the currently-bound FBO and draws the shared fullscreen triangle; the common draw call used by every
     * simulation's fragment-shader step.
     **/
    static void         drawFullscreen();
    static const GLenum Attach = GL_COLOR_ATTACHMENT0; ///< Color attachment point used by every simulation's ping-pong
                                                       ///< FBOs.

    // ---- Reaction-Diffusion (Gray-Scott) ----
    static const int RDSize = 320; ///< Reaction-diffusion grid width/height in texels (fixed, window-independent, so
                                   ///< it stays cheap on a weak iGPU).
    GLuint m_fboRD[2] = { 0, 0 };  ///< Ping-pong framebuffers wrapping m_texRD[0]/[1].
    GLuint m_texRD[2] = { 0, 0 }; ///< Ping-pong RGBA16F state textures; the newest one is bound as texSim (unit 7) when
                                  ///< ready.
    int m_rdIdx = 0; ///< Index of the buffer written by the NEXT step; the newest finished state is m_texRD[1 -
                     ///< m_rdIdx].
    GLuint m_rdProgId = 0;         ///< Gray-Scott step fragment shader program.
    GLint  m_rdPrevUni = -1;       ///< Uniform location: previous-state sampler (texPrev).
    GLint  m_rdResUni = -1;        ///< Uniform location: grid resolution.
    GLint  m_rdSeedUni = -1;       ///< Uniform location: seed-pattern trigger (1 on the very first step only).
    GLint  m_rdFeedUni = -1;       ///< Uniform location: Gray-Scott feed rate.
    GLint  m_rdKillUni = -1;       ///< Uniform location: Gray-Scott kill rate.
    GLint  m_rdInjectUni = -1;     ///< Uniform location: reagent-injection trigger (onset/beat driven).
    bool   m_rdReady = false;      ///< True once setup succeeded; gates stepping and texture binding.
    bool   m_rdSeeded = false;     ///< False until the first step has written the seed pattern.

    // ---- Fluid (Curl-Noise-Farbstoff) ----
    static const int FluidSize = 512;          ///< Fluid-dye grid width/height in texels (fixed, window-independent).
    GLuint           m_fboFluid[2] = { 0, 0 }; ///< Ping-pong framebuffers wrapping m_texFluid[0]/[1].
    GLuint m_texFluid[2] = { 0, 0 }; ///< Ping-pong RGBA16F state textures; the newest one is bound as texFluid (unit 8)
                                     ///< when ready.
    int m_fluidIdx = 0; ///< Index of the buffer written by the NEXT step; the newest finished state is m_texFluid[1 -
                        ///< m_fluidIdx].
    GLuint m_fluidProgId = 0;                  ///< Curl-noise advection step fragment shader program.
    GLint  m_fluidPrevUni = -1;                ///< Uniform location: previous-state sampler (texPrev).
    GLint  m_fluidTex0Uni = -1;   ///< Uniform location: current dye source image sampler (tex0 = Frame::dyeTexA).
    GLint  m_fluidTex1Uni = -1;   ///< Uniform location: incoming dye source image sampler (tex1 = Frame::dyeTexB).
    GLint  m_fluidInterpUni = -1; ///< Uniform location: cross-fade factor between tex0/tex1 (Frame::dyeInterp).
    GLint  m_fluidResUni = -1;                 ///< Uniform location: grid resolution.
    GLint  m_fluidSeedUni = -1;  ///< Uniform location: seed-pattern trigger (1 on the very first step only).
    GLint  m_fluidPhaseUni = -1; ///< Uniform location: integrated flow-field phase driving swirl evolution.
    GLint  m_fluidImpulseUni = -1;             ///< Uniform location: bass/beat-driven swirl impulse strength.
    GLint  m_fluidInjectUni = -1;              ///< Uniform location: onset-driven dye-injection amount.
    GLint  m_fluidStepUni = -1;                ///< Uniform location: "stepScale", the step's length in 120-Hz frames.
    GLint  m_fluidDepthUni = -1;  ///< Uniform location: "fluidDepth", the depth landscape's strength (0: old step).
    GLint  m_fluidAmtUni = -1;    ///< Uniform location: "photoDepthAmt", which dye source carries a depth map.
    float  m_fluidDepthNow = 0.f; ///< Frame::fluidDepth, slewed (linear, 1 per second): exactly 0 while the knob is 0.
    float m_rdAcc = 0.5f; ///< Reaction-diffusion sub-steps owed (whole ones run, the rest carried; 0.5 absorbs jitter).
    float  m_smokeAcc = 0.5f;                  ///< Smoke steps owed, the same way.
    bool   m_fluidReady = false;               ///< True once setup succeeded; gates stepping and texture binding.
    bool   m_fluidSeeded = false;              ///< False until the first step has written the seed pattern.

    // ---- Smoke3D (gekachelter Pseudo-3D-Atlas) ----
    static const int Smoke3DTile = 64; ///< Side length in texels of one 2D "slice" tile of the pseudo-3D atlas.
    static const int Smoke3DCols = 5;                      ///< Number of tile columns in the atlas grid.
    static const int Smoke3DRows = 4;                      ///< Number of tile rows in the atlas grid.
    static const int Smoke3DW = Smoke3DTile * Smoke3DCols; ///< Full atlas texture width in texels (5 tiles x 64 =
                                                           ///< 320).
    static const int Smoke3DH = Smoke3DTile * Smoke3DRows; ///< Full atlas texture height in texels (4 tiles x 64 =
                                                           ///< 256).
    GLuint m_fboSmoke3D[2] = { 0, 0 };                     ///< Ping-pong framebuffers wrapping m_texSmoke3D[0]/[1].
    GLuint m_texSmoke3D[2] = { 0, 0 }; ///< Ping-pong RGBA16F state textures; the newest one is bound as texSmoke3D
                                       ///< (unit 9) when ready.
    int m_smoke3DIdx = 0; ///< Index of the buffer written by the NEXT pass; the newest finished state is m_texSmoke3D[1
                          ///< - m_smoke3DIdx].
    GLuint m_smoke3DProgId = 0; ///< Smoke/fire PDE step fragment shader program (shared by both the horizontal and
                                ///< vertical sub-passes).
    GLint m_smoke3DPrevUni = -1;                           ///< Uniform location: previous-state sampler (texPrev).
    GLint m_smoke3DResUni = -1;                            ///< Uniform location: atlas resolution.
    GLint m_smoke3DSeedUni = -1; ///< Uniform location: seed-pattern trigger (1 on the very first step only).
    GLint m_smoke3DSubUni = -1; ///< Uniform location: sub-step selector (0 = horizontal, 1 = vertical half of the PDE).
    GLint m_smoke3DTimeUni = -1;                           ///< Uniform location: global time.
    GLint m_smoke3DTurbUni = -1;      ///< Uniform location: per-cell turbulence strength (treble/onset driven).
    GLint m_smoke3DInjectUni = -1;    ///< Uniform location: base-cell fuel-injection strength (bass/kick/drop driven).
    GLint m_smoke3DEmitPhaseUni = -1; ///< Uniform location: integrated audio-advance phase driving wandering emitter
                                      ///< positions.
    bool m_smoke3DReady = false;      ///< True once setup succeeded; gates stepping and texture binding.
    bool m_smoke3DSeeded = false;                          ///< False until the first step has written the seed pattern.

    // ---- Physarum (Agenten + Trail-Map) ----
    static const int PhysAgentsSide = 1024; ///< Side length in texels of the square agent-state texture; one texel =
                                            ///< one agent, so 1024 x 1024 = 1 048 576 agents.
    static const int PhysTrailSize = 1024;          ///< Side length in texels of the pheromone trail map.
    GLuint m_texPhysAgents[2] = { 0, 0 }; ///< Ping-pong RGBA16F agent-state textures (position/heading encoded per
                                          ///< texel).
    GLuint m_fboPhysAgents[2] = { 0, 0 };           ///< Ping-pong framebuffers wrapping m_texPhysAgents[0]/[1].
    GLuint m_texPhysTrail[2] = { 0, 0 }; ///< Ping-pong RGBA16F pheromone trail-map textures; the newest one is bound as
                                         ///< texPhysarum (unit 11) when ready.
    GLuint m_fboPhysTrail[2] = { 0, 0 };            ///< Ping-pong framebuffers wrapping m_texPhysTrail[0]/[1].
    int m_physAgentIdx = 0; ///< Index of the agent buffer written by the NEXT update; newest state is m_texPhysAgents[1
                            ///< - m_physAgentIdx].
    int m_physTrailIdx = 0; ///< Index of the trail buffer written by the NEXT diffuse pass; newest state is
                            ///< m_texPhysTrail[1 - m_physTrailIdx].
    GLuint m_physAgentProgId = 0;                   ///< Agent sense/turn/move fragment shader program.
    GLuint m_physDepositProgId = 0; ///< Point-sprite pheromone-deposit shader program (real vertex shader, one GL_POINT
                                    ///< per agent).
    GLuint m_physDiffuseProgId = 0; ///< Trail diffuse+evaporate fragment shader program (fallback path when the compute
                                    ///< shader is unavailable).
    GLuint m_physVBO = 0;    ///< Static vertex buffer of per-agent texel coordinates, one point per agent, used by the
                             ///< deposit pass.
    GLuint m_physDepVAO = 0; ///< VAO holding the deposit pass's vertex-attribute state for the per-agent points (the
                             ///< core profile requires a VAO for any draw); owned, 0 until setupPhysarum() succeeds.
    GLuint m_physDiffuseCompId = 0; ///< GL4.3 compute-shader program for the trail diffuse+evaporate step; 0 means the
                                    ///< fragment-shader fallback (m_physDiffuseProgId) is used instead.
    GLint m_physDifCTrailUni = -1;                  ///< Compute path uniform location: previous trail-map sampler.
    GLint m_physDifCResUni = -1;                    ///< Compute path uniform location: trail-map resolution.
    GLint m_physDifCDecayUni = -1; ///< Compute path uniform location: per-frame trail decay/evaporation factor.
    GLint m_physAgentTexUni = -1;                   ///< Agent shader uniform location: previous agent-state sampler.
    GLint m_physAgentTrailUni = -1; ///< Agent shader uniform location: current trail-map sampler (sensing input).
    GLint m_physAgentResUni = -1;                   ///< Agent shader uniform location: agent-texture resolution.
    GLint m_physAgentSeedUni = -1; ///< Agent shader uniform location: seed-pattern trigger (1 on the very first step
                                   ///< only).
    GLint m_physAgentTimeUni = -1;                  ///< Agent shader uniform location: global time.
    GLint m_physAgentSpeedUni = -1; ///< Agent shader uniform location: agent movement speed (overall level / kick
                                    ///< driven).
    GLint m_physAgentSensAUni = -1; ///< Agent shader uniform location: sensor cone angle (spectral-centroid driven).
    GLint m_physAgentSensDUni = -1;                 ///< Agent shader uniform location: sensor sampling distance.
    GLint m_physAgentTurnUni = -1; ///< Agent shader uniform location: turning rate (onset-strength driven).
    GLint m_physAgentScatUni = -1; ///< Agent shader uniform location: random scatter amount, triggered on hard kicks.
    GLint m_physDepAgentsUni = -1; ///< Deposit shader uniform location: agent-state sampler (read to place each point).
    GLint m_physDepAmtUni = -1;    ///< Deposit shader uniform location: pheromone amount deposited per agent
                                   ///< (onset-strength driven).
    GLint m_physDepAttr = -1;      ///< Deposit shader attribute location: per-vertex agent texel coordinate (aTexel).
    GLint m_physDifTrailUni = -1;  ///< Fragment diffuse-path uniform location: previous trail-map sampler.
    GLint m_physDifResUni = -1;                     ///< Fragment diffuse-path uniform location: trail-map resolution.
    GLint m_physDifDecayUni = -1; ///< Fragment diffuse-path uniform location: per-frame trail decay/evaporation factor.
    bool  m_physReady = false;                      ///< True once setup succeeded; gates stepping and texture binding.
    bool  m_physSeeded = false;                     ///< False until the first step has written the seed pattern.

    // ---- SSM (self-similarity matrix computed on the host) ----
    static const int SSMSize = 256; ///< Ring capacity (feature-vector history length) and side length of the resulting
                                    ///< similarity matrix texture.
    static const int SSMDims = 20;  ///< Dimensionality of each stored feature vector (12 chroma bins + 8 coarse
                                    ///< spectral-shape bins).
    static constexpr float SSMStride = 0.35f; ///< Seconds between successive feature-vector samples pushed into the
                                              ///< ring.
    float m_ssmVecs[SSMSize][SSMDims] = {};   ///< Ring buffer of unit-normalized feature vectors, one row per ring
                                              ///< slot.
    unsigned char m_ssmData[SSMSize * SSMSize] = {}; ///< Byte similarity matrix (row-major); mirrored symmetrically
                                                     ///< on every update. Uploaded verbatim to m_texSSM.
    int    m_ssmHead = 0;                            ///< Next ring slot to be written.
    int    m_ssmCount = 0;                           ///< Number of ring slots populated so far (saturates at SSMSize).
    float  m_ssmAccum = 0.f;                         ///< Seconds accumulated toward the next SSMStride sample.
    GLuint m_texSSM = 0;                             ///< Lazily-created R8 texture (unit 10) holding m_ssmData.
    bool   m_ssmDirty = false; ///< True when m_ssmData has changed since the last upload to m_texSSM.

    // ---- Spectrogram ring (filled by the host) ----
    static const int SpectroW = AudioFeatures::SpectrumBands; ///< Spectrogram texture width in texels: one column per
                                                              ///< spectrum band (32).
    static const int SpectroH = 256; ///< Spectrogram ring depth in rows of history; at SpectroStride per row that is
                                     ///< ~20 s.
    static constexpr float SpectroStride = 0.08f; ///< Seconds between successive spectrogram rows pushed into the
                                                  ///< ring.
    unsigned char m_spectroData[SpectroH * SpectroW] = {};    ///< Byte spectrogram ring buffer (row-major, one row per
                                                              ///< time slice). Uploaded (in part) to m_texSpectro.
    int   m_spectroHead = 0;                                  ///< Next ring row to be written.
    int   m_spectroCount = 0;   ///< Number of ring rows populated so far (saturates at SpectroH).
    float m_spectroAccum = 0.f; ///< Seconds accumulated toward the next SpectroStride row.
    int   m_spectroPend = 0;    ///< Number of rows written since the last texture upload, still pending (capped at
                                ///< SpectroH).
    GLuint m_texSpectro = 0;    ///< Lazily-created R8 texture (unit 28) holding m_spectroData.
public:
    /** Default construction, which the declared copy operations would otherwise suppress. */
    GpuSims() = default;

private:
    /** Not copyable (CGVR template: copy constructor and assignment are always declared). */
    GpuSims( const GpuSims & ) = delete;
    /**  Not assignable; see the copy constructor.
     *
     * @return
     *   Nothing: the operator is deleted, so no call compiles.
     **/
    GpuSims &operator=( const GpuSims & ) = delete;
};

#endif
