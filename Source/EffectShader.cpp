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
#include "ComputeFX.h"
#include "FrameParts.h"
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
#include <sstream>
#include <QtCore/qdir.h>
#include <QtCore/QSet>
#include "PlatformQt.h"
#include <QtCore/qfileinfo.h>

#include <GL/GLU.h>

/**  Whether Engine/ChainPass holds a file of this name.
 *
 * @param file  The bare file name, e.g. "Final_ChainLab2D.frag". (in)
 *
 * @return
 *   True if it is there.
 *
 * One listing of the folder, read once, instead of an fopen() per preset entry: 8,400 at every start, nearly all
 * of them for files that do not exist.  Compared without case, as Windows does.
 **/
static bool chainPassHas( const std::string &file )
{
    static const QSet<QString> Names = []
    {
        QSet<QString> n;
        for ( const QString &f :
              QDir( Platform::assetPath( QString( "..\\Engine\\ChainPass" ) ) ).entryList( QDir::Files ) )
            n.insert( f.toLower() );
        return n;
    }();
    return Names.contains( QString::fromStdString( file ).toLower() );
}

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

    // A chain lab with a generated pass shader set runs its chain as passes
    // (runChainPasses) and compiles the small final shader instead of its
    // all-classes uber-shader (which the editor and the catalogue keep).
    {
        std::string s = filenameFragmentShader;
        size_t      a = s.find_last_of( "\\/" );
        std::string base = s.substr( a == std::string::npos ? 0 : a + 1 );
        size_t      d = base.rfind( ".frag" );
        if ( d != std::string::npos )
            base = base.substr( 0, d );
        const std::string fin = "..\\Engine\\ChainPass\\Final_" + base + ".frag";
        if ( M_ChainRunner && !getenv( "KALEIDO_NO_CHAINPASS" ) && chainPassHas( "Final_" + base + ".frag" ) )
        {
            m_compileFile = fin;
            const std::string t = textFileRead( m_compileFile.c_str() );
            if ( !t.empty() )
            {
                if ( const char *b = strstr( t.c_str(), "// @chainbake " ) )
                    m_chainBake = atoi( b + 14 );
                m_chain3D = strstr( t.c_str(), "// @chain3d" ) != nullptr;
            }
            if ( m_chain3D )
            {
                const std::string g = "..\\Engine\\ChainPass\\Geom_" + base + ".frag";
                m_geomSrc = textFileRead( g.c_str() );
                if ( m_geomSrc.empty() )
                    m_chain3D = false;
            }
        }
    }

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
    freeChainTextures();
    cleanShaderPrograms();
}

float                         EffectShader::M_DepthValid[2] = { 0.f, 0.f };
float                         EffectShader::M_ShadowPass = 0.f;
float                         EffectShader::M_ReviewSolo = 0.f;
bool                          EffectShader::M_ChainRunner = false;
bool                          EffectShader::M_Headless = false;
bool                          EffectShader::M_ExprLog = qEnvironmentVariableIsSet( "KALEIDO_EXPR_LOG" );
int                           EffectShader::M_ExprCompiled = 0;
float                         EffectShader::M_ChainScale = 1.f;
float                         EffectShader::M_CalmFadeMin = 0.f;
bool                          EffectShader::M_ModOn = false; // the editor and the tools: off; the show turns it on
float                         EffectShader::M_ModUser = 1.f;
float                         EffectShader::M_ModAmount = 1.f;
float                         EffectShader::M_ModRate = 1.f;
bool                          EffectShader::M_ChainSS = true;
float                         EffectShader::M_FreezeTime = -1.f;
bool                          EffectShader::M_Frozen = false;
float                         EffectShader::M_FixedDt = -1.f;
float                         EffectShader::M_TimeRate = 1.f;
float                         EffectShader::M_PhotoBMix = 0.f;
float                         EffectShader::M_PhotoDepthAmt[2] = { 0.f, 0.f };
GLuint                        EffectShader::M_PhotoPartsTex[2] = { 0, 0 };
float                         EffectShader::M_PhotoFocus[4] = { 0.5f, 0.5f, 0.5f, 0.5f };
float                         EffectShader::M_PhotoSubject[4] = { 1.f, 0.f, 1.f, 0.f };
float                         EffectShader::M_PhotoDepthDist[2] = { 8.f, 80.f };
float                         EffectShader::M_DepthPhoto[2] = { 0.f, 0.f };
float                         EffectShader::M_PhotoMask[2] = { 0.f, 0.f };
std::map<std::string, float>  EffectShader::M_ClassTaste;
std::map<std::string, double> EffectShader::M_ClassSeen;
std::set<std::string>         EffectShader::M_ClassSeenDirty;
bool                          EffectShader::M_ClassNovelty = true;
bool                          EffectShader::M_CueLive = false;
int                           EffectShader::M_CueSections = 0;
int                           EffectShader::M_CueDrops = 0;
float                         EffectShader::M_ShadowExtent = EffectShader::ShadowExtent;
float                         EffectShader::M_LightDir[3] = { 0.45f, 0.80f, -0.40f };
float                         EffectShader::M_LightM[16] = { 1.f, 0.f, 0.f, 0.f, 0.f, 1.f, 0.f, 0.f,
                                                             0.f, 0.f, 1.f, 0.f, 0.f, 0.f, 0.f, 1.f };
float                         EffectShader::M_ShadowPass2 = 0.f;
float                         EffectShader::M_LightDir2[3] = { -0.35f, 0.55f, 0.60f };
float                         EffectShader::M_LightM2[16] = { 1.f, 0.f, 0.f, 0.f, 0.f, 1.f, 0.f, 0.f,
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
    dropVariants( true ); // back to the generic program, variants released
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
    m_labFirst = true;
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
    m_rampBent = false;
    m_advanceAtReset = -1.0e9f; // sceneAdvance starts again at 0
    // The clocks start again (m_clockT0): at a base of their own, hashed from the shader, the activation count and a
    // run salt -- not drawn with rand(), which would shift every parameter roll after it.
    m_clockT0 = -1.0e300;
    m_clockA0 = -1.0e300;
    {
        static const unsigned Salt = pin_env ? static_cast<unsigned>( strtoul( pin_env, nullptr, 10 ) ) * 2654435761u
                                             : static_cast<unsigned>( std::chrono::steady_clock::now()
                                                                          .time_since_epoch()
                                                                          .count() );
        unsigned              h = Salt ^ 2166136261u;
        for ( const char *c = m_fragmentShaderFilename.c_str(); *c; ++c )
            h = ( h ^ static_cast<unsigned>( static_cast<unsigned char>( *c ) ) ) * 16777619u;
        h = ( h ^ m_activations ) * 16777619u;
        auto next = [&h]()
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
        m_cam.seed = ( h ^ 0x9e3779b9u ) | 1u;
        // the modulation's seed from the same hash (its patch is wired on the first frame, see applyModulation())
        m_modSeed = ( h ^ 0x85ebca6bu ) | 1u;
        m_modWired = false;
    }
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

    // A chain lab starts its walk afresh from the knobs just rolled.
    m_walk.pending = true;
    m_cam.pending = true;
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


void EffectShader::enableShader()
{
    ensureCompiled(); // lazy: compile on first use (see prepare())
    // A specialised variant chosen last frame takes over at the START of this
    // one, before setUniforms(), so every uniform of the frame goes to it.
    if ( m_specRevert )
    {
        m_specRevert = false;
        dropVariants( false );
    }
    if ( m_specNext )
    {
        if ( !m_genericProg )
            m_genericProg = m_shProgId;
        bindProgram( m_specNext );
        m_specBound = m_specNextKey;
        static const bool SpecLog = getenv( "KALEIDO_SPEC_LOG" ) != 0;
        if ( SpecLog )
            fprintf( stderr, "SPEC bind %u for %s\n", m_shProgId, fragmentName() );
        m_specNext = 0;
        m_specNextKey.clear();
    }
    glUseProgram( m_shProgId );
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
    // every other location cache is keyed by the program id and refreshes
    // itself -- the walk's must not take the switch for a new activation
    m_walkProgSwap = true;
}

void EffectShader::dropVariants( bool release )
{
    if ( m_genericProg && m_shProgId != m_genericProg )
        bindProgram( m_genericProg );
    m_genericProg = 0;
    m_specBound.clear();
    m_specNext = 0;
    m_specNextKey.clear();
    m_specWait = 0.f;
    if ( release )
    {
        for ( auto &kv : m_specProgs )
            shaderProgramRelease( kv.second );
        m_specProgs.clear();
        m_specLru.clear();
    }
}


void EffectShader::setUniforms( double programTime, float interpolation, GLint texLoc1, GLint texLoc2 )
{
    // `time` relative to the activation (m_clockT0); a comparison run keeps its frozen moment.
    if ( m_clockT0 < -1.0e299 )
        m_clockT0 = programTime;
    const float time = ( M_FreezeTime >= 0.f ) ? static_cast<float>( programTime )
                                               : static_cast<float>( programTime - m_clockT0 ) + m_clockBaseT;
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
        m_progressT0 = time - m_enterAt * m_soloAtReset;
    // The ramp does not stop dead at 1 (22.12.2026): the scene stays on screen for the whole fade that follows its
    // solo, and a camera that travels with the progress went from full speed to nothing in one frame -- SleeperHold's
    // 46 metres of aisle showed it as a jump.  The last 4 % run out softly instead, towards 1 and never quite there.
    m_sceneProgress = std::max( progressRamp( time ), 0.f );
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
    if ( m_chain3D )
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
// degenerated camera-height/extent scenes (Ocean at swell 0 from eye level =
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
// ---------------------------------------------------------------------------
// Audio-uniform name table for the per-program location cache below
// (indices = the AL_* enum; order must match).
namespace
{
/** Slot of each audio uniform in the per-program location cache; AL_COUNT is the number of slots. */
enum AudioLocE
{
    AL_PHASE,
    AL_ADVANCE,
    AL_BEAT,
    AL_LEVEL,
    AL_SIDES,
    AL_SIDESNEXT,
    AL_SIDESMIX,
    AL_FLIP,
    AL_CENTROID,
    AL_FLUX,
    AL_SUBBASS,
    AL_BASS,
    AL_LOWMID,
    AL_MID,
    AL_UPPERMID,
    AL_HIGH,
    AL_ROLLOFF,
    AL_SPREAD,
    AL_MODE,
    AL_PITCH,
    AL_AROUSAL,
    AL_VALENCE,
    AL_HCDF,
    AL_ROUGH,
    AL_SHARP,
    AL_ONSET,
    AL_DOWNBEAT,
    AL_BEATPH,
    AL_STEREO,
    AL_DPITCH,
    AL_MUSIC,
    AL_STBANDL,
    AL_STBANDR,
    AL_CHROMA,
    AL_SWELL,
    AL_BARPH,
    AL_AMBIENT,
    AL_KICK,
    AL_SNARE,
    AL_HAT,
    AL_SPECTRUM,
    AL_TEXSIM,
    AL_TEXFLUID,
    AL_BUILDUP,
    AL_DROP,
    AL_WAVE,
    AL_BASSREL,
    AL_MIDREL,
    AL_TREBREL,
    AL_DAYPHASE,
    AL_TEXSMOKE3D,
    AL_CHROMA12,
    AL_FLATNESS,
    AL_ZCR,
    AL_TEXSSM,
    AL_SSMHEAD,
    AL_SSMFILL,
    AL_TEXPHYS,
    AL_FADEOUT,
    AL_MELODY,
    AL_MELODYHEAD,
    AL_TEXSPECTRO,
    AL_SPECTROHEAD,
    AL_SPECTROFILL,
    AL_TEXDEPTH0,
    AL_TEXDEPTH1,
    AL_DEPTHVALID,
    AL_NEARFAR,
    AL_TANHALFFOV,
    AL_TEXSHADOW,
    AL_LIGHTM,
    AL_SHADOWPASS,
    AL_LIGHTDIR,
    AL_SHADOWTEXEL,
    AL_OITPASS,
    AL_SHADOWEXTENT,
    AL_TEXSHADOW2,
    AL_LIGHTM2,
    AL_SHADOWPASS2,
    AL_LIGHTDIR2,
    AL_TEXPREVFRAME,
    // audioAdvance since THIS activation.  `audioAdvance` itself is an
    // integrator without an upper bound (m_audioAdvance += dt * advRate) and
    // is therefore -- like `time` -- good only as a phase, not as a position.
    // The counterpart of `sceneTime`, so that a scene can keep its flight
    // music-driven without flying away from it.
    AL_SCENEADVANCE,
    // The MELODY pitch (HPS from 150 Hz), so that a scene gets the melody
    // instead of the root; audioPitch stays the dominant tone.
    AL_MELODYPITCH,
    // The 8-bar phrase: position 0..1 and seconds to the next boundary (= the
    // predicted drop).  For scenes that count towards the drop.
    AL_PHRASEPOS,
    AL_PHRASELEFT,
    AL_SECTIONID,
    AL_SECTIONPREV,
    AL_SECTIONAGE,
    AL_SECTIONKNOWN,
    AL_SECTIONCOUNT,
    AL_MELODYPHASE,
    // The harmony's advance (AudioFeatures::harmAdvance): what a scene adds to
    // a phase where it used to add the harmonic-change pulse.
    AL_HARMADVANCE,
    // How sure the analysis is that a melody sounds (AudioFeatures::melodyConf).
    AL_MELODYCONF,
    // The second photo (17.10.2026): the photo shown before the current one, in two slots the host fades between
    // (RenderPipeline::takePhotoB()), for scenes that set two pictures against each other.
    AL_TEXPHOTOB0,
    AL_TEXPHOTOB1,
    AL_PHOTOBMIX,
    // The photo's depth and subject (26.11.2026, PhotoDepth.h): the map rides in the photos' alpha channel.
    AL_PHOTODEPTHAMT,
    AL_PHOTOFOCUS,
    AL_PHOTOSUBJECT,
    // Plan T2/T3: where a 2D scene lays the photo's depth (window depths), and which scene slot's depth is a photo's.
    AL_PHOTODEPTHWIN,
    AL_DEPTHPHOTO,
    AL_PHOTOMASK,
    // Where the weight of the sound sits, -1 left .. +1 right, slow (AudioFeatures::stereoBalance; plan 26.11.2026).
    AL_STEREOBAL,
    // The three slow bands (AudioFeatures::bassSlow ...): what geometry may follow beside the swell.
    AL_BASSSLOW,
    AL_MIDSLOW,
    AL_HIGHSLOW,
    // The spectrum slowed (AudioFeatures::spectrumSlow): what a shape built from the bands may follow.
    AL_SPECTRUMSLOW,
    // The drop's envelope with an eased rise (AudioFeatures::dropSlow): what a shape staged on the drop may follow.
    AL_DROPSLOW,
    // The parts of a fade's two scenes (FrameParts.h), for the transitions of the group `motif`.
    AL_TEXPARTSA,
    AL_TEXPARTSB,
    AL_COUNT
};
/** The audio uniforms' names, indexed by AudioLocE (the order must match). */
const char *kAudioLocNames[AL_COUNT] = {
    "audioPhase", "audioAdvance", "audioBeat", "audioLevel", "sides",
    "sidesNext", "sidesMix",
    "audioFlip", "audioCentroid", "audioFlux", "audioSubBass", "audioBass",
    "audioLowMid", "audioMid", "audioUpperMid", "audioHigh", "audioRolloff",
    "audioSpread", "audioMode", "audioPitch", "audioArousal", "audioValence",
    "audioHarmChange", "audioRoughness", "audioSharpness", "audioOnset",
    "audioDownbeat", "audioBeatPhase", "audioStereo", "audioDeltaPitch",
    "audioMusic", "audioStereoL", "audioStereoR", "audioChromaHue",
    "audioSwell", "audioBarPhase", "audioAmbient", "audioKick", "audioSnare",
    "audioHat", "audioSpectrum", "texSim", "texFluid",
    "audioBuildUp", "audioDrop", "audioWave", "audioBassRel", "audioMidRel",
    "audioTrebRel", "dayPhase", "texSmoke3D", "audioChroma", "audioFlatness",
    "audioZCR", "texSSM", "ssmHead", "ssmFill", "texPhysarum",
    "audioFadeOut", "audioMelody", "audioMelodyHead",
    "texSpectro", "spectroHead", "spectroFill",
    "texDepth0", "texDepth1", "depthValid", "nearFar", "tanHalfFov",
    "texShadow", "lightM", "shadowPass", "lightDir", "shadowTexel",
    "oitPass", "shadowExtent",
    "texShadow2", "lightM2", "shadowPass2", "lightDir2", "texPrevFrame",
    "sceneAdvance", // the order MUST match the AL_ enum (Tools/check_enum_tables.py)
    "audioMelodyPitch",
    "audioPhrasePos", "audioPhraseLeft",
    "audioSectionId", "audioSectionPrev", "audioSectionAge", "audioSectionKnown", "audioSectionCount",
    "audioMelodyPhase", "audioHarmAdvance", "audioMelodyConf",
    "texPhotoB0", "texPhotoB1", "photoBMix",
    "photoDepthAmt", "photoFocus", "photoSubject",
    "photoDepthWin", "depthPhoto", "photoMask",
    "audioStereoBal",
    "audioBassSlow", "audioMidSlow", "audioHighSlow", "audioSpectrumSlow", "audioDropSlow",
    "texPartsA", "texPartsB" };
}

// ---------------------------------------------------------------------------
// KALEIDO_UNIFORM_LOG=<file> (03.12.2026): the audio uniforms the shaders got, one CSV line a frame -- the time on
// the frame clock, then every scalar of the table above by its name (a uniform that is an array or a vector stays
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
                fprintf( UniformLog.file, ",%s", kAudioLocNames[i] );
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

    // Chain labs: the music steers the walk (no-op for every other shader).
    stepChainWalk( f );
    stepChainCam( f );
    if ( !m_compileFile.empty() && m_glReady )
    {
        const auto began = std::chrono::steady_clock::now();
        stepTrial();
        const std::chrono::duration<double, std::milli> took = std::chrono::steady_clock::now() - began;
        m_trial.worst = std::max( m_trial.worst, took.count() );
    }
    if ( !m_compileFile.empty() && m_glReady )
    {
        if ( m_chain3D )
            runChain3D( f );
        else
            runChainPasses( f );
    }

    // Per-program LOCATION CACHE: this used to perform ~45 string-keyed
    // glGetUniformLocation lookups per shader per FRAME - the single biggest
    // CPU cost in the render loop.  Locations are looked up once per program
    // and auto-refresh when the program id changes (recompile / hot reload).
    if ( m_audioLocs.progId != m_shProgId )
    {
        for ( int i = 0; i < AL_COUNT; ++i )
            m_audioLocs.L[i] = glGetUniformLocation( m_shProgId, kAudioLocNames[i] );
        m_audioLocs.progId = m_shProgId;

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

    // The drums as the shaders' light gets them: rounded by one more stage (AudioFeatures::kickVis, 03.12.2026).
    putAudio( locs, kept, AL_KICK, f.kickVis );
    putAudio( locs, kept, AL_SNARE, f.snareVis );
    putAudio( locs, kept, AL_HAT, f.hatVis );
    putAudio( locs, kept, AL_AROUSAL, f.arousal );
    putAudio( locs, kept, AL_VALENCE, f.valence );
    putAudio( locs, kept, AL_HCDF, f.harmonicChange );
    putAudio( locs, kept, AL_ROUGH, f.roughness );
    putAudio( locs, kept, AL_SHARP, f.sharpness );
    putAudio( locs, kept, AL_ONSET, f.onsetVis );
    putAudio( locs, kept, AL_DOWNBEAT, f.downbeatVis );
    putAudio( locs, kept, AL_BEATPH, f.beatPhase );
    putAudio( locs, kept, AL_STEREO, f.stereoWidth );
    putAudio( locs, kept, AL_DPITCH, f.deltaPitch );
    putAudio( locs, kept, AL_MUSIC, f.musicPresence );
    if ( locs[AL_STBANDL] >= 0 )
        glUniform3f( locs[AL_STBANDL], f.stereoLowL, f.stereoMidL, f.stereoHighL );
    if ( locs[AL_STBANDR] >= 0 )
        glUniform3f( locs[AL_STBANDR], f.stereoLowR, f.stereoMidR, f.stereoHighR );
    putAudio( locs, kept, AL_CHROMA, f.chromaHue );
    putAudio( locs, kept, AL_SWELL, f.swell );
    putAudio( locs, kept, AL_BARPH, f.barPhase );
    putAudio( locs, kept, AL_AMBIENT, f.ambientFactor );
    if ( locs[AL_SPECTRUM] >= 0 )
        glUniform1fv( locs[AL_SPECTRUM], AudioFeatures::SpectrumBands, f.spectrum );
    if ( locs[AL_SPECTRUMSLOW] >= 0 )
        glUniform1fv( locs[AL_SPECTRUMSLOW], AudioFeatures::SpectrumBands, f.spectrumSlow );
    if ( locs[AL_WAVE] >= 0 )
        glUniform1fv( locs[AL_WAVE], AudioFeatures::WavePoints, f.wave );
    putAudio( locs, kept, AL_BASSREL, f.bassRel );
    putAudio( locs, kept, AL_MIDREL, f.midRel );
    putAudio( locs, kept, AL_TREBREL, f.trebRel );
    putAudio( locs, kept, AL_DAYPHASE, f.dayPhase );
    if ( locs[AL_CHROMA12] >= 0 )
        glUniform1fv( locs[AL_CHROMA12], 12, f.chromaVis ); // (AudioFeatures::chromaVis, 03.12.2026)
    putAudio( locs, kept, AL_FADEOUT, f.fadeOut );
    if ( locs[AL_MELODY] >= 0 )
        glUniform1fv( locs[AL_MELODY], AudioFeatures::MelodyLen, f.melody );
    putAudio( locs, kept, AL_MELODYHEAD, f.melodyHead );
    putAudio( locs, kept, AL_MELODYPHASE, f.melodyPhase );
    putAudio( locs, kept, AL_HARMADVANCE, f.harmAdvance );
    putAudio( locs, kept, AL_MELODYCONF, f.melodyConf );
    putAudio( locs, kept, AL_FLATNESS, f.spectralFlatness );
    putAudio( locs, kept, AL_ZCR, f.zeroCrossingRate );

    // ---- MODULATION: the free knobs and constants move (Modulation.h) ----
    applyModulation( f );

    // ---- FORMULA LAYER: evaluate the preset's <expr> mappings ----
    // Runs AFTER the random <float> params (setUniforms), so a formula on
    // the same uniform name deliberately takes over.
    if ( !m_exprs.empty() )
    {
        float v[ExprVars::V_COUNT];
        fillExprVars( f, m_exprTime, m_exprSeeds, v );
        v[ExprVars::V_PROGRESS] = m_sceneProgress;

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
    // The photo's depth (alpha of tex0/tex1) and subject, per slot (RenderPipeline::updateImageState()).
    if ( locs[AL_PHOTODEPTHAMT] >= 0 )
        glUniform2f( locs[AL_PHOTODEPTHAMT], M_PhotoDepthAmt[0], M_PhotoDepthAmt[1] );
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
    putAudio( locs, kept, AL_SSMHEAD, f.ssmHead );
    putAudio( locs, kept, AL_SSMFILL, f.ssmFill );
    putAudio( locs, kept, AL_SPECTROHEAD, f.spectroHead );
    putAudio( locs, kept, AL_SPECTROFILL, f.spectroFill );
    putAudio( locs, kept, AL_BUILDUP, f.buildUp );
    putAudio( locs, kept, AL_DROP, f.dropVis );
    putAudio( locs, kept, AL_DROPSLOW, f.dropSlow );
    putAudio( locs, kept, AL_PHASE, f.audioRotPhase );
    putAudio( locs, kept, AL_ADVANCE, f.audioAdvance );
    // Remember the zero point at the first frame after the activation, so
    // that sceneAdvance starts at 0.  resetParameters() resets the mark.
    if ( m_advanceAtReset < -0.9e9f )
        m_advanceAtReset = f.audioAdvance;
    putAudio( locs, kept, AL_MELODYPITCH, f.melodyPitch );
    putAudio( locs, kept, AL_STEREOBAL, f.stereoBalance );
    putAudio( locs, kept, AL_BASSSLOW, f.bassSlow );
    putAudio( locs, kept, AL_MIDSLOW, f.midSlow );
    putAudio( locs, kept, AL_HIGHSLOW, f.highSlow );
    putAudio( locs, kept, AL_PHRASEPOS, f.phrasePos );
    putAudio( locs, kept, AL_PHRASELEFT, f.phraseSecsLeft );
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
    putAudio( locs, kept, AL_BEAT, f.beatVis );
    putAudio( locs, kept, AL_LEVEL, f.overallLevel );
    // the kaleidoscope symmetry: the count shown, the one fading in, their mix (AudioFeatures::sidesFrom)
    if ( locs[AL_SIDES] >= 0 )
        glUniform1i( locs[AL_SIDES], f.sidesFrom );
    if ( locs[AL_SIDESNEXT] >= 0 )
        glUniform1i( locs[AL_SIDESNEXT], f.sidesTo );
    putAudio( locs, kept, AL_SIDESMIX, f.sidesMix );
    putAudio( locs, kept, AL_FLIP, f.audioFlip );
    putAudio( locs, kept, AL_CENTROID, f.spectralCentroid );
    putAudio( locs, kept, AL_FLUX, f.spectralFlux );
    putAudio( locs, kept, AL_SUBBASS, f.subBassLevel );
    putAudio( locs, kept, AL_BASS, f.bassLevel );
    putAudio( locs, kept, AL_LOWMID, f.lowMidLevel );
    putAudio( locs, kept, AL_MID, f.midLevel );
    putAudio( locs, kept, AL_UPPERMID, f.upperMidLevel );
    putAudio( locs, kept, AL_HIGH, f.highLevel );
    putAudio( locs, kept, AL_ROLLOFF, f.spectralRolloff );
    putAudio( locs, kept, AL_SPREAD, f.spectralSpread );
    putAudio( locs, kept, AL_MODE, f.musicalMode );
    putAudio( locs, kept, AL_PITCH, f.dominantPitch );
    stepLabActs( f );
}


void EffectShader::fillExprVars( const AudioFeatures &f, float timeVal,
                                 const float seeds[3], float *v )
{
    v[ExprVars::V_TIME] = timeVal;
    v[ExprVars::V_BASS] = f.bassLevel;
    v[ExprVars::V_MID] = 0.5f * ( f.lowMidLevel + f.midLevel );
    v[ExprVars::V_TREB] = 0.5f * ( f.upperMidLevel + f.highLevel );
    v[ExprVars::V_BASSREL] = f.bassRel;
    v[ExprVars::V_MIDREL] = f.midRel;
    v[ExprVars::V_TREBREL] = f.trebRel;
    v[ExprVars::V_SUBBASS] = f.subBassLevel;
    v[ExprVars::V_HIGH] = f.highLevel;
    v[ExprVars::V_LEVEL] = f.overallLevel;
    // The drums and the drop as the shaders get them (AudioFeatures::kickVis ...): a formula sets a knob of the
    // picture -- 78 of them a glow by 0.6 kick + 0.4 snare -- and took the raw envelopes until 03.12.2026, a tip of
    // one frame on a knob that scales the whole scene's light.
    v[ExprVars::V_KICK] = f.kickVis;
    v[ExprVars::V_SNARE] = f.snareVis;
    v[ExprVars::V_HAT] = f.hatVis;
    v[ExprVars::V_ONSET] = f.onsetVis;
    v[ExprVars::V_BEAT] = f.beatVis;
    v[ExprVars::V_BEATPH] = f.beatPhase;
    v[ExprVars::V_BARPH] = f.barPhase;
    v[ExprVars::V_DOWNBEAT] = f.downbeatVis;
    v[ExprVars::V_SWELL] = f.swell;
    v[ExprVars::V_BUILDUP] = f.buildUp;
    v[ExprVars::V_DROP] = f.dropVis;
    v[ExprVars::V_CHROMA] = f.chromaHue;
    v[ExprVars::V_CENTROID] = f.spectralCentroid;
    v[ExprVars::V_FLUX] = f.spectralFlux;
    v[ExprVars::V_AROUSAL] = f.arousal;
    v[ExprVars::V_VALENCE] = f.valence;
    v[ExprVars::V_AMBIENT] = f.ambientFactor;
    v[ExprVars::V_RHYTHM] = f.rhythmStrength;
    v[ExprVars::V_MUSIC] = f.musicPresence;
    v[ExprVars::V_ADVANCE] = f.audioAdvance;
    v[ExprVars::V_PHASE] = f.audioRotPhase;
    v[ExprVars::V_DAYPHASE] = f.dayPhase;
    v[ExprVars::V_FLATNESS] = f.spectralFlatness;
    v[ExprVars::V_ZCR] = f.zeroCrossingRate;
    v[ExprVars::V_FADEOUT] = f.fadeOut;
    // `progress` is NOT an audio feature but the scene's own state.
    // fillExprVars is static (the seeds come as parameters), so the caller
    // fills it in afterwards -- here stands only the safe default.
    v[ExprVars::V_PROGRESS] = 0.f;
    v[ExprVars::V_SEED1] = seeds[0];
    v[ExprVars::V_SEED2] = seeds[1];
    v[ExprVars::V_SEED3] = seeds[2];
    v[ExprVars::V_BASSSLOW] = f.bassSlow;
    v[ExprVars::V_MIDSLOW] = f.midSlow;
    v[ExprVars::V_HIGHSLOW] = f.highSlow;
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
    // SundialShadowSweep, KilnGlazeCrystals, ...) came back three and four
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
    const float p0 = progressRamp( m_exprTime, &v0 );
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
    m_progressT0 = m_exprTime;
    m_soloAtReset = secs;
    m_rampBent = true;
}

void EffectShader::setClimaxIn( float secs )
{
    bendProgress( 0.95f, secs, 0.93f );
}

void EffectShader::setStayIn( float secs )
{
    // The same continuous bend as setClimaxIn(), to 1 at the end of the solo the scheduler actually gives (17.10.2026).
    // The ramp ran over the solo time rolled from the config, but the stay is that divided by the music's timing scale
    // (up to 2.6) and times the taste (0.7 .. 1.5): ShipFlyby's pass was cut off at 40 % of the way, or the ship had
    // left long before the scene did.
    // A review bench with a fixed span per scene (KALEIDO_SOLO_SECS) keeps that span: the bench switches the scenes,
    // not the scheduler's solo.
    if ( soloCap() > 0.01f )
        return;
    bendProgress( 1.f, secs, 0.98f );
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

// ---- The labs that play in acts (24.12.2026) -----------------------------------
// 100 random looks of each of the 25 labs on four photos: a long exposure and a long brush stroke average a finely
// grained photo to one even grey (15 % and 11 % of the looks of ExposureLab and FlowPaintLab showed next to nothing), a
// lattice of small cells grinds it to dust (DefectLab, 8 %).  The labs roll their looks in the shader; the app counts
// the acts for them now, looks at every look before it comes (LabActs.h) and has it rolled again where there is nothing
// to see.

void EffectShader::putLabActs()
{
    const float before = m_lab.before(), here = m_lab.now();
    const int   act = m_lab.act();
    glUniform4f( m_labLoc[0], static_cast<float>( act ), m_lab.into(), 1.f, 0.f );
    glUniform3f( m_labLoc[1], before, here, m_lab.come() );
    glUniform4f( m_labLoc[2], static_cast<float>( m_lab.roll( before, act ) ),
                 static_cast<float>( m_lab.roll( before, act + 1 ) ), static_cast<float>( m_lab.roll( here, act ) ),
                 static_cast<float>( m_lab.roll( here, act + 1 ) ) );
}

void EffectShader::stepLabActs( const AudioFeatures &f )
{
    if ( m_labProg != m_shProgId )
    {
        static const char *const Names[3] = { "labClock", "labSection", "labRolls" };
        for ( int i = 0; i < 3; ++i )
            m_labLoc[i] = glGetUniformLocation( m_shProgId, Names[i] );
        m_labProg = m_shProgId;
        m_labPinned = false;
        for ( const ExprEntry &e : m_exprs )
            m_labPinned = m_labPinned || e.name.rfind( "labPin", 0 ) == 0;
        for ( const Uniform *u : m_uniforms )
            m_labPinned = m_labPinned || u->getName().rfind( "labPin", 0 ) == 0;
    }
    if ( m_labLoc[0] < 0 )
        return;
    if ( M_FreezeTime >= 0.f ) // a comparison run: the look the shader rolls by itself at this moment
    {
        glUniform4f( m_labLoc[0], 0.f, 0.f, 0.f, 0.f );
        glUniform4f( m_labLoc[2], 0.f, 0.f, 0.f, 0.f );
        return;
    }
    static const bool Off = getenv( "KALEIDO_NO_TRIAL" ) != nullptr;
    WorldTrial       &t = m_trial;
    const double      at = std::chrono::duration<double>( EngineClock::now().time_since_epoch() ).count();
    if ( m_labFirst )
    {
        m_lab.start();
        m_lab.setTries( !Off && !m_labPinned );
        m_labBusy = false;
        m_labStart = 0.1f
                     + 0.25f * static_cast<float>( ( m_activations * 2654435761u + m_labProg * 40503u ) % 1024u )
                           / 1024.f;
        t.at = at;
        t.lastA = f.audioAdvance;
        t.lastR = f.audioRotPhase;
        t.rateA = t.rateR = 0.f;
        m_labMix = m_lastInterp;
        m_labMixRate = 0.f;
    }
    const float dt = M_Frozen ? 0.f : static_cast<float>( std::clamp( at - t.at, 0.0, 0.25 ) );
    t.at = at;
    if ( dt > 0.f )
    {
        const float ease = std::min( dt / 3.f, 1.f );
        t.rateA += ( ( f.audioAdvance - t.lastA ) / dt - t.rateA ) * ease;
        t.rateR += ( ( f.audioRotPhase - t.lastR ) / dt - t.rateR ) * ease;
        m_labMixRate += ( ( m_lastInterp - m_labMix ) / dt - m_labMixRate ) * std::min( dt / 1.f, 1.f );
    }
    t.lastA = f.audioAdvance;
    t.lastR = f.audioRotPhase;
    m_labMix = m_lastInterp;
    // The clock labActs() has always had: about 26 seconds an act with music, 48 in silence.
    m_lab.step( dt, 0.45 * ( f.audioAdvance - m_advanceAtReset ) + m_lastSceneTime / 48.0 + m_labStart, m_secCur );

    const float pace = 0.45f * t.rateA + 1.f / 48.f;
    if ( m_labFirst )
    {
        // Nothing of this visit has been seen yet: what it begins with is settled before its first frame.
        const auto begun = std::chrono::steady_clock::now();
        for ( int n = 0; n < 12 && m_lab.nextJob( pace, m_labJob ) && !m_labJob.shown; ++n )
        {
            for ( int i = 0; i < 2 * LabActs::Moments; ++i )
                drawActLook( f, i );
            m_labLooks = 2 * LabActs::Moments;
            judgeActLook();
        }
        m_lab.seen();
        m_labFirst = false;
        static const bool Log = getenv( "KALEIDO_TRIAL_LOG" ) != nullptr;
        if ( Log )
            fprintf( stderr, "TRIAL %s: %d rolls judged before the first frame, %.1f ms\n", fragmentName(),
                     m_lab.rollsJudged(),
                     std::chrono::duration<double, std::milli>( std::chrono::steady_clock::now() - begun ).count() );
    }
    else if ( dt > 0.f && ( m_labBusy || m_lab.nextJob( pace, m_labJob ) ) )
    {
        if ( !m_labBusy )
        {
            m_labBusy = true;
            m_labDrawn = m_labWaited = 0;
            m_labLooks = m_labJob.shown ? 1 : 2 * LabActs::Moments;
        }
        if ( m_labDrawn < m_labLooks ) // two a frame
        {
            for ( int i = 0; i < 2 && m_labDrawn < m_labLooks; ++i )
                drawActLook( f, m_labDrawn++ );
        }
        else if ( ++m_labWaited >= 4 ) // read back without a stall
        {
            m_labBusy = false;
            judgeActLook();
        }
    }
    putLabActs();
}

void EffectShader::drawActLook( const AudioFeatures &f, int i )
{
    WorldTrial  &t = m_trial;
    const GLint *locs = m_audioLocs.L;
    retireIdleChains(); // the tiny picture goes some time after the lab has left the screen
    t.tiny.begin();
    // The clocks as they will be at that moment of the act, at the pace they have now.
    const float pace = 0.45f * t.rateA + 1.f / 48.f, when = m_labJob.at[m_labJob.shown ? 0 : i / 2];
    const float acts = static_cast<float>( m_labJob.look.act - m_lab.act() ) + when - m_lab.into();
    const float ahead = std::max( acts / pace, 0.f ), advance = f.audioAdvance + t.rateA * ahead;
    // The photo that will be on screen, then the other one; on screen both as they will be mixed.
    const float mix = std::clamp( m_labMix + m_labMixRate * std::min( ahead, LabActs::Ahead ), 0.f, 1.f );
    const float first = mix >= 0.5f ? 1.f : 0.f;
    const auto  put = []( GLint loc, float v )
    {
        if ( loc >= 0 )
            glUniform1f( loc, v );
    };
    const float w = static_cast<float>( m_width ), h = static_cast<float>( m_height );
    glUniform2f( m_texSizeRcpUni, static_cast<float>( OutOfSight::W ), static_cast<float>( OutOfSight::H ) );
    put( m_timeUni, m_exprTime + ahead );
    put( m_sceneTimeUni, m_lastSceneTime + ahead );
    put( locs[AL_ADVANCE], advance );
    put( locs[AL_SCENEADVANCE], advance - m_advanceAtReset );
    put( locs[AL_PHASE], f.audioRotPhase + t.rateR * ahead );
    put( m_interpolationUni, m_labJob.shown ? mix : ( i % 2 ? 1.f - first : first ) );
    glUniform4f( m_labLoc[0], static_cast<float>( m_labJob.look.act ), when, 1.f, 1.f );
    glUniform3f( m_labLoc[1], m_labJob.look.section, m_labJob.look.section, 1.f );
    glUniform4f( m_labLoc[2], static_cast<float>( m_labJob.look.roll ), 0.f, 0.f, 0.f );
    t.tiny.shoot( i );
    glUniform2f( m_texSizeRcpUni, w, h );
    put( m_timeUni, m_exprTime );
    put( m_sceneTimeUni, m_lastSceneTime );
    put( locs[AL_ADVANCE], f.audioAdvance );
    put( locs[AL_SCENEADVANCE], f.audioAdvance - m_advanceAtReset );
    put( locs[AL_PHASE], f.audioRotPhase );
    put( m_interpolationUni, m_lastInterp );
    t.tiny.end();
}

void EffectShader::judgeActLook()
{
    float least[2] = { 1e9f, 1e9f };
    for ( int i = 0; i < m_labLooks; ++i )
        least[i % 2] = std::min( least[i % 2], m_trial.tiny.structure( i ) );
    const bool leaving = m_lab.leaving();
    m_lab.judged( m_labJob, least[0], least[1] );
    static const bool     Log = getenv( "KALEIDO_TRIAL_LOG" ) != nullptr;
    const LabActs::LookS &l = m_labJob.look;
    if ( Log && m_labJob.shown )
        fprintf( stderr, "LOOK %s ahead: %.3f, t=%.1f\n", fragmentName(), least[0], m_lastSceneTime );
    else if ( Log )
        fprintf( stderr,
                 "TRIAL %s act %d of section %.0f, roll %d: %.3f with the photo to come, %.3f with the other -> %s\n",
                 fragmentName(), l.act, l.section, l.roll, least[0], least[1],
                 !m_lab.settled( l.section, l.act ) ? "again"
                 : m_lab.shows( l.section, l.act )  ? "good"
                                                    : "the best one" );
    if ( m_lab.leaving() && !leaving )
        fprintf( stderr, "TRIAL %s: nothing to see here in %.0f s (%.3f), another look is sought\n", fragmentName(),
                 LabActs::Ahead, least[0] );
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

void EffectShader::prepareModulation() const
{
    if ( m_modPrepared )
        return;
    m_modPrepared = true;
    if ( !M_ModOn || !m_compileFile.empty() || m_fragmentShaderFilename.empty() )
        return;
    const std::string src = textFileRead( m_fragmentShaderFilename.c_str() );
    // the walking labs walk on their own; a scene with a geometry of its own (Scene3D) keeps its knobs, whose
    // vertex stages the scan does not read; and a transition keeps its constants (04.12.2026): it must end exactly in
    // the two scenes it joins, and its constants hold those ends -- a front that clears the frame at 1.07, an ease
    // that reaches 1 -- while it lasts seconds, not the minutes the modulators are made for.  213 transitions had up
    // to six constants moving; Push's ease stopped at two thirds of its way and the rest of it came in one frame at
    // the end of the fade (the bench with the event piece; PresetEditor --transcheck has no modulation and never saw
    // it).
    if ( src.empty() || src.find( "// @chainclasses" ) != std::string::npos
         || m_fragmentShaderFilename.find( "Scene3D" ) != std::string::npos
         || m_fragmentShaderFilename.find( "Transitions" ) != std::string::npos
         || const_cast<EffectShader *>( this )->isWalkingLab() )
        return;
    // the knobs that may move at all: float knobs no formula drives
    std::set<std::string>    driven;
    std::vector<int>         cand;
    std::vector<std::string> names;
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
    // where the moving source and the scan's verdict live (written once per source; a changed source, or a
    // knob the verdict does not name, scans again)
    // (one name however the preset spells the path: "..\\Scene2D\\X.frag" and "..\Scene2D\X.frag" are one file)
    std::string base;
    for ( char c : m_fragmentShaderFilename )
    {
        if ( c == '\\' || c == '/' || c == ':' )
            c = '_';
        if ( c == '_' && !base.empty() && base.back() == '_' )
            continue;
        base += c;
    }
    while ( !base.empty() && ( base[0] == '.' || base[0] == '_' ) )
        base.erase( 0, 1 );
    const QString path = SettingsFile::writablePath( QString( "..\\cache\\modsrc\\" ) + QString::fromStdString( base ),
                                                     SettingsFile::UserDir::Cache );
    const std::string file = path.toLocal8Bit().constData();
    const std::string side = file + ".scan";
    uint64_t          h = 1469598103934665603ull; // FNV-1a of the source and the scan's revision
    // (revision 7, 03.12.2026: a step of a cell's number is a switch -- ShaderModScan's m_spaceS; 8: a hash's
    // argument is one too; 9: a constant that is a region's whole value, compared, switches the region; 10,
    // 04.12.2026: a hash written out, fract( sin( x ) * 43758.5453 ), is a hash too; 11: mod()'s period and a factor
    // of an angle from atan() stay; 12: nothing in a field's step, stateStep(); 13, 24.12.2026: a call goes to the
    // overload that takes as many arguments)
    for ( unsigned char c : src + "#modscan 13" )
        h = ( h ^ c ) * 1099511628211ull;
    char hs[24];
    snprintf( hs, sizeof hs, "%016llx", static_cast<unsigned long long>( h ) );
    std::map<std::string, std::string> verdict;  // knob -> class
    std::vector<std::string>           slotText; // per constant slot: "6.0 in main"
    bool                               cached = false;
    {
        std::istringstream in( textFileRead( side.c_str() ) );
        std::string        line;
        if ( std::getline( in, line ) && line == std::string( "modscan " ) + hs )
        {
            cached = true;
            while ( std::getline( in, line ) )
            {
                if ( line.rfind( "knob ", 0 ) == 0 )
                {
                    const size_t sp = line.find( ' ', 5 );
                    if ( sp != std::string::npos )
                        verdict[line.substr( 5, sp - 5 )] = line.substr( sp + 1 );
                }
                else if ( line.rfind( "slot ", 0 ) == 0 )
                    slotText.push_back( line.substr( 5 ) );
            }
            for ( const std::string &n : names )
                if ( !verdict.count( n ) )
                    cached = false;
            if ( !slotText.empty() && textFileRead( file.c_str() ).empty() )
                cached = false;
        }
    }
    if ( !cached )
    {
        verdict.clear();
        slotText.clear();
        const modscan::Scan scan( src );
        for ( const std::string &n : names )
            verdict[n] = modscan::className( scan.classifyName( n ) );
        std::vector<modscan::Literal> lits;
        if ( plainFragment() )
            lits = scan.pickLiterals( 6 );
        for ( const modscan::Literal &l : lits )
            slotText.push_back( scan.tokens()[l.tok].s + " in " + l.where );
        QDir().mkpath( QFileInfo( path ).absolutePath() );
        if ( !lits.empty() )
        {
            const std::string text = scan.rewrite( lits );
            if ( textFileRead( file.c_str() ) != text )
            {
                std::ofstream o( file, std::ios::binary );
                o << text;
            }
        }
        std::ofstream o( side, std::ios::binary );
        o << "modscan " << hs << "\n";
        for ( const auto &kv : verdict )
            o << "knob " << kv.first << " " << kv.second << "\n";
        for ( const std::string &sl : slotText )
            o << "slot " << sl << "\n";
    }
    for ( size_t k = 0; k < names.size(); ++k )
        if ( verdict[names[k]] == "cont" )
            m_modKnobs.push_back( cand[k] );
    if ( !slotText.empty() && !textFileRead( file.c_str() ).empty() )
    {
        m_modFile = file;
        m_modConsts = static_cast<int>( slotText.size() );
        m_modConstText = slotText;
        // Slots that hold the same number move as one (applyModulation()): a formula written twice -- the picture
        // before a boundary and after it, mixed by a weight -- had each copy moved by its own modulator, and the
        // picture jumped where one copy handed over to the other (KaleidoHelixTower's tiles at a change of the fold
        // count, BarberPoleAperture's sections, ChairTilingZoom; 03.12.2026).
        m_modConstSame.assign( slotText.size(), -1 );
        for ( size_t k = 1; k < slotText.size(); ++k )
            for ( size_t j = 0; j < k && m_modConstSame[k] < 0; ++j )
                if ( m_modConstSame[j] < 0
                     && strtof( slotText[j].c_str(), nullptr ) == strtof( slotText[k].c_str(), nullptr ) )
                    m_modConstSame[k] = static_cast<int>( j );
    }
}

void EffectShader::applyModulation( const AudioFeatures &f )
{
    if ( !M_ModOn || M_FreezeTime >= 0.f || m_shProgId == 0 )
        return;
    prepareModulation();
    const int knobs = static_cast<int>( m_modKnobs.size() );
    if ( knobs + m_modConsts == 0 )
        return;
    const float now = m_lastSceneTime;
    if ( !m_modWired )
    {
        modulation::Rng rng;
        rng.s = m_modSeed;
        const float amount = std::clamp( M_ModAmount * M_ModUser, 0.f, 2.f );
        m_modPatch.wire( rng, knobs, m_modConsts, amount );
        m_modBank.reset( m_modSeed * 2654435761u + 1u, M_ModRate );
        m_modWired = true;
        m_modLastT = now;
        m_modProg = 0;
        static const bool Log = getenv( "KALEIDO_MOD_LOG" ) != nullptr || getenv( "KALEIDO_SEED" ) != nullptr;
        if ( Log && !m_modPatch.routes.empty() )
            fprintf( stderr, "MOD %s: %s\n", fragmentName(), modInfo().c_str() );
    }
    if ( m_modPatch.routes.empty() )
        return;
    modulation::MusicIn m;
    m.arousal = f.arousal;
    m.swell = f.swell;
    m.level = f.overallLevel;
    m.centroid = f.spectralCentroid;
    m.chromaHue = f.chromaHue;
    m.presence = f.musicPresence;
    m.section = f.sectionCount;
    m_modBank.step( std::max( 0.f, now - m_modLastT ), m );
    m_modLastT = now;
    if ( m_modProg != m_shProgId )
    {
        m_modProg = m_shProgId;
        m_modConstLoc = m_modConsts ? glGetUniformLocation( m_shProgId, "kmodC_" ) : -1;
        m_modKnobLoc.assign( m_modPatch.routes.size(), -1 );
        for ( size_t r = 0; r < m_modPatch.routes.size(); ++r )
            if ( !m_modPatch.routes[r].isConst )
                m_modKnobLoc[r] = glGetUniformLocation(
                    m_shProgId,
                    m_uniforms[static_cast<size_t>( m_modKnobs[static_cast<size_t>( m_modPatch.routes[r].target )] )]
                        ->getName()
                        .c_str() );
    }
    const float ramp = m_modPatch.ramp( now );
    float       consts[8] = {};
    for ( size_t r = 0; r < m_modPatch.routes.size(); ++r )
    {
        const modulation::Route &ro = m_modPatch.routes[r];
        const float              x = ro.sign * m_modBank.out( ro.family, ro.channel ) * ro.depth * ramp;
        if ( ro.isConst )
        {
            if ( ro.target >= 0 && ro.target < 8 )
                consts[ro.target] = x;
            continue;
        }
        if ( m_modKnobLoc[r] < 0 )
            continue;
        const Uniform *u = m_uniforms[static_cast<size_t>( m_modKnobs[static_cast<size_t>( ro.target )] )];
        float          lo, hi;
        u->floatRange( lo, hi );
        const float v = u->snapshotValue() + x * 0.5f * ( hi - lo );
        glUniform1f( m_modKnobLoc[r], std::clamp( v, std::min( lo, hi ), std::max( lo, hi ) ) );
    }
    for ( size_t k = 0; k < m_modConstSame.size() && k < 8; ++k )
        if ( m_modConstSame[k] >= 0 )
            consts[k] = consts[m_modConstSame[k]];
    if ( m_modConstLoc >= 0 )
        glUniform1fv( m_modConstLoc, m_modConsts, consts );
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
        // "// @state W H RATE [32]" in the fragment source: the field's size, its steps per second, its precision
        int         w = 0, h = 0, bits = 16;
        float       rate = 60.f;
        std::string src = textFileRead( m_fragmentShaderFilename.c_str() );
        size_t      at = src.find( "// @state " );
        if ( at != std::string::npos )
            sscanf( src.c_str() + at + 10, "%d %d %f %d", &w, &h, &rate, &bits );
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
        steps = 1; // the seed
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
