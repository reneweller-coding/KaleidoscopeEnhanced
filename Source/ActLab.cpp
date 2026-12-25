//---------------------------------------------------------------------------
//                              ActLab
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  Implementation of ActLab (see the header).
 *
 *  @author René Weller
 */

#include "glcore.h"

#include "ActLab.h"

#include <algorithm>
#include <chrono>
#include <cstdio>
#include <cstdlib>

#include "coreclock.h"

static const bool TrialLog = getenv( "KALEIDO_TRIAL_LOG" ) != nullptr; ///< Every verdict goes to the log.

/**  Sets a uniform the program may lack.
 *
 * @param loc  Its location, or -1. (in)
 * @param v    The value. (in)
 **/
static void put( GLint loc, float v )
{
    if ( loc >= 0 )
        glUniform1f( loc, v );
}

void ActLab::findUniforms()
{
    if ( m_prog == m_scene.prog )
        return;
    m_prog = m_scene.prog;
    const auto loc = [this]( const char *name )
    { return glGetUniformLocation( m_prog, name ); };
    m_loc.clock = loc( "labClock" );
    m_loc.section = loc( "labSection" );
    m_loc.rolls = loc( "labRolls" );
    m_loc.rest = loc( "labRest" );
    m_loc.resolution = loc( "resolution" );
    m_loc.time = loc( "time" );
    m_loc.sceneTime = loc( "sceneTime" );
    m_loc.advance = loc( "audioAdvance" );
    m_loc.sceneAdvance = loc( "sceneAdvance" );
    m_loc.phase = loc( "audioPhase" );
    m_loc.mix = loc( "interpolation" );
}

void ActLab::step( const LabScene &scene )
{
    m_scene = scene;
    findUniforms();
    if ( m_loc.clock < 0 )
        return;                      // the shader was exchanged for one that is no such lab (hot reload)
    if ( m_scene.freezeTime >= 0.f ) // a comparison run: the look the shader rolls by itself at this moment
    {
        glUniform4f( m_loc.clock, 0.f, 0.f, 0.f, 0.f );
        glUniform4f( m_loc.rolls, 0.f, 0.f, 0.f, 0.f );
        if ( m_loc.rest >= 0 )
            glUniform4f( m_loc.rest, 0.f, 0.f, 0.f, 0.f );
        return;
    }
    const AudioFeatures &f = *m_scene.audio;
    const double         at = std::chrono::duration<double>( EngineClock::now().time_since_epoch() ).count();
    if ( m_first )
    {
        begin();
        m_at = at;
    }
    const float dt = m_scene.frozen ? 0.f : static_cast<float>( std::clamp( at - m_at, 0.0, 0.25 ) );
    m_at = at;
    m_clocks.follow( f, dt );
    if ( dt > 0.f )
        m_mixRate += ( ( m_scene.mix - m_mix ) / dt - m_mixRate ) * std::min( dt / 1.f, 1.f );
    m_mix = m_scene.mix;
    stepRest( dt );
    // The clock labActs() has always had: about 26 seconds an act with music, 48 in silence.
    m_acts.step( dt, 0.45 * ( f.audioAdvance - m_scene.startAdvance ) + m_scene.sceneTime / 48.0 + m_start,
                 m_scene.section );
    if ( m_first )
        settleFirst();
    else if ( dt > 0.f )
        stepLooks();
    show();
}

void ActLab::begin()
{
    static const bool Off = getenv( "KALEIDO_NO_TRIAL" ) != nullptr;
    m_acts.start();
    m_acts.setTries( !Off && !m_pinned );
    m_busy = false;
    m_start = 0.1f
              + 0.25f * static_cast<float>( ( m_scene.activation * 2654435761u + m_prog * 40503u ) % 1024u ) / 1024.f;
    m_clocks.start( *m_scene.audio );
    m_mix = m_scene.mix;
    m_mixRate = 0.f;
    m_rest = m_scene.stand.home ? 1.f : 0.f; // on a journey the lab begins with the photo whole
}

void ActLab::stepRest( float dt )
{
    m_rest = std::clamp( m_rest + ( m_scene.stand.home ? dt : -dt ) / std::max( m_scene.stand.way, 0.5f ), 0.f, 1.f );
}

void ActLab::settleFirst()
{
    const auto begun = std::chrono::steady_clock::now();
    for ( int n = 0; n < 12 && m_acts.nextJob( pace(), m_job ) && !m_job.shown; ++n )
    {
        m_looks = Looks;
        for ( int i = 0; i < m_looks; ++i )
            drawLook( i );
        judge();
    }
    m_acts.seen();
    m_first = false;
    if ( TrialLog )
        fprintf( stderr, "TRIAL %s: %d rolls judged before the first frame, %.1f ms\n", m_name.c_str(),
                 m_acts.rollsJudged(),
                 std::chrono::duration<double, std::milli>( std::chrono::steady_clock::now() - begun ).count() );
}

void ActLab::stepLooks()
{
    if ( !m_busy )
    {
        if ( !m_acts.nextJob( pace(), m_job ) )
            return;
        m_busy = true;
        m_drawn = m_waited = 0;
        m_looks = m_job.shown ? 1 : Looks;
    }
    if ( m_drawn < m_looks ) // two a frame
    {
        for ( int i = 0; i < 2 && m_drawn < m_looks; ++i )
            drawLook( m_drawn++ );
    }
    else if ( ++m_waited >= 4 ) // read back without a stall
    {
        m_busy = false;
        judge();
    }
}

void ActLab::drawLook( int i )
{
    const AudioFeatures &f = *m_scene.audio;
    used(); // the tiny picture goes some time after the lab has left the screen
    m_tiny.begin();
    // The clocks as they will be at that moment of the act, at the pace they have now.
    const float when = m_job.at[m_job.shown ? 0 : i / 2];
    const float acts = static_cast<float>( m_job.look.act - m_acts.act() ) + when - m_acts.into();
    const float ahead = std::max( acts / pace(), 0.f ), advance = f.audioAdvance + m_clocks.advance() * ahead;
    // The photo that will be on screen, then the other one; on screen both as they will be mixed.
    const float mix = std::clamp( m_mix + m_mixRate * std::min( ahead, LabActs::Ahead ), 0.f, 1.f );
    const float first = mix >= 0.5f ? 1.f : 0.f;
    glUniform2f( m_loc.resolution, static_cast<float>( OutOfSight::W ), static_cast<float>( OutOfSight::H ) );
    put( m_loc.time, m_scene.time + ahead );
    put( m_loc.sceneTime, m_scene.sceneTime + ahead );
    put( m_loc.advance, advance );
    put( m_loc.sceneAdvance, advance - m_scene.startAdvance );
    put( m_loc.phase, f.audioRotPhase + m_clocks.turn() * ahead );
    put( m_loc.mix, m_job.shown ? mix : ( i % 2 ? 1.f - first : first ) );
    glUniform4f( m_loc.clock, static_cast<float>( m_job.look.act ), when, 1.f, 1.f );
    glUniform3f( m_loc.section, m_job.look.section, m_job.look.section, 1.f );
    glUniform4f( m_loc.rolls, static_cast<float>( m_job.look.roll ), 0.f, 0.f, 0.f );
    if ( m_loc.rest >= 0 )
        glUniform4f( m_loc.rest, 0.f, 0.f, 0.f, 0.f ); // the look itself, also while the whole photo stands
    m_tiny.shoot( i );
    glUniform2f( m_loc.resolution, static_cast<float>( m_scene.width ), static_cast<float>( m_scene.height ) );
    put( m_loc.time, m_scene.time );
    put( m_loc.sceneTime, m_scene.sceneTime );
    put( m_loc.advance, f.audioAdvance );
    put( m_loc.sceneAdvance, f.audioAdvance - m_scene.startAdvance );
    put( m_loc.phase, f.audioRotPhase );
    put( m_loc.mix, m_scene.mix );
    m_tiny.end();
}

void ActLab::judge()
{
    float least[2] = { 1e9f, 1e9f };
    for ( int i = 0; i < m_looks; ++i )
        least[i % 2] = std::min( least[i % 2], m_tiny.structure( i ) );
    const bool leaving = m_acts.leaving();
    m_acts.judged( m_job, least[0], least[1] );
    const LabActs::LookS &l = m_job.look;
    if ( TrialLog && m_job.shown )
        fprintf( stderr, "LOOK %s ahead: %.3f, t=%.1f\n", m_name.c_str(), least[0], m_scene.sceneTime );
    else if ( TrialLog )
        fprintf( stderr,
                 "TRIAL %s act %d of section %.0f, roll %d: %.3f with the photo to come, %.3f with the other -> %s\n",
                 m_name.c_str(), l.act, l.section, l.roll, least[0], least[1],
                 !m_acts.settled( l.section, l.act ) ? "again"
                 : m_acts.shows( l.section, l.act )  ? "good"
                                                     : "the best one" );
    if ( m_acts.leaving() && !leaving )
        fprintf( stderr, "TRIAL %s: nothing to see here in %.0f s (%.3f), another look is sought\n", m_name.c_str(),
                 LabActs::Ahead, least[0] );
}

void ActLab::show() const
{
    const float before = m_acts.before(), here = m_acts.now();
    const int   act = m_acts.act();
    glUniform4f( m_loc.clock, static_cast<float>( act ), m_acts.into(), 1.f, 0.f );
    glUniform3f( m_loc.section, before, here, m_acts.come() );
    glUniform4f( m_loc.rolls, static_cast<float>( m_acts.roll( before, act ) ),
                 static_cast<float>( m_acts.roll( before, act + 1 ) ), static_cast<float>( m_acts.roll( here, act ) ),
                 static_cast<float>( m_acts.roll( here, act + 1 ) ) );
    const LabStand &s = m_scene.stand;
    if ( m_loc.rest >= 0 )
        glUniform4f( m_loc.rest, m_rest * m_rest * ( 3.f - 2.f * m_rest ), s.turn(), s.shiftX(), s.shiftY() );
}
