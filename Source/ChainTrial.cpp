//---------------------------------------------------------------------------
//                              ChainTrial
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  The chain laboratories of EffectShader: their next worlds, tried out of sight before they are shown.
 *
 *  @author René Weller
 */

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdlib>

#include "ChainWalk.h"
#include "EffectShader.h"
#include "ShaderForge.h"
#include "coreclock.h"
#include "shader_setup.h"

// ---- Worlds tried out of sight (24.12.2026) ------------------------------------
// Until then a new world was only judged by a table (chainPoorness(): how often a class makes mush of a photo), which
// knows neither the photo nor the moment.  A chain of three maps that repeated an evenly green photo in a thousand tiny
// copies passed it, and the lab showed one green tone for seven seconds.  Over 600 random chains on six photos, 1.7 %
// of the chains of two maps show nothing, 3.3 % of three -- nearly all of them on two of the photos.

bool EffectShader::triesWorlds() const
{
    static const bool Off = getenv( "KALEIDO_NO_CHAIN_FILTER" ) || getenv( "KALEIDO_NO_TRIAL" );
    return !Off && m_walk.active && ( m_walk.acts || ( m_walk.skins && isSliceLab() ) ) && actSweep() < 0 && m_glReady
           && !m_compileFile.empty();
}

void EffectShader::drawLook( const ChainWorld &c, float ahead, float photo, int slot )
{
    WorldTrial &t = m_trial;
    GLint       prev_frame = 0;
    t.tiny.begin();
    glActiveTexture( GL_TEXTURE0 + 34 ); // the last frame (the afterglow): it shows the world on screen, not this one
    glGetIntegerv( GL_TEXTURE_BINDING_2D, &prev_frame );
    glBindTexture( GL_TEXTURE_2D, glcoreDummyTex2D() );
    glActiveTexture( GL_TEXTURE0 + 41 );

    // This world alone, on its own textures, in a while; the lab's own state comes back below.
    const ChainWalk was = m_walk;
    ChainWalk      &w = m_walk;
    setWorld( c );
    w.photoB = photo;
    w.phase = 0;
    w.mask = 1.f;
    w.whole = 0.f;
    const int   width = m_width, height = m_height, bake = m_chainBake;
    const float scene_time = m_lastSceneTime;
    m_width = OutOfSight::W;
    m_height = OutOfSight::H;
    m_chainBake = std::min( bake, 256 );
    m_lastSceneTime += ahead;
    AudioFeatures f = m_audioSeen;
    f.audioAdvance += t.rateA * ahead;
    f.audioRotPhase += t.rateR * ahead;
    swapTargets( t.targets );
    const ChainCam cam = m_cam;
    // The values the last pass has for this frame already (the music's come after the trial).
    auto put_frame = [&]()
    {
        if ( m_sceneTimeUni >= 0 )
            glUniform1f( m_sceneTimeUni, m_lastSceneTime );
        uploadChainCam();
        for ( int s = 5; s <= 7; ++s )
            if ( m_walkLoc[s] >= 0 )
                glUniform3f( m_walkLoc[s], w.x0[s], w.fading[s] ? w.x1[s] : w.x0[s], w.fading[s] ? w.f[s] : 0.f );
    };
    if ( m_chain3D )
    {
        if ( m_cam.g1 != m_cam.g0 )
            m_cam.f = std::min( m_cam.f + ahead / m_cam.panDur, 1.f );
        flyChainCam( ahead, t.rateA * ahead );
        put_frame();
        runChain3D( f );
    }
    else
        runChainPasses( f );
    if ( m_texSizeRcpUni >= 0 )
        glUniform2f( m_texSizeRcpUni, static_cast<float>( m_width ), static_cast<float>( m_height ) );
    if ( m_pieceWLoc >= 0 )
        glUniform4f( m_pieceWLoc, w.pieceW[0], w.pieceW[1], w.pieceW[2], w.pieceW[3] );
    t.tiny.shoot( slot );

    swapTargets( t.targets );
    m_walk = was;
    m_width = width;
    m_height = height;
    m_chainBake = bake;
    m_lastSceneTime = scene_time;
    m_cam = cam;
    if ( m_chain3D )
        put_frame();
    if ( m_texSizeRcpUni >= 0 )
        glUniform2f( m_texSizeRcpUni, static_cast<float>( m_width ), static_cast<float>( m_height ) );
    if ( m_pieceWLoc >= 0 )
        glUniform4f( m_pieceWLoc, w.pieceW[0], w.pieceW[1], w.pieceW[2], w.pieceW[3] );
    glActiveTexture( GL_TEXTURE0 + 34 );
    glBindTexture( GL_TEXTURE_2D, static_cast<GLuint>( prev_frame ) );
    t.tiny.end();
}

bool EffectShader::drawNextLook()
{
    WorldTrial &t = m_trial;
    if ( t.drawn >= t.looks )
        return true;
    float ahead = WorldTrial::Ahead, photo = t.what.photoB;
    if ( t.job == WorldTrial::JobE::FORM || ( t.job == WorldTrial::JobE::NEXT && m_chain3D ) )
        ahead = 12.f * static_cast<float>( t.drawn );
    else if ( t.job == WorldTrial::JobE::NEXT )
    {
        ahead = 12.f * static_cast<float>( t.drawn / 2 );
        photo = static_cast<float>( t.drawn % 2 );
    }
    else if ( t.job == WorldTrial::JobE::BACK )
        ahead = 6.f + 14.f * static_cast<float>( t.drawn );
    drawLook( t.what, ahead, photo, t.drawn++ );
    return false;
}

void EffectShader::judgeNext( float Eb, double now )
{
    WorldTrial &t = m_trial;
    float       least[2] = { 1e9f, 1e9f };
    for ( int i = 0; i < t.looks; ++i )
        least[i % 2] = std::min( least[i % 2], t.tiny.structure( i ) );
    if ( m_chain3D )
        least[0] = least[1] = std::min( least[0], least[1] ); // one photo, at every moment
    const WorldJudge::VerdictE v = t.judge.judge( least[0], least[1] );
    for ( int p = 0; p < 2; ++p )
        t.ok[p] = least[p] >= WorldJudge::Shows;
    if ( t.judge.isBest() )
    {
        t.best = t.next;
        std::copy( t.ok, t.ok + 2, t.bestOk );
        if ( !t.ok[0] && !t.ok[1] )
            t.bestOk[least[1] > least[0] ? 1 : 0] = true;
    }
    static const bool Log = getenv( "KALEIDO_TRIAL_LOG" ) != nullptr;
    if ( Log )
    {
        fprintf( stderr, "TRIAL longest step %.2f ms\n", t.worst );
        t.worst = 0.0;
    }
    if ( Log || v != WorldJudge::VerdictE::TAKE )
        fprintf( stderr, "TRIAL %s %s, roll %d: %.3f with the first photo, %.3f with the second -> %s\n",
                 fragmentName(), kWorldName[t.next.kind], t.judge.tries(), least[0], least[1],
                 v == WorldJudge::VerdictE::TAKE ? "good"
                                                 : ( v == WorldJudge::VerdictE::BEST ? "the best one" : "again" ) );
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

void EffectShader::takeBest()
{
    WorldTrial &t = m_trial;
    t.next = t.best;
    std::copy( t.bestOk, t.bestOk + 2, t.ok );
    if ( !t.ok[t.next.photoB > 0.5f ? 1 : 0] )
        t.next.photoB = 1.f - t.next.photoB;
    t.judge.restart();
}

EffectShader::ChainWorld EffectShader::takeWorld( float Eb, double now )
{
    WorldTrial &t = m_trial;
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
    if ( m_chain3D )
    {
        if ( !t.settled && t.judge.tries() > 0 )
            takeBest();
        t.settled = true;
    }
    // Only as far as one frame carries it: a few rolls, and none that would have to build its passes first (the first
    // lab after the start); then the best so far, and the looks ahead at the world on screen see to the rest.
    for ( int roll = 0; !t.settled; ++roll )
    {
        if ( roll >= WorldTrial::AtOnce || !worldBuilt( t.next ) )
        {
            if ( roll > 0 )
                takeBest();
            else
                t.ok[0] = t.ok[1] = true;
            break;
        }
        t.job = WorldTrial::JobE::NEXT;
        t.what = t.next;
        t.drawn = 0;
        t.looks = WorldTrial::Looks;
        while ( !drawNextLook() )
            ;
        judgeNext( Eb, now );
    }
    if ( t.job == WorldTrial::JobE::NEXT )
        t.job = WorldTrial::JobE::NONE;
    t.have = t.settled = false;
    return t.next;
}

EffectShader::ChainWorld EffectShader::comingWorld() const
{
    ChainWorld c = shownWorld();
    for ( int s = 0; s < WalkN; ++s )
    {
        const bool skin = !isStructure( s ) && s != 4 && s != OrderStage;
        c.x0[s] = c.x1[s] = skin ? m_walk.skin[s] : ( c.fading[s] ? c.x1[s] : c.x0[s] );
        c.f[s] = 0.f;
        c.fading[s] = false;
    }
    // A map that wanders on while the surface stands: the walk is ahead of what the surface was rolled as.
    if ( m_walk.todo.empty() )
        for ( int s = 0; s < 4; ++s )
            c.x0[s] = c.x1[s] = m_walk.fading[s] ? m_walk.x1[s] : m_walk.x0[s];
    else
        std::copy( m_walk.skinW, m_walk.skinW + 4, c.pieceW );
    return c;
}

bool EffectShader::formBuilt( const ChainWorld &c )
{
    const bool still[WalkN] = {};
    return geomProgram( c.x0, c.x0, still ) != 0;
}

int EffectShader::nextForm() const
{
    int s = -1;
    for ( int o = 5; o <= 7; ++o )
    {
        if ( m_walk.fading[o] )
            return -1;
        if ( m_walkLoc[o] >= 0 && ( s < 0 || m_walk.hold[o] > m_walk.hold[s] ) )
            s = o;
    }
    return s;
}

bool EffectShader::formPending( int s ) const
{
    return triesWorlds() && shaderForgeAvailable() && !( m_trial.form == s && m_trial.formSettled );
}

bool EffectShader::beginForm( float Eb, double now )
{
    WorldTrial &t = m_trial;
    const int   s = nextForm();
    if ( s < 0 || m_walk.hasNext[s] || !shaderForgeAvailable() )
        return false; // one is on its way, or chosen already (it waits for its phrase)
    if ( t.form != s )
    {
        t.form = s;
        t.formTo = pickWalk( s, Eb, now );
        t.formSettled = t.formShows = false;
        t.formJudge.restart();
    }
    // A new geometry program costs the picture some 50 ms at its first draw: not one after the other.
    if ( t.sinceForm < ( t.formSettled ? 15.f : 2.f ) )
        return false;
    ChainWorld c = comingWorld();
    c.x0[s] = c.x1[s] = t.formTo;
    if ( !worldBuilt( c ) || !formBuilt( c ) )
        return false;
    t.job = WorldTrial::JobE::FORM;
    t.what = c;
    t.looks = WorldTrial::Moments;
    return true;
}

void EffectShader::judgeForm( float least, float Eb, double now )
{
    WorldTrial                &t = m_trial;
    const WorldJudge::VerdictE v = t.formJudge.judge( least, least );
    if ( t.formJudge.isBest() )
        t.formBest = t.formTo;
    static const bool Log = getenv( "KALEIDO_TRIAL_LOG" ) != nullptr;
    if ( Log )
    {
        fprintf( stderr, "TRIAL longest step %.2f ms\n", t.worst );
        t.worst = 0.0;
    }
    if ( Log || v != WorldJudge::VerdictE::TAKE )
    {
        const auto cls = [&]( int s )
        { return classPos( t.what.x0[s], static_cast<int>( m_chainClasses[kWalkKnob[s]].size() ) ); };
        fprintf( stderr, "TRIAL %s %s %.3f, roll %d: %.3f -> %s (space %d, core %d, body %d: %.2f in the table)\n",
                 fragmentName(), kWalkName[t.form], t.formTo, t.formJudge.tries(), least,
                 v == WorldJudge::VerdictE::TAKE ? "good"
                                                 : ( v == WorldJudge::VerdictE::BEST ? "the best one" : "again" ),
                 cls( 5 ), cls( 6 ), cls( 7 ), worldPoorness( t.what.x0 ) );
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
        t.formTo = pickWalk( t.form, Eb, now );
}

float EffectShader::takeWalk( int s, float Eb, double now )
{
    WorldTrial &t = m_trial;
    if ( !isStructure( s ) || t.form != s || !triesWorlds() )
        return pickWalk( s, Eb, now );
    const float to = !t.formSettled && t.formJudge.tries() > 0 ? t.formBest : t.formTo;
    t.form = -1;
    t.formSettled = t.formShows = false;
    t.settled = t.shows = false; // the next surface comes onto another world than it was tried on
    t.judge.restart();
    if ( t.job != WorldTrial::JobE::SHOWN )
        t.job = WorldTrial::JobE::NONE;
    return to;
}

void EffectShader::stepTrial()
{
    WorldTrial &t = m_trial;
    ChainWalk  &w = m_walk;
    using JobE = WorldTrial::JobE;
    const double at = std::chrono::duration<double>( EngineClock::now().time_since_epoch() ).count();
    const float  dt = t.at < 0.0 ? 0.f : static_cast<float>( std::min( at - t.at, 0.25 ) );
    t.at = at;
    if ( !triesWorlds() || M_Frozen || dt <= 0.f )
    {
        t.lastA = m_audioSeen.audioAdvance;
        t.lastR = m_audioSeen.audioRotPhase;
        return;
    }
    const float ease = std::min( dt / 3.f, 1.f );
    t.rateA += ( ( m_audioSeen.audioAdvance - t.lastA ) / dt - t.rateA ) * ease;
    t.rateR += ( ( m_audioSeen.audioRotPhase - t.lastR ) / dt - t.rateR ) * ease;
    t.lastA = m_audioSeen.audioAdvance;
    t.lastR = m_audioSeen.audioRotPhase;
    t.sinceNext += dt;
    t.sinceShown += dt;
    t.sinceForm += dt;
    const float  Eb = std::min( w.energy + 0.3f * m_audioSeen.buildUp, 1.f );
    const double now = EngineClock::epochSeconds();
    if ( t.back && t.job != JobE::BACK )
        t.job = JobE::NONE; // that one first; the next world's looks begin again

    // No surface of twelve shows anything on this world, so it is the world (a cut through one that has crumbled to
    // dust is a grey-brown carpet with any photo): its next step, found good, comes now.
    if ( t.job == JobE::NONE && m_chain3D && t.settled && !t.shows && t.formSettled && t.formShows && w.todo.empty()
         && nextForm() == t.form )
    {
        bool busy = false;
        for ( bool b : w.fading )
            busy = busy || b;
        if ( !busy )
        {
            const int s = t.form;
            fprintf( stderr, "TRIAL %s: no surface shows anything on this world, another %s\n", fragmentName(),
                     kWalkName[s] );
            startWalk( s, takeWalk( s, Eb, now ), 6.f );
        }
    }

    if ( t.job == JobE::NONE )
    {
        t.drawn = t.waited = 0;
        if ( t.back )
        {
            t.back = false;
            t.job = JobE::BACK;
            t.what = shownWorld();
            t.looks = 3;
        }
        else if ( t.sinceShown > 2.5f && w.phase == 0 && w.restPhase == 0
                  && ( !m_chain3D || formBuilt( comingWorld() ) ) )
        {
            // The world on screen as it will be: a stage on its way to another class has arrived there by then.
            t.job = JobE::SHOWN;
            t.sinceShown = 0.f;
            t.what = m_chain3D ? comingWorld() : shownWorld();
            t.looks = 1;
        }
        else
        {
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
            const bool rests = ( t.settled && t.sinceNext < 10.f ) || !worldBuilt( t.next );
            if ( rests && !( m_chain3D && beginForm( Eb, now ) ) )
                return;
            if ( !rests )
            {
                t.what = t.next;
                t.looks = WorldTrial::Looks;
                if ( m_chain3D ) // a surface on the world as it stands
                {
                    const ChainWorld c = comingWorld();
                    for ( int s = 0; s < WalkN; ++s )
                        if ( isStructure( s ) || s == 4 )
                            t.what.x0[s] = t.what.x1[s] = c.x0[s];
                    t.looks = WorldTrial::Moments;
                    if ( !formBuilt( t.what ) )
                        return;
                }
                t.job = JobE::NEXT;
            }
        }
    }
    if ( !drawNextLook() )
        return;
    if ( ++t.waited < 4 )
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
    static const bool Log = getenv( "KALEIDO_TRIAL_LOG" ) != nullptr;
    if ( Log )
        fprintf( stderr, "LOOK %s %s: %.3f, t=%.1f\n", fragmentName(), job == JobE::BACK ? "back" : "ahead", least,
                 m_lastSceneTime );
    if ( job == JobE::BACK )
    {
        // Behind a mask that is still shut a world can be exchanged unseen.
        if ( least < WorldJudge::Shows && w.phase == 1 && w.mask < 0.01f )
        {
            fprintf( stderr, "TRIAL %s: the world that came back shows nothing (%.3f), another one instead\n",
                     fragmentName(), least );
            setWorld( takeWorld( Eb, now ) );
            announceWorld( now );
        }
        return;
    }
    t.low = least < ( m_chain3D ? WorldTrial::FadesOut3D : WorldTrial::FadesOut ) ? t.low + 1 : 0;
    if ( t.low >= 2 && leaveWorld( true ) )
    {
        fprintf( stderr, "TRIAL %s: nothing to see here in %.0f s (%.3f), the next world comes\n", fragmentName(),
                 WorldTrial::Ahead, least );
        t.low = 0;
    }
}
