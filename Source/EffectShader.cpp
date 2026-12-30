/*****************************************************************************\
 *                              EffectShader
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Implementation of EffectShader: shader compile/uniform plumbing, solo/interpolation timing, the audio-feature
 *  and formula-layer uniform uploads, and the cached "usesXxx" shader-capability queries.
 *
 *  @author René Weller
 */

#include <limits>
#include <float.h>

#include "shader_setup.h"
#include "ShaderForge.h"
#include "EffectShader.h"
#include "ActLab.h"
#include "AudioInputs.h"
#include "Audition.h"
#include "ChainLab.h"
#include "ChainPasses.h"
#include "PlaceProbe.h"
#include "ComputeFX.h"
#include "EndlessPhotos.h"
#include "FrameParts.h"
#include "LiveChamber.h"
#include "coreclock.h"
#include "textfile.h"
#include "ShaderModScan.h"
#include "SettingsFile.h"
#include <string>
#include <cstring>
#include <cmath>

#include <cstdlib>
#include <chrono>
#include <set>
#include <algorithm>
#include <fstream>
#include <map>
#include <sstream>
#include <typeinfo>
#include <atomic>
#include <QtCore/qdir.h>
#include <QtCore/qfileinfo.h>
#include <QtCore/qsavefile.h>
#include <QtCore/qthreadpool.h>

#include <GL/GLU.h>

// Constructor
EffectShader::EffectShader( const std::string &filenameFragmentShader, unsigned int minTimeSolo,
                            unsigned int maxTimeSolo, unsigned int minTimeInterpolation,
                            unsigned int maxTimeInterpolation )
    : m_minTimeSolo( minTimeSolo ),
      m_maxTimeSolo( maxTimeSolo ),
      m_minTimeInterpolation( minTimeInterpolation ),
      m_maxTimeInterpolation( maxTimeInterpolation ),
      m_complexity( 1 ),
      m_probability( 1.0 )
{


    m_vertexShaderFilename = "..\\standard.vert";
    // m_fragmentShaderFilename = filenameFragmentShader.c_str();//filenameFragmentShader.toLocal8Bit().data();

    m_fragmentShaderFilename = filenameFragmentShader;

    // A chain lab with a generated pass shader set runs its chain as passes (ChainPasses) and compiles the small final
    // shader instead of its all-classes uber-shader (which the editor and the catalogue keep).
    m_compileFile = ChainSource::passesFile( filenameFragmentShader );

    // Optional per-scene bake compute shader: "X.frag" -> "X.comp", sibling of
    // the fragment file (same convention as Scene3DShader's .vert/.tesc/.comp
    // derivation); the file need not exist, checked lazily in ensureBakeProg().
    {
        std::string s = filenameFragmentShader;
        size_t      p = s.rfind( ".frag" );
        if ( p != std::string::npos )
            s.replace( p, 5, ".comp" );
        m_bakeCompFilename = s;
    }


    m_uniforms.clear();


    m_timeSolo = getInterpolatedTime( m_minTimeSolo, m_maxTimeSolo );
    m_timeInterpolation = getInterpolatedTime( m_minTimeInterpolation, m_maxTimeInterpolation );
}



// Constructor
EffectShader::EffectShader()
{
    m_vertexShaderFilename = "..\\standard.vert";
}

// Constructor
EffectShader::EffectShader( unsigned int minTimeSolo, unsigned int maxTimeSolo, unsigned int minTimeInterpolation,
                            unsigned int maxTimeInterpolation )
    : m_minTimeSolo( minTimeSolo ),
      m_maxTimeSolo( maxTimeSolo ),
      m_minTimeInterpolation( minTimeInterpolation ),
      m_maxTimeInterpolation( maxTimeInterpolation ),
      m_complexity( 1 ),
      m_probability( 1.0 )
{
    m_vertexShaderFilename = "..\\standard.vert";

    m_timeSolo = getInterpolatedTime( m_minTimeSolo, m_maxTimeSolo );
    m_timeInterpolation = getInterpolatedTime( m_minTimeInterpolation, m_maxTimeInterpolation );
}

// Destructor
EffectShader::~EffectShader()
{
    cleanShaderPrograms();
}

float                     EffectShader::M_DepthValid[2] = { 0.f, 0.f };
float                     EffectShader::M_ShadowPass = 0.f;
float                     EffectShader::M_ReviewSolo = 0.f;
bool                      EffectShader::M_Headless = false;
bool                      EffectShader::M_ExprLog = qEnvironmentVariableIsSet( "KALEIDO_EXPR_LOG" );
int                       EffectShader::M_ExprCompiled = 0;
bool                      EffectShader::M_ModOn = false; // the editor and the tools: off; the show turns it on
float                     EffectShader::M_ModUser = 1.f;
float                     EffectShader::M_ModAmount = 1.f;
float                     EffectShader::M_ModRate = 1.f;
const musicpatch::Voices *EffectShader::M_Voices = nullptr; // the pipeline that draws sets it
float                     EffectShader::M_MusicPlay = 1.f;
float                     EffectShader::M_FreezeTime = -1.f;
bool                      EffectShader::M_Frozen = false;
float                     EffectShader::M_FixedDt = -1.f;
float                     EffectShader::M_TimeRate = 1.f;
float                     EffectShader::M_PhotoBMix = 0.f;
float                     EffectShader::M_Drive = 1.f;
float                     EffectShader::M_PhotoLives = 0.f;
float                     EffectShader::M_PastAt[4] = { 0.f, 0.f, 0.f, 0.1f };
float                     EffectShader::M_WorldAt[4] = { 0.f, 0.f, 1.f, 1.f };
bool                      EffectShader::M_SecondLives = false;
float                     EffectShader::M_PhotoDepthAmt[2] = { 0.f, 0.f };
GLuint                    EffectShader::M_PhotoPartsTex[2] = { 0, 0 };
float                     EffectShader::M_PhotoFocus[4] = { 0.5f, 0.5f, 0.5f, 0.5f };
float                     EffectShader::M_PhotoSubject[4] = { 1.f, 0.f, 1.f, 0.f };
float                     EffectShader::M_PhotoDepthDist[2] = { 8.f, 80.f };
float                     EffectShader::M_DepthPhoto[2] = { 0.f, 0.f };
float                     EffectShader::M_PhotoMask[2] = { 0.f, 0.f };
float                     EffectShader::M_PhotoWhole[2] = { 0.f, 0.f };
float                     EffectShader::M_EndlessAmt[4] = { 0.f, 0.f, 0.f, 0.f };
float                     EffectShader::M_ShadowExtent = EffectShader::ShadowExtent;
float                     EffectShader::M_LightDir[3] = { 0.45f, 0.80f, -0.40f };
float                     EffectShader::M_LightM[16] = { 1.f, 0.f, 0.f, 0.f, 0.f, 1.f, 0.f, 0.f,
                                                         0.f, 0.f, 1.f, 0.f, 0.f, 0.f, 0.f, 1.f };
float                     EffectShader::M_ShadowPass2 = 0.f;
float                     EffectShader::M_LightDir2[3] = { -0.35f, 0.55f, 0.60f };
float                     EffectShader::M_LightM2[16] = { 1.f, 0.f, 0.f, 0.f, 0.f, 1.f, 0.f, 0.f,
                                                          0.f, 0.f, 1.f, 0.f, 0.f, 0.f, 0.f, 1.f };

/** KALEIDO_DEPTH_RANGE="near,far": the distances a photo's depth is laid on, for a calibration run (plan T2/T3). */
static const bool s_depthRangeEnv = []
{
    const char *v = getenv( "KALEIDO_DEPTH_RANGE" );
    float       n = 0.f, f = 0.f;
    if ( v && sscanf( v, "%f,%f", &n, &f ) == 2 && n >= 1.f && f > n && f < EffectShader::SceneFar )
    {
        EffectShader::M_PhotoDepthDist[0] = n;
        EffectShader::M_PhotoDepthDist[1] = f;
        return true;
    }
    return false;
}();

void EffectShader::cleanShaderPrograms()
{
    if ( m_chainLab ) // back to the lab's own program, its variants released
        m_shProgId = m_chainLab->variants().release( m_shProgId );
    // NOT glDeleteProgram: this program may be shared. 212 of the 831 scene
    // entries reuse a program another entry compiled -- almost all of them
    // the 3D-model families, where 24 shaders carry 238 scenes. Deleting it
    // here would pull the shader out from under the others.
    shaderProgramRelease( m_shProgId );
    if ( m_bakeProg )
        glDeleteProgram( m_bakeProg );
    if ( m_bakeTex )
        glDeleteTextures( 1, &m_bakeTex );
    if ( m_stateTex[0] )
        glDeleteTextures( 2, m_stateTex );
    if ( m_stateFbo )
        glDeleteFramebuffers( 1, &m_stateFbo );
    m_stateTex[0] = m_stateTex[1] = 0;
    m_stateFbo = 0;
    m_usesState = -1;
    m_stateReset = true;

    // Leave the object in the state it had before its first compile, so that
    // calling this twice is harmless and a later ensureCompiled() actually
    // rebuilds. Without this the ids survived their objects: the effect still
    // reported itself compiled and went on drawing with a released program,
    // which the driver answers with <program> has not been linked -- and, one
    // release per call against a single acquire, the refcount underflowed and
    // took a program still in use with it.
    m_shProgId = 0;
    m_bakeProg = 0;
    m_bakeTex = 0;
    m_glReady = false;
}


/**  The solo span (seconds) that sceneProgress is normalised over in review/measurement runs.
 *
 * @return
 *   KALEIDO_SOLO_SECS if set to a positive value (read once), else EffectShader::M_ReviewSolo (0 outside review
 *   mode = no cap).
 *
 * KALEIDO_SOLO_SECS pins it for measurement runs whose window is shorter
 * than the review span of 25 s: with a holding time of 8 s the screening
 * never saw the end of a staged scene's arc -- Assembly stood as a cloud in
 * every window.
 **/
static float soloCap()
{
    static const int Env = []
    { const char *e = getenv( "KALEIDO_SOLO_SECS" ); return e ? atoi( e ) : 0; }();
    return ( Env > 0 ) ? static_cast<float>( Env ) : EffectShader::M_ReviewSolo;
}


void EffectShader::resetParameters()
{
    m_secCount = -1; // section memory restarts: the first sight is no door
    // Randomness PER SCENE instead of global.  With KALEIDO_SEED every
    // activation gets its own stream from (seed, shader name, appearance
    // counter).  Before, every draw depended on who came BEFORE this scene:
    // the same shader measured 0.22 in a nine-scene probe and 0.0006 in a
    // chunk of 112, and reproducing it failed because the neighbours were
    // different.  Without KALEIDO_SEED nothing is reseeded -- the show stays
    // seeded from the clock.
    static const char *pin_env = getenv( "KALEIDO_SEED" );
    ++m_activations;
    if ( pin_env )
    {
        unsigned h = static_cast<unsigned>( strtoul( pin_env, nullptr, 10 ) ) ^ 2166136261u;
        for ( const char *c = m_fragmentShaderFilename.c_str(); *c; ++c )
            h = ( h ^ static_cast<unsigned>( static_cast<unsigned char>( *c ) ) ) * 16777619u; // FNV-1a
        h = ( h ^ m_activations ) * 16777619u;
        srand( h ^ ( h >> 15 ) );
    }

    m_timeSolo = getInterpolatedTime( m_minTimeSolo, m_maxTimeSolo );
    m_timeInterpolation = getInterpolatedTime( m_minTimeInterpolation, m_maxTimeInterpolation );

    // Restart the sceneProgress ramp. The length is captured HERE because
    // setUniforms() re-rolls m_timeSolo every frame; the activation time is
    // left as a sentinel because this function has no time to work from, so
    // the first setUniforms() after the reset fills it in.
    m_soloAtReset = static_cast<float>( m_timeSolo );
    // On the review bench the scheduler shows each scene for only
    // ReviewSoloSecs, but sceneProgress kept normalising over the rolled solo
    // span -- a staged scene thus never ran to its end exactly where one
    // wants to judge it.
    if ( soloCap() > 0.01f && m_soloAtReset > soloCap() )
        m_soloAtReset = soloCap();
    m_activationTime = -1.0e9f;
    m_progressT0 = -1.0e9f;
    m_enterAt = 0.f;
    m_endAt = 0.f;
    m_rampBent = false;
    m_advanceAtReset = -1.0e9f; // sceneAdvance starts again at 0
    // The clocks start again (m_clockT0): at a base of their own, hashed from the shader, the activation count and a
    // run salt -- not drawn with rand(), which would shift every parameter roll after it.
    m_clockT0 = -1.0e300;
    m_clockA0 = -1.0e300;
    m_paceT = m_paceA = -1.0e300; // (and at the show's pace)
    m_pace = m_paceTo = 1.f;
    rollClocks();
    m_sceneProgress = 0.f;

    // The "life" budget handed to each Uniform is solo + 2*interpolation: one
    // interpolation span to fade IN, the solo span held at full value, and one
    // interpolation span to fade back OUT — so a Uniform's own randomised
    // min/max sweep can be timed to complete exactly once across the effect's
    // whole active lifetime rather than per solo/interpolation phase.
    for ( unsigned int i = 0; i < m_uniforms.size(); ++i )
        m_uniforms[i]->resetParameters( static_cast<float>( m_timeSolo + 2 * m_timeInterpolation ) );

    // Fresh per-activation seeds for the formula layer (seed1..seed3).
    for ( int i = 0; i < 3; ++i )
        m_exprSeeds[i] = static_cast<float>( rand() ) / static_cast<float>( RAND_MAX );

    // Colour grade (preset entry grade="fade,grey,sepia"): one of the listed
    // looks per activation.  Entries without the attribute draw nothing, so
    // their random stream stays exactly as before.
    m_gradeMode = m_gradeModes.empty() ? 0 : m_gradeModes[rand() % m_gradeModes.size()];

    // A laboratory starts afresh from the knobs just rolled.
    if ( m_chainLab )
        m_chainLab->activate();
    if ( m_actLab )
        m_actLab->activate();
    m_stateReset = true; // a scene with a state of its own seeds it anew

    // Under KALEIDO_SEED, log what was drawn: the proof that the same scene
    // gets the same numbers in every configuration is a diff of these lines
    // -- not a picture comparison, which the cross-fade from the neighbour
    // falsifies.
    if ( pin_env )
        fprintf( stderr,
                 "SEEDED %s act=%u seeds=%.4f %.4f %.4f solo=%u"
                 "\n",
                 m_fragmentShaderFilename.c_str(), m_activations, m_exprSeeds[0], m_exprSeeds[1], m_exprSeeds[2],
                 m_timeSolo );
}


void EffectShader::rollClocks()
{
    static const char *const Pin = getenv( "KALEIDO_SEED" );
    static const unsigned    Salt = Pin ? static_cast<unsigned>( strtoul( Pin, nullptr, 10 ) ) * 2654435761u
                                        : static_cast<unsigned>( std::chrono::steady_clock::now()
                                                                     .time_since_epoch()
                                                                     .count() );
    unsigned                 h = Salt ^ 2166136261u;
    for ( const char *c = m_fragmentShaderFilename.c_str(); *c; ++c )
        h = ( h ^ static_cast<unsigned>( static_cast<unsigned char>( *c ) ) ) * 16777619u;
    h = ( h ^ m_activations ) * 16777619u;
    const auto next = [&h]()
    {
        h ^= h >> 13;
        h *= 0x5bd1e995u;
        h ^= h >> 15;
        return static_cast<float>( h & 0xffffu ) / 65535.f;
    };
    m_clockBaseT = 600.f * next();
    m_clockBaseA = 40.f * next();
    m_clockBaseR = 100.f * next();
    // The 3D chains' camera (flight start, hold times) from the same hash: under KALEIDO_SEED a sample of
    // rolls shows the same views in every run, so two shader versions can be compared picture by picture.
    m_labSeed = ( h ^ 0x9e3779b9u ) | 1u;
    // the modulation's seed from the same hash (its patch is wired on the first frame, see applyModulation())
    m_modSeed = ( h ^ 0x85ebca6bu ) | 1u;
    m_modWired = false;
    std::fill( std::begin( m_modConstNow ), std::end( m_modConstNow ), 0.f );
    m_modKnobX.clear();
    m_clocksRolled = true;
}


void EffectShader::enableShader()
{
    ensureCompiled(); // lazy: compile on first use (see prepare())
    // A specialised variant chosen last frame takes over at the START of this
    // one, before setUniforms(), so every uniform of the frame goes to it.
    if ( m_chainLab )
        if ( const GLuint prog = m_chainLab->variants().next( m_shProgId ); prog != m_shProgId )
            bindProgram( prog );
    glUseProgram( m_shProgId );
}

void EffectShader::setPace( float pace, bool atOnce )
{
    m_paceTo = pace;
    if ( atOnce )
        m_pace = pace;
}

void EffectShader::drawSized( int width, int height, float time, float photos, const AudioFeatures &audio )
{
    const unsigned int w = m_width, h = m_height;
    m_width = static_cast<unsigned int>( width );
    m_height = static_cast<unsigned int>( height );
    enableShader();
    setUniforms( time, photos, 0, 1 );
    applyAudioFeatures( audio );
    draw();
    m_width = w;
    m_height = h;
}

void EffectShader::bindProgram( GLuint prog )
{
    m_shProgId = prog;
    glUseProgram( prog );
    m_texPointUni1 = glGetUniformLocation( prog, "tex0" );
    m_texPointUni2 = glGetUniformLocation( prog, "tex1" );
    m_texSizeRcpUni = glGetUniformLocation( prog, "resolution" );
    m_timeUni = glGetUniformLocation( prog, "time" );
    m_interpolationUni = glGetUniformLocation( prog, "interpolation" );
    m_progressUni = glGetUniformLocation( prog, "sceneProgress" );
    m_sceneTimeUni = glGetUniformLocation( prog, "sceneTime" );
    for ( unsigned int i = 0; i < m_uniforms.size(); ++i )
        m_uniforms[i]->initUniform( prog );
    // every other location cache is keyed by the program id and refreshes itself
}

void EffectShader::setUniforms( double programTime, float interpolation, GLint texLoc1, GLint texLoc2 )
{
    // `time` relative to the activation (m_clockT0); a comparison run keeps its frozen moment.
    if ( m_clockT0 < -1.0e299 )
    {
        // (a scene is reset when it goes: its first showing had the clocks at 0 and the same drift in every show)
        if ( !m_clocksRolled && M_Voices )
            rollClocks();
        m_clockT0 = programTime;
        m_rampLag = programTime;
    }
    if ( m_onMusic < 0 )
    {
        // the space scenes and all others with a geometry of their own keep their steady pace (26.12.2026)
        static const bool On = qEnvironmentVariable( "KALEIDO_MUSIC_CLOCK", "1" ) != "0";
        m_onMusic = On
                            && ( m_fragmentShaderFilename.find( "Scene2D" ) != std::string::npos
                                 || m_fragmentShaderFilename.find( "PhotoWorlds" ) != std::string::npos )
                        ? 1
                        : 0;
        m_tempo = m_onMusic ? placeprobe::tempo( m_fragmentShaderFilename ) : 1.f;
    }
    // Slower than the show (setPace()): the clock's origin goes along with the rest, so nothing jumps, whatever the
    // pace does.  Drawn twice in a frame, the scene has moved on once.
    m_run = m_pace;
    if ( m_paceT > -1.0e299 && M_FreezeTime < 0.f && ( m_onMusic > 0 || m_pace != 1.f || m_paceTo != 1.f ) )
    {
        const double step = programTime - m_paceT;
        if ( step > 0. )
        {
            const float to = m_paceTo - m_pace, most = 0.25f * std::min( static_cast<float>( step ), 0.1f );
            m_pace += std::clamp( to, -most, most );
            m_rampLag += ( 1. - m_pace ) * step;
            m_run = m_onMusic > 0 ? m_pace * m_tempo * M_Drive : m_pace;
            m_clockT0 += ( 1. - m_run ) * step;
        }
    }
    m_paceT = programTime;
    const float time = ( M_FreezeTime >= 0.f ) ? static_cast<float>( programTime )
                                               : static_cast<float>( programTime - m_clockT0 ) + m_clockBaseT;
    m_rampNow = M_FreezeTime >= 0.f ? time : static_cast<float>( programTime - m_rampLag ) + m_clockBaseT;
    m_exprTime = time;                      // formula layer reads this frame's time
    glUniform1i( m_texPointUni1, texLoc1 ); // combine unit 0, not to be confused with texId
    glUniform1i( m_texPointUni2, texLoc2 ); // combine unit 0, not to be confused with texId
    glUniform2f( m_texSizeRcpUni, static_cast<float>( m_width ), static_cast<float>( m_height ) );
    glUniform1f( m_timeUni, time );
    glUniform1f( m_interpolationUni, interpolation );
    m_lastInterp = interpolation;

    // sceneProgress: 0 at activation, 1 at the end of the rolled solo span.
    // The length is normally captured by resetParameters(), but the FIRST
    // effect the scheduler shows is never reset -- it is simply already
    // selected when the show starts -- so without this fallback that one
    // scene would divide by zero and sit at progress 0 forever. Found by
    // rendering a single-scene probe and watching sceneProgress never move.
    if ( m_soloAtReset <= 0.01f )
    {
        m_soloAtReset = static_cast<float>( m_timeSolo );
        if ( soloCap() > 0.01f && m_soloAtReset > soloCap() )
            m_soloAtReset = soloCap(); // same cap as resetParameters()
    }
    if ( m_activationTime < -0.9e9f )
        m_activationTime = time;
    if ( m_progressT0 < -0.9e9f )
        m_progressT0 = m_rampNow - m_enterAt * m_soloAtReset;
    // The ramp does not stop dead at 1 (22.12.2026): the scene stays on screen for the whole fade that follows its
    // solo, and a camera that travels with the progress went from full speed to nothing in one frame -- SleeperHold's
    // 46 metres of aisle showed it as a jump.  The last 4 % run out softly instead, towards 1 and never quite there.
    m_sceneProgress = std::max( progressRamp( m_rampNow ), 0.f );
    if ( m_sceneProgress > RampEaseFrom )
    {
        const float rest = 1.f - RampEaseFrom;
        m_sceneProgress = 1.f - rest * std::exp( -( m_sceneProgress - RampEaseFrom ) / rest );
    }
    if ( m_progressUni >= 0 )
        glUniform1f( m_progressUni, m_sceneProgress );

    // sceneTime: seconds SINCE THIS activation, unlike `time`, which runs
    // since program start and is never reset.  A camera pushed forward with
    // `time` through a world that exists only near the origin flies out of
    // it after minutes and shows nothing but background -- measured on a
    // scene with a structure of 0.19 at clock 0 and only 0.0005 at clock
    // 3600.  Written against sceneTime, such a flight starts anew at every
    // activation.
    m_lastSceneTime = time - m_activationTime;
    if ( M_FreezeTime >= 0.f ) // a comparison run: the scene stands at this moment
        m_lastSceneTime = M_FreezeTime;
    if ( m_sceneTimeUni >= 0 )
        glUniform1f( m_sceneTimeUni, m_lastSceneTime );


    for ( unsigned int i = 0; i < m_uniforms.size(); ++i )
        m_uniforms[i]->setUniform();

    m_timeSolo = getInterpolatedTime( m_minTimeSolo, m_maxTimeSolo );
    m_timeInterpolation = getInterpolatedTime( m_minTimeInterpolation, m_maxTimeInterpolation );
}


void EffectShader::startInterpolators()
{
    for ( unsigned int i = 0; i < m_uniforms.size(); ++i )
        m_uniforms[i]->startInterpolator();
}


void EffectShader::draw()
{
    if ( usesBake() )
        stepBake( m_exprTime, m_lastAudioForBake );
    if ( usesState() )
        stepState();
    // texMandelbrot always reads unit 35 (RenderPipeline.cpp binds the
    // compute result there -- see ComputeFX::stepMandelbrot()'s comment for
    // why this bypasses the generic cfxMask() unit table); same one-line-
    // per-draw pattern as texBake just above, no per-program location cache
    // needed for a single constant.
    if ( usesMandelbrot() )
    {
        GLint l_tex_mandelbrot = glGetUniformLocation( m_shProgId, "texMandelbrot" );
        if ( l_tex_mandelbrot >= 0 )
            glUniform1i( l_tex_mandelbrot, 35 );
    }
    if ( placeprobe::file() )
        probePlaces();
    else
        stepAudition();
    // A 2D scene that passes the photo's depth on (`// @depth`): gl_FragDepth lands only with the depth test on --
    // GL_ALWAYS, writes on for this draw, the state as it was afterwards.
    if ( writesDepth() )
    {
        const GLboolean test = glIsEnabled( GL_DEPTH_TEST );
        GLboolean       mask = GL_TRUE;
        GLint           func = GL_LESS;
        glGetBooleanv( GL_DEPTH_WRITEMASK, &mask );
        glGetIntegerv( GL_DEPTH_FUNC, &func );
        glEnable( GL_DEPTH_TEST );
        glDepthFunc( GL_ALWAYS );
        glDepthMask( GL_TRUE );
        drawWindow();
        glDepthMask( mask );
        glDepthFunc( static_cast<GLenum>( func ) );
        if ( !test )
            glDisable( GL_DEPTH_TEST );
        return;
    }
    drawWindow();
}

bool EffectShader::writesDepth()
{
    if ( !m_glReady || m_shProgId == 0 )
        return false;
    if ( m_writesDepthProg == m_shProgId )
        return m_writesDepth;
    m_writesDepthProg = m_shProgId;
    m_writesDepth = false;
    m_hdrCap = 0.f;
    const char *file = fragmentFile(); // null for a program built from source in memory (no file to read)
    if ( !file )
        return false;
    std::istringstream src( textFileRead( file ) );
    for ( std::string line; std::getline( src, line ); )
    {
        while ( !line.empty() && ( line.back() == '\r' || line.back() == ' ' || line.back() == '\t' ) )
            line.pop_back();
        if ( line == "// @depth" )
            m_writesDepth = true;
        else if ( line.rfind( "// @hdrcap ", 0 ) == 0 ) // the light cap with 16-bit intermediates (hdrCap())
            m_hdrCap = std::max( 0.f, static_cast<float>( std::atof( line.c_str() + 11 ) ) );
    }
    return m_writesDepth;
}

float EffectShader::hdrCap()
{
    writesDepth(); // one read of the source fills both
    return m_hdrCap;
}


void EffectShader::drawWindow()
{
    // Core profile: fullscreen triangle via the shared Fullscreen.vert
    // (the VAO lives in RenderPipeline.cpp — one empty VAO for all passes).
    extern GLuint fullscreenVAO();
    glClear( GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT );
    glBindVertexArray( fullscreenVAO() );
    glDrawArrays( GL_TRIANGLES, 0, 3 );
    glBindVertexArray( 0 );
}


/**  Sets up the GLSL runtime and creates shader.
 *
 * Compiles the vertex+fragment program (setShaders), resolves the common
 * uniform locations, and lets every already-registered Uniform resolve its
 * own location.
 **/
void EffectShader::initUniforms( int width, int height )
{
    m_width = width;
    m_height = height;

    // A 3D lab forges its geometry variants: start the helper while this lab is
    // being prepared (the warm-up), not in its first frames -- its own GL
    // context costs the app a short stutter (ShaderForge.h).
    if ( !m_compileFile.empty() && ChainSource::of( m_fragmentShaderFilename, m_compileFile ).is3D() )
        shaderForgeStartHelper();

    // Entry drain: whatever this reports happened BEFORE initUniforms, not in
    // it. The old label ("loadShader 1") read as an accusation against the
    // shader being loaded and cost real time chasing that.
    checkGLErrors( "entry of initUniforms" );

    // load and compile shader
    m_shProgId = setShaders( m_vertexShaderFilename.c_str(), fragmentFile() );
    m_texPointUni1 = glGetUniformLocation( m_shProgId, "tex0" );
    m_texPointUni2 = glGetUniformLocation( m_shProgId, "tex1" );
    m_texSizeRcpUni = glGetUniformLocation( m_shProgId, "resolution" );
    m_timeUni = glGetUniformLocation( m_shProgId, "time" );
    m_interpolationUni = glGetUniformLocation( m_shProgId, "interpolation" );
    m_progressUni = glGetUniformLocation( m_shProgId, "sceneProgress" );
    m_sceneTimeUni = glGetUniformLocation( m_shProgId, "sceneTime" );



    for ( unsigned int i = 0; i < m_uniforms.size(); ++i )
        m_uniforms[i]->initUniform( m_shProgId );

    checkGLErrors( "loadShader 2" );
}


/**  Extremely useful debugging function: when developing, make sure to call this after almost every GL call.
 *
 * The label (see the declaration in EffectShader.h for the parameter list) is a short tag for the checkpoint, printed
 * with the error message.
 **/
void EffectShader::checkGLErrors( const char *label )
{
    GLenum err_code = glGetError();
    if ( err_code == GL_NO_ERROR )
        return;

    // gluErrorString returns NULL for codes it does not know (newer GL) —
    // fputs(NULL) crashed the app the moment such an error occurred.
    const char *msg = reinterpret_cast<const char *>( gluErrorString( err_code ) );
    // "noticed at", not "in": glGetError drains a GLOBAL queue, so the label
    // names the checkpoint that FOUND the error, not the call that raised it.
    // The cause lies between the previous checkpoint and this one -- and since
    // RenderPipeline::checkGLErrors() is a no-op unless KALEIDO_GL_DEBUG is
    // set, in a normal run "the previous checkpoint" can be a long way back,
    // in another subsystem entirely. Reading the label as a location has sent
    // debugging down the wrong path here more than once.
    fprintf( stderr, "OpenGL ERROR: %s (0x%04x, noticed at: %s; raised before "
                     "this checkpoint, not necessarily here)\n",
             msg ? msg : "?", static_cast<unsigned>( err_code ), label ? label : "?" );
}


// LATE REGISTRATION: initUniforms() binds each Uniform's GL location exactly
// once, at compile time.  A Uniform added AFTER the program was compiled (the
// editor's Scene3DPreview registers ranges right after setShader()) therefore
// never got a location and its per-frame upload silently no-opped — every
// per-activation param sat at GLSL's 0.0 in the whole scene3d preview, which
// degenerated camera-height/extent scenes (a sea at swell 0 from eye level =
// black) and skewed the metric scan.  Binding immediately when a program
// already exists fixes that; in the shipped app registration happens BEFORE
// the compile, so m_shProgId is 0 here and nothing changes.
void EffectShader::addUniform( const std::string &name, float minf, float maxf )
{
    Uniform *u = new Uniform( name, BASE_TYPE_FLOAT );
    u->setMinMax( minf, maxf );
    u->resetParameters();
    m_uniforms.push_back( u );
    if ( m_shProgId )
        u->initUniform( m_shProgId );
}

void EffectShader::addUniform( const std::string &name, int minf, int maxf )
{
    Uniform *u = new Uniform( name, BASE_TYPE_INT );
    u->setMinMax( minf, maxf );
    u->resetParameters();
    m_uniforms.push_back( u );
    if ( m_shProgId )
        u->initUniform( m_shProgId );
}

void EffectShader::addUniform( const std::string &name, float pro )
{
    Uniform *u = new Uniform( name, BASE_TYPE_BOOL );
    u->setProbability( pro );
    u->resetParameters();
    m_uniforms.push_back( u );
    if ( m_shProgId )
        u->initUniform( m_shProgId );
}



void EffectShader::addUniformInterpolator( const std::string &name, float interpolatorMinMinf,
                                           float interpolatorMinMaxf,
                                           float interpolatorMaxMinf,
                                           float interpolatorMaxMaxf )
{
    Uniform *u = new Uniform( name, BASE_TYPE_INTERPOLATOR_FLOAT );
    u->setInterpolator( interpolatorMinMinf, interpolatorMinMaxf, interpolatorMaxMinf, interpolatorMaxMaxf,
                        static_cast<float>( m_timeSolo + 2 * m_timeInterpolation ) );
    u->resetParameters();
    m_uniforms.push_back( u );
    if ( m_shProgId )
        u->initUniform( m_shProgId );
}




unsigned int EffectShader::getTimeSolo() const
{
    return m_timeSolo; // getInterpolatedTime( m_minTimeSolo, m_maxTimeSolo );
}

unsigned int EffectShader::getTimeInterpolation() const
{

    return m_timeInterpolation; // getInterpolatedTime( m_minTimeInterpolation, m_maxTimeInterpolation );
}


unsigned int EffectShader::getInterpolatedTime( unsigned int minTime, unsigned int maxTime )
{
    // min == max in the config would be rand() % 0 → integer div-by-zero crash.
    return ( maxTime > minTime ) ? minTime + ( rand() % ( maxTime - minTime ) ) : minTime;
}


// ---------------------------------------------------------------------------
// applyAudioFeatures
// Called after setUniforms() while the shader program is still active.
//
// IMPORTANT – why we no longer scale speed/speedTunnel here:
//   Those uniforms are multiplied by the absolute 'time' uniform inside the
//   shaders (phase = time*speed).  Scaling them per-frame therefore remapped
//   the WHOLE accumulated phase every time the audio changed, producing large
//   discontinuous jumps – the "wild flicker".  Audio-driven motion is now
//   delivered as pre-integrated, continuous phase offsets (audioPhase /
//   audioAdvance), computed once per frame in RenderPipeline::paint().  The base
//   speed/speedTunnel uniforms keep advancing smoothly and untouched.
//
// This function only uploads dedicated audio uniforms.  glGetUniformLocation
// returns -1 for any uniform a shader does not declare, so the corresponding
// upload is silently skipped (e.g. plain combine shaders react to nothing).
//
// Which uniforms there are, their slots in the per-program location cache (AL_...) and where the numbers come from:
// the table AudioInputs.def.
// ---------------------------------------------------------------------------
using namespace audioinputs;

// ---------------------------------------------------------------------------
// KALEIDO_UNIFORM_LOG=<file> (03.12.2026): the audio uniforms the shaders got, one CSV line a frame -- the time on
// the frame clock, then every scalar of the table by its name (a uniform that is an array or a vector stays
// empty).  A picture that jumps has either an input that jumped or a formula that turns a smooth input into a
// jump; the bench (Tools/jump_screen.py) sees the picture, this log the inputs.  Tools/uniform_steps.py reads it.
// ---------------------------------------------------------------------------
namespace
{
/** The log's file and the values kept since its last line. */
struct UniformLogS
{
    FILE *file = nullptr; ///< The CSV, or null: no log wanted (or the file could not be opened).
    bool  tried = false;  ///< The environment was asked.
    bool  any = false;    ///< A value was kept since the last line.
    float v[AL_COUNT];    ///< The values by slot; NaN: not set since the last line.
};
UniformLogS UniformLog; ///< The one log of the process.

/**  Where applyAudioFeatures() keeps the uniforms' values for the log.
 *
 * @return
 *   The store (AL_COUNT floats) while KALEIDO_UNIFORM_LOG names a file that could be opened, else null.
 **/
float *uniformLogStore()
{
    if ( !UniformLog.tried )
    {
        UniformLog.tried = true;
        const char *e = getenv( "KALEIDO_UNIFORM_LOG" );
        UniformLog.file = e ? fopen( e, "w" ) : nullptr;
        if ( UniformLog.file )
        {
            fputs( "t", UniformLog.file );
            for ( int i = 0; i < AL_COUNT; ++i )
                fprintf( UniformLog.file, ",%s", Inputs[i].uniform );
            fputc( '\n', UniformLog.file );
            for ( float &x : UniformLog.v )
                x = std::numeric_limits<float>::quiet_NaN();
        }
    }
    return UniformLog.file ? UniformLog.v : nullptr;
}

/**  Uploads one scalar audio uniform if the program has it, and keeps its value for the log if one is written.
 *
 * @param locs  The program's uniform locations by slot. (in)
 * @param kept  The log's store, or null. (in/out)
 * @param id    The uniform's slot (AL_...). (in)
 * @param v     Its value. (in)
 **/
inline void putAudio( const GLint *locs, float *kept, int id, float v )
{
    if ( kept )
        kept[id] = v;
    if ( locs[id] >= 0 )
        glUniform1f( locs[id], v );
}

/** How much of a drum a scene gets that would only light up with it. */
constexpr float DrumLight = 0.3f;
/**  The drum a uniform tells of.
 *
 * @param id  The uniform (AudioLocE). (in)
 *
 * @return
 *   One bit per voice (musicpatch::VoiceE), 0 for all others.
 **/
constexpr uint32_t drumOf( int id )
{
    return id == AL_KICK || id == AL_BEAT || id == AL_DOWNBEAT ? 1u << musicpatch::KICK
           : id == AL_SNARE || id == AL_ONSET                  ? 1u << musicpatch::SNARE
           : id == AL_HAT                                      ? 1u << musicpatch::HAT
                                                               : 0u;
}
} // namespace

void EffectShader::flushUniformLog( double seconds )
{
    if ( !UniformLog.file || !UniformLog.any )
        return;
    fprintf( UniformLog.file, "%.4f", seconds );
    for ( float &x : UniformLog.v )
    {
        if ( std::isnan( x ) )
            fputc( ',', UniformLog.file );
        else
            fprintf( UniformLog.file, ",%.6g", x );
        x = std::numeric_limits<float>::quiet_NaN();
    }
    fputc( '\n', UniformLog.file );
    UniformLog.any = false;
    static unsigned lines = 0;
    if ( ( ++lines & 255u ) == 0 )
        fflush( UniformLog.file );
}

void EffectShader::applyAudioFeatures( const AudioFeatures &features )
{
    // The location cache must hold every AL_ entry: at 96 slots the photo depth's uniforms (26.11.2026) overran it.
    static_assert( AL_COUNT <= sizeof( AudioLocCache::L ) / sizeof( GLint ), "AudioLocCache::L is too small" );
    // The music's accumulators relative to this activation (see m_clockT0): exact, and small however long the show.
    if ( m_clockA0 < -1.0e299 )
    {
        m_clockA0 = features.audioAdvanceD;
        m_clockR0 = features.audioRotPhaseD;
        m_clockH0 = features.harmAdvanceD;
    }
    m_audioSeen = features;
    if ( m_run != 1.f && m_paceA > -1.0e299 && M_FreezeTime < 0.f ) // the music's way as the clock (setUniforms())
    {
        m_clockA0 += ( 1. - m_run ) * ( features.audioAdvanceD - m_paceA );
        m_clockR0 += ( 1. - m_run ) * ( features.audioRotPhaseD - m_paceR );
        m_clockH0 += ( 1. - m_run ) * ( features.harmAdvanceD - m_paceH );
    }
    m_paceA = features.audioAdvanceD;
    m_paceR = features.audioRotPhaseD;
    m_paceH = features.harmAdvanceD;
    m_audioSeen.audioAdvance = static_cast<float>( features.audioAdvanceD - m_clockA0 ) + m_clockBaseA;
    m_audioSeen.audioRotPhase = static_cast<float>( features.audioRotPhaseD - m_clockR0 ) + m_clockBaseR;
    m_audioSeen.harmAdvance = static_cast<float>( features.harmAdvanceD - m_clockH0 );
    const AudioFeatures &f = m_audioSeen;

    // KALEIDO_KNOB_LOG=<file>: one line per frame and shader with its clocks, the slow audio signals and every knob's
    // value -- to find which input moved when a picture jumped (LayerCutLab's layers, 02.12.2026).
    {
        static FILE *klog = []
        {
            const char *e = getenv( "KALEIDO_KNOB_LOG" );
            return e ? fopen( e, "w" ) : nullptr;
        }();
        if ( klog )
        {
            fprintf( klog, "%s act=%u sceneTime=%.4f advance=%.5f phase=%.5f swell=%.4f spread=%.4f secId=%d",
                     fragmentName(), m_activations, m_lastSceneTime, f.audioAdvance, f.audioRotPhase, f.swell,
                     f.spectralSpread, f.sectionId );
            // What a scene does not decide itself (03.12.2026): its `interpolation` (the photos' cross-fade for a
            // scene, the fade's weight for a transition or a depth overlay), the two photo slots' depth as the
            // shaders get it, the second photo's fade, and the fast light (kick, beat) -- a hit of the screening
            // that no knob explains is one of these or the scene's own clock.
            fprintf( klog, " mix=%.4f map=%.2f/%.2f dvalid=%.2f/%.2f dphoto=%.0f/%.0f bmix=%.3f kick=%.3f beat=%.3f",
                     m_lastInterp, M_PhotoDepthAmt[0], M_PhotoDepthAmt[1], M_DepthValid[0], M_DepthValid[1],
                     M_DepthPhoto[0], M_DepthPhoto[1], M_PhotoBMix, f.onsetKick, f.beatDecay );
            for ( const Uniform *u : m_uniforms )
                fprintf( klog, " %s=%.5f", u->getName().c_str(), u->snapshotValue() );
            fputc( 10, klog );
        }
    }

    // Cached for stepBake(), called later from draw() -- which, unlike this
    // function, takes no AudioFeatures parameter.
    m_lastAudioForBake = f;

    // A chain lab: the music steers it, and its chain is drawn (nothing for any other scene).
    findLabs();
    if ( m_chainLab )
        m_chainLab->step( labScene() );

    // Per-program LOCATION CACHE: this used to perform ~45 string-keyed
    // glGetUniformLocation lookups per shader per FRAME - the single biggest
    // CPU cost in the render loop.  Locations are looked up once per program
    // and auto-refresh when the program id changes (recompile / hot reload).
    if ( m_audioLocs.progId != m_shProgId )
    {
        for ( int i = 0; i < AL_COUNT; ++i )
            m_audioLocs.L[i] = glGetUniformLocation( m_shProgId, Inputs[i].uniform );
        m_audioLocs.progId = m_shProgId;
        m_drumsDim = placeprobe::drumsAsLight( m_fragmentShaderFilename );

        m_powerUniform = nullptr;
        for ( Uniform *u : m_uniforms )
            if ( u->getName() == "power" )
            {
                m_powerUniform = u;
                break;
            }
    }
    const GLint *locs = m_audioLocs.L;
    float *const kept = uniformLogStore(); // KALEIDO_UNIFORM_LOG: the values, kept for flushUniformLog()
    if ( kept )
        UniformLog.any = true;

    // Live-modulate this scene's own "power" (superellipse/fold exponent)
    // with the beat/ambient-driven powerScale -- safe because it is a plain
    // per-frame shape parameter, not integrated over time like speed/
    // speedTunnel (see the big comment above on why those stay untouched).
    if ( m_powerUniform )
        m_powerUniform->setGLValueScaled( f.powerScale );

    // ---- every number of the table and every row of numbers (AudioInputs.def) ----
    // A drum that would only light the scene up is let in a little: what answers it is the scene's form, through the
    // places the music plays (MusicPatch.h), and a picture that also flashes hides that (26.12.2026).
    const uint32_t dim = m_drumsDim;
    eachNumber( f, [=]( int id, float v )
    { putAudio( locs, kept, id, dim & drumOf( id ) ? DrumLight * v : v ); } );
    eachArray( f, [=]( int id, int count, const float *v )
    {
        if ( locs[id] >= 0 )
            glUniform1fv( locs[id], count, v );
    } );
    eachVectors( f, [=]( int id, int count, const float *v )
    {
        if ( locs[id] >= 0 )
            glUniform4fv( locs[id], count, v );
    } );
    // ---- by hand: its rows HOST_INPUT (here and below the formulas) ----
    if ( locs[AL_STBANDL] >= 0 )
        glUniform3f( locs[AL_STBANDL], f.stereoLowL, f.stereoMidL, f.stereoHighL );
    if ( locs[AL_STBANDR] >= 0 )
        glUniform3f( locs[AL_STBANDR], f.stereoLowR, f.stereoMidR, f.stereoHighR );
    if ( locs[AL_NOTECOUNT] >= 0 )
        glUniform1i( locs[AL_NOTECOUNT], f.noteCount );

    // ---- MODULATION: the free knobs and constants move (Modulation.h) ----
    applyModulation( f );

    // ---- FORMULA LAYER: evaluate the preset's <expr> mappings ----
    // Runs AFTER the random <float> params (setUniforms) and the numbers of the
    // music above, so a formula on the same uniform name deliberately takes over.
    if ( !m_exprs.empty() )
    {
        float v[ExprVars::V_COUNT];
        formulaValues( f, m_exprTime, m_exprSeeds, m_sceneProgress, v );

        for ( ExprEntry &e : m_exprs )
        {
            if ( e.progId != m_shProgId )
            {
                e.loc = glGetUniformLocation( m_shProgId, e.name.c_str() );
                e.progId = m_shProgId;
            }
            if ( e.loc >= 0 && e.prog.valid() )
                glUniform1f( e.loc, e.prog.eval( v ) );
        }

        // ---- 2D CAMERA RIG: formulas named rig2Roll/rig2Zoom/rig2X/rig2Y
        // (absolute) and rig2…V (rates, HOST-INTEGRATED so audio-varying
        // rates are jump-free) are not shader uniforms — RenderPipeline reads
        // the result via rig2() and runs the Engine/Rig2D.frag transform pass
        // over this scene's finished frame.  Rates integrate once per FRAME
        // (m_exprTime is per-frame; guard against multiple passes).
        m_rig2Active = false;
        float              absv[4] = { 0, 0, 0, 0 }; // roll zoom x y
        float              vel[4] = { 0, 0, 0, 0 };
        static const char *Abs2[4] = { "rig2Roll", "rig2Zoom", "rig2X", "rig2Y" };
        static const char *Vel2[4] = { "rig2RollV", "rig2ZoomV", "rig2XV", "rig2YV" };
        for ( ExprEntry &e : m_exprs )
        {
            if ( !e.prog.valid() )
                continue;
            for ( int i = 0; i < 4; ++i )
            {
                if ( e.name == Abs2[i] )
                {
                    absv[i] = e.prog.eval( v );
                    m_rig2Active = true;
                }
                if ( e.name == Vel2[i] )
                {
                    vel[i] = e.prog.eval( v );
                    m_rig2Active = true;
                }
            }
        }
        if ( m_rig2Active )
        {
            if ( m_exprTime != m_rig2LastT )
            {
                float dt = m_exprTime - m_rig2LastT;
                if ( dt < 0.f || dt > 0.1f )
                    dt = 0.f; // activation / reset
                for ( int i = 0; i < 4; ++i )
                    m_rig2Acc[i] += vel[i] * dt;
                m_rig2LastT = m_exprTime;
            }
            for ( int i = 0; i < 4; ++i )
                m_rig2[i] = absv[i] + m_rig2Acc[i];
        }
    }
    if ( locs[AL_TEXSIM] >= 0 )
        glUniform1i( locs[AL_TEXSIM], 7 ); // RD field (unit 7)
    if ( locs[AL_TEXFLUID] >= 0 )
        glUniform1i( locs[AL_TEXFLUID], 8 ); // fluid dye (unit 8)
    if ( locs[AL_TEXSMOKE3D] >= 0 )
        glUniform1i( locs[AL_TEXSMOKE3D], 9 ); // smoke/fire volume (unit 9)
    if ( locs[AL_TEXSSM] >= 0 )
        glUniform1i( locs[AL_TEXSSM], 10 ); // self-similarity matrix
    if ( locs[AL_TEXPHYS] >= 0 )
        glUniform1i( locs[AL_TEXPHYS], 11 ); // Physarum trail map
    // Unit 28 sits above the ComputeFX block (12..27).  A shader only ever has
    // a handful of these active at once, so the per-stage unit limit is never
    // the binding constraint — the numbering just has to stay collision-free.
    if ( locs[AL_TEXSPECTRO] >= 0 )
        glUniform1i( locs[AL_TEXSPECTRO], 28 ); // spectrogram history
    // Unit 34: last frame's fully composited image (RenderPipeline binds
    // m_texTrail[1-m_trailIdx] there once per frame, before any scene draws,
    // since the trails pass itself hasn't swapped m_trailIdx for this frame
    // yet). Opt-in the same way as texSim/texSpectro -- just declare it.
    if ( locs[AL_TEXPREVFRAME] >= 0 )
        glUniform1i( locs[AL_TEXPREVFRAME], 34 );
    // Units 38/39: the second photo's two slots, mixed by photoBMix (RenderPipeline binds them with the photos).
    if ( locs[AL_TEXPHOTOB0] >= 0 )
        glUniform1i( locs[AL_TEXPHOTOB0], PhotoBUnit );
    if ( locs[AL_TEXPHOTOB1] >= 0 )
        glUniform1i( locs[AL_TEXPHOTOB1], PhotoBUnit + 1 );
    putAudio( locs, kept, AL_PHOTOBMIX, M_PhotoBMix );
    putAudio( locs, kept, AL_PHOTOLIVES, M_PhotoLives );
    // The last seconds of the picture that stands in for the photos, for the mirrors that are late (LiveChamber).
    if ( locs[AL_TEXPAST] >= 0 )
        glUniform1i( locs[AL_TEXPAST], LiveChamber::PastUnit );
    if ( locs[AL_PASTAT] >= 0 )
        glUniform4f( locs[AL_PASTAT], M_PastAt[0], M_PastAt[1], M_PastAt[2], M_PastAt[3] );
    if ( locs[AL_WORLDAT] >= 0 )
        glUniform4f( locs[AL_WORLDAT], M_WorldAt[0], M_WorldAt[1], M_WorldAt[2], M_WorldAt[3] );
    // (a picture that stands in for the photos has neither their depth nor their surroundings)
    const float photo = M_PhotoLives > 0.5f ? 0.f : 1.f, second = M_SecondLives ? 0.f : 1.f;
    // The photo's depth (alpha of tex0/tex1) and subject, per slot (RenderPipeline::updateImageState()).
    if ( locs[AL_PHOTODEPTHAMT] >= 0 )
        glUniform2f( locs[AL_PHOTODEPTHAMT], photo * M_PhotoDepthAmt[0], photo * M_PhotoDepthAmt[1] );
    if ( locs[AL_PHOTOFOCUS] >= 0 )
        glUniform4f( locs[AL_PHOTOFOCUS], M_PhotoFocus[0], M_PhotoFocus[1], M_PhotoFocus[2], M_PhotoFocus[3] );
    if ( locs[AL_PHOTOSUBJECT] >= 0 )
        glUniform4f( locs[AL_PHOTOSUBJECT], M_PhotoSubject[0], M_PhotoSubject[1], M_PhotoSubject[2],
                     M_PhotoSubject[3] );
    if ( locs[AL_PHOTODEPTHWIN] >= 0 )
        glUniform2f( locs[AL_PHOTODEPTHWIN], windowDepth( M_PhotoDepthDist[0] ), windowDepth( M_PhotoDepthDist[1] ) );
    if ( locs[AL_DEPTHPHOTO] >= 0 )
        glUniform2f( locs[AL_DEPTHPHOTO], M_DepthPhoto[0], M_DepthPhoto[1] );
    if ( locs[AL_PHOTOMASK] >= 0 )
        glUniform2f( locs[AL_PHOTOMASK], M_PhotoMask[0], M_PhotoMask[1] );
    if ( locs[AL_PHOTOWHOLE] >= 0 )
        glUniform2f( locs[AL_PHOTOWHOLE], M_PhotoWhole[0], M_PhotoWhole[1] );
    // The photos beyond their edges (EndlessPhotos.h).
    if ( locs[AL_TEXENDLESS0] >= 0 )
        glUniform1i( locs[AL_TEXENDLESS0], EndlessPhotos::Unit );
    if ( locs[AL_TEXENDLESS1] >= 0 )
        glUniform1i( locs[AL_TEXENDLESS1], EndlessPhotos::Unit + 1 );
    if ( locs[AL_TEXENDLESSB0] >= 0 )
        glUniform1i( locs[AL_TEXENDLESSB0], EndlessPhotos::Unit + 2 );
    if ( locs[AL_TEXENDLESSB1] >= 0 )
        glUniform1i( locs[AL_TEXENDLESSB1], EndlessPhotos::Unit + 3 );
    if ( locs[AL_ENDLESSAMT] >= 0 )
        glUniform4f( locs[AL_ENDLESSAMT], photo * M_EndlessAmt[0], photo * M_EndlessAmt[1], second * M_EndlessAmt[2],
                     second * M_EndlessAmt[3] );
    // The fade's two scenes cut into parts: RenderPipeline binds the maps (renderTransitionPass()).
    if ( locs[AL_TEXPARTSA] >= 0 )
        glUniform1i( locs[AL_TEXPARTSA], FrameParts::UnitA );
    if ( locs[AL_TEXPARTSB] >= 0 )
        glUniform1i( locs[AL_TEXPARTSB], FrameParts::UnitA + 1 );
    // The two scene depth buffers, as the combine stage sees them.  depthValid
    // says whether each one actually holds a 3D scene's geometry — a 2D effect
    // leaves the far plane there, and a depth-driven combine has to know the
    // difference between "everything is far away" and "there is no depth".
    if ( locs[AL_TEXDEPTH0] >= 0 )
        glUniform1i( locs[AL_TEXDEPTH0], 29 );
    if ( locs[AL_TEXDEPTH1] >= 0 )
        glUniform1i( locs[AL_TEXDEPTH1], 30 );
    if ( locs[AL_DEPTHVALID] >= 0 )
        glUniform2f( locs[AL_DEPTHVALID],
                     M_DepthValid[0], M_DepthValid[1] );
    if ( locs[AL_NEARFAR] >= 0 )
        glUniform2f( locs[AL_NEARFAR],
                     SceneNear, SceneFar );
    putAudio( locs, kept, AL_TANHALFFOV, SceneTanHalfFovY );
    if ( locs[AL_TEXSHADOW] >= 0 )
        glUniform1i( locs[AL_TEXSHADOW], 31 );
    if ( locs[AL_LIGHTM] >= 0 )
        glUniformMatrix4fv( locs[AL_LIGHTM], 1, GL_FALSE, M_LightM );
    putAudio( locs, kept, AL_SHADOWPASS, M_ShadowPass );
    if ( locs[AL_LIGHTDIR] >= 0 )
        glUniform3f( locs[AL_LIGHTDIR], M_LightDir[0],
                     M_LightDir[1], M_LightDir[2] );
    putAudio( locs, kept, AL_SHADOWTEXEL, 1.f / 2048.f );
    putAudio( locs, kept, AL_OITPASS, M_OitPass );
    putAudio( locs, kept, AL_SHADOWEXTENT, M_ShadowExtent );
    // Second, independent shadow-casting light (see usesShadow2()). Shares
    // shadowExtent/shadowTexel with light 1 (same box, same map resolution).
    if ( locs[AL_TEXSHADOW2] >= 0 )
        glUniform1i( locs[AL_TEXSHADOW2], 32 );
    if ( locs[AL_LIGHTM2] >= 0 )
        glUniformMatrix4fv( locs[AL_LIGHTM2], 1, GL_FALSE, M_LightM2 );
    putAudio( locs, kept, AL_SHADOWPASS2, M_ShadowPass2 );
    if ( locs[AL_LIGHTDIR2] >= 0 )
        glUniform3f( locs[AL_LIGHTDIR2], M_LightDir2[0],
                     M_LightDir2[1], M_LightDir2[2] );
    // Remember the zero point at the first frame after the activation, so
    // that sceneAdvance starts at 0.  resetParameters() resets the mark.
    if ( m_advanceAtReset < -0.9e9f )
        m_advanceAtReset = f.audioAdvance;
    // Song-structure memory for the shader: the current section's slot id, the
    // one before it, how long ago the change was, and whether the section was
    // RECOGNISED (a returning chorus) or stored as new.  The age lets a scene
    // fly through a door instead of cutting: the section only ever changes
    // ahead of the camera.  The first sight after an activation is not a
    // change (age starts large), so no door opens on scene start.
    {
        const double now = std::chrono::duration<double>( EngineClock::now().time_since_epoch() ).count();
        // "Known" eases from what was shown to the new section's value over its first 4 s: as a 0/1 it switched the
        // colours or the whole view of the scenes reading it in one frame at every change (MotifMirrorHall's hall of
        // mirrors fell back to the plain figures at once -- the jump screening of 02.12.2026).
        auto known_eased = [this]( double t )
        {
            float s = static_cast<float>( t - m_secT0 ) / 4.f;
            s = s < 0.f ? 0.f : ( s > 1.f ? 1.f : s );
            s = s * s * ( 3.f - 2.f * s );
            return m_secKnownPrev + ( m_secKnown - m_secKnownPrev ) * s;
        };
        if ( f.sectionCount != m_secCount )
        {
            const bool first = ( m_secCount < 0 );
            m_secKnownPrev = first ? ( f.sectionKnown ? 1.f : 0.f ) : known_eased( now );
            m_secPrev = first ? f.sectionId : m_secCur;
            m_secCur = f.sectionId;
            m_secCount = f.sectionCount;
            m_secKnown = f.sectionKnown ? 1.f : 0.f;
            m_secT0 = first ? now - 1000.0 : now;
        }
        putAudio( locs, kept, AL_SECTIONID, static_cast<float>( m_secCur ) );
        putAudio( locs, kept, AL_SECTIONPREV, static_cast<float>( m_secPrev ) );
        putAudio( locs, kept, AL_SECTIONAGE, static_cast<float>( now - m_secT0 ) );
        putAudio( locs, kept, AL_SECTIONKNOWN, known_eased( now ) );
        putAudio( locs, kept, AL_SECTIONCOUNT, static_cast<float>( m_secCount ) );
    }
    putAudio( locs, kept, AL_SCENEADVANCE, f.audioAdvance - m_advanceAtReset );
    if ( locs[AL_STARTSEED] >= 0 )
        glUniform3f( locs[AL_STARTSEED], m_exprSeeds[0], m_exprSeeds[1], m_exprSeeds[2] );
    // the kaleidoscope symmetry: the count shown and the one fading in (AudioFeatures::sidesFrom; their mix: the table)
    if ( locs[AL_SIDES] >= 0 )
        glUniform1i( locs[AL_SIDES], f.sidesFrom );
    if ( locs[AL_SIDESNEXT] >= 0 )
        glUniform1i( locs[AL_SIDESNEXT], f.sidesTo );
    // A lab with acts: every uniform is set now, and its looks to come are drawn out of sight.
    if ( m_actLab )
        m_actLab->step( labScene() );
}


void EffectShader::addExpression( const std::string &name, const std::string &formula )
{
    ExprEntry e;
    e.name = name;
    std::string ctx = std::string( fragmentName() ) + ":" + name;
    if ( e.prog.compile( formula, ctx ) )
    {
        m_exprs.push_back( e );
        if ( formula.find( "progress" ) != std::string::npos )
            m_exprUsesProgress = true;
        // One line per formula was 25,451 of a start log's 25,598 lines (2.1 MB with -l, written unbuffered): only
        // when asked for (KALEIDO_EXPR_LOG, on in the editor), otherwise counted for the preset's summary line.
        // A formula that fails to compile is still reported one by one (ExprEval).
        ++M_ExprCompiled;
        if ( M_ExprLog )
            fprintf( stderr, "Expr OK: %s = %s\n", ctx.c_str(), formula.c_str() );
    }

    for ( int i = 0; i < 3; ++i )
        m_exprSeeds[i] = static_cast<float>( rand() ) / static_cast<float>( RAND_MAX );
}

bool EffectShader::useShader() const
{
    float prob = static_cast<float>( rand() ) / static_cast<float>( RAND_MAX );

    if ( prob <= m_probability )
    {
        return true;
    }
    return false;
}

bool EffectShader::usesSim()
{
    if ( !m_glReady )
        return false; // lazy: not compiled -> can't be on screen yet
    if ( m_usesSim < 0 )
        m_usesSim = ( m_shProgId != 0 && glGetUniformLocation( m_shProgId, "texSim" ) >= 0 ) ? 1 : 0;
    return m_usesSim == 1;
}

bool EffectShader::usesProgress()
{
    // Asked BEFORE the first compile too: the scheduler's build-up rule
    // ("while the tension rises, prefer a staged scene") filters candidates
    // that have mostly never been on screen.  Answering "no" for every
    // uncompiled shader narrowed that pool to the staged scenes that had
    // already played -- so the same handful (DamascusSteelEtch,
    // ...) came back three and four
    // times in twelve minutes.  The source text says it without GL.
    if ( !m_glReady )
    {
        if ( m_srcUsesProgress < 0 )
            m_srcUsesProgress = ( m_exprUsesProgress || sourceUsesProgress() ) ? 1 : 0;
        return m_srcUsesProgress == 1;
    }
    if ( m_usesProgress < 0 )
        m_usesProgress = ( m_exprUsesProgress
                           || ( m_shProgId != 0 && glGetUniformLocation( m_shProgId, "sceneProgress" ) >= 0 ) )
                             ? 1
                             : 0;
    return m_usesProgress == 1;
}

/**  Tells from the shader SOURCE (no GL) whether this scene reads `sceneProgress`.
 *
 * @return
 *   True if any stage uses `sceneProgress` in code.
 *
 * Reads the fragment file and its Scene3D siblings (.vert/.geom/.tesc/.tese,
 * same stem; missing files are skipped), strips comments, and looks for the
 * name outside its `uniform` declaration -- the text-side twin of the
 * active-uniform test usesProgress() makes once the program is compiled.
 **/
bool EffectShader::sourceUsesProgress() const
{
    if ( m_fragmentShaderFilename.empty() )
        return false;
    std::string stem = m_fragmentShaderFilename;
    size_t      dot = stem.rfind( ".frag" );
    if ( dot == std::string::npos )
        return false;
    stem.erase( dot );
    static const char *exts[] = { ".frag", ".vert", ".geom", ".tesc", ".tese" };
    for ( const char *ext : exts )
    {
        const std::string src = textFileRead( ( stem + ext ).c_str() );
        if ( src.empty() )
            continue;
        // Strip /* */ and // comments: the headers name every uniform they
        // read, which would make every documented scene look staged.
        std::string code;
        code.reserve( src.size() );
        for ( size_t i = 0; i < src.size(); )
        {
            if ( src.compare( i, 2, "/*" ) == 0 )
            {
                size_t e = src.find( "*/", i + 2 );
                i = ( e == std::string::npos ) ? src.size() : e + 2;
            }
            else if ( src.compare( i, 2, "//" ) == 0 )
            {
                size_t e = src.find( '\n', i );
                i = ( e == std::string::npos ) ? src.size() : e;
            }
            else
                code += src[i++];
        }
        for ( size_t p = code.find( "sceneProgress" ); p != std::string::npos;
              p = code.find( "sceneProgress", p + 1 ) )
        {
            size_t ls = code.rfind( '\n', p );
            ls = ( ls == std::string::npos ) ? 0 : ls + 1;
            if ( code.compare( ls, 7, "uniform" ) != 0
                 && code.substr( ls, p - ls ).find( "uniform" ) == std::string::npos )
                return true;
        }
    }
    return false;
}

float EffectShader::progressRamp( float t, float *rate ) const
{
    float v0 = 0.f, value = 0.f;
    if ( m_soloAtReset > 0.01f )
    {
        const float s = t - m_progressT0;
        if ( m_rampBent )
        {
            // The rate goes over from the old one to the new one within a few of the ramp's time constants.
            const float left = std::exp( -std::max( s, 0.f ) / m_rampTau );
            v0 = m_rampV1 + ( m_rampV0 - m_rampV1 ) * left;
            value = m_rampP0 + m_rampV1 * s + ( m_rampV0 - m_rampV1 ) * m_rampTau * ( 1.f - left );
        }
        else
        {
            v0 = 1.f / m_soloAtReset;
            value = s * v0;
        }
    }
    if ( rate )
        *rate = v0;
    return value;
}

void EffectShader::bendProgress( float target, float secs, float limit )
{
    if ( m_progressT0 < -0.9e9f || m_soloAtReset <= 0.01f || secs < 1.f )
        return;
    float       v0 = 0.f;
    const float p0 = progressRamp( m_rampNow, &v0 );
    if ( p0 >= limit )
        return; // already there; nothing to bend
    // Keep the CURRENT progress and its rate, and let the target land in `secs`.  A plain rescale would have thrown the
    // arc backwards (pieces flying OUT again) the moment the prediction came in; a straight line from here to there
    // (until 22.12.2026) kept the place but changed the speed of everything staged in one frame.
    // The rate decays from v0 to v1 with the time constant tau:  p(s) = p0 + v1 * s + (v0 - v1) * tau * (1 -
    // e^(-s/tau)). tau is so short that the old rate uses up at most 40 % of the way, so v1 stays positive and the ramp
    // never turns back; p(secs) = target gives v1.
    const float way = target - p0;
    m_rampTau = std::min( 0.25f * secs, 0.4f * way / std::max( v0, 1e-6f ) );
    const float k = m_rampTau * ( 1.f - std::exp( -secs / m_rampTau ) );
    m_rampP0 = p0;
    m_rampV0 = v0;
    m_rampV1 = ( way - v0 * k ) / ( secs - k );
    m_progressT0 = m_rampNow;
    m_soloAtReset = secs;
    m_rampBent = true;
}

void EffectShader::setClimaxIn( float secs )
{
    bendProgress( 0.95f, secs, 0.93f );
}

void EffectShader::setStayIn( float secs, float fade )
{
    // The same continuous bend as setClimaxIn(), to the end of the solo the scheduler actually gives (17.10.2026).
    // The ramp ran over the solo time rolled from the config, but the stay is that divided by the music's timing scale
    // (up to 2.6) and times the taste (0.7 .. 1.5): ShipFlyby's pass was cut off at 40 % of the way, or the ship had
    // left long before the scene did.
    // A review bench with a fixed span per scene (KALEIDO_SOLO_SECS) keeps that span: the bench switches the scenes,
    // not the scheduler's solo.
    if ( soloCap() > 0.01f || secs < 1.f )
        return;
    if ( m_endAt <= 0.f )
        m_endAt = std::clamp( secs / ( secs + std::max( fade, 0.f ) ), EndAtLeast, EndAtMost );
    if ( m_progressT0 < -0.9e9f ) // not on screen yet: a straight line from the first frame on
        m_soloAtReset = secs / m_endAt;
    else
        bendProgress( m_endAt, secs, m_endAt - 0.02f );
}

bool EffectShader::usesFluid()
{
    if ( !m_glReady )
        return false;
    if ( m_usesFluid < 0 )
        m_usesFluid = ( m_shProgId != 0 && glGetUniformLocation( m_shProgId, "texFluid" ) >= 0 ) ? 1 : 0;
    return m_usesFluid == 1;
}

bool EffectShader::usesSmoke3D()
{
    if ( !m_glReady )
        return false;
    if ( m_usesSmoke3D < 0 )
        m_usesSmoke3D = ( m_shProgId != 0 && glGetUniformLocation( m_shProgId, "texSmoke3D" ) >= 0 ) ? 1 : 0;
    return m_usesSmoke3D == 1;
}

bool EffectShader::usesSSM()
{
    if ( !m_glReady )
        return false;
    if ( m_usesSSM < 0 )
        m_usesSSM = ( m_shProgId != 0 && glGetUniformLocation( m_shProgId, "texSSM" ) >= 0 ) ? 1 : 0;
    return m_usesSSM == 1;
}

float EffectShader::M_OitPass = 0.f;

bool EffectShader::usesOit()
{
    if ( !m_glReady )
        return false;
    if ( m_usesOit < 0 )
        m_usesOit = ( m_shProgId != 0 && glGetUniformLocation( m_shProgId, "oitPass" ) >= 0 ) ? 1 : 0;
    return m_usesOit == 1;
}

bool EffectShader::usesBake()
{
    if ( !m_glReady )
        return false;
    if ( m_usesBake < 0 )
        m_usesBake = ( m_shProgId != 0 && glGetUniformLocation( m_shProgId, "texBake" ) >= 0 ) ? 1 : 0;
    return m_usesBake == 1;
}

// ---- The laboratories (ChainLab.h, ActLab.h) --------------------------------------

void EffectShader::findLabs()
{
    if ( m_labProg == m_shProgId )
        return;
    m_labProg = m_shProgId;
    const auto takes = [this]( const char *uniform )
    { return glGetUniformLocation( m_shProgId, uniform ) >= 0; };
    if ( !m_compileFile.empty() || takes( "walkHost" ) || takes( "camHost" ) )
        chainLab();
    if ( m_actLab || !takes( "labClock" ) )
        return;
    const auto pins = []( const std::string &name )
    { return name.rfind( "labPin", 0 ) == 0; };
    bool pinned = false; // the preset holds the lab on some class
    for ( const ExprEntry &e : m_exprs )
        pinned = pinned || pins( e.name );
    for ( const Uniform *u : m_uniforms )
        pinned = pinned || pins( u->getName() );
    m_actLab = std::make_unique<ActLab>( fragmentName(), pinned );
}

LabScene EffectShader::labScene() const
{
    LabScene s;
    s.prog = m_shProgId;
    s.width = static_cast<int>( m_width );
    s.height = static_cast<int>( m_height );
    s.time = m_exprTime;
    s.sceneTime = m_lastSceneTime;
    s.mix = m_lastInterp;
    s.mixB = M_PhotoBMix;
    s.lives = M_PhotoLives;
    // (A visit's first frame steps the lab before the uniforms take the music's advance as their start.)
    s.startAdvance = m_advanceAtReset < -0.9e9f ? m_audioSeen.audioAdvance : m_advanceAtReset;
    s.audio = &m_audioSeen;
    s.section = m_secCur;
    s.activation = m_activations;
    s.seed = m_labSeed;
    std::copy( M_PhotoPartsTex, M_PhotoPartsTex + 2, s.parts );
    s.frozen = M_Frozen;
    s.freezeTime = M_FreezeTime;
    s.knobs = LabKnobs( m_uniforms );
    s.stand = m_stand;
    return s;
}

ChainLab &EffectShader::chainLab()
{
    // A subclass builds its program in a way of its own: no variants of it.
    if ( !m_chainLab )
        m_chainLab = std::make_unique<ChainLab>( ChainSource::of( m_fragmentShaderFilename, m_compileFile ),
                                                 typeid( *this ) == typeid( EffectShader ) );
    return *m_chainLab;
}

bool EffectShader::walksWithMusic() const
{
    return m_chainLab && m_chainLab->walks();
}

void EffectShader::simulateWalk()
{
    chainLab().simulate( labScene() );
}

void EffectShader::forgetSections()
{
    if ( m_chainLab )
        m_chainLab->forgetSections();
}

bool EffectShader::isWalkingLab()
{
    if ( m_walkingLab < 0 )
        m_walkingLab = ChainLab::alwaysWalks( m_fragmentShaderFilename, m_compileFile, LabKnobs( m_uniforms ) ) ? 1 : 0;
    return m_walkingLab == 1;
}

bool EffectShader::canStandWhole()
{
    if ( m_standsWhole >= 0 )
        return m_standsWhole == 1;
    m_standsWhole = 0;
    if ( ChainLab::canStandWhole( m_fragmentShaderFilename, m_compileFile, LabKnobs( m_uniforms ) ) )
        m_standsWhole = 1;
    else if ( m_fragmentShaderFilename.find( "Lab.frag" ) != std::string::npos )
    {
        // a lab with acts whose picture is made of its looks: main() asks labActs() for them, which knows labRest
        const std::string src = textFileRead( m_fragmentShaderFilename.c_str() );
        const size_t      body = src.find( "void main" );
        if ( body != std::string::npos && src.find( "uniform vec4 labRest;" ) != std::string::npos
             && src.find( "labActs(", body ) != std::string::npos )
            m_standsWhole = 1;
    }
    return m_standsWhole == 1;
}

bool EffectShader::standsWhole() const
{
    return ( m_actLab && m_labProg == m_shProgId && m_actLab->whole() ) || ( m_chainLab && m_chainLab->whole() );
}

float EffectShader::labWholeness() const
{
    if ( m_actLab && m_labProg == m_shProgId )
        return m_actLab->wholeness();
    return m_chainLab ? m_chainLab->wholeness() : 0.f;
}

int EffectShader::pictureTurn() const
{
    return m_chainLab ? m_chainLab->pictureTurn() : 0;
}

std::string EffectShader::chainInfo()
{
    if ( !ChainSource::of( m_fragmentShaderFilename, m_compileFile ).isLab() )
        return std::string();
    return chainLab().info( LabKnobs( m_uniforms ) );
}

std::vector<std::pair<std::string, float>> EffectShader::bumpClassTaste( float mul )
{
    return m_chainLab ? m_chainLab->bumpTaste( mul ) : std::vector<std::pair<std::string, float>>();
}

bool EffectShader::leaveWorld( bool soon )
{
    if ( m_actLab && m_labProg == m_shProgId )
        return m_actLab->leave();
    return m_chainLab && m_chainLab->leave( labScene(), soon );
}

/**  Whether a shader source calls a function whose first argument starts with the given text.
 *
 * @param text  The shader source. (in)
 * @param fn    Function name, e.g. "textureLod". (in)
 * @param arg   Start of the first argument, e.g. "tex0". (in)
 *
 * @return
 *   True if such a call occurs anywhere in @p text (comments included, as before).
 *
 * Spaces between the name, the parenthesis and the argument do not matter: the shaders are laid out after
 * the CGVR guidelines (`textureLod( tex0, uv, lod )`), and a search for the characters "textureLod(tex0"
 * would depend on that layout.
 **/
static bool callsWithFirstArg( const std::string &text, const char *fn, const char *arg )
{
    const size_t fn_len = strlen( fn );
    const size_t arg_len = strlen( arg );
    for ( size_t p = text.find( fn ); p != std::string::npos; p = text.find( fn, p + 1 ) )
    {
        size_t q = p + fn_len;
        while ( q < text.size() && isspace( static_cast<unsigned char>( text[q] ) ) )
            ++q;
        if ( q >= text.size() || text[q] != '(' )
            continue;
        ++q;
        while ( q < text.size() && isspace( static_cast<unsigned char>( text[q] ) ) )
            ++q;
        if ( text.compare( q, arg_len, arg ) == 0 )
            return true;
    }
    return false;
}

/** What prepareModulation() finds out about a scene's numbers, step by step: gathered from the scene
 * (planModulation()), judged from its files alone (judgeModulation(), in a thread of its own if there is time), taken
 * over by the scene (adoptModulation()). */
struct EffectShader::ModPlanS
{
    std::string                                      scene;          ///< The scene's file.
    std::string folder; ///< Where the sources with moving constants go (cache/modsrc).
    uint32_t                                         own = 0u;       ///< The voices the scene shows itself (m_modOwn).
    bool                                             idle = false;   ///< None of its numbers may move.
    bool moves = false; ///< There is a source with moving constants (file) ...
    bool                                             shapes = false; ///< ... and a vertex stage with some (shapeFile).
    std::string                                      src;            ///< The fragment stage's source.
    std::vector<std::pair<std::string, std::string>> stages; ///< Further stages: extension and source, in the order
                                                             ///< they run.
    std::vector<int>                    cand;                ///< The float knobs no formula drives (into m_uniforms).
    std::vector<std::string>            names;                       ///< Their names.
    BodyE                               form = FLAT;                 ///< What the scene draws.
    bool                                plain = true;                ///< plainFragment()
    bool                                feedback = false;            ///< It draws over its own last picture.
    bool                                probing = false;             ///< A run of the places bench.
    const placeprobe::KnownS           *known = nullptr;             ///< What was measured of it.
    std::string                         file; ///< The source with its moving constants (cache/modsrc).
    std::string                         shapeFile;                   ///< The same for the vertex stage.
    std::string                         hash;    ///< Of all its sources, the table's line and the scan.
    std::map<std::string, std::string>  verdict; ///< Knob -> class, with a z for one the music must not have.
    std::vector<std::string>            slotText;                    ///< Per constant slot: "6.0 in main".
    std::vector<char>                   slotStill;                   ///< The music must not have it.
    std::shared_ptr<placeprobe::SceneS> probe;                       ///< For the bench: rounds and notes.
    std::atomic<bool> judged{ false }; ///< verdict, slotText and slotStill stand, and the files are written.
};

std::shared_ptr<EffectShader::ModPlanS> EffectShader::planModulation() const
{
    if ( !m_compileFile.empty() || m_fragmentShaderFilename.empty() )
        return nullptr;
    static const std::string Folder = []
    {
        const QString x = SettingsFile::writablePath( "..\\cache\\modsrc\\x", SettingsFile::UserDir::Cache );
        return std::string( x.left( x.size() - 1 ).toLocal8Bit().constData() );
    }();
    const auto plan = std::make_shared<ModPlanS>();
    ModPlanS  &p = *plan;
    p.scene = m_fragmentShaderFilename;
    p.folder = Folder;
    p.form = body();
    p.plain = plainFragment();
    p.probing = placeprobe::file() != nullptr;
    // The voices the scene shows through a formula of its preset entry (those in its source: judgeModulation()).
    static const std::pair<int, int> Reads[] = {
        { ExprVars::V_KICK, musicpatch::KICK },       { ExprVars::V_BEAT, musicpatch::KICK },
        { ExprVars::V_DOWNBEAT, musicpatch::KICK },   { ExprVars::V_SNARE, musicpatch::SNARE },
        { ExprVars::V_ONSET, musicpatch::SNARE },     { ExprVars::V_HAT, musicpatch::HAT },
        { ExprVars::V_CENTROID, musicpatch::TIMBRE }, { ExprVars::V_BARPH, musicpatch::PHRASE },
        { ExprVars::V_BUILDUP, musicpatch::BUILDUP }, { ExprVars::V_SWELL, musicpatch::SWELL },
        { ExprVars::V_LEVEL, musicpatch::SWELL },     { ExprVars::V_AROUSAL, musicpatch::SWELL } };
    for ( const ExprEntry &e : m_exprs )
        for ( const std::pair<int, int> &r : Reads )
            if ( e.prog.reads( r.first ) )
                p.own |= 1u << r.second;
    // the walking labs walk on their own; and a transition keeps its constants (04.12.2026): it must end exactly in
    // the two scenes it joins, and its constants hold those ends -- a front that clears the frame at 1.07, an ease
    // that reaches 1 -- while it lasts seconds, not the minutes the modulators are made for.  213 transitions had up
    // to six constants moving; Push's ease stopped at two thirds of its way and the rest of it came in one frame at
    // the end of the fade (the bench with the event piece; PresetEditor --transcheck has no modulation and never saw
    // it).
    p.idle = m_fragmentShaderFilename.find( "Transitions" ) != std::string::npos
             || const_cast<EffectShader *>( this )->isWalkingLab();
    // the knobs that may move at all: float knobs no formula drives
    std::set<std::string>     driven;
    std::vector<int>         &cand = p.cand;
    std::vector<std::string> &names = p.names;
    for ( const ExprEntry &e : m_exprs )
        driven.insert( e.name );
    for ( unsigned int i = 0; i < m_uniforms.size(); ++i )
    {
        float              lo, hi;
        const std::string &n = m_uniforms[i]->getName();
        if ( m_uniforms[i]->floatRange( lo, hi ) && hi - lo > 1e-6f && !driven.count( n ) && n != "power" )
        {
            cand.push_back( static_cast<int>( i ) );
            names.push_back( n );
        }
    }
    return plan;
}

bool EffectShader::readModulation( ModPlanS &p )
{
    const std::string src = p.src = textFileRead( p.scene.c_str() );
    p.own |= musicpatch::ownVoices( src ) & ~placeprobe::drumsAsLight( p.scene ); // (a light is no answer in the form)
    p.idle = p.idle || src.empty() || src.find( "// @chainclasses" ) != std::string::npos;
    if ( p.idle )
        return true;
    const bool                      probing = p.probing;
    const BodyE                     form = p.form;
    const std::vector<std::string> &names = p.names;
    // What was measured of the scene (Engine/places.tsv); without it the scan has to do.  A measuring run moves every
    // number; one that proves the table moves what the table says.
    const size_t folder = p.scene.find_last_of( "\\/" ), dot = p.scene.rfind( ".frag" );
    // A scene with a geometry of its own has more stages; all of them are read, in the order they run, the generator
    // last (as Tools/place_table.py does for the hash).
    std::string all = src;
    for ( const char *ext : { ".vert", ".tesc", ".tese", ".geom", ".comp" } )
        if ( form != FLAT )
        {
            const std::string s = textFileRead( ( p.scene.substr( 0, dot ) + ext ).c_str() );
            if ( !s.empty() )
                p.stages.emplace_back( ext, s );
            all += s;
        }
    const std::string name =
        ( form == FLAT ? "" : "Scene3D/" )
        + p.scene.substr( folder + 1, dot == std::string::npos ? dot : dot - folder - 1 );
    const bool                proving = placeprobe::proving();
    const placeprobe::KnownS *known = p.known = probing && !proving ? nullptr : placeprobe::known( name, all );
    // (what is in a space of its own only moves as it was measured: no scan tells what a corner does to the picture)
    p.idle = ( proving || ( form != FLAT && !probing ) ) && !known;
    if ( p.idle )
        return true;
    // A scene that draws over its own last picture adds up what a number does, frame after frame: 0.98 of the picture
    // moved a little is white or black after a second.  Its numbers stay; its knobs drift, and the music leaves them.
    const bool feedback = p.feedback = src.find( "texPrevFrame" ) != std::string::npos;
    p.idle = feedback && probing;
    if ( p.idle )
        return true;
    // where the moving source and the scan's verdict live (written once per source; a changed source, or a
    // knob the verdict does not name, scans again)
    // (one name however the preset spells the path: "..\\Scene2D\\X.frag" and "..\Scene2D\X.frag" are one file; and
    // another one for each kind of choice, for a second process may choose otherwise while a show runs)
    std::string base;
    for ( char c : p.scene )
    {
        if ( c == '\\' || c == '/' || c == ':' )
            c = '_';
        if ( c == '_' && !base.empty() && base.back() == '_' )
            continue;
        base += c;
    }
    while ( !base.empty() && ( base[0] == '.' || base[0] == '_' ) )
        base.erase( 0, 1 );
    base = ( proving ? "proof_" : probing ? "all_"
                              : known     ? ""
                                          : "scan_" )
           + base;
    const std::string file = p.file = p.folder + base;
    const std::string side = file + ".scan";
    p.shapeFile = file.substr( 0, file.rfind( '.' ) ) + ".vert";
    uint64_t h = 1469598103934665603ull; // FNV-1a of the source and the scan's revision
    // (revision 7, 03.12.2026: a step of a cell's number is a switch -- ShaderModScan's m_spaceS; 8: a hash's
    // argument is one too; 9: a constant that is a region's whole value, compared, switches the region; 10,
    // 04.12.2026: a hash written out, fract( sin( x ) * 43758.5453 ), is a hash too; 11: mod()'s period and a factor
    // of an angle from atan() stay; 12: nothing in a field's step, stateStep(); 13, 24.12.2026: a call goes to the
    // overload that takes as many arguments; 14, 25.12.2026: up to twelve numbers, each with every place it stands
    // in; 15: what moves the camera or the photo as a whole is marked, the music must not have it; 16: a factor of a
    // position that starts anew at its end stays, and so do the numbers of a scene that draws over its last picture;
    // 17: a knob is still the knob behind a clamp() or a sine, and inside a function: it moves the view as well)
    for ( unsigned char c : all + ( known ? "#places 2 " + known->line : std::string( "#modscan 17" ) ) )
        h = ( h ^ c ) * 1099511628211ull;
    char hs[24];
    snprintf( hs, sizeof hs, "%016llx", static_cast<unsigned long long>( h ) );
    p.hash = hs;
    bool found = false;
    if ( !probing )
    {
        std::istringstream in( textFileRead( side.c_str() ) );
        std::string        line;
        if ( std::getline( in, line ) && line == std::string( "modscan " ) + hs )
        {
            found = true;
            while ( std::getline( in, line ) )
            {
                if ( line.rfind( "knob ", 0 ) == 0 )
                {
                    const size_t sp = line.find( ' ', 5 );
                    if ( sp != std::string::npos )
                        p.verdict[line.substr( 5, sp - 5 )] = line.substr( sp + 1 );
                }
                else if ( line.rfind( "slot ", 0 ) == 0 || line.rfind( "still ", 0 ) == 0 )
                {
                    p.slotText.push_back( line.substr( line.find( ' ' ) + 1 ) );
                    p.slotStill.push_back( line[1] == 't' );
                }
            }
            for ( const std::string &n : names )
                if ( !p.verdict.count( n ) )
                    found = false;
            if ( !p.slotText.empty() && textFileRead( file.c_str() ).empty() )
                found = false;
        }
    }
    return found;
}

void EffectShader::settleModulation( ModPlanS &p )
{
    if ( !readModulation( p ) )
        judgeModulation( p );
    if ( !p.idle && ( p.probing ? p.plain || p.form != FLAT : !p.slotText.empty() ) )
        p.moves = !textFileRead( p.file.c_str() ).empty();
    p.shapes = p.moves && p.form == SOFT && !textFileRead( p.shapeFile.c_str() ).empty();
    p.judged = true;
}

void EffectShader::judgeModulation( ModPlanS &p )
{
    const placeprobe::KnownS           *known = p.known;
    const BodyE                         form = p.form;
    const bool                          probing = p.probing, feedback = p.feedback;
    const std::string                  &file = p.file, &shape_file = p.shapeFile, &src = p.src;
    const std::vector<std::string>     &names = p.names;
    std::map<std::string, std::string> &verdict = p.verdict;
    std::vector<std::string>           &slotText = p.slotText;
    std::vector<char>                  &slotStill = p.slotStill;
    verdict.clear();
    slotText.clear();
    const bool judging = probing || !known; // (what is in the table needs no judging)
    // The stages in front of the fragments: which of their outputs carry a clock, and the vertex stage by itself if
    // its shape may move.
    std::vector<std::string>       clocks;
    std::unique_ptr<modscan::Scan> shape;
    std::set<std::string>          fixed; // knobs that stay
    for ( const std::pair<std::string, std::string> &x : p.stages )
    {
        const bool generator = x.first == ".comp", corners = x.first == ".vert" && form == SOFT;
        if ( !judging && !corners )
            continue;
        auto stage = std::make_unique<modscan::Scan>( x.second, judging, clocks );
        for ( const std::string &n : names )
            if ( judging && stage->uses( n )
                 && ( generator || form == RIGID || !stage->clockUses( n ).empty() ) )
                fixed.insert( n ); // (the generator does not hear of it, a model keeps its shape)
        if ( judging && !generator )
            clocks = stage->clockOuts();
        if ( corners )
            shape = std::move( stage );
    }
    const modscan::Scan scan( src, judging, clocks );
    for ( const std::string &n : names )
    {
        verdict[n] = known ? "-" : modscan::className( scan.classifyName( n ) );
        if ( probing && !known && ( fixed.count( n ) || !scan.clockUses( n ).empty() ) )
            verdict[n] = "time"; // (compared once as well, it would count as a step only)
        if ( !known
             && ( scan.movesView( size_t( -1 ), n )
                  || ( shape && shape->uses( n ) && shape->movesView( size_t( -1 ), n ) ) ) )
            verdict[n] += 'z';
    }
    std::vector<modscan::Literal> lits, corners;
    if ( ( p.plain || form != FLAT ) && !feedback )
    {
        const auto chosen = [&]( bool of_shape )
        {
            std::vector<double> v = known ? known->values( of_shape ) : std::vector<double>();
            v.resize( std::min<size_t>( v.size(), ModSlots ) );
            return v;
        };
        lits = known     ? scan.numbers( chosen( false ) )
               : probing ? scan.allNumbers( placeprobe::MaxNumbers )
                         : scan.pickLiterals( ModSlots );
        if ( shape )
            corners = known ? shape->numbers( chosen( true ) ) : shape->allNumbers( placeprobe::MaxNumbers );
        for ( modscan::Literal &l : corners )
            l.slot += known ? 0 : modscan::Scan::slotsOf( lits );
    }
    const size_t slots_n =
        static_cast<size_t>( std::max( modscan::Scan::slotsOf( lits ), modscan::Scan::slotsOf( corners ) ) );
    slotText.assign( slots_n, std::string() );
    slotStill.assign( slots_n, 0 );
    for ( const std::vector<modscan::Literal> *of : { &lits, &corners } )
    {
        const modscan::Scan &by = of == &lits ? scan : *shape;
        for ( const modscan::Literal &l : *of )
        {
            std::string &t = slotText[static_cast<size_t>( l.slot )];
            t = !t.empty() ? t + "+" // a plus per further place, a v for the vertex stage
                           : ( of == &lits ? "" : "v" ) + by.tokens()[l.tok].s + " in " + l.where;
            if ( probing && !known ) // a letter per place: what the scan thinks of it
                t += by.angled( l.tok ) ? 'a' : modscan::className( l.cls )[0];
            if ( !known && by.movesView( l.tok ) )
                slotStill[static_cast<size_t>( l.slot )] = 1;
        }
    }
    QDir().mkpath( QFileInfo( QString::fromLocal8Bit( file.c_str() ) ).absolutePath() );
    const auto write = []( const std::string &to, const std::string &text )
    {
        if ( textFileRead( to.c_str() ) == text )
            return;
        std::ofstream o( to, std::ios::binary );
        o << text;
    };
    if ( slots_n > 0 || ( probing && ( p.plain || form != FLAT ) ) )
    {
        write( file, scan.rewrite( lits, probing, static_cast<int>( slots_n ) ) );
        if ( shape )
            write( shape_file, shape->rewrite( corners, false, static_cast<int>( slots_n ) ) );
    }
    if ( probing )
    {
        // for the bench: the clocks' rounds, and what the scan says of the numbers
        p.probe = std::make_shared<placeprobe::SceneS>();
        for ( const modscan::Scan::SiteS &x : scan.sites() )
            p.probe->sites.push_back( x.text );
        for ( size_t k = 0; k < slotText.size(); ++k )
            if ( slotStill[k] )
                p.probe->notes.push_back( "view\t" + slotText[k] );
        for ( const auto &kv : verdict )
            if ( kv.second.back() == 'z' )
                p.probe->notes.push_back( "view\t" + kv.first );
        if ( !known )
            for ( const std::vector<modscan::Literal> *of : { &lits, &corners } )
                if ( !of->empty() ) // a scene without a vertex stage of its own has no second scan
                    for ( const std::pair<int, int> &r : ( of == &lits ? scan : *shape ).rivals( *of ) )
                        p.probe->notes.push_back( "rival\t" + slotText[static_cast<size_t>( r.first )] + "\t"
                                                  + slotText[static_cast<size_t>( r.second )] );
    }
    else
    {
        std::ostringstream o;
        o << "modscan " << p.hash << "\n";
        for ( const auto &kv : verdict )
            o << "knob " << kv.first << " " << kv.second << "\n";
        for ( size_t k = 0; k < slotText.size(); ++k )
            o << ( slotStill[k] ? "still " : "slot " ) << slotText[k] << "\n";
        // (by a rename: another entry of the same shader may read it at this moment)
        QSaveFile to( QString::fromLocal8Bit( ( file + ".scan" ).c_str() ) );
        if ( to.open( QIODevice::WriteOnly ) )
        {
            to.write( o.str().c_str(), static_cast<qint64>( o.str().size() ) );
            to.commit();
        }
    }
}

void EffectShader::adoptModulation( const ModPlanS &p ) const
{
    m_modOwn = p.own;
    if ( p.idle )
        return;
    if ( p.probe )
        m_probe = p.probe;
    const placeprobe::KnownS       *known = p.known;
    const bool                      probing = p.probing, feedback = p.feedback;
    const std::vector<std::string> &names = p.names, &slotText = p.slotText;
    for ( size_t k = 0; k < names.size(); ++k )
    {
        placeprobe::KnownS::KnobS way;
        way.way = 0.9f;
        const std::string &v = p.verdict.at( names[k] );
        bool               free = v.rfind( "cont", 0 ) == 0;
        way.still = feedback || ( !known && v.back() == 'z' );
        if ( known )
        {
            const auto measured = known->knobs.find( names[k] );
            free = measured != known->knobs.end();
            if ( free )
                way = measured->second;
        }
        else if ( probing )
            free = v.rfind( "time", 0 ) != 0;
        if ( free )
        {
            m_modKnobs.push_back( p.cand[k] );
            m_modKnobWay.push_back( way );
        }
    }
    if ( p.moves )
    {
        m_modFile = p.file;
        if ( p.shapes )
            m_modShape = p.shapeFile;
        m_modConsts = static_cast<int>( slotText.size() );
        m_modConstWay.assign( slotText.size(), placeprobe::KnownS::NumberS() );
        for ( size_t k = 0; k < slotText.size(); ++k )
        {
            placeprobe::KnownS::NumberS &n = m_modConstWay[k];
            n.way = 0.45f;
            if ( known && k < known->numbers.size() )
                n = known->numbers[k];
            else
                n.still = p.slotStill[k] != 0;
        }
        m_modConstText = slotText;
    }
}

void EffectShader::prepareModulation() const
{
    // (switched off, nothing is decided: it may be switched on later)
    if ( m_modPrepared || !M_ModOn )
        return;
    if ( m_modPlan ) // the thread has it: it is due now
        aheadThread().waitForDone();
    else
    {
        m_modPlan = planModulation();
        if ( m_modPlan )
            settleModulation( *m_modPlan );
    }
    m_modPrepared = true;
    if ( m_modPlan )
        adoptModulation( *m_modPlan );
    m_modPlan.reset();
}

bool EffectShader::prepareAhead() const
{
    if ( prepared() )
        return true;
    if ( !m_modPlan )
    {
        const std::shared_ptr<ModPlanS> plan = planModulation();
        if ( !plan )
        {
            prepareModulation(); // nothing to look at
            return true;
        }
        m_modPlan = plan;
        aheadThread().start( [plan]
        { settleModulation( *plan ); } );
        return false;
    }
    if ( !m_modPlan->judged )
        return false;
    m_modPrepared = true;
    adoptModulation( *m_modPlan );
    m_modPlan.reset();
    return true;
}

bool EffectShader::partsAhead( bool all ) const
{
    return m_compileFile.empty()
           || ChainPasses::ahead( ChainSource::of( m_fragmentShaderFilename, m_compileFile ), all );
}

void EffectShader::loadParts() const
{
    if ( !m_compileFile.empty() )
        ChainPasses::loadNext( ChainSource::of( m_fragmentShaderFilename, m_compileFile ) );
}

ProgramFiles EffectShader::programFiles() const
{
    return { fragmentFile(), "", "", "", "" };
}

void EffectShader::forgetModulation()
{
    if ( m_modPlan ) // the thread writes this scene's files
        aheadThread().waitForDone();
    m_modPlan.reset();
    m_modPrepared = m_modWired = false;
    m_modFile.clear();
    m_modShape.clear();
    m_modConsts = m_modConstsOn = 0;
    m_modConstWay.clear();
    m_modConstText.clear();
    m_modKnobs.clear();
    m_modKnobWay.clear();
    m_modKnobLoc.clear();
    m_modKnobX.clear();
    std::fill( std::begin( m_modConstNow ), std::end( m_modConstNow ), 0.f );
    m_modProg = 0;
    m_modConstLoc = -1;
    m_audition = AuditionS();
}

void EffectShader::locateModulation()
{
    if ( m_modProg == m_shProgId )
        return;
    m_modProg = m_shProgId;
    m_modConstLoc = m_modConsts ? glGetUniformLocation( m_shProgId, "kmodC_" ) : -1;
    m_modKnobLoc.assign( m_modKnobs.size(), -1 );
    for ( size_t k = 0; k < m_modKnobs.size(); ++k )
        m_modKnobLoc[k] =
            glGetUniformLocation( m_shProgId, m_uniforms[static_cast<size_t>( m_modKnobs[k] )]->getName().c_str() );
}

void EffectShader::uploadModulation() const
{
    for ( size_t k = 0; k < m_modKnobX.size() && k < m_modKnobLoc.size(); ++k )
    {
        if ( m_modKnobLoc[k] < 0 )
            continue;
        const Uniform *u = m_uniforms[static_cast<size_t>( m_modKnobs[k] )];
        float          lo, hi;
        u->floatRange( lo, hi );
        const float v = u->snapshotValue() + m_modKnobX[k] * 0.5f * ( hi - lo );
        glUniform1f( m_modKnobLoc[k], std::clamp( v, std::min( lo, hi ), std::max( lo, hi ) ) );
    }
    if ( m_modConstLoc >= 0 )
        glUniform1fv( m_modConstLoc, m_modConsts, m_modConstNow );
}

void EffectShader::restModulation()
{
    if ( m_modConsts == 0 && m_modKnobs.empty() )
        return;
    locateModulation();
    const float dt = std::clamp( m_lastSceneTime - m_modLastT, 0.f, 0.1f ), left = std::exp( -4.f * dt );
    m_modLastT = m_lastSceneTime;
    m_modWired = false; // switched on again it is wired anew, and what is left then goes on dying away
    const auto rest = [left]( float x )
    { return std::fabs( x ) < 2e-4f ? 0.f : x * left; };
    for ( float &c : m_modConstNow )
        c = rest( c );
    for ( float &x : m_modKnobX )
        x = rest( x );
    // (every frame: a program keeps what it was given last, and two entries may share one)
    uploadModulation();
}

void EffectShader::applyModulation( const AudioFeatures &f )
{
    if ( M_FreezeTime >= 0.f || m_shProgId == 0 || placeprobe::file() )
        return;
    if ( !M_ModOn )
    {
        restModulation();
        return;
    }
    prepareModulation();
    const int knobs = static_cast<int>( m_modKnobs.size() );
    if ( knobs + m_modConsts == 0 )
        return;
    const float now = m_lastSceneTime;
    if ( !m_modWired )
    {
        // (built while the modulation was switched off, the program has no numbers to move: outdated())
        m_modProg = 0;
        locateModulation();
        m_modConstsOn = m_modConstLoc >= 0 ? m_modConsts : 0;
        std::copy( std::begin( m_modConstNow ), std::end( m_modConstNow ), std::begin( m_modConstLeft ) );
        m_modKnobLeft = m_modKnobX;
        m_modKnobLeft.resize( m_modKnobs.size(), 0.f );
        modulation::Rng rng;
        rng.s = m_modSeed;
        const float amount = std::clamp( M_ModAmount * M_ModUser, 0.f, 2.f );
        // the drift keeps to the best numbers; the music tries them all (startAudition())
        m_modPatch.wire( rng, knobs, std::min( m_modConstsOn, ModDriftSlots ), amount );
        m_modBank.reset( m_modSeed * 2654435761u + 1u, M_ModRate );
        startAudition();
        m_modWired = true;
        m_modLastT = m_modStart = now;
        static const bool Log = getenv( "KALEIDO_MOD_LOG" ) != nullptr || getenv( "KALEIDO_SEED" ) != nullptr;
        if ( Log && !m_modPatch.routes.empty() )
            fprintf( stderr, "MOD %s: %s\n", fragmentName(), modInfo().c_str() );
    }
    if ( m_modPatch.routes.empty() && !m_audition.on )
        return;
    modulation::MusicIn m;
    m.arousal = f.arousal;
    m.swell = f.swell;
    m.level = f.overallLevel;
    m.centroid = f.spectralCentroid;
    m.chromaHue = f.chromaHue;
    m.presence = f.musicPresence;
    m.section = f.sectionCount;
    const float dt = std::max( 0.f, now - m_modLastT );
    m_modBank.step( dt, m );
    m_modLastT = now;
    locateModulation();
    if ( m_audition.on )
    {
        const int wired = m_musicPatch.wirings();
        m_musicPatch.step( *M_Voices, f, dt );
        static const bool LogMusic = getenv( "KALEIDO_MOD_LOG" ) != nullptr;
        if ( LogMusic && m_musicPatch.wirings() != wired )
            fprintf( stderr, "MUSIC %s at %.2f s: %s\n", fragmentName(), now, musicInfo().c_str() );
    }
    // The drift, each place in proportion to its way.  Where the music plays a place, less of it is left: two hands on
    // one knob blur what the music says.  KALEIDO_MOD_DRIFT=0: none, to measure what the music does alone.
    static const float Drift = getenv( "KALEIDO_MOD_DRIFT" ) ? strtof( getenv( "KALEIDO_MOD_DRIFT" ), nullptr ) : 1.f;
    const float        ramp = m_modPatch.ramp( now - m_modStart );
    float              consts[ModSlots] = {};
    m_modKnobX.assign( m_modKnobs.size(), 0.f );
    m_modKnobRoom.assign( m_modKnobs.size(), 0.f );
    for ( const modulation::Route &ro : m_modPatch.routes )
    {
        const size_t t = static_cast<size_t>( std::max( ro.target, 0 ) );
        // (the places in the order of startAudition(): the constants, then the knobs)
        const int   p = !m_audition.on ? -1 : ro.isConst ? ro.target
                                                         : m_modConstsOn + ro.target;
        const float depth = Drift * ro.depth * ramp * ( 1.f - 0.6f * m_musicPatch.taken( p ) ),
                    x = ro.sign * m_modBank.out( ro.family, ro.channel ) * depth;
        if ( ro.isConst && t < m_modConstWay.size() && t < ModSlots )
            consts[t] = x * m_modConstWay[t].way / 0.45f;
        else if ( !ro.isConst && t < m_modKnobX.size() )
        {
            m_modKnobX[t] = x * m_modKnobWay[t].way / 0.9f;
            m_modKnobRoom[t] = std::fabs( depth ) * m_modKnobWay[t].way / 0.9f;
        }
    }
    // The music (MusicPatch.h), and how far the two may go together, with what was left when it was wired.
    const float left = std::exp( -4.f * std::min( dt, 0.1f ) );
    for ( int k = 0; k < m_modConstsOn && k < ModSlots; ++k )
    {
        const float way = m_modConstWay[static_cast<size_t>( k )].way;
        consts[k] += m_audition.on ? m_musicPatch.at( k, *M_Voices ) : 0.f;
        m_modConstLeft[k] *= left;
        m_modConstNow[k] = musicpatch::softly( consts[k] + m_modConstLeft[k], way );
    }
    for ( size_t k = 0; k < m_modKnobX.size(); ++k )
    {
        // A knob rolled at the end of its range, or beside a place where the picture jumps, makes room first: the
        // whole swing fits in, and no movement is cut off.
        const int p = m_modConstsOn + static_cast<int>( k );
        if ( m_audition.on )
        {
            m_modKnobX[k] += m_musicPatch.at( p, *M_Voices );
            m_modKnobRoom[k] += m_musicPatch.swing( p, *M_Voices );
        }
        const float rest = knobRest( k, m_modKnobRoom[k] );
        m_modKnobLeft[k] *= left;
        m_modKnobX[k] = rest - knobAt( k ) + musicpatch::softly( m_modKnobX[k], m_modKnobRoom[k] ) + m_modKnobLeft[k];
    }
    uploadModulation();
}

float EffectShader::knobAt( size_t k ) const
{
    const Uniform *u = m_uniforms[static_cast<size_t>( m_modKnobs[k] )];
    float          lo, hi;
    u->floatRange( lo, hi );
    return std::clamp( 2.f * ( u->snapshotValue() - lo ) / std::max( hi - lo, 1e-6f ) - 1.f, -1.f, 1.f );
}

float EffectShader::knobRest( size_t k, float &need ) const
{
    return m_modKnobWay[k].rest( knobAt( k ), need );
}

void EffectShader::startAudition()
{
    m_audition = AuditionS();
    const float amount = std::clamp( M_ModAmount * M_ModUser * M_MusicPlay, 0.f, 2.f );
    m_musicPatch.start( m_modSeed * 1597334677u + 3u, amount );
    // The scenes themselves; an overlay or a transition keeps to the drift.
    if ( !M_Voices || amount <= 0.f
         || ( body() == FLAT
              && ( !plainFragment() || m_fragmentShaderFilename.find( "Scene2D" ) == std::string::npos ) ) )
        return;
    AuditionS &a = m_audition;
    for ( int k = 0; k < m_modConstsOn; ++k )
    {
        const placeprobe::KnownS::NumberS &n = m_modConstWay[static_cast<size_t>( k )];
        musicpatch::PlaceS                 p;
        p.index = k;
        p.isConst = true;
        p.most = n.way;
        p.still = n.still;
        p.effect.vis = n.vis; // the most it did in the measuring run: what may come
        p.effect.disp = n.disp;
        p.effect.whole = n.carry;
        p.effect.gain = n.gain;
        p.shows = 0.f;
        p.sure = 0.f; // (its way has to be tried first)
        a.places.push_back( p );
    }
    for ( size_t k = 0; k < m_modKnobs.size(); ++k )
    {
        musicpatch::PlaceS p;
        p.index = static_cast<int>( k );
        p.most = std::min( m_modKnobWay[k].way, 0.8f );
        knobRest( k, p.most );
        p.still = m_modKnobWay[k].still;
        p.shows = 0.f;
        p.sure = 0.f;
        a.places.push_back( p );
    }
    for ( size_t k = a.places.size(); k > 0; --k )
        if ( !a.places[k - 1].still )
        {
            LookPairS l;
            l.place = static_cast<int>( k ) - 1;
            a.todo.push_back( l );
        }
    a.on = !a.todo.empty();
}

float EffectShader::movePlace( const musicpatch::PlaceS &p, float x, int side, bool farthest ) const
{
    const size_t i = static_cast<size_t>( p.index );
    const float  by = static_cast<float>( side ) * x;
    if ( p.isConst )
    {
        float c[ModSlots];
        std::copy( std::begin( m_modConstNow ), std::end( m_modConstNow ), std::begin( c ) );
        c[i] = farthest ? by : c[i] + by;
        if ( m_modConstLoc >= 0 )
            glUniform1fv( m_modConstLoc, m_modConsts, c );
        return by;
    }
    float       need = x;
    const float from = std::clamp( farthest ? knobRest( i, need ) : knobAt( i ) + m_modKnobX[i], -1.f, 1.f ),
                to = std::clamp( from + by, -1.f, 1.f );
    float       lo, hi;
    m_uniforms[static_cast<size_t>( m_modKnobs[i] )]->floatRange( lo, hi );
    if ( m_modKnobLoc[i] >= 0 )
        glUniform1f( m_modKnobLoc[i], lo + 0.5f * ( hi - lo ) * ( 1.f + to ) );
    return to - from;
}

void EffectShader::stepAudition()
{
    AuditionS &a = m_audition;
    // (switched off in the menu while the scene runs: nothing moves the places any more, so nothing may put them back)
    if ( !M_ModOn || !a.on || !m_modWired || m_modProg != m_shProgId || m_modKnobX.size() != m_modKnobs.size() )
        return;
    // A scene that builds up from black shows nothing at first.
    if ( m_lastSceneTime - m_modStart < 1.f )
        return;
    ++a.frame;
    if ( a.begun && a.todo.empty() && a.flying.empty() && m_lastSceneTime >= a.again )
    {
        // Again, one place after the other, every second time one that plays: the photo, the music and the scene's own
        // course change what a place does.
        const bool plays = ++a.turn & 1;
        const int  n = static_cast<int>( a.places.size() );
        int       &at = plays ? a.nextPlayed : a.next;
        for ( int k = 0; k < n && a.todo.empty(); ++k )
        {
            at = ( at + 1 ) % n;
            if ( a.places[static_cast<size_t>( at )].still || ( plays && m_musicPatch.taken( at ) <= 0.f ) )
                continue;
            LookPairS l;
            l.place = at;
            a.todo.push_back( l );
        }
        a.again = m_lastSceneTime + 2.f;
    }
    // (the oldest first: the ring of buffers goes round, and two scenes in their first looks would take each other's)
    if ( !a.flying.empty() && a.frame - a.flying.front().frame >= Audition::Age )
        judgeLookPair();
    else if ( !a.todo.empty() )
    {
        LookPairS l = a.todo.back();
        a.todo.pop_back();
        const musicpatch::PlaceS &p = a.places[static_cast<size_t>( l.place )];
        const float x = l.deep ? musicpatch::Patch::reach( musicpatch::SLOW, p, true ) : ( p.isConst ? 0.012f : 0.03f );
        Audition::StateS          s;
        l.pair = Audition::begin( s );
        glUniform2f( m_texSizeRcpUni, static_cast<float>( Audition::W ), static_cast<float>( Audition::H ) );
        const auto paint = [this]
        { paintBench( false ); };
        const float up = movePlace( p, x, 1, l.deep );
        Audition::shoot( l.pair, 0, paint );
        const float down = movePlace( p, x, -1, l.deep );
        Audition::shoot( l.pair, 1, paint );
        if ( l.deep ) // (with where it rests, at the same moment: what the ends are compared with)
        {
            movePlace( p, x, 0, true );
            Audition::shoot( l.pair, 2, paint );
        }
        movePlace( p, 0.f, 0, false );
        glUniform2f( m_texSizeRcpUni, static_cast<float>( m_width ), static_cast<float>( m_height ) );
        Audition::end( s );
        l.step = 0.5f * ( up - down );
        l.frame = a.frame;
        a.flying.push_back( l );
    }
}

void EffectShader::judgeLookPair()
{
    AuditionS      &a = m_audition;
    const LookPairS l = a.flying.front();
    a.flying.erase( a.flying.begin() );
    musicpatch::PlaceS       &p = a.places[static_cast<size_t>( l.place )];
    static std::vector<float> s_rgba; // one for all scenes: a scene stays in memory long after it was shown
    if ( !Audition::read( l.pair, l.deep ? 3 : 2, s_rgba ) )
        a.todo.push_back( l ); // its buffer went to another scene: once more
    else
    {
        constexpr size_t One = static_cast<size_t>( Audition::ReadW ) * Audition::ReadH * 4;
        const float     *up = s_rgba.data(), *down = up + One;
        bool             dark = false;
        if ( !l.deep )
            p.look( l.step > 1e-4f ? musicpatch::measure( up, down, Audition::ReadW, Audition::ReadH, l.step )
                                   : musicpatch::EffectS() );
        else
            // As far as the music may take it: a place that empties the picture there may go half as far.
            switch ( musicpatch::tried( up, down, down + One, Audition::ReadW, Audition::ReadH ) )
            {
                case musicpatch::HOLDS:
                    p.sure = std::max( p.sure, l.step );
                    if ( l.step < 0.8f * musicpatch::Patch::reach( musicpatch::SLOW, p, true ) )
                        p.most = std::min( p.most, l.step ); // (there was no more room)
                    break;
                case musicpatch::EMPTIES:
                    p.most = std::min( p.most, 0.5f * l.step );
                    p.sure = std::min( p.sure, p.most );
                    break;
                default:
                    dark = true; // (the next look at it asks for another try)
            }
        // (tried again whenever it may go farther than it was tried)
        if ( !dark && musicpatch::Patch::reach( musicpatch::SLOW, p, true ) > 1.25f * p.sure + 1e-3f )
        {
            LookPairS d = l;
            d.deep = true;
            a.todo.insert( a.todo.begin(), d );
        }
        if ( a.begun )
            m_musicPatch.setPlace( l.place, p );
    }
    if ( a.begun || !a.todo.empty() || !a.flying.empty() )
        return;
    a.begun = true;
    a.again = m_lastSceneTime + 2.f;
    m_musicPatch.setPlaces( a.places, m_modOwn );
    static const bool Log = getenv( "KALEIDO_MOD_LOG" ) != nullptr;
    if ( Log )
        for ( const musicpatch::PlaceS &q : a.places )
            fprintf(
                stderr,
                "PLACE %s %s: shows %.2f, moves %.3f, as a whole %.2f by %.3f, light %.2f by %.2f, most %.2f%s\n",
                fragmentName(),
                q.isConst
                    ? m_modConstText[static_cast<size_t>( q.index )].c_str()
                    : m_uniforms[static_cast<size_t>( m_modKnobs[static_cast<size_t>( q.index )] )]->getName().c_str(),
                q.effect.vis, q.effect.disp, q.effect.glob, q.effect.whole, q.effect.light, q.effect.gain, q.most,
                q.still ? ", still" : "" );
}

void EffectShader::paintBench( bool )
{
    glDrawArrays( GL_TRIANGLES, 0, 3 );
}

void EffectShader::probePlaces()
{
    if ( !m_probe || !m_glReady || m_shProgId == 0 || m_modFile.empty()
         || ( body() == FLAT && m_fragmentShaderFilename.find( "Scene2D" ) == std::string::npos )
         || ++m_probeDraws < 25 )
        return;
    placeprobe::SceneS &s = *m_probe;
    s.name = fragmentName();
    s.prog = m_shProgId;
    s.size = m_texSizeRcpUni;
    s.solid = body() != FLAT;
    s.paint = [this]( bool values )
    { paintBench( values ); };
    s.build = [this]( float t, float progress )
    { buildBench( t, progress ); };
    s.numbers = m_modConstText;
    for ( const placeprobe::KnownS::NumberS &n : m_modConstWay )
        s.ways.push_back( n.way );
    for ( size_t k = 0; k < m_modKnobs.size(); ++k )
    {
        const Uniform            *u = m_uniforms[static_cast<size_t>( m_modKnobs[k] )];
        placeprobe::SceneS::KnobS o;
        u->floatRange( o.lo, o.hi );
        o.name = u->getName();
        o.known = m_modKnobWay[k];
        s.knobs.push_back( o );
    }
    // A scene with a switch (a knob that is no float) has several faces, and a number may show in one of them only.
    s.looks = std::any_of( m_uniforms.begin(), m_uniforms.end(), []( const Uniform *u )
    {
        float lo, hi;
        return !u->floatRange( lo, hi );
    } )
                  ? 5
                  : 3;
    s.roll = [this, &s]()
    {
        for ( Uniform *u : m_uniforms )
        {
            u->resetParameters();
            u->setUniform();
        }
        for ( size_t k = 0; k < s.knobs.size(); ++k )
            s.knobs[k].at = knobAt( k );
    };
    if ( placeprobe::proving() )
        placeprobe::prove( s );
    else
        placeprobe::measure( s );
    glUniform2f( m_texSizeRcpUni, static_cast<float>( m_width ), static_cast<float>( m_height ) );
    m_probe.reset(); // once is enough
}

std::string EffectShader::modInfo() const
{
    std::string s;
    for ( const modulation::Route &ro : m_modPatch.routes )
    {
        if ( !s.empty() )
            s += ", ";
        char d[64];
        if ( ro.isConst )
        {
            const std::string what = ro.target < static_cast<int>( m_modConstText.size() )
                                         ? m_modConstText[static_cast<size_t>( ro.target )]
                                         : std::string( "?" );
            snprintf( d, sizeof d, " (+-%.0f %%)", 100.f * ro.depth );
            s += "const " + what + " <- " + modulation::familyName( ro.family ) + "." + std::to_string( ro.channel )
                 + d;
        }
        else
        {
            const int k = m_modKnobs[static_cast<size_t>( ro.target )];
            snprintf( d, sizeof d, " (%.0f %% of half its range)", 100.f * ro.depth );
            s += "knob " + m_uniforms[static_cast<size_t>( k )]->getName() + " <- "
                 + modulation::familyName( ro.family ) + "." + std::to_string( ro.channel ) + d;
        }
    }
    return s;
}

std::string EffectShader::musicInfo() const
{
    std::string s;
    for ( const musicpatch::RouteS &r : m_musicPatch.routes() )
    {
        if ( !r.on || r.place >= static_cast<int>( m_musicPatch.places().size() ) )
            continue;
        const musicpatch::PlaceS &p = m_musicPatch.places()[static_cast<size_t>( r.place )];
        const size_t              i = static_cast<size_t>( p.index );
        char                      d[64];
        snprintf( d, sizeof d, " (%.3f, calm %.3f)", r.sign * r.aim[0], r.sign * r.aim[1] );
        s += ( s.empty() ? "" : ", " ) + std::string( musicpatch::voice( r.voice ).name ) + " -> "
             + ( p.isConst ? "const " + ( i < m_modConstText.size() ? m_modConstText[i] : std::string( "?" ) )
                           : "knob " + m_uniforms[static_cast<size_t>( m_modKnobs[i] )]->getName() )
             + d;
    }
    return s;
}

void EffectShader::setGradeModes( const std::string &list )
{
    m_gradeModes.clear();
    size_t a = 0;
    while ( a <= list.size() )
    {
        size_t b = list.find( ',', a );
        if ( b == std::string::npos )
            b = list.size();
        std::string w = list.substr( a, b - a );
        w.erase( 0, w.find_first_not_of( " \t" ) );
        w.erase( w.find_last_not_of( " \t" ) + 1 );
        if ( w == "fade" )
            m_gradeModes.push_back( 1 );
        else if ( w == "grey" )
            m_gradeModes.push_back( 2 );
        else if ( w == "sepia" )
            m_gradeModes.push_back( 3 );
        a = b + 1;
    }
    // The very first activation after loading does not pass through
    // resetParameters(), so roll the first grade here.
    m_gradeMode = m_gradeModes.empty() ? 0 : m_gradeModes[rand() % m_gradeModes.size()];
}

bool EffectShader::usesSceneLod()
{
    if ( m_usesSceneLod < 0 )
    {
        m_usesSceneLod = 0;
        if ( !m_fragmentShaderFilename.empty() )
        {
            const std::string src = textFileRead( m_fragmentShaderFilename.c_str() );
            m_usesSceneLod = callsWithFirstArg( src, "textureLod", "tex0" ) ? 1 : 0;
        }
    }
    return m_usesSceneLod == 1;
}

bool EffectShader::usesSceneDepth()
{
    if ( m_usesSceneDepth < 0 )
    {
        m_usesSceneDepth = 0;
        if ( !m_fragmentShaderFilename.empty() )
        {
            const std::string src = textFileRead( m_fragmentShaderFilename.c_str() );
            m_usesSceneDepth = src.find( "texDepth1" ) != std::string::npos ? 1 : 0;
        }
    }
    return m_usesSceneDepth == 1;
}

bool EffectShader::litMaterial()
{
    if ( m_solidBodies < 0 )
    {
        m_solidBodies = 0;
        if ( !m_fragmentShaderFilename.empty() )
        {
            const std::string src = textFileRead( m_fragmentShaderFilename.c_str() );
            m_solidBodies = src.find( "matFinish(" ) != std::string::npos ? 1 : 0;
        }
    }
    return m_solidBodies == 1;
}

bool EffectShader::showsSolidBodies()
{
    return isMeshScene() || litMaterial();
}

bool EffectShader::usesFrameParts()
{
    if ( m_usesFrameParts < 0 )
    {
        m_usesFrameParts = 0;
        if ( !m_fragmentShaderFilename.empty() )
        {
            const std::string src = textFileRead( m_fragmentShaderFilename.c_str() );
            m_usesFrameParts = src.find( "texPartsA" ) != std::string::npos ? 1 : 0;
        }
    }
    return m_usesFrameParts == 1;
}

bool EffectShader::usesMandelbrot()
{
    if ( !m_glReady )
        return false;
    if ( m_usesMandelbrot < 0 )
        m_usesMandelbrot = ( m_shProgId != 0 && glGetUniformLocation( m_shProgId, "texMandelbrot" ) >= 0 ) ? 1 : 0;
    return m_usesMandelbrot == 1;
}

bool EffectShader::usesState()
{
    if ( !m_glReady || m_shProgId == 0 )
        return false;
    if ( m_usesState >= 0 && m_stateUsesProg == m_shProgId )
        return m_usesState == 1;
    m_stateUsesProg = m_shProgId;
    m_stateTexUni = glGetUniformLocation( m_shProgId, "texState" );
    m_statePassUni = glGetUniformLocation( m_shProgId, "statePass" );
    m_stateFrameUni = glGetUniformLocation( m_shProgId, "stateFrame" );
    m_stateResUni = glGetUniformLocation( m_shProgId, "stateRes" );
    m_stateFracUni = glGetUniformLocation( m_shProgId, "stateFrac" );
    m_statePrevUni = glGetUniformLocation( m_shProgId, "texStatePrev" );
    m_usesState = ( m_stateTexUni >= 0 && m_statePassUni >= 0 ) ? 1 : 0;
    if ( m_usesState == 1 )
    {
        // "// @state W H RATE [32] [warm N]" in the fragment source: the field's size, its steps per second, its
        // precision, and how many steps it takes before it is first seen
        int         w = 0, h = 0, bits = 16, warm = 0;
        float       rate = 60.f;
        std::string src = textFileRead( m_fragmentShaderFilename.c_str() );
        size_t      at = src.find( "// @state " );
        if ( at != std::string::npos )
        {
            sscanf( src.c_str() + at + 10, "%d %d %f %d", &w, &h, &rate, &bits );
            const std::string line = src.substr( at, src.find( '\n', at ) - at );
            const size_t      word = line.find( " warm " );
            if ( word != std::string::npos )
                sscanf( line.c_str() + word + 6, "%d", &warm );
        }
        m_stateWarm = warm < 0 ? 0 : ( warm > 1024 ? 1024 : warm );
        w = w > 0 ? w : ( m_width > 1 ? m_width / 2 : 640 );
        h = h > 0 ? h : ( m_height > 1 ? m_height / 2 : 360 );
        if ( w != m_stateW || h != m_stateH || ( bits == 32 ) != m_stateF32 )
        {
            if ( m_stateTex[0] )
                glDeleteTextures( 2, m_stateTex );
            m_stateTex[0] = m_stateTex[1] = 0;
            m_stateReset = true;
        }
        m_stateW = w;
        m_stateH = h;
        m_stateF32 = bits == 32;
        m_stateRate = rate > 0.f ? rate : 60.f;
    }
    return m_usesState == 1;
}

void EffectShader::stepState()
{
    if ( !m_stateTex[0] )
    {
        glGenTextures( 2, m_stateTex );
        for ( GLuint t : m_stateTex )
        {
            glBindTexture( GL_TEXTURE_2D, t );
            glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR );
            glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR );
            glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_REPEAT );
            glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_REPEAT );
            glTexImage2D( GL_TEXTURE_2D, 0, m_stateF32 ? GL_RGBA32F : GL_RGBA16F, m_stateW, m_stateH, 0, GL_RGBA,
                          GL_FLOAT, nullptr );
        }
        glBindTexture( GL_TEXTURE_2D, 0 );
        if ( !m_stateFbo )
            glGenFramebuffers( 1, &m_stateFbo );
        m_stateReset = true;
    }
    // How many steps this frame: the field runs on sceneTime (the export's frame clock in a video export), so its
    // pace does not depend on the frame rate; a second draw at the same moment (stereo) steps nothing.
    int steps = 0;
    if ( m_stateReset )
    {
        m_stateReset = false;
        m_stateFrame = 0.f;
        m_stateAcc = 0.f;
        m_stateLastT = m_lastSceneTime;
        steps = 1 + m_stateWarm; // the seed, and what a curtain needs to hang full
    }
    else
    {
        float dt = m_lastSceneTime - m_stateLastT;
        m_stateLastT = m_lastSceneTime;
        if ( M_FixedDt >= 0.f )
            dt = M_FixedDt; // a comparison run: fixed steps until the frame freezes, the same in every run
        else if ( dt < 0.f || M_Frozen )
            dt = 0.f;
        else if ( M_TimeRate < StateHoldRate )
        {
            // The music holds its breath and the picture with it: the field stands still too (taken at a twentieth
            // of the pace, its steps came one in five frames and the held picture twitched -- 04.12.2026).  What it
            // has gathered toward its next step is kept, not dropped: the shown field is interpolated between the
            // last two steps by that fraction (stateFrac, gen.py's stLin), and dropping it set the picture back to
            // the step before in one frame -- GreenbergHastingsWaves jumped by 14.1 at a stop of the music once the
            // freeze was eased in (05.12.2026).
            dt = 0.f;
        }
        if ( dt > 0.25f )
            dt = 1.f / 60.f; // back from a pause: no catch-up
        m_stateAcc += dt * m_stateRate;
        steps = static_cast<int>( m_stateAcc );
        m_stateAcc -= static_cast<float>( steps );
        // at most 8 steps a frame for a field of 512K cells, more for small fields (a 96 x 96 sandpile: 64)
        const int cells = m_stateW * m_stateH > 1 ? m_stateW * m_stateH : 1;
        const int cap = 4194304 / cells < 8 ? 8 : ( 4194304 / cells > 64 ? 64 : 4194304 / cells );
        if ( steps > cap )
            steps = cap;
    }
    if ( steps > 0 )
    {
        GLint fbo = 0, vp[4];
        glGetIntegerv( GL_FRAMEBUFFER_BINDING, &fbo );
        glGetIntegerv( GL_VIEWPORT, vp );
        const GLboolean blend = glIsEnabled( GL_BLEND ), depth = glIsEnabled( GL_DEPTH_TEST );
        glDisable( GL_BLEND );
        glDisable( GL_DEPTH_TEST );
        glBindFramebuffer( GL_FRAMEBUFFER, m_stateFbo );
        glViewport( 0, 0, m_stateW, m_stateH );
        glUniform1i( m_statePassUni, 1 );
        glUniform2f( m_texSizeRcpUni, static_cast<float>( m_stateW ), static_cast<float>( m_stateH ) );
        if ( m_stateResUni >= 0 )
            glUniform2f( m_stateResUni, static_cast<float>( m_stateW ), static_cast<float>( m_stateH ) );
        glUniform1i( m_stateTexUni, StateUnit );
        extern GLuint fullscreenVAO();
        glBindVertexArray( fullscreenVAO() );
        for ( int i = 0; i < steps; ++i )
        {
            glFramebufferTexture2D( GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, m_stateTex[1 - m_stateCur],
                                    0 );
            glActiveTexture( GL_TEXTURE0 + StateUnit );
            glBindTexture( GL_TEXTURE_2D, m_stateTex[m_stateCur] );
            glActiveTexture( GL_TEXTURE0 );
            if ( m_stateFrameUni >= 0 )
                glUniform1f( m_stateFrameUni, m_stateFrame );
            glDrawArrays( GL_TRIANGLES, 0, 3 );
            m_stateCur = 1 - m_stateCur;
            m_stateFrame += 1.f;
        }
        glBindVertexArray( 0 );
        glBindFramebuffer( GL_FRAMEBUFFER, static_cast<GLuint>( fbo ) );
        glViewport( vp[0], vp[1], vp[2], vp[3] );
        if ( blend )
            glEnable( GL_BLEND );
        if ( depth )
            glEnable( GL_DEPTH_TEST );
        glUniform2f( m_texSizeRcpUni, static_cast<float>( m_width ), static_cast<float>( m_height ) );
    }
    glUniform1i( m_statePassUni, 0 );
    glUniform1i( m_stateTexUni, StateUnit );
    if ( m_stateResUni >= 0 )
        glUniform2f( m_stateResUni, static_cast<float>( m_stateW ), static_cast<float>( m_stateH ) );
    if ( m_stateFrameUni >= 0 )
        glUniform1f( m_stateFrameUni, m_stateFrame );
    if ( m_stateFracUni >= 0 )
        glUniform1f( m_stateFracUni, m_stateAcc );
    glActiveTexture( GL_TEXTURE0 + StateUnit );
    glBindTexture( GL_TEXTURE_2D, m_stateTex[m_stateCur] );
    if ( m_statePrevUni >= 0 )
    {
        // The ping-pong's other texture holds the field one step before the newest (02.12.2026).
        glUniform1i( m_statePrevUni, StatePrevUnit );
        glActiveTexture( GL_TEXTURE0 + StatePrevUnit );
        glBindTexture( GL_TEXTURE_2D, m_stateTex[1 - m_stateCur] );
    }
    glActiveTexture( GL_TEXTURE0 );
}

void EffectShader::ensureBakeProg()
{
    if ( m_bakeTried )
        return;
    m_bakeTried = true;

    if ( !glcoreHasCompute || !glTexImage3D || m_bakeCompFilename.empty() )
        return;

    m_bakeProg = setComputeShader( m_bakeCompFilename.c_str() ); // 0 on any failure (incl. missing file)
    if ( m_bakeProg == 0 )
        return;

    glGenTextures( 1, &m_bakeTex );
    glBindTexture( GL_TEXTURE_3D, m_bakeTex );
    glTexParameteri( GL_TEXTURE_3D, GL_TEXTURE_MIN_FILTER, GL_LINEAR );
    glTexParameteri( GL_TEXTURE_3D, GL_TEXTURE_MAG_FILTER, GL_LINEAR );
    glTexParameteri( GL_TEXTURE_3D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE );
    glTexParameteri( GL_TEXTURE_3D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE );
    glTexParameteri( GL_TEXTURE_3D, GL_TEXTURE_WRAP_R, GL_CLAMP_TO_EDGE );
    // RG32F: R = distance estimate, G = whatever per-texel extra scalar the
    // bake shader wants to carry through (e.g. an orbit-trap value for a
    // fractal's aura shading) -- the scene's own .comp decides what G means,
    // this class only owns the format and the texture's lifetime.
    glTexImage3D( GL_TEXTURE_3D, 0, GL_RG32F, BakeRes, BakeRes, BakeRes,
                  0, GL_RGBA, GL_FLOAT, nullptr );
    glBindTexture( GL_TEXTURE_3D, 0 );
    m_bakeFrame = BakeIntervalFrames; // bake on the very first draw, not one interval late
}

void EffectShader::stepBake( float time, const AudioFeatures &audio )
{
    ensureBakeProg();
    if ( m_bakeProg == 0 )
        return;

    // texBake always reads unit 33 -- set on the FRAGMENT program (already
    // current: draw() runs after enableShader()), not the compute one. Cheap
    // enough to just set every frame rather than adding a separate
    // once-per-recompile cache for one uniform.
    GLint l_tex_bake = glGetUniformLocation( m_shProgId, "texBake" );
    if ( l_tex_bake >= 0 )
        glUniform1i( l_tex_bake, 33 );

    // Re-bake only every BakeIntervalFrames frames: the bake shader itself
    // decides how much of its field is actually time-varying (typically a
    // slowly audio-morphed parameter, not the whole shape), so this interval
    // trades a small, usually imperceptible step in that drift for a large
    // reduction in how often the (comparatively expensive) bake pass runs.
    if ( ++m_bakeFrame < BakeIntervalFrames )
    {
        glActiveTexture( GL_TEXTURE0 + 33 );
        glBindTexture( GL_TEXTURE_3D, m_bakeTex );
        glActiveTexture( GL_TEXTURE0 );
        return;
    }
    m_bakeFrame = 0;

    glUseProgram( m_bakeProg );
    GLint lt = glGetUniformLocation( m_bakeProg, "time" );
    if ( lt >= 0 )
        glUniform1f( lt, time );
    GLint lk = glGetUniformLocation( m_bakeProg, "audioKick" );
    if ( lk >= 0 )
        glUniform1f( lk, audio.kickVis );
    GLint lb = glGetUniformLocation( m_bakeProg, "audioBass" );
    if ( lb >= 0 )
        glUniform1f( lb, audio.bassLevel );
    GLint la = glGetUniformLocation( m_bakeProg, "audioAdvance" );
    if ( la >= 0 )
        glUniform1f( la, audio.audioAdvance );
    // This scene's own per-activation params (e.g. a "speed_p" the fragment
    // shader ALSO reads to build its camera's own time-dependent rotation) --
    // without these, the bake shader's rotation phase can drift out of sync
    // with what the fragment shader's live camera math expects to see, since
    // both derive their own "t" from the same raw time but scaled by params
    // the compute program has no other way to know. Same by-name upload
    // Scene3DShader::runGenerator() uses for its generator.
    for ( unsigned int i = 0; i < m_uniforms.size(); ++i )
    {
        GLint l = glGetUniformLocation( m_bakeProg, m_uniforms[i]->getName().c_str() );
        if ( l >= 0 )
            glUniform1f( l, m_uniforms[i]->snapshotValue() );
    }

    glBindImageTexture( 0, m_bakeTex, 0, GL_TRUE, 0, GL_WRITE_ONLY, GL_RG32F );
    const int groups = ( BakeRes + 3 ) / 4; // matches the bake shaders' local_size 4x4x4
    glDispatchCompute( groups, groups, groups );
    glMemoryBarrier( GL_TEXTURE_FETCH_BARRIER_BIT );
    // Back to the scene's own program: draw() goes on to draw with whatever is current, and until 02.12.2026 that
    // was the compute program after every bake -- the draw failed and the frame stayed black (the jump screening of
    // that day: QuaternionicJulia4DFlight, 58 jump frames in 22 s).
    glUseProgram( m_shProgId );

    glActiveTexture( GL_TEXTURE0 + 33 );
    glBindTexture( GL_TEXTURE_3D, m_bakeTex );
    glActiveTexture( GL_TEXTURE0 );
}

bool EffectShader::usesShadow()
{
    if ( !m_glReady )
        return false;
    if ( m_usesShadow < 0 )
    {
        m_usesShadow = ( m_shProgId != 0 && glGetUniformLocation( m_shProgId, "texShadow" ) >= 0 ) ? 1 : 0;
        // A scene that has its shadow map as a variant (Tools/scenegen/patch_shadow3d.py) declares the knob
        // shadowMapP: the depth pass runs only while the rolled knob is above 0.  At 0 -- also with no preset
        // entry, the uniform's default -- the scene is drawn once, exactly as before.
        if ( m_usesShadow == 1 && glGetUniformLocation( m_shProgId, "shadowMapP" ) >= 0 )
            m_usesShadow = 2;
    }
    if ( m_usesShadow == 2 )
    {
        for ( const Uniform *u : m_uniforms )
            if ( u->getName() == "shadowMapP" )
                return u->snapshotValue() > 0.f;
        return false;
    }
    return m_usesShadow == 1;
}

bool EffectShader::usesShadow2()
{
    if ( !m_glReady )
        return false;
    if ( m_usesShadow2 < 0 )
        m_usesShadow2 = ( m_shProgId != 0 && glGetUniformLocation( m_shProgId, "texShadow2" ) >= 0 ) ? 1 : 0;
    return m_usesShadow2 == 1;
}

bool EffectShader::usesSpectro()
{
    if ( !m_glReady )
        return false;
    if ( m_usesSpectro < 0 )
        m_usesSpectro = ( m_shProgId != 0 && glGetUniformLocation( m_shProgId, "texSpectro" ) >= 0 ) ? 1 : 0;
    return m_usesSpectro == 1;
}

bool EffectShader::usesPhysarum()
{
    if ( !m_glReady )
        return false;
    if ( m_usesPhysarum < 0 )
        m_usesPhysarum = ( m_shProgId != 0 && glGetUniformLocation( m_shProgId, "texPhysarum" ) >= 0 ) ? 1 : 0;
    return m_usesPhysarum == 1;
}

// Which compute-FX sims does this shader want?  One bit per CfxKindE, resolved
// once per program: a shader opts in purely by DECLARING the sampler (same
// convention as texSim/texFluid above).  The sampler's texture unit is bound
// here too — sampler uniforms never change, so once per program is enough.
unsigned int EffectShader::cfxMask()
{
    if ( !m_glReady || m_shProgId == 0 )
        return 0;
    if ( m_cfxProg != m_shProgId )
    {
        m_cfxProg = m_shProgId;
        m_cfxMask = 0;
        // Save/restore GL_CURRENT_PROGRAM: this query can run mid-frame (first time
        // a shader is drawn), so binding this program to read+set its sampler units
        // must not leave some OTHER program active for the caller's next GL call.
        GLint prev = 0;
        glGetIntegerv( GL_CURRENT_PROGRAM, &prev );
        glUseProgram( m_shProgId );
        for ( int k = 0; k < CFX_COUNT; ++k )
        {
            GLint loc = glGetUniformLocation( m_shProgId, CfxInfoTable[k].sampler );
            if ( loc >= 0 )
            {
                m_cfxMask |= ( 1u << k );
                glUniform1i( loc, CfxInfoTable[k].unit );
            }
        }
        glUseProgram( static_cast<GLuint>( prev ) );
    }
    return m_cfxMask;
}
