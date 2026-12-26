/*****************************************************************************\
 *                              shader_setup
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Implementation of shader_setup.h: file-based GLSL source loading, per-stage compile/link diagnostics, and the
 *  fragment-only / vertex+fragment / full-pipeline / compute program builders.
 *
 *  @author René Weller
 */

#include <stdio.h>
#include <stdlib.h>
#include <string.h>


#include "textfile.h"
#include "shader_setup.h"
#include "ShaderForge.h"
#include "ShaderWorker.h"
#include <QtCore/QThreadPool>

#include <atomic>
#include <iterator>
#include <map>
#include <memory>
#include <string>
#include <chrono>
#include <cstdlib>

// Opengl feedback about shaders

/**  Prints a shader's compile status and info log (if any) to stderr.
 *
 * @param sh_id  The GL shader object to query (must already have glCompileShader called on it). (in)
 **/
void printShaderInfoLog( GLuint sh_id )
{
    GLint   infolog_length = 0, status;
    GLsizei chars_written = 0;
    char   *info_log;

    glGetShaderiv( sh_id, GL_COMPILE_STATUS, &status );
    fprintf( stderr, "Compilation: %s\n", status ? "OK" : "FAILED!" );

    glGetShaderiv( sh_id, GL_INFO_LOG_LENGTH, &infolog_length );
    if ( infolog_length > 0 )
    {
        info_log = static_cast<char *>( malloc( infolog_length ) );
        glGetShaderInfoLog( sh_id, infolog_length, &chars_written, info_log );
        if ( strlen( info_log ) > 0 )
            fprintf( stderr, "InfoLog: %s\n", info_log );
        free( info_log );
    }
}

/**  Prints a program's link status and info log (if any) to stderr.
 *
 * @param prog_id  The GL program object to query (must already have glLinkProgram called on it). (in)
 **/
void printProgramInfoLog( GLuint prog_id )
{
    GLint   infolog_length = 0, status;
    GLsizei chars_written = 0;
    char   *info_log;

    glGetProgramiv( prog_id, GL_LINK_STATUS, &status );
    fprintf( stderr, "Linking: %s\n", status ? "OK" : "FAILED!" );

    glGetProgramiv( prog_id, GL_INFO_LOG_LENGTH, &infolog_length );
    if ( infolog_length > 0 )
    {
        info_log = static_cast<char *>( malloc( infolog_length ) );
        glGetProgramInfoLog( prog_id, infolog_length, &chars_written, info_log );
        if ( strlen( info_log ) > 0 )
            fprintf( stderr, "InfoLog: %s\n", info_log );
        free( info_log );
    }
}



// load & use shaders

/**  Loads a shader source file into an already-created shader object, compiles it, logs the result, and attaches it
 * to a program.
 *
 * @param program_id  The GL program to attach the compiled shader to. (in)
 * @param shader_id   An already-created (glCreateShader) shader object to fill and compile. (in)
 * @param filename    Path to the GLSL source file to load. (in)
 *
 * Fails hard: a missing source file is treated as a broken installation, not a recoverable
 * condition, so this prints an error and calls exit(1) rather than returning an error code. A
 * compile failure, by contrast, is only logged (via printShaderInfoLog) — the shader is attached
 * regardless, and it is up to the caller to check the program's link status.
 **/
void loadAttachShader( GLuint program_id, GLuint shader_id, const char *filename )
{
    const std::string shadersource = textFileRead( filename );

    if ( shadersource.empty() )
    {
        fprintf( stderr, "Couldn't load shader source '%s' !\n", filename );
        exit( 1 );
    }
    const GLchar *text = shadersource.c_str();
    glShaderSource( shader_id, 1, &text, NULL );
    glCompileShader( shader_id );
    printShaderInfoLog( shader_id );
    glAttachShader( program_id, shader_id );
}


// The ONE shared vertex shader for every fullscreen pass (core profile has
// no fixed-function vertex path): compiled once, attached to each program.
/**  Returns the process-wide shared fullscreen-quad vertex shader, compiling it from Engine\\Fullscreen.vert on first
 * call.
 *
 * @return
 *   The GL vertex shader object id (same value on every call after the first).
 *
 * Exits the process if the file is missing (see loadAttachShader()'s rationale — a missing engine
 * asset is a broken install).
 **/
static GLuint fullscreenVertShader()
{
    static GLuint vs = 0;
    if ( vs == 0 )
    {
        vs = glCreateShader( GL_VERTEX_SHADER );
        const std::string src = textFileRead( "..\\Engine\\Fullscreen.vert" );
        if ( src.empty() )
        {
            fprintf( stderr, "FATAL: Engine\\Fullscreen.vert missing!\n" );
            exit( 1 );
        }
        const GLchar *text = src.c_str();
        glShaderSource( vs, 1, &text, NULL );
        glCompileShader( vs );
        printShaderInfoLog( vs );
    }
    return vs;
}

/**  Links a program with its shaders attached; on link failure deletes it and returns 0.
 *
 * @param prog  Program object with all stages attached, not yet linked. (in)
 *
 * @return
 *   @p prog (now linked and bound via glUseProgram) on success; 0 after deleting it on failure (the info log is
 *   printed either way).
 *
 * A program that fails to LINK (as opposed to a missing FILE, which
 * loadAttachShader() already treats as fatal) used to be returned anyway:
 * initUniforms() would resolve every uniform to -1 on it, and the first
 * glUseProgram() on that non-zero-but-unlinked id is invalid per the GL
 * spec, so the driver silently leaves whatever program was PREVIOUSLY bound
 * active — the broken scene ends up rendering the last-good scene's shader
 * under its own (wrong) audio-reactive parameters, with no diagnostic
 * beyond the easily-missed "Linking: FAILED!" log line. Returning 0 instead
 * (mirroring setShadersPipeline()'s existing convention below) turns that
 * into a clean glUseProgram(0) at draw time -- the broken scene just draws
 * nothing, which is what Scene3DShader's pipeline path already does today.
 **/
static GLuint linkOrFail( GLuint prog )
{
    glLinkProgram( prog );
    printProgramInfoLog( prog );
    GLint linked = 0;
    glGetProgramiv( prog, GL_LINK_STATUS, &linked );
    if ( !linked )
    {
        glDeleteProgram( prog );
        return 0;
    }
    glUseProgram( prog );
    return prog;
}

// ---------------------------------------------------------------------------
// Program cache -- see the block comment in shader_setup.h for the why.
//
// Two maps: source-key -> program, and program -> reference count. The KEY map
// is what a rebuild consults; the REFCOUNT is what keeps a program alive. They
// are separate on purpose, and that is what makes hot-reload correct: dropping
// a key makes the next compile build afresh, while the scenes still holding the
// old program keep it until they let go.
//
// GL work is single-threaded here (the mesh warm-up worker loads geometry, not
// shaders), so no locking.
// ---------------------------------------------------------------------------
static std::map<std::string, GLuint> s_progByKey; ///< source files -> linked program.
static std::map<GLuint, int>         s_progRefs;  ///< program -> how many callers hold it.
/** The disk cache's key of each program asked for, by its key here; the sources are read for it once. */
static std::map<std::string, std::string> s_forgeKeys;
/** A program being looked up on the disk, in a thread of its own (aheadThread()). */
struct LookS
{
    ForgeJob          job;             ///< What was found.
    bool              missing = false; ///< A source is not there.
    std::atomic<bool> done{ false };   ///< The rest stands.
};
static std::map<std::string, std::shared_ptr<LookS>> s_looks; ///< Of the programs whose job was not given to the helper
                                                              ///< yet, by key.
static int    s_progReuses = 0;                               ///< How often a build was answered from the cache.
static double s_progBuildMs = 0.0;                            ///< Wall-clock ms spent in real compiles/links.

/**  Monotonic milliseconds; only ever used as a difference.
 *
 * @return
 *   Milliseconds of a steady clock.
 **/
static double nowMs()
{
    using namespace std::chrono;
    return duration<double, std::milli>(
               steady_clock::now().time_since_epoch() )
        .count();
}

/**  Builds the cache key.
 *
 * @param tag  Which builder: "FS", "FSV", "VF", "PL" or "CS". (in)
 * @param a    First source file (or NULL). (in)
 * @param b    Second source file or the variant's defines (or NULL). (in)
 * @param c    Third source file (or NULL). (in)
 * @param d    Fourth source file (or NULL). (in)
 * @param e    Fifth source file (or NULL). (in)
 *
 * @return
 *   The tag and the five parts joined by '|'.
 *
 * The tag matters: setShaders() ignores its vert argument and always uses the shared fullscreen vertex shader, so its
 * programs are NOT interchangeable with setShadersVF()'s.
 **/
static std::string progKey( const char *tag, const char *a, const char *b,
                            const char *c, const char *d, const char *e )
{
    std::string k( tag );
    const char *parts[5] = { a, b, c, d, e };
    for ( int i = 0; i < 5; ++i )
    {
        k += '|';
        if ( parts[i] )
            k += parts[i];
    }
    return k;
}

/**  KALEIDO_NO_SHADER_CACHE=1 turns the cache off without a rebuild.
 *
 * @return
 *   True if KALEIDO_NO_SHADER_CACHE is set.
 *
 *  Kept because the cache changes object LIFETIMES, and lifetime bugs are
 *  exactly the kind that get blamed on whatever changed last. Being able to
 *  A/B it inside one binary is the difference between attributing a fault
 *  and guessing at it.
 **/
static bool cacheOff()
{
    static const bool Off = ( getenv( "KALEIDO_NO_SHADER_CACHE" ) != 0 );
    return Off;
}

/**  Cache lookup.
 *
 * @param key  The cache key (progKey()). (in)
 *
 * @return
 *   The cached program, now bound and with one more reference; 0 if absent or the cache is off.
 *
 * Also re-binds, because the builders leave the program bound (linkOrFail does) and a hit must be indistinguishable
 * from a build -- otherwise the GL state after the call depends on cache luck.
 *
 * @sideeffects
 *   Changes s_progRefs, s_progReuses.
 **/
static GLuint progLookup( const std::string &key )
{
    if ( cacheOff() )
        return 0;
    std::map<std::string, GLuint>::iterator it = s_progByKey.find( key );
    if ( it == s_progByKey.end() )
        return 0;
    ++s_progRefs[it->second];
    ++s_progReuses;
    glUseProgram( it->second );
    return it->second;
}

/**  Records a freshly built program.
 *
 * @param key   The cache key (progKey()). (in)
 * @param prog  The program just built; 0 is not stored. (in)
 * @param refs  References handed out with it: 1 when the caller takes the program (a blocking build), 0 when it
 *              only waits in the cache (a background build -- whoever takes it, progLookup() or
 *              shaderVariantTake(), adds its own reference). (in)
 *
 * @return
 *   prog.
 *
 * A failed build (0) is not cached -- a later attempt should get the chance to fail loudly again.
 *
 * Until 20.11.2026 the background builds were stored with one reference that nobody held, so their programs never
 * came back to 0 and stayed in the driver for the rest of the session: every scene the warm-up had built, and every
 * variant a walking lab had ever asked for (Tools/soak.py, F1 of docs/PLAN_2026-11-20.md).
 *
 * @sideeffects
 *   Changes s_progByKey, s_progRefs.
 **/
static GLuint progStore( const std::string &key, GLuint prog, int refs = 1 )
{
    // Name it for the debug callback while we still know which files went in.
    if ( prog )
        glcoreNameProgram( static_cast<unsigned>( prog ), key.c_str() );
    if ( prog && !cacheOff() )
    {
        s_progByKey[key] = prog;
        s_progRefs[prog] = refs;
    }
    return prog;
}

void shaderProgramRelease( GLuint prog )
{
    if ( !prog )
        return;
    std::map<GLuint, int>::iterator r = s_progRefs.find( prog );
    if ( r == s_progRefs.end() )
    {
        // Never came from the cache (or was already released): the caller owns it.
        glDeleteProgram( prog );
        return;
    }
    if ( --r->second > 0 )
        return;
    for ( std::map<std::string, GLuint>::iterator k = s_progByKey.begin();
          k != s_progByKey.end(); ++k )
        if ( k->second == prog )
        {
            s_progByKey.erase( k );
            break;
        }
    s_progRefs.erase( r );
    glDeleteProgram( prog );
}

int shaderCacheDrop( const char *bareFileName )
{
    if ( !bareFileName || !*bareFileName )
        return 0;
    const std::string                       needle( bareFileName );
    int                                     n = 0;
    std::map<std::string, GLuint>::iterator it = s_progByKey.begin();
    for ( auto k = s_forgeKeys.begin(); k != s_forgeKeys.end(); ) // (its sources are others now)
        k = k->first.find( needle ) != std::string::npos ? s_forgeKeys.erase( k ) : std::next( k );
    for ( auto k = s_looks.begin(); k != s_looks.end(); )
        k = k->first.find( needle ) != std::string::npos ? s_looks.erase( k ) : std::next( k );
    while ( it != s_progByKey.end() )
    {
        if ( it->first.find( needle ) != std::string::npos )
        {
            // Only the KEY goes. The program stays until its holders release it,
            // which is what lets several scenes reload one after another without
            // the first one deleting the shader the others are still drawing with.
            // A background build nobody has taken yet has no holder: it goes now.
            std::map<GLuint, int>::iterator r = s_progRefs.find( it->second );
            if ( r != s_progRefs.end() && r->second <= 0 )
            {
                glDeleteProgram( it->second );
                s_progRefs.erase( r );
            }
            s_progByKey.erase( it++ );
            ++n;
        }
        else
            ++it;
    }
    return n;
}

void shaderCacheStats( int *programs, int *reuses, double *buildMs )
{
    if ( programs )
        *programs = static_cast<int>( s_progByKey.size() );
    if ( reuses )
        *reuses = s_progReuses;
    if ( buildMs )
        *buildMs = s_progBuildMs;
}
// ---------------------------------------------------------------------------
// Background builds (GL_KHR_parallel_shader_compile / GL_ARB_parallel_shader_compile).
//
// A plain compile blocks the render thread until the driver is done: a few ms
// for most scenes, but SECONDS for a chain lab when the driver's shader cache
// is cold (after every shader change, a driver update, a fresh install) -- the
// warm-up then froze the picture.  With the extension the driver compiles on
// its own threads: we hand it the source, link, and only ask the non-blocking
// GL_COMPLETION_STATUS until it is done; then the program goes into the cache.
// ---------------------------------------------------------------------------
#ifndef GL_COMPLETION_STATUS_KHR
/** GL_KHR_parallel_shader_compile's non-blocking 'done' query (where the headers lack it). */
#define GL_COMPLETION_STATUS_KHR 0x91B1
#endif
/** One background build: its cache key, its program and its fragment shader (deleted when collected). */
struct PrebuildJob
{
    std::string key;  ///< Program cache key.
    GLuint      prog; ///< The program being linked.
    GLuint      fs;   ///< Its fragment shader.
};
static std::map<std::string, PrebuildJob> s_prebuild;      ///< Builds still running, by key.
static int                                s_parallel = -1; ///< -1 unknown, 0 no, 1 yes
/**  Whether the driver compiles in the background (GL_KHR_parallel_shader_compile, or the ARB variant), unless
 * KALEIDO_NO_PARALLEL_COMPILE is set.
 *
 * @return
 *   True if the driver compiles in the background (GL_KHR/ARB_parallel_shader_compile; asked once).
 *
 * @sideeffects
 *   Changes s_parallel.
 **/
static bool parallelCompile()
{
    if ( s_parallel >= 0 )
        return s_parallel == 1;
    s_parallel = 0;
    if ( const char *e = getenv( "KALEIDO_NO_PARALLEL_COMPILE" ) )
    {
        (void)e;
        return false;
    }
    GLint n = 0;
    glGetIntegerv( GL_NUM_EXTENSIONS, &n );
    bool has = false;
    for ( GLint i = 0; i < n && !has; ++i )
    {
        const char *ext = reinterpret_cast<const char *>( glGetStringi( GL_EXTENSIONS, static_cast<GLuint>( i ) ) );
        if ( ext
             && ( !strcmp( ext, "GL_KHR_parallel_shader_compile" )
                  || !strcmp( ext, "GL_ARB_parallel_shader_compile" ) ) )
            has = true;
    }
    if ( has )
    {
        // reinterpret_cast: a data pointer becomes a function pointer -- MSVC let static_cast through, GCC does not.
        typedef void( APIENTRY * MaxThreadsFnT )( GLuint );
        MaxThreadsFnT fn = reinterpret_cast<MaxThreadsFnT>( glcoreProc( "glMaxShaderCompilerThreadsKHR" ) );
        if ( !fn )
            fn = reinterpret_cast<MaxThreadsFnT>( glcoreProc( "glMaxShaderCompilerThreadsARB" ) );
        if ( fn )
            fn( 0xFFFFFFFFu ); // as many threads as the driver likes
        s_parallel = 1;
    }
    fprintf( stderr, "SHADER: background compile %s\n", s_parallel ? "on (parallel_shader_compile)" : "off" );
    return s_parallel == 1;
}

// (documented in shader_setup.h)
bool shaderPrebuildAvailable()
{
    return parallelCompile();
}

// (documented in shader_setup.h)
bool shaderPrebuildStart( const char *frag_source )
{
    if ( !parallelCompile() )
        return false;
    const std::string key = progKey( "FS", frag_source, 0, 0, 0, 0 );
    if ( s_progByKey.count( key ) || s_prebuild.count( key ) )
        return true;
    const std::string src = textFileRead( frag_source );
    if ( src.empty() )
        return false;
    PrebuildJob j;
    j.key = key;
    j.prog = glCreateProgram();
    glAttachShader( j.prog, fullscreenVertShader() );
    j.fs = glCreateShader( GL_FRAGMENT_SHADER );
    const GLchar *text = src.c_str();
    glShaderSource( j.fs, 1, &text, NULL );
    glCompileShader( j.fs ); // no status query: that would block
    glAttachShader( j.prog, j.fs );
    glLinkProgram( j.prog );
    s_prebuild[key] = j;
    return true;
}

// ---------------------------------------------------------------------------
// Programs from the disk cache, built ahead by the helper process (ShaderForge.h, 26.12.2026).
//
// The driver-parallel build above still blocks: its link-status query waits until the program is really there, 70 ms
// at the median and up to 4.8 s on a cold driver cache, in the picture's thread.  A program that the helper built is
// loaded in a few ms.  So every build looks into the disk cache first, and the host has what comes next put there.
// ---------------------------------------------------------------------------
/**  The key of a program in this file's cache.
 *
 * @param f  Its files. (in)
 *
 * @return
 *   The key its builder uses.
 **/
static std::string filesKey( const ProgramFiles &f )
{
    return f.vert.empty() ? progKey( "FS", f.frag.c_str(), 0, 0, 0, 0 )
                          : progKey( "PL", f.vert.c_str(), f.tesc.c_str(), f.tese.c_str(), f.geom.c_str(),
                                     f.frag.c_str() );
}

/**  Reads a program's sources.
 *
 * @param f  Its files. (in)
 *
 * @return
 *   The stages; those whose file does not exist are empty.
 **/
static ForgeStages readStages( const ProgramFiles &f )
{
    const auto read = []( const std::string &name )
    { return name.empty() ? std::string() : textFileRead( name.c_str() ); };
    return { read( f.frag ), read( f.vert ), read( f.tesc ), read( f.tese ), read( f.geom ) };
}

/**  Takes a program from the disk cache.
 *
 * @param key  Its key in this file's cache. (in)
 * @param f    Its files. (in)
 *
 * @return
 *   The program, bound, as a build leaves it; 0 if it is not there.
 *
 * @sideeffects
 *   Changes s_forgeKeys, s_progBuildMs.
 **/
static GLuint fromDisk( const std::string &key, const ProgramFiles &f )
{
    if ( !shaderForgeAvailable() )
        return 0;
    const double t0 = nowMs();
    auto         at = s_forgeKeys.find( key );
    if ( at == s_forgeKeys.end() )
        at = s_forgeKeys.emplace( key, shaderForgeKey( readStages( f ) ) ).first;
    const GLuint prog = shaderForgeLoad( at->second );
    if ( prog )
        glUseProgram( prog );
    s_progBuildMs += nowMs() - t0;
    return prog;
}

bool shaderAheadAvailable()
{
    static const bool Off = getenv( "KALEIDO_NO_BUILD_AHEAD" ) != 0;
    return !Off && shaderForgeAvailable();
}

BuildStateE shaderAhead( const ProgramFiles &files, bool start )
{
    const std::string key = filesKey( files );
    if ( s_progByKey.count( key ) )
        return BUILD_READY;
    const auto told = []( ForgeStateE s )
    {
        return s == FORGE_STORED    ? BUILD_READY
               : s == FORGE_FAILED  ? BUILD_FAILED
               : s == FORGE_RUNNING ? BUILD_RUNNING
                                    : BUILD_WAITS;
    };
    const auto at = s_looks.find( key );
    if ( at == s_looks.end() )
    {
        const auto        known = s_forgeKeys.find( key );
        const ForgeStateE now = known != s_forgeKeys.end() ? shaderForgeState( known->second ) : FORGE_ABSENT;
        if ( now != FORGE_ABSENT || !start )
            return told( now );
        const auto look = s_looks[key] = std::make_shared<LookS>();
        aheadThread().start( [look, files]
        {
            const ForgeStages stages = readStages( files );
            look->missing = stages.frag.empty() || ( !files.vert.empty() && stages.vert.empty() );
            if ( !look->missing )
                look->job = shaderForgeLook( stages );
            look->done = true;
        } );
        return BUILD_WAITS;
    }
    if ( !at->second->done )
        return BUILD_WAITS;
    if ( at->second->missing )
        return BUILD_FAILED; // (the builder says what is missing)
    const std::string forge_key = s_forgeKeys[key] = at->second->job.key;
    if ( start && shaderForgeAhead( at->second->job ) )
        s_looks.erase( at );
    return told( shaderForgeState( forge_key ) );
}

static std::map<std::string, int> s_variantFailed; ///< variant keys whose build failed (no retry)

/**  Hands one finished background build to the program cache (its link-status query may block).
 *
 * @param j  The finished build. (in)
 *
 * @return
 *   The program if it linked, else 0 (logged).
 *
 * @sideeffects
 *   Changes s_variantFailed.
 **/
static GLuint collectPrebuild( const PrebuildJob &j )
{
    GLint        linked = 0;
    const double t_l0 = nowMs();
    glGetProgramiv( j.prog, GL_LINK_STATUS, &linked );
    if ( getenv( "KALEIDO_SPEC_LOG" ) && nowMs() - t_l0 > 5.0 )
        fprintf( stderr, "SPEC link status took %.1f ms\n", nowMs() - t_l0 );
    if ( !linked && j.key.compare( 0, 4, "FSV|" ) == 0 )
    {
        // a variant has no blocking twin that would log it later: log it now
        fprintf( stderr, "SHADER: variant build failed: %.120s\n", j.key.c_str() );
        printShaderInfoLog( j.fs );
        printProgramInfoLog( j.prog );
        s_variantFailed[j.key] = 1;
    }
    glDeleteShader( j.fs ); // flagged; freed with the program
    if ( linked )
        return progStore( j.key, j.prog, 0 ); // nobody holds it yet
    glDeleteProgram( j.prog );                // the blocking path will build it again and log why
    return 0;
}

int shaderPrebuildPoll()
{
    // The driver reports a build complete, and the link-status query still
    // blocks 5-15 ms on NVIDIA: collecting all finished ones at once made the
    // chain labs' warm-up (120 small pass shaders) 260-300 ms frames.  A few
    // ms per frame; the rest waits for the next poll.
    const double t0 = nowMs();
    for ( auto it = s_prebuild.begin(); it != s_prebuild.end() && nowMs() - t0 < 3.0; )
    {
        GLint done = 0;
        glGetProgramiv( it->second.prog, GL_COMPLETION_STATUS_KHR, &done );
        if ( !done )
        {
            ++it;
            continue;
        }
        collectPrebuild( it->second );
        it = s_prebuild.erase( it );
    }
    return static_cast<int>( s_prebuild.size() );
}

static std::map<std::string, int> s_workerPending; ///< variant keys queued on the compile worker

bool shaderVariantStart( const char *frag_source, const std::string &defines )
{
    const std::string key = progKey( "FSV", frag_source, defines.c_str(), 0, 0, 0 );
    if ( s_progByKey.count( key ) || s_prebuild.count( key ) || s_variantFailed.count( key )
         || s_workerPending.count( key ) )
        return true;
    const bool worker = shaderWorkerUsable();
    if ( !worker && !parallelCompile() )
        return false;
    std::string text = textFileRead( frag_source );
    if ( text.empty() )
        return false;
    const size_t nl = text.find( '\n' ); // after "#version ..."
    text.insert( nl == std::string::npos ? text.size() : nl + 1, defines );
    // The worker thread builds it start to finish: the driver's own background
    // compile still blocked ~0.8 s on the link-status query (ShaderWorker.h).
    if ( worker )
    {
        shaderWorkerSubmit( key, text );
        s_workerPending[key] = 1;
        return true;
    }
    PrebuildJob j;
    j.key = key;
    j.prog = glCreateProgram();
    glAttachShader( j.prog, fullscreenVertShader() );
    j.fs = glCreateShader( GL_FRAGMENT_SHADER );
    const GLchar *p = text.c_str();
    glShaderSource( j.fs, 1, &p, NULL );
    glCompileShader( j.fs ); // no status query: that would block
    glAttachShader( j.prog, j.fs );
    glLinkProgram( j.prog );
    s_prebuild[key] = j;
    return true;
}

GLuint shaderVariantTake( const char *frag_source, const std::string &defines )
{
    std::string k;
    GLuint      built = 0;
    while ( shaderWorkerCollect( k, built ) )
    {
        s_workerPending.erase( k );
        if ( built )
            progStore( k, built, 0 ); // nobody holds it yet
        else
            s_variantFailed[k] = 1;
    }
    shaderPrebuildPoll();
    const std::string key = progKey( "FSV", frag_source, defines.c_str(), 0, 0, 0 );
    auto              it = s_progByKey.find( key );
    if ( it == s_progByKey.end() )
        return 0;
    ++s_progRefs[it->second];
    return it->second;
}

GLuint shaderBuildFromText( const std::string &fragText )
{
    static std::map<std::string, GLuint> built;
    auto                                 it = built.find( fragText );
    if ( it != built.end() )
        return it->second;
    GLuint prog = glCreateProgram();
    glAttachShader( prog, fullscreenVertShader() );
    GLuint        fs = glCreateShader( GL_FRAGMENT_SHADER );
    const GLchar *p = fragText.c_str();
    glShaderSource( fs, 1, &p, NULL );
    glCompileShader( fs );
    printShaderInfoLog( fs );
    glAttachShader( prog, fs );
    const GLuint ok = linkOrFail( prog );
    glDeleteShader( fs );
    built[fragText] = ok;
    return ok;
}

bool shaderVariantFailed( const char *frag_source, const std::string &defines )
{
    return s_variantFailed.count( progKey( "FSV", frag_source, defines.c_str(), 0, 0, 0 ) ) != 0;
}

bool shaderPrebuildReady( const char *frag_source )
{
    return s_progByKey.count( progKey( "FS", frag_source, 0, 0, 0, 0 ) ) != 0;
}

GLuint setShaders( const char *vert_source, const char *frag_source )
{
    // Keyed on the FRAGMENT alone: this builder ignores vert_source.
    const std::string key = progKey( "FS", frag_source, 0, 0, 0, 0 );
    if ( GLuint hit = progLookup( key ) )
        return hit;
    auto pending = s_prebuild.find( key ); // started in the background, not yet collected: take it
    if ( pending != s_prebuild.end() )
    {
        const PrebuildJob j = pending->second;
        s_prebuild.erase( pending );
        if ( collectPrebuild( j ) )
            if ( GLuint hit = progLookup( key ) )
                return hit;
    }
    if ( GLuint stored = fromDisk( key, { frag_source, "", "", "", "" } ) )
        return progStore( key, stored );
    const double t0 = nowMs();
    GLuint       s_id, sh_prog_id;
    (void)vert_source; // historical parameter; the shared fullscreen vert rules

    sh_prog_id = glCreateProgram();

    glAttachShader( sh_prog_id, fullscreenVertShader() );

    s_id = glCreateShader( GL_FRAGMENT_SHADER );
    loadAttachShader( sh_prog_id, s_id, frag_source );

    const GLuint built = linkOrFail( sh_prog_id );
    s_progBuildMs += nowMs() - t0;
    return progStore( key, built );
}

// Vertex + fragment pair (the REAL 3D scene effects): unlike setShaders()
// above, this one actually attaches the vertex shader.
GLuint setShadersVF( const char *vert_source, const char *frag_source )
{
    const std::string key = progKey( "VF", vert_source, frag_source, 0, 0, 0 );
    if ( GLuint hit = progLookup( key ) )
        return hit;
    const double t0 = nowMs();

    GLuint sh_prog_id = glCreateProgram();

    GLuint v_id = glCreateShader( GL_VERTEX_SHADER );
    loadAttachShader( sh_prog_id, v_id, vert_source );

    GLuint f_id = glCreateShader( GL_FRAGMENT_SHADER );
    loadAttachShader( sh_prog_id, f_id, frag_source );

    const GLuint built = linkOrFail( sh_prog_id );
    s_progBuildMs += nowMs() - t0;
    return progStore( key, built );
}



// Attach one OPTIONAL stage.  Returns 1 = attached, 0 = file absent (fine),
// -1 = present but failed to compile (the caller must abandon the program).
/**  Compiles and attaches one optional pipeline stage (tess control/eval or geometry) to a program, if its source
 * file exists.
 *
 * @param prog  The GL program to attach the stage to. (in)
 * @param type  The shader stage type (e.g. GL_TESS_CONTROL_SHADER, GL_GEOMETRY_SHADER). (in)
 * @param file  Path to the stage's source file, or NULL to skip it outright. (in)
 *
 * @return
 *   1 if the stage was compiled and attached; 0 if @p file is NULL or does not exist (stage simply omitted); -1 if
 *   the file exists but failed to compile (caller must abandon the whole program).
 *
 * Unlike loadAttachShader(), a missing file here is a normal "this scene doesn't use the stage"
 * outcome, not a fatal error — only an existing-but-broken file is treated as a failure.
 **/
static int attachOptionalStage( GLuint prog, GLenum type, const char *file )
{
    if ( file == NULL )
        return 0;
    const std::string src = textFileRead( file );
    if ( src.empty() )
        return 0; // scene simply does not use this stage

    GLuint        sh = glCreateShader( type );
    const GLchar *text = src.c_str();
    glShaderSource( sh, 1, &text, NULL );
    glCompileShader( sh );
    printShaderInfoLog( sh );
    GLint ok = 0;
    glGetShaderiv( sh, GL_COMPILE_STATUS, &ok );
    if ( !ok )
    {
        glDeleteShader( sh );
        return -1;
    }
    glAttachShader( prog, sh );
    glDeleteShader( sh ); // stays alive while attached
    return 1;
}

// Full pipeline: vertex + [tess control] + [tess evaluation] + [geometry] +
// fragment.  The optional stages are opt-in by FILE PRESENCE, so adding
// tessellation to a scene means dropping X.tesc/X.tese next to X.vert — no
// engine change, no preset attribute.
GLuint setShadersPipeline( const char *vert_source, const char *tesc_source,
                           const char *tese_source, const char *geom_source,
                           const char *frag_source )
{
    const std::string key = progKey( "PL", vert_source, tesc_source, tese_source,
                                     geom_source, frag_source );
    if ( GLuint hit = progLookup( key ) )
        return hit;
    const auto name = []( const char *file )
    { return std::string( file ? file : "" ); };
    if ( GLuint stored = fromDisk( key, { frag_source, vert_source, name( tesc_source ), name( tese_source ),
                                          name( geom_source ) } ) )
        return progStore( key, stored );
    const double t0 = nowMs();

    GLuint prog = glCreateProgram();

    GLuint v = glCreateShader( GL_VERTEX_SHADER );
    loadAttachShader( prog, v, vert_source );

    int rc = 0;
    rc |= ( attachOptionalStage( prog, GL_TESS_CONTROL_SHADER, tesc_source ) < 0 ) ? 1 : 0;
    rc |= ( attachOptionalStage( prog, GL_TESS_EVALUATION_SHADER, tese_source ) < 0 ) ? 1 : 0;
    rc |= ( attachOptionalStage( prog, GL_GEOMETRY_SHADER, geom_source ) < 0 ) ? 1 : 0;
    if ( rc )
    {
        fprintf( stderr, "Pipeline: optional stage failed for '%s'\n", frag_source );
        glDeleteProgram( prog );
        return 0;
    }

    GLuint f = glCreateShader( GL_FRAGMENT_SHADER );
    loadAttachShader( prog, f, frag_source );

    const GLuint built = linkOrFail( prog );
    s_progBuildMs += nowMs() - t0;
    return progStore( key, built );
}

// GL 4.3 compute program.  Unlike the exit-on-error loaders above this one
// fails SOFT (returns 0): the compute entry points are loaded optionally in
// glcoreInit, so a missing function / file / compile keeps the caller on its
// fragment-shader fallback instead of killing the app.
GLuint setComputeShader( const char *comp_source )
{
    if ( glDispatchCompute == NULL )
        return 0;

    const std::string src = textFileRead( comp_source );
    if ( src.empty() )
    {
        fprintf( stderr, "Couldn't load compute shader '%s'!\n", comp_source );
        return 0;
    }
    GLuint        cs = glCreateShader( GL_COMPUTE_SHADER );
    const GLchar *text = src.c_str();
    glShaderSource( cs, 1, &text, NULL );
    glCompileShader( cs );
    printShaderInfoLog( cs );
    GLint ok = 0;
    glGetShaderiv( cs, GL_COMPILE_STATUS, &ok );
    if ( !ok )
    {
        glDeleteShader( cs );
        return 0;
    }

    GLuint prog = glCreateProgram();
    glAttachShader( prog, cs );
    glLinkProgram( prog );
    printProgramInfoLog( prog );
    glGetProgramiv( prog, GL_LINK_STATUS, &ok );
    glDeleteShader( cs );
    if ( !ok )
    {
        glDeleteProgram( prog );
        return 0;
    }
    return prog;
}
