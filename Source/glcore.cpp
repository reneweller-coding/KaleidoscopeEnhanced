/*****************************************************************************\
 *                              glcore
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Implements the glcore.h function-pointer loader: defines storage for every `glcore_<name>` pointer and
 *  glcoreInit(), which resolves them all via wglGetProcAddress (falling back to GetProcAddress on opengl32.dll for
 *  the GL 1.1 entry points wgl doesn't return).
 *
 *  See glcore.h.  Pointers resolve via wglGetProcAddress with an
 *  opengl32.dll fallback (GL 1.1 exports are not returned by wgl).
 *
 *  @author René Weller
 */

#include "glcore.h"
#include "Platform.h"
#include <stdio.h>
#include <stdlib.h>
#include <chrono>
#include <map>
#include <string>
#include <vector>

/**  Defines the storage (zero-initialized) for one loaded GL function pointer.
 *
 * @param name  Name of the GL function whose `glcore_<name>` pointer is defined.
 **/
#define GLC_DEF( name ) PFN_##name glcore_##name = 0;

/// @name Storage for every GL function pointer declared in glcore.h; see there for grouping.
///@{
GLC_DEF( glActiveTexture )
GLC_DEF( glGenBuffers )
GLC_DEF( glBindBuffer )
GLC_DEF( glBufferData )
GLC_DEF( glBufferSubData )
GLC_DEF( glDeleteBuffers )
GLC_DEF( glMapBuffer )
GLC_DEF( glUnmapBuffer )
GLC_DEF( glGenVertexArrays )
GLC_DEF( glBindVertexArray )
GLC_DEF( glDeleteVertexArrays )
GLC_DEF( glEnableVertexAttribArray )
GLC_DEF( glDisableVertexAttribArray )
GLC_DEF( glVertexAttribPointer )
GLC_DEF( glGetAttribLocation )
GLC_DEF( glCreateShader )
GLC_DEF( glDeleteShader )
GLC_DEF( glShaderSource )
GLC_DEF( glCompileShader )
GLC_DEF( glGetShaderiv )
GLC_DEF( glGetShaderInfoLog )
GLC_DEF( glCreateProgram )
GLC_DEF( glDeleteProgram )
GLC_DEF( glAttachShader )
GLC_DEF( glDetachShader )
GLC_DEF( glLinkProgram )
GLC_DEF( glGetProgramiv )
GLC_DEF( glGetProgramInfoLog )
GLC_DEF( glUseProgram )
GLC_DEF( glGetUniformLocation )
GLC_DEF( glUniform1i )
GLC_DEF( glUniform2i )
GLC_DEF( glUniform1ui )
GLC_DEF( glUniform1f )
GLC_DEF( glUniform2f )
GLC_DEF( glUniform3f )
GLC_DEF( glUniform4f )
GLC_DEF( glUniform1fv )
GLC_DEF( glUniform1iv )
GLC_DEF( glUniform2fv )
GLC_DEF( glUniform3fv )
GLC_DEF( glUniform4fv )
GLC_DEF( glUniformMatrix3fv )
GLC_DEF( glUniformMatrix4fv )
GLC_DEF( glGenFramebuffers )
GLC_DEF( glBindFramebuffer )
GLC_DEF( glDeleteFramebuffers )
GLC_DEF( glFramebufferTexture2D )
GLC_DEF( glCheckFramebufferStatus )
GLC_DEF( glGenRenderbuffers )
GLC_DEF( glBindRenderbuffer )
GLC_DEF( glDeleteRenderbuffers )
GLC_DEF( glRenderbufferStorage )
GLC_DEF( glFramebufferRenderbuffer )
GLC_DEF( glGenerateMipmap )
GLC_DEF( glGetStringi )
GLC_DEF( glDebugMessageCallback )
GLC_DEF( glDebugMessageControl )
GLC_DEF( glDispatchCompute )
GLC_DEF( glDispatchComputeIndirect )
GLC_DEF( glBindImageTexture )
GLC_DEF( glMemoryBarrier )
GLC_DEF( glBindBufferBase )
GLC_DEF( glClearBufferData )
GLC_DEF( glDrawArraysIndirect )
GLC_DEF( glDrawArraysInstanced )
GLC_DEF( glPatchParameteri )
GLC_DEF( glGenQueries )
GLC_DEF( glDeleteQueries )
GLC_DEF( glBeginQuery )
GLC_DEF( glEndQuery )
GLC_DEF( glGetQueryObjectuiv )
GLC_DEF( glQueryCounter )
GLC_DEF( glGetQueryObjectui64v )
GLC_DEF( glProgramBinary )
GLC_DEF( glBlendFunci )
GLC_DEF( glDrawBuffers )
GLC_DEF( glClearBufferfv )
GLC_DEF( glTexImage3D )
GLC_DEF( glFramebufferTextureLayer )
GLC_DEF( glBlitFramebuffer )
GLC_DEF( glBlendEquation )
GLC_DEF( glTexImage2DMultisample )
/** @} */

#undef GLC_DEF

int glcoreHasCompute = 0; ///< Definition of glcoreHasCompute; set by glcoreInit() once the compute pointers are
                          ///< resolved.
int glcoreHasTess = 0;    ///< Definition of glcoreHasTess; set by glcoreInit() once glPatchParameteri is resolved.
int glcoreHasDebug = 0;   ///< Definition of glcoreHasDebug; set by glcoreInit().

/**
 * @brief Resolves a single GL entry point by name.
 *
 * Tries wglGetProcAddress() first; some drivers return small sentinel values (1, 2,
 * 3, or -1 cast to a pointer) instead of NULL to signal failure for the older GL 1.1
 * entry points wgl doesn't handle, so those are treated as failures too and the
 * lookup falls back to GetProcAddress() on a lazily-loaded opengl32.dll.
 * @param name Name of the GL function to resolve.
 * @return The resolved function pointer, or NULL if it could not be found either way.
 */

// ---------------------------------------------------------------------------
// KHR_debug output.
//
// Worth having because the alternative is so much worse: glGetError() only
// says THAT something failed, and the codebase's checkpoints report where it
// was NOTICED -- typically several subsystems past the call that raised it, so
// a label like "createTextures() 1" sends the reader to the wrong file. The
// driver, asked directly, names the call and usually the reason.
//
// SYNCHRONOUS on purpose: it costs performance, which is why this is only ever
// switched on by KALEIDO_GL_DEBUG, and buys the one thing that makes it useful
// -- the callback fires inside the offending call, so a debugger break or a
// stack walk lands on the culprit.
// ---------------------------------------------------------------------------

// ---- Stand-in textures, see glcore.h for the why -------------------------
/** Lazily created 1x1 black GL_TEXTURE_2D bound to sampler2D units a scene left unassigned; 0 until
 * glcoreDummyTex2D() first runs.
 *
 * Lives for the process (never deleted).
 **/
static GLuint s_dummy2D = 0;
/** Lazily created 1x1x1 black GL_TEXTURE_2D_ARRAY for unassigned sampler2DArray units; stays 0 when glTexImage3D is
 * unavailable or until glcoreDummyTex2DArray() first runs.
 **/
static GLuint s_dummy2DArray = 0;
/** Lazily created 1x1 GL_DEPTH_COMPONENT24 texture filled with 1.0 (far plane) in compare mode, so an unassigned
 * sampler2DShadow reads "nothing occludes"; 0 until glcoreDummyShadow() first runs.
 **/
static GLuint s_dummyShadow = 0;

GLuint glcoreDummyTex2D()
{
    if ( s_dummy2D == 0 )
    {
        const unsigned char black[4] = { 0, 0, 0, 255 };
        glGenTextures( 1, &s_dummy2D );
        glBindTexture( GL_TEXTURE_2D, s_dummy2D );
        glTexImage2D( GL_TEXTURE_2D, 0, GL_RGBA, 1, 1, 0, GL_RGBA,
                      GL_UNSIGNED_BYTE, black );
        glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR );
        glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR );
        glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE );
        glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE );
        glBindTexture( GL_TEXTURE_2D, 0 );
    }
    return s_dummy2D;
}

GLuint glcoreDummyTex2DArray()
{
    if ( s_dummy2DArray == 0 && glcore_glTexImage3D )
    {
        const unsigned char black[4] = { 0, 0, 0, 255 };
        glGenTextures( 1, &s_dummy2DArray );
        glBindTexture( GL_TEXTURE_2D_ARRAY, s_dummy2DArray );
        glTexImage3D( GL_TEXTURE_2D_ARRAY, 0, GL_RGBA, 1, 1, 1, 0, GL_RGBA,
                      GL_UNSIGNED_BYTE, black );
        glTexParameteri( GL_TEXTURE_2D_ARRAY, GL_TEXTURE_MIN_FILTER, GL_LINEAR );
        glTexParameteri( GL_TEXTURE_2D_ARRAY, GL_TEXTURE_MAG_FILTER, GL_LINEAR );
        glTexParameteri( GL_TEXTURE_2D_ARRAY, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE );
        glTexParameteri( GL_TEXTURE_2D_ARRAY, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE );
        glBindTexture( GL_TEXTURE_2D_ARRAY, 0 );
    }
    return s_dummy2DArray;
}

GLuint glcoreDummyShadow()
{
    if ( s_dummyShadow == 0 )
    {
        // 1.0 = the far plane, so every depth comparison passes and a lookup
        // reads as 'nothing occludes'. A zeroed texture would do the opposite
        // and black out whatever sampled it.
        const unsigned int far1 = 0xFFFFFFFFu;
        glGenTextures( 1, &s_dummyShadow );
        glBindTexture( GL_TEXTURE_2D, s_dummyShadow );
        glTexImage2D( GL_TEXTURE_2D, 0, GL_DEPTH_COMPONENT24, 1, 1, 0,
                      GL_DEPTH_COMPONENT, GL_UNSIGNED_INT, &far1 );
        glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR );
        glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR );
        glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE );
        glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE );
        glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_COMPARE_MODE,
                         GL_COMPARE_REF_TO_TEXTURE );
        glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_COMPARE_FUNC, GL_LEQUAL );
        glBindTexture( GL_TEXTURE_2D, 0 );
    }
    return s_dummyShadow;
}

/** Program id -> shader file, filled in by shader_setup (via glcoreNameProgram()) as programs are built.
 *
 * Only populated while KALEIDO_GL_DEBUG is on; a plain array keeps the
 * callback allocation-free, which matters because it runs inside the driver.
 **/
static std::map<unsigned, std::string> s_progNames;

void glcoreNameProgram( unsigned prog, const char *name )
{
    if ( prog && name )
        s_progNames[prog] = name;
}

const char *glcoreDebugProgramName( unsigned prog )
{
    std::map<unsigned, std::string>::const_iterator it = s_progNames.find( prog );
    return ( it == s_progNames.end() ) ? "?" : it->second.c_str();
}

static const char *s_debugMark = "?"; ///< Label of the render station last announced via glcoreDebugMark(), printed as
                                      ///< `at=` by glcDebugCb(); points at a string literal the caller keeps alive, "?"
                                      ///< when none was set.
/// @name KALEIDO_GPU_PASSES: the GPU time of each station between two glcoreDebugMark() calls (glcorePassFrame()).
///@{
static const int PassMarks = 40; ///< Stations one frame may time (paint() and the present pass name about 20).
static const int PassRing = 5;   ///< Frames in flight: a frame's timestamps are read four frames later.

/** One frame's timestamps. */
struct PassFrameT
{
    GLuint      query[PassMarks + 1];   ///< Timestamp queries; the last one issued is the frame's end.
    const char *station[PassMarks + 1]; ///< The station each timestamp opens (null: the frame's end).
    int         count;                  ///< Timestamps issued.
    bool        pending;                ///< Closed and not yet read.
};

/** One station's GPU time summed since the last `[gpupass]` line. */
struct PassSumT
{
    std::string station; ///< Its name.
    double      ms;      ///< Milliseconds summed over the frames read.
};

static PassFrameT                            s_passFrames[PassRing]; ///< The ring of frames in flight.
static int                                   s_passHead = 0;         ///< The slot the open frame writes.
static bool                                  s_passOpen = false;     ///< Inside glcorePassFrame( true ) .. ( false ).
static std::vector<PassSumT>                 s_passSums;             ///< Per station, in the order first seen.
static int                                   s_passRead = 0;         ///< Frames read since the last line.
static std::chrono::steady_clock::time_point s_passLast;             ///< When the last line was written.

/**  Whether the per-station timer runs: KALEIDO_GPU_PASSES set and the timestamp entry points resolved.
 *
 * @return
 *   True if it runs.
 **/
static bool passesOn()
{
    static const bool On = getenv( "KALEIDO_GPU_PASSES" ) != 0;
    return On && glcore_glQueryCounter && glcore_glGetQueryObjectui64v && glcore_glGenQueries
           && glcore_glGetQueryObjectuiv;
}

/**  Issues one timestamp into the open frame.
 *
 * @param station  The station it opens; null for the frame's end. (in)
 **/
static void passStamp( const char *station )
{
    PassFrameT &f = s_passFrames[s_passHead];
    glQueryCounter( f.query[f.count], GL_TIMESTAMP );
    f.station[f.count] = station;
    ++f.count;
}

/**  Reads a closed frame's timestamps, if the GPU is done with them (never waits), into the per-station sums.
 *
 * @param f  The frame. (in/out)
 **/
static void passRead( PassFrameT &f )
{
    if ( !f.pending || f.count < 2 )
        return;
    f.pending = false;
    GLuint ready = 0;
    glGetQueryObjectuiv( f.query[f.count - 1], 0x8867 /* GL_QUERY_RESULT_AVAILABLE */, &ready );
    if ( !ready )
        return; // dropped: they complete in order, so the last one says for all
    unsigned long long t[PassMarks + 1];
    for ( int i = 0; i < f.count; ++i )
        glGetQueryObjectui64v( f.query[i], GL_QUERY_RESULT, &t[i] );
    for ( int i = 0; i + 1 < f.count; ++i )
    {
        const double ms = ( t[i + 1] > t[i] ) ? ( t[i + 1] - t[i] ) * 1e-6 : 0.0;
        size_t       k = 0;
        while ( k < s_passSums.size() && s_passSums[k].station != f.station[i] )
            ++k;
        if ( k == s_passSums.size() )
            s_passSums.push_back( PassSumT{ f.station[i], 0.0 } );
        s_passSums[k].ms += ms;
    }
    ++s_passRead;
}

void glcorePassFrame( bool begin )
{
    if ( !passesOn() )
        return;
    if ( !begin )
    {
        if ( !s_passOpen )
            return;
        passStamp( nullptr );
        s_passFrames[s_passHead].pending = true;
        s_passOpen = false;
        s_passHead = ( s_passHead + 1 ) % PassRing;
        return;
    }
    static bool Made = false;
    if ( !Made )
    {
        Made = true;
        for ( PassFrameT &f : s_passFrames )
        {
            glGenQueries( PassMarks + 1, f.query );
            f.count = 0;
            f.pending = false;
        }
        s_passLast = std::chrono::steady_clock::now();
    }
    PassFrameT &f = s_passFrames[s_passHead]; // closed PassRing - 1 frames ago
    passRead( f );
    f.count = 0;
    s_passOpen = true;
    passStamp( "frame" );

    const std::chrono::steady_clock::time_point now = std::chrono::steady_clock::now();
    if ( now - s_passLast >= std::chrono::seconds( 1 ) && s_passRead > 0 )
    {
        double total = 0.0;
        for ( const PassSumT &s : s_passSums )
            total += s.ms;
        fprintf( stderr, "[gpupass] n=%d total=%.3f", s_passRead, total / s_passRead );
        for ( const PassSumT &s : s_passSums )
            fprintf( stderr, " %s=%.3f", s.station.c_str(), s.ms / s_passRead );
        fprintf( stderr, "\n" );
        s_passSums.clear();
        s_passRead = 0;
        s_passLast = now;
    }
}
///@}

void glcoreDebugMark( const char *station )
{
    s_debugMark = station ? station : "?";
    // the end of the frame needs the last slot
    if ( s_passOpen && station && s_passFrames[s_passHead].count < PassMarks )
        passStamp( station );
}

/**  KHR_debug callback: prints every non-notification driver message to stderr with severity, station, message id and
 * the bound program's shader file.
 *
 * @param type      Message type; GL_DEBUG_TYPE_ERROR is prefixed "ERROR/". (in)
 * @param id        Driver-assigned message id. (in)
 * @param severity  GL_DEBUG_SEVERITY_HIGH/MEDIUM/LOW/NOTIFICATION (the last is ignored). (in)
 * @param message   Driver-supplied text (may be null). (in)
 *
 * Runs synchronously inside the offending GL call (GL_DEBUG_OUTPUT_SYNCHRONOUS),
 * so a breakpoint here lands on the culprit. Notifications are dropped; the
 * source, length and user-pointer arguments are unused.
 **/
static void APIENTRY glcDebugCb( GLenum /*source*/, GLenum type, GLuint id,
                                 GLenum        severity, GLsizei /*length*/,
                                 const GLchar *message, const void * /*user*/ )
{
    if ( severity == GL_DEBUG_SEVERITY_NOTIFICATION )
        return;
    const char *sev = ( severity == GL_DEBUG_SEVERITY_HIGH )     ? "high"
                      : ( severity == GL_DEBUG_SEVERITY_MEDIUM ) ? "medium"
                                                                 : "low";
    // The bound program is what turns "some shader does X" into a file name:
    // glcoreDebugProgramName() is filled in by the engine as it compiles.
    GLint prog = 0;
    glGetIntegerv( GL_CURRENT_PROGRAM, &prog );
    fprintf( stderr, "GLDEBUG [%s%s] at=%s id=%u prog=%d(%s): %s\n", ( type == GL_DEBUG_TYPE_ERROR ) ? "ERROR/" : "",
             sev, s_debugMark, static_cast<unsigned>( id ), static_cast<int>( prog ),
             glcoreDebugProgramName( static_cast<unsigned>( prog ) ), message ? message : "(no message)" );
}

void glcoreEnableDebugOutput()
{
    if ( !glcoreHasDebug )
    {
        fprintf( stderr, "GLDEBUG: KHR_debug not available on this driver\n" );
        return;
    }
    glEnable( GL_DEBUG_OUTPUT );
    glEnable( GL_DEBUG_OUTPUT_SYNCHRONOUS );
    glDebugMessageCallback( glcDebugCb, 0 );
    // Everything on, then silence the notification firehose in the callback.
    glDebugMessageControl( GL_DONT_CARE, GL_DONT_CARE, GL_DONT_CARE, 0, 0, GL_TRUE );
    fprintf( stderr, "GLDEBUG: synchronous debug output enabled\n" );
}
/**  Resolves one GL entry point by name with the context current.
 *
 * @param name  Exact GL function name, e.g. "glGenBuffers". (in)
 *
 * @return
 *   The function pointer, or null if the driver does not provide it.
 *
 * On Windows tries wglGetProcAddress first and falls back to opengl32.dll's
 * exports for the GL 1.1 functions wgl does not hand out (treating wgl's
 * small sentinel return values as failure); elsewhere defers to
 * Platform::glProcAddress().
 **/
static void *glcGet( const char *name );
void        *glcoreProc( const char *name )
{
    return glcGet( name );
}
static void *glcGet( const char *name )
{
#ifndef _WIN32
    // glX / dlsym; see Platform.cpp. The wgl path below is untouched.
    return Platform::glProcAddress( name );
#else
    void *p = reinterpret_cast<void *>( wglGetProcAddress( name ) );
    // wgl returns small sentinel values for failure on some drivers.
    if ( p == 0 || p == reinterpret_cast<void *>( 1 ) || p == reinterpret_cast<void *>( 2 )
         || p == reinterpret_cast<void *>( 3 ) || p == reinterpret_cast<void *>( -1 ) )
    {
        static HMODULE gl32 = 0;
        if ( !gl32 )
            gl32 = LoadLibraryA( "opengl32.dll" );
        p = gl32 ? reinterpret_cast<void *>( GetProcAddress( gl32, name ) ) : 0;
    }
    return p;
#endif
}

/**
 * @def GLC_LOAD(name)
 * @brief Local to glcoreInit(): resolves the REQUIRED entry point @p name into its `glcore_<name>` pointer; a miss logs
 * "MISSING" and clears the function's `ok` flag.
 */
/**
 * @def GLC_LOAD_OPT(name)
 * @brief Local to glcoreInit(): resolves the OPTIONAL entry point @p name (compute, tessellation, OIT blending, history
 * ring); a miss only logs "not available" and leaves the pointer null for the feature flags to test.
 */
/**  Resolves every declared GL function pointer, with the GL context current.
 *
 * Uses the local GLC_LOAD/GLC_LOAD_OPT macros: GLC_LOAD resolves a required entry
 * point and clears the overall success flag (and logs to stderr) if missing;
 * GLC_LOAD_OPT resolves an optional one (compute, tessellation, order-independent
 * transparency blending, frame-history-ring) and only logs, without failing the call.
 * Finishes by deriving glcoreHasCompute (all five core compute entry points present)
 * and glcoreHasTess (glPatchParameteri present), and logging a one-line summary of
 * which optional subsystems are available.
 **/
int glcoreInit( void )
{
    int ok = 1;
#define GLC_LOAD( name )                                  \
    glcore_##name = (PFN_##name)glcGet( #name );          \
    if ( !glcore_##name )                                 \
    {                                                     \
        fprintf( stderr, "glcore: MISSING %s\n", #name ); \
        ok = 0;                                           \
    }
#define GLC_LOAD_OPT( name )                     \
    glcore_##name = (PFN_##name)glcGet( #name ); \
    if ( !glcore_##name )                        \
        fprintf( stderr, "glcore: optional %s not available\n", #name );

    GLC_LOAD( glActiveTexture )
    GLC_LOAD( glGenBuffers )
    GLC_LOAD( glBindBuffer )
    GLC_LOAD( glBufferData )
    GLC_LOAD( glBufferSubData )
    GLC_LOAD( glDeleteBuffers )
    GLC_LOAD( glMapBuffer )
    GLC_LOAD( glUnmapBuffer )
    GLC_LOAD( glGenVertexArrays )
    GLC_LOAD( glBindVertexArray )
    GLC_LOAD( glDeleteVertexArrays )
    GLC_LOAD( glEnableVertexAttribArray )
    GLC_LOAD( glDisableVertexAttribArray )
    GLC_LOAD( glVertexAttribPointer )
    GLC_LOAD( glGetAttribLocation )
    GLC_LOAD( glCreateShader )
    GLC_LOAD( glDeleteShader )
    GLC_LOAD( glShaderSource )
    GLC_LOAD( glCompileShader )
    GLC_LOAD( glGetShaderiv )
    GLC_LOAD( glGetShaderInfoLog )
    GLC_LOAD( glCreateProgram )
    GLC_LOAD( glDeleteProgram )
    GLC_LOAD( glAttachShader )
    GLC_LOAD( glDetachShader )
    GLC_LOAD( glLinkProgram )
    GLC_LOAD( glGetProgramiv )
    GLC_LOAD( glGetProgramInfoLog )
    GLC_LOAD( glUseProgram )
    GLC_LOAD( glGetUniformLocation )
    GLC_LOAD( glUniform1i )
    GLC_LOAD( glUniform2i )
    GLC_LOAD( glUniform1ui )
    GLC_LOAD( glUniform1f )
    GLC_LOAD( glUniform2f )
    GLC_LOAD( glUniform3f )
    GLC_LOAD( glUniform4f )
    GLC_LOAD( glUniform1fv )
    GLC_LOAD( glUniform1iv )
    GLC_LOAD( glUniform2fv )
    GLC_LOAD( glUniform3fv )
    GLC_LOAD( glUniform4fv )
    GLC_LOAD( glUniformMatrix3fv )
    GLC_LOAD( glUniformMatrix4fv )
    GLC_LOAD( glGenFramebuffers )
    GLC_LOAD( glBindFramebuffer )
    GLC_LOAD( glDeleteFramebuffers )
    GLC_LOAD( glFramebufferTexture2D )
    GLC_LOAD( glCheckFramebufferStatus )
    GLC_LOAD( glGenRenderbuffers )
    GLC_LOAD( glBindRenderbuffer )
    GLC_LOAD( glDeleteRenderbuffers )
    GLC_LOAD( glRenderbufferStorage )
    GLC_LOAD( glFramebufferRenderbuffer )
    GLC_LOAD( glGenerateMipmap )
    GLC_LOAD( glGetStringi )
    // Compute (GL 4.3): required for the compute-shader path, but the app
    // still RUNS without it (fragment ping-pong fallbacks stay in place).
    GLC_LOAD_OPT( glDebugMessageCallback )
    GLC_LOAD_OPT( glDebugMessageControl )
    GLC_LOAD_OPT( glDispatchCompute )
    GLC_LOAD_OPT( glDispatchComputeIndirect )
    GLC_LOAD_OPT( glBindImageTexture )
    GLC_LOAD_OPT( glMemoryBarrier )
    GLC_LOAD_OPT( glBindBufferBase )
    GLC_LOAD_OPT( glClearBufferData )
    GLC_LOAD_OPT( glDrawArraysIndirect )
    // Optional, not mandatory: only geom="mesh" scenes that ask for
    // instances="N" need it, and Scene3DShader falls back to a plain
    // glDrawArrays when the pointer is null.
    GLC_LOAD_OPT( glDrawArraysInstanced )
    // Occlusion queries -- only for the coverage measurement
    // (KALEIDO_COVER_LOG).  Optional: without them everything keeps running,
    // only the measurement is dropped.
    GLC_LOAD_OPT( glGenQueries )
    GLC_LOAD_OPT( glDeleteQueries )
    GLC_LOAD_OPT( glBeginQuery )
    GLC_LOAD_OPT( glEndQuery )
    GLC_LOAD_OPT( glGetQueryObjectuiv )
    GLC_LOAD_OPT( glQueryCounter ) // KALEIDO_GPU_PASSES only (optional: without them no per-station times)
    GLC_LOAD_OPT( glGetQueryObjectui64v )
    GLC_LOAD_OPT( glProgramBinary )
    GLC_LOAD_OPT( glPatchParameteri )
    GLC_LOAD_OPT( glBlendFunci )
    GLC_LOAD_OPT( glDrawBuffers )
    GLC_LOAD_OPT( glClearBufferfv )
    // Frame history ring (optional: without these, echo/rewind simply stay off)
    GLC_LOAD_OPT( glTexImage3D )
    GLC_LOAD_OPT( glFramebufferTextureLayer )
    GLC_LOAD_OPT( glBlitFramebuffer )
    GLC_LOAD_OPT( glBlendEquation ) // the light cap of 16-bit frames (optional: without it no cap)
    // MSAA for 3D scenes (optional: without it, scenes just render unaliased
    // as before -- see RenderPipeline::ensureMsaaTargets()).
    GLC_LOAD_OPT( glTexImage2DMultisample )

    glcoreHasCompute = ( glcore_glDispatchCompute && glcore_glBindImageTexture
                         && glcore_glMemoryBarrier && glcore_glBindBufferBase
                         && glcore_glClearBufferData )
                           ? 1
                           : 0;
    // Geometry shaders need no extra entry point (core since 3.2); only
    // tessellation adds one, so glPatchParameteri is the whole test.
    glcoreHasTess = ( glcore_glPatchParameteri != 0 ) ? 1 : 0;
    glcoreHasDebug = ( glcore_glDebugMessageCallback
                       && glcore_glDebugMessageControl )
                         ? 1
                         : 0;

    fprintf( stderr, "glcore: compute pipeline %s, tessellation %s\n",
             glcoreHasCompute ? "available" : "NOT available (fragment fallbacks)",
             glcoreHasTess ? "available" : "NOT available" );

#undef GLC_LOAD
#undef GLC_LOAD_OPT
    return ok;
}
