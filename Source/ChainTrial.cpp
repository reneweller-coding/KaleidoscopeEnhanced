//---------------------------------------------------------------------------
//                              ChainTrial
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  A chain laboratory: its worlds, tried out of sight before they may be seen; see ChainLab.h.
 *
 *  @author René Weller
 */

#include "glcore.h"

#include "ChainLab.h"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdlib>

#include "ShaderForge.h"
#include "coreclock.h"

// ---- Worlds tried out of sight (24.12.2026) ------------------------------------
// Until then a new world was only judged by a table (ChainSource::chainPoorness(): how often a class makes mush of a
// photo), which knows neither the photo nor the moment.  A chain of three maps that repeated an evenly green photo in a
// thousand tiny copies passed it, and the lab showed one green tone for seven seconds.  Over 600 random chains on six
// photos, 1.7 % of the chains of two maps show nothing, 3.3 % of three -- nearly all of them on two of the photos.

/**  Whether the trials are logged (KALEIDO_TRIAL_LOG).
 *
 * @return
 *   True for a line with every judgement and every look.
 **/
static bool trialLog()
{
    static const bool Log = getenv( "KALEIDO_TRIAL_LOG" ) != nullptr;
    return Log;
}

/**  A verdict in the log's words.
 *
 * @param v  The verdict. (in)
 *
 * @return
 *   "good", "the best one" or "again".
 **/
static const char *inWords( WorldJudge::VerdictE v )
{
    return v == WorldJudge::VerdictE::TAKE ? "good" : ( v == WorldJudge::VerdictE::BEST ? "the best one" : "again" );
}

bool ChainLab::triesWorlds() const
{
    static const bool Off = getenv( "KALEIDO_NO_CHAIN_FILTER" ) || getenv( "KALEIDO_NO_TRIAL" );
    return !Off && m_walk.active && ( m_walk.acts || ( m_walk.skins && m_source.isSlice() ) ) && actSweep() < 0
           && m_source.passes();
}

void ChainLab::resetTrial()
{
    TrialS &t = m_trial;
    if ( t.have )
        returnWorldKind( t.next.kind ); // rolled at the last visit, never shown
    t.have = t.settled = t.back = t.shows = false;
    t.form = -1;
    t.formSettled = t.formShows = false;
    t.job = TrialS::JobE::NONE;
    t.low = 0;
    t.sinceShown = 0.f;
    t.at = -1.0;
}

void ChainLab::drawLook( const ChainWorld &c, float ahead, float photo, int slot )
{
    TrialS &t = m_trial;
    GLint   prev_frame = 0;
    t.tiny.begin();
    glActiveTexture( GL_TEXTURE0 + 34 ); // the last frame (the afterglow): it shows the world on screen, not this one
    glGetIntegerv( GL_TEXTURE_BINDING_2D, &prev_frame );
    glBindTexture( GL_TEXTURE_2D, glcoreDummyTex2D() );
    glActiveTexture( GL_TEXTURE0 + 41 );

    // This world alone, on its own textures, in a while; the lab's own walk, camera and scene stay as they are.
    ChainWalk w = m_walk;
    w.show( c );
    w.photoB = photo;
    w.phase = 0;
    w.mask = 1.f;
    w.whole = 0.f;
    w.mirror = 0.f;
    LabScene      scene = m_scene;
    AudioFeatures f = *m_scene.audio;
    f.audioAdvance += t.pace.advance() * ahead;
    f.audioRotPhase += t.pace.turn() * ahead;
    scene.audio = &f;
    scene.width = OutOfSight::W;
    scene.height = OutOfSight::H;
    scene.sceneTime += ahead;
    ChainCam cam = m_cam;
    // What the last pass takes of a moment in a 3D lab, besides the passes' textures.
    const auto put_moment = [this]( const LabScene &at, const ChainWalk &walk, const ChainCam &from )
    {
        if ( m_loc.sceneTime >= 0 )
            glUniform1f( m_loc.sceneTime, at.sceneTime );
        putCam( from );
        for ( int s = 5; s <= 7; ++s )
            putStage( walk, s );
    };
    // ... and what it takes in every lab.
    const auto put_frame = [this]( const LabScene &at, const ChainWalk &walk )
    {
        if ( m_loc.resolution >= 0 )
            glUniform2f( m_loc.resolution, static_cast<float>( at.width ), static_cast<float>( at.height ) );
        putPieces( walk );
    };
    if ( m_source.is3D() )
    {
        if ( cam.g1 != cam.g0 )
            cam.f = std::min( cam.f + ahead / cam.panDur, 1.f );
        cam.fly( ahead, t.pace.advance() * ahead, m_scene.knobs.value( "speedP", 0.5f ) );
        put_moment( scene, w, cam );
    }
    used();
    m_tinyPasses.run( scene, w, cam );
    put_frame( scene, w );
    t.tiny.shoot( slot );

    // The program has this frame's own values again (the music's come after the trial).
    if ( m_source.is3D() )
        put_moment( m_scene, m_walk, m_cam );
    put_frame( m_scene, m_walk );
    glActiveTexture( GL_TEXTURE0 + 34 );
    glBindTexture( GL_TEXTURE_2D, static_cast<GLuint>( prev_frame ) );
    t.tiny.end();
}

bool ChainLab::drawNextLook()
{
    TrialS &t = m_trial;
    using JobE = TrialS::JobE;
    if ( t.drawn >= t.looks )
        return true;
    float ahead = TrialS::Ahead, photo = t.what.photoB;
    if ( t.job == JobE::FORM || ( t.job == JobE::NEXT && m_source.is3D() ) )
        ahead = 12.f * static_cast<float>( t.drawn );
    else if ( t.job == JobE::NEXT )
    {
        ahead = 12.f * static_cast<float>( t.drawn / 2 );
        photo = static_cast<float>( t.drawn % 2 );
    }
    else if ( t.job == JobE::BACK )
        ahead = 6.f + 14.f * static_cast<float>( t.drawn );
    drawLook( t.what, ahead, photo, t.drawn++ );
    return false;
}

void ChainLab::judgeNext( float Eb, double now )
{
    TrialS &t = m_trial;
    float   least[2] = { 1e9f, 1e9f };
    for ( int i = 0; i < t.looks; ++i )
        least[i % 2] = std::min( least[i % 2], t.tiny.structure( i ) );
    if ( m_source.is3D() )
        least[0] = least[1] = std::min( least[0], least[1] );             // one photo, at every moment
    const float                own = least[t.next.photoB > 0.5f ? 1 : 0]; // the picture it is meant for
    const WorldJudge::VerdictE v = t.judge.judge( own, own );
    for ( int p = 0; p < 2; ++p )
        t.ok[p] = least[p] >= WorldJudge::Shows;
    if ( t.judge.isBest() )
    {
        t.best = t.next;
        std::copy( t.ok, t.ok + 2, t.bestOk );
        if ( !t.ok[0] && !t.ok[1] )
            t.bestOk[least[1] > least[0] ? 1 : 0] = true;
    }
    if ( trialLog() )
    {
        fprintf( stderr, "TRIAL longest step %.2f ms\n", t.worst );
        t.worst = 0.0;
    }
    if ( trialLog() || v != WorldJudge::VerdictE::TAKE )
        fprintf( stderr, "TRIAL %s %s, roll %d: %.3f with the first photo, %.3f with the second -> %s\n", name(),
                 kWorldName[t.next.kind], t.judge.tries(), least[0], least[1], inWords( v ) );
    t.sinceNext = 0.f;
    t.settled = v != WorldJudge::VerdictE::AGAIN;
    t.shows = v == WorldJudge::VerdictE::TAKE;
    if ( !t.settled )
    {
        t.next = rollWorld( t.next.kind, Eb, now );
        t.Eb = Eb;
        return;
    }
    takeBest(); // the world judged last, if it was good: nothing before it was
}

void ChainLab::takeBest()
{
    TrialS &t = m_trial;
    t.next = t.best;
    std::copy( t.bestOk, t.bestOk + 2, t.ok );
    // Mirrors that show nothing with the photo may have the other picture; the photo itself is never shown instead.
    if ( t.next.photoB < 0.5f && !t.ok[0] && t.ok[1] && !m_scene.stand.together )
        t.next.photoB = 1.f;
    t.judge.restart();
}

ChainWorld ChainLab::takeWorld( float Eb, double now )
{
    TrialS &t = m_trial;
    using JobE = TrialS::JobE;
    if ( !triesWorlds() )
    {
        t.ok[0] = t.ok[1] = true;
        return rollWorld( nextWorldKind(), Eb, now );
    }
    // Not yet tried (the lab's first world, or the next act comes right after the last one): all looks at once.
    if ( !t.have )
    {
        t.next = rollWorld( nextWorldKind(), Eb, now );
        t.Eb = Eb;
        t.settled = false;
        t.judge.restart();
    }
    // A 3D lab's surface takes the place of the last one stage by stage: no hurry, the best one there is so far.
    if ( m_source.is3D() )
    {
        if ( !t.settled && t.judge.tries() > 0 )
            takeBest();
        t.settled = true;
    }
    // Only as far as one frame carries it: a few rolls, and none that would have to build its passes first (the first
    // lab after the start); then the best so far, and the looks ahead at the world on screen see to the rest.
    for ( int roll = 0; !t.settled; ++roll )
    {
        if ( roll >= TrialS::AtOnce || !ChainPasses::built( m_source, t.next ) )
        {
            if ( roll > 0 )
                takeBest();
            else
                t.ok[0] = t.ok[1] = true;
            break;
        }
        t.job = JobE::NEXT;
        t.what = t.next;
        t.drawn = 0;
        t.looks = TrialS::Looks;
        while ( !drawNextLook() )
            ;
        judgeNext( Eb, now );
    }
    if ( t.job == JobE::NEXT )
        t.job = JobE::NONE;
    t.have = t.settled = false;
    return t.next;
}

ChainWorld ChainLab::comingWorld() const
{
    const ChainWalk &w = m_walk;
    ChainWorld       c = w.shown();
    // A map that wanders on while the surface stands: the walk is ahead of what the surface was rolled as.
    const bool stands = w.todo.empty();
    for ( int s = 0; s < WalkN; ++s )
    {
        const bool skin = s == PieceStage || ( s < 4 && !stands );
        c.x0[s] = c.x1[s] = skin ? w.skin[s] : w.goal( s );
        c.f[s] = 0.f;
        c.fading[s] = false;
    }
    if ( !stands )
        std::copy( w.skinW, w.skinW + 4, c.pieceW );
    return c;
}

int ChainLab::nextForm() const
{
    int s = -1;
    for ( int o = 5; o <= 7; ++o )
    {
        if ( m_walk.fading[o] )
            return -1;
        if ( m_loc.walk[o] >= 0 && ( s < 0 || m_walk.hold[o] > m_walk.hold[s] ) )
            s = o;
    }
    return s;
}

bool ChainLab::formPending( int s ) const
{
    return triesWorlds() && shaderForgeAvailable() && !( m_trial.form == s && m_trial.formSettled );
}

bool ChainLab::beginForm( float Eb, double now )
{
    TrialS   &t = m_trial;
    const int s = nextForm();
    if ( s < 0 || m_walk.hasNext[s] || !shaderForgeAvailable() )
        return false; // one is on its way, or chosen already (it waits for its phrase)
    if ( t.form != s )
    {
        t.form = s;
        t.formTo = pickWalk( m_walk, s, Eb, now );
        t.formSettled = t.formShows = false;
        t.formJudge.restart();
    }
    // A new geometry program costs the picture some 50 ms at its first draw: not one after the other.
    if ( t.sinceForm < ( t.formSettled ? 15.f : 2.f ) )
        return false;
    ChainWorld c = comingWorld();
    c.x0[s] = c.x1[s] = t.formTo;
    if ( !ChainPasses::built( m_source, c ) || !formBuilt( c ) )
        return false;
    t.job = TrialS::JobE::FORM;
    t.what = c;
    t.looks = TrialS::Moments;
    return true;
}

void ChainLab::judgeForm( float least, float Eb, double now )
{
    TrialS                    &t = m_trial;
    const WorldJudge::VerdictE v = t.formJudge.judge( least, least );
    if ( t.formJudge.isBest() )
        t.formBest = t.formTo;
    if ( trialLog() )
    {
        fprintf( stderr, "TRIAL longest step %.2f ms\n", t.worst );
        t.worst = 0.0;
    }
    if ( trialLog() || v != WorldJudge::VerdictE::TAKE )
    {
        const auto cls = [&]( int s )
        { return m_source.at( s, t.what.x0[s] ); };
        fprintf( stderr, "TRIAL %s %s %.3f, roll %d: %.3f -> %s (space %d, core %d, body %d: %.2f in the table)\n",
                 name(), kWalkName[t.form], t.formTo, t.formJudge.tries(), least, inWords( v ), cls( 5 ), cls( 6 ),
                 cls( 7 ), m_source.worldPoorness( t.what.x0 ) );
    }
    t.sinceForm = 0.f;
    t.formShows = v == WorldJudge::VerdictE::TAKE;
    t.formSettled = v != WorldJudge::VerdictE::AGAIN;
    if ( t.formSettled )
    {
        t.formTo = t.formBest;
        t.formJudge.restart();
    }
    else
        t.formTo = pickWalk( m_walk, t.form, Eb, now );
}

float ChainLab::takeWalk( int s, float Eb, double now )
{
    TrialS &t = m_trial;
    if ( !isStructure( s ) || t.form != s || !triesWorlds() )
        return pickWalk( m_walk, s, Eb, now );
    const float to = !t.formSettled && t.formJudge.tries() > 0 ? t.formBest : t.formTo;
    t.form = -1;
    t.formSettled = t.formShows = false;
    t.settled = t.shows = false; // the next surface comes onto another world than it was tried on
    t.judge.restart();
    if ( t.job != TrialS::JobE::SHOWN )
        t.job = TrialS::JobE::NONE;
    return to;
}

bool ChainLab::nextJob( float Eb, double now )
{
    TrialS          &t = m_trial;
    const ChainWalk &w = m_walk;
    using JobE = TrialS::JobE;
    t.drawn = t.waited = 0;
    if ( t.back )
    {
        t.back = false;
        t.job = JobE::BACK;
        t.what = w.shown();
        t.looks = 3;
        return true;
    }
    if ( t.sinceShown > 2.5f && w.phase == 0 && w.restPhase == 0
         && ( !m_source.is3D() || formBuilt( comingWorld() ) ) )
    {
        // The world on screen as it will be: a stage on its way to another class has arrived there by then.
        t.job = JobE::SHOWN;
        t.sinceShown = 0.f;
        t.what = m_source.is3D() ? comingWorld() : w.shown();
        t.looks = 1;
        return true;
    }
    const bool stale = t.settled && std::fabs( Eb - t.Eb ) > 0.25f && t.sinceNext > 3.f;
    if ( !t.have || stale ) // none yet, or the music is another one by now
    {
        t.next = rollWorld( t.have ? t.next.kind : nextWorldKind(), Eb, now );
        t.Eb = Eb;
        t.have = true;
        t.settled = false;
        t.judge.restart();
    }
    // A world found good is looked at again every ten seconds: its moments and the photos move on.
    if ( ( t.settled && t.sinceNext < 10.f ) || !ChainPasses::built( m_source, t.next ) )
        return m_source.is3D() && beginForm( Eb, now );
    t.what = t.next;
    t.looks = TrialS::Looks;
    if ( m_source.is3D() ) // a surface on the world as it stands
    {
        const ChainWorld c = comingWorld();
        for ( int s = 0; s < WalkN; ++s )
            if ( isStructure( s ) || s == LookStage )
                t.what.x0[s] = t.what.x1[s] = c.x0[s];
        t.looks = TrialS::Moments;
        if ( !formBuilt( t.what ) )
            return false;
    }
    t.job = JobE::NEXT;
    return true;
}

void ChainLab::stepTrial()
{
    TrialS    &t = m_trial;
    ChainWalk &w = m_walk;
    using JobE = TrialS::JobE;
    const double at = std::chrono::duration<double>( EngineClock::now().time_since_epoch() ).count();
    const float  dt = t.at < 0.0 ? 0.f : static_cast<float>( std::min( at - t.at, 0.25 ) );
    t.at = at;
    const bool runs = triesWorlds() && !m_scene.frozen && dt > 0.f;
    t.pace.follow( *m_scene.audio, runs ? dt : 0.f );
    if ( !runs )
        return;
    t.sinceNext += dt;
    t.sinceShown += dt;
    t.sinceForm += dt;
    const float  Eb = energyAhead();
    const double now = EngineClock::epochSeconds();
    if ( t.back && t.job != JobE::BACK )
        t.job = JobE::NONE; // that one first; the next world's looks begin again

    // No surface of twelve shows anything on this world, so it is the world (a cut through one that has crumbled to
    // dust is a grey-brown carpet with any photo): its next step, found good, comes now.
    if ( t.job == JobE::NONE && m_source.is3D() && t.settled && !t.shows && t.formSettled && t.formShows
         && w.todo.empty() && nextForm() == t.form && !w.fades() )
    {
        const int s = t.form;
        fprintf( stderr, "TRIAL %s: no surface shows anything on this world, another %s\n", name(), kWalkName[s] );
        startWalk( s, takeWalk( s, Eb, now ), 6.f );
    }

    if ( t.job == JobE::NONE && !nextJob( Eb, now ) )
        return;
    if ( !drawNextLook() || ++t.waited < 4 )
        return;
    const JobE job = t.job;
    t.job = JobE::NONE;
    if ( job == JobE::NEXT )
    {
        judgeNext( Eb, now );
        return;
    }
    float least = 1e9f;
    for ( int i = 0; i < t.looks; ++i )
        least = std::min( least, t.tiny.structure( i ) );
    if ( job == JobE::FORM )
    {
        judgeForm( least, Eb, now );
        return;
    }
    if ( trialLog() )
        fprintf( stderr, "LOOK %s %s: %.3f, t=%.1f\n", name(), job == JobE::BACK ? "back" : "ahead", least,
                 m_scene.sceneTime );
    if ( job == JobE::BACK )
    {
        // Behind a mask that is still shut a world can be exchanged unseen.
        if ( least < WorldJudge::Shows && w.phase == 1 && w.mask < 0.01f )
        {
            fprintf( stderr, "TRIAL %s: the world that came back shows nothing (%.3f), another one instead\n", name(),
                     least );
            w.show( takeWorld( Eb, now ) );
            announceWorld( now );
        }
        return;
    }
    t.low = least < ( m_source.is3D() ? TrialS::FadesOut3D : TrialS::FadesOut ) ? t.low + 1 : 0;
    if ( t.low >= 2 && leaveWorld( true ) )
    {
        fprintf( stderr, "TRIAL %s: nothing to see here in %.0f s (%.3f), the next world comes\n", name(),
                 TrialS::Ahead, least );
        t.low = 0;
    }
}
