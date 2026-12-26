//---------------------------------------------------------------------------
//                              ShaderForge
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  Fragment programs built in a helper process and kept as driver program binaries on disk.
 *
 *  Compiling a big shader stalls the render thread on the NVIDIA driver --
 *  0.4 to 5 s, also with GL_KHR_parallel_shader_compile and also from a second
 *  context in this process (measured 01.10.2026).  A separate process does
 *  not: a second instance of this executable (--forge-serve, ShaderForgeMain.h,
 *  started once with the app and fed one job per line) compiles and links the
 *  source, draws once and writes the driver's program binary; this process
 *  only loads it with glProgramBinary (the 5 s chain lab: 18 ms).  One helper
 *  for the session: a process per program made a GL context each time, and
 *  each creation cost the app two frame gaps of ~55 ms.
 *
 *  What a binary cannot carry: the driver finishes the GPU code at
 *  the program's first draw (a 3D-lab world: 25-35 ms in the app) and caches
 *  that per executable, read only when a process starts -- so the helper is
 *  this executable and its warm draw spares the NEXT sessions; the running one
 *  pays once per new program (kept small: make_chainpass's one-site geometry).
 *  A binary appears by a rename, so it is never read half-written.  The binaries live in
 *  %LOCALAPPDATA%\\KaleidoscopeVisualizer\\ShaderCache, keyed by the source and
 *  the GPU / driver, so a program is built once and loads instantly in every
 *  later session.
 *
 *  Since 26.12.2026 all the show's programs come that way, not only the labs': after an update the driver's cache knows
 *  none of the changed shaders, the warm-up built 540 programs of Allround in the picture's own thread, and the picture
 *  stood still for 114 of the first 141 seconds, 4.8 s at the longest.  Now the helper builds them, the next scene's
 * first (shaderForgeAhead()), and a fade whose scene is not there yet waits while the old one plays on.
 *
 *  @author René Weller
 */

#pragma once
#include <string>
#include "glcore.h"

class QThreadPool;

/**  Finds the helper and the cache (GL context current).
 *
 * @return
 *   True if programs can be forged.
 *
 * @sideeffects
 *   Changes s_dir, s_helper, s_init, s_ok, s_salt, s_vert.
 **/
bool shaderForgeInit();
/**  Whether shaderForgeInit() found a helper and a cache directory.
 *
 * @return
 *   True once shaderForgeInit() found a helper and a cache directory.
 **/
bool shaderForgeAvailable();
/**  Starts the helper process now (no-op if it runs or the forge is off).
 *
 * Called when a preset with a forging lab (the 3D chain labs) is loaded, so
 * the helper's start -- a GL context of its own, a short stutter -- falls
 * into the preset load, not into the lab's first frames, and apps whose
 * presets never forge do not start it at all.
 **/
void shaderForgeStartHelper();
/**  The program for this fragment source (with the shared fullscreen vertex shader).
 *
 * @param fragSource  Complete fragment shader text. (in)
 * @param failed      Set to true if the build failed (the helper's log is printed once). (out)
 * @param targets     RGBA32F colour targets of the helper's warm draw, as the program's real target (the 3D lab's
 *                    G-buffer: 2) -- the GPU code the driver caches for later sessions is the one for that target.
 *                    (in)
 *
 * @return
 *   The linked program, or 0 while it is being built (or on failure).
 *
 * From the disk cache if it is there (loaded now, a few ms), else the build
 * is queued on the helper and 0 is returned until it is
 * done -- poll again on a later frame.  The returned program belongs to the
 * forge (cached for the session); callers must not delete it.
 **/
GLuint shaderForgeGet( const std::string &fragSource, bool *failed = nullptr, int targets = 1 );
/** The sources of one program, stage by stage; an empty one is not there. */
struct ForgeStages
{
    std::string frag; ///< The fragment stage.
    std::string vert; ///< The vertex stage; empty: the shared fullscreen one, and the scene is a flat one.
    std::string tesc; ///< Tessellation control.
    std::string tese; ///< Tessellation evaluation.
    std::string geom; ///< Geometry.
};
/** How far a program built ahead has come. */
enum ForgeStateE
{
    FORGE_ABSENT,  ///< Not built, and nobody builds it.
    FORGE_RUNNING, ///< The helper has it.
    FORGE_STORED,  ///< Its binary lies in the cache.
    FORGE_FAILED   ///< The helper could not build it; its log was printed.
};
/** One program for the helper, as shaderForgeLook() hands it on. */
struct ForgeJob
{
    std::string key;               ///< Its key in the disk cache; empty: the forge is off.
    ForgeStateE at = FORGE_ABSENT; ///< Whether it is there already.
    std::string line;              ///< What the helper is told, if it is not; its sources lie beside the cache by then.
};
/**  The thread that does what the show needs of the disk before it is due: one, below the others' priority.  A file
 * that was just written costs whoever opens it first 10 to 30 ms on a machine with a virus scanner, once for each of
 * the preset's scenes.
 *
 * @return
 *   A pool of one thread.
 **/
QThreadPool &aheadThread();
/**  The key of a program in the disk cache.
 *
 * @param s  Its sources. (in)
 *
 * @return
 *   The key; empty if the forge is off.
 **/
std::string shaderForgeKey( const ForgeStages &s );
/**  Looks whether the disk cache has a program, and lays its sources ready for the helper if not.  Any thread may do
 * it.
 *
 * @param s  Its sources. (in)
 *
 * @return
 *   The job.
 **/
ForgeJob shaderForgeLook( const ForgeStages &s );
/**  Has the helper build a program for later: the scene that comes next, and little by little the whole preset.  One at
 * a time, so that what becomes urgent never waits for more than the one that is running.
 *
 * @param job  The program, looked up (shaderForgeLook()). (in)
 *
 * @return
 *   False if the helper is busy with another one; ask again on a later frame.
 *
 * @sideeffects
 *   Changes s_ahead, s_aheadKey.
 **/
bool shaderForgeAhead( const ForgeJob &job );
/**  How far a program built ahead has come; only for the one the helper has does it look at the disk.
 *
 * @param key  Its key. (in)
 *
 * @return
 *   The state.
 *
 * @sideeffects
 *   Changes s_ahead, s_aheadKey.
 **/
ForgeStateE shaderForgeState( const std::string &key );
/**  Loads a program from the disk cache, if it is there.
 *
 * @param key  Its key. (in)
 *
 * @return
 *   The linked program, which belongs to the caller; 0 if there is none (or it is of another driver).
 *
 * @sideeffects
 *   Changes s_ahead.
 **/
GLuint shaderForgeLoad( const std::string &key );
/**  How many programs asked for are still being built by the helper.
 *
 * @return
 *   The number of queued builds whose result has not arrived (a comparison run waits for none before it starts).
 **/
int shaderForgePending();
/**  Collects the programs the helper has finished since they were asked for -- without the draw that asked asking
 * again (a video export waits on it).
 *
 * @return
 *   The number of builds still on the way (as shaderForgePending()).
 *
 * Needs the GL context current (a finished program is loaded from its binary).
 **/
int shaderForgePoll();
