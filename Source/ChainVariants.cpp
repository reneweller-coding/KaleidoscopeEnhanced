//---------------------------------------------------------------------------
//                              ChainVariants
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  A chain laboratory's program with only the classes on screen built in; see ChainVariants.h.
 *
 *  @author René Weller
 */

#include "glcore.h"

#include "ChainVariants.h"

#include <algorithm>
#include <chrono>
#include <cstdio>
#include <cstdlib>

#include "shader_setup.h"

static const bool SpecLog = getenv( "KALEIDO_SPEC_LOG" ) != nullptr; ///< Says which variants are built and bound.

ChainVariants::ChainVariants( const ChainSource &source, bool allowed )
    : m_source( source ),
      m_allowed( allowed && getenv( "KALEIDO_SPEC" ) && source.hasBranches() )
{
}

void ChainVariants::activate()
{
    m_off = false;
    m_wait = 0.f;
}

std::string ChainVariants::defines( const ChainWorld &w ) const
{
    // stage index (kWalkKnob) -> macro stem
    static const int   Stage[7] = { 0, 1, 2, 3, 5, 6, 7 };
    static const char *Name[7] = { "A", "B", "C", "D", "SP", "CO", "BO" };
    std::string        out;
    char               buf[64];
    for ( int i = 0; i < 7; ++i )
    {
        const int               s = Stage[i];
        const std::vector<int> &branch = m_source.branches( s );
        if ( branch.empty() )
            continue;
        const int n = static_cast<int>( branch.size() );
        const int p0 = classPos( w.x0[s], n );
        const int p1 = classPos( w.goal( s ), n );
        snprintf( buf, sizeof buf, "#define SPEC_%s0 %d\n#define SPEC_%s1 %d\n", Name[i], branch[p0], Name[i],
                  branch[p1] );
        out += buf;
    }
    return out;
}

bool ChainVariants::draws( const ChainWorld &w ) const
{
    return !on() || m_bound.empty() || !m_generic || defines( w ) == m_bound;
}

bool ChainVariants::ask( const ChainWorld &after )
{
    if ( !on() || m_bound.empty() || !m_generic )
        return true;
    const std::string key = defines( after );
    if ( key.empty() || key == m_bound )
        return true;
    const GLuint prog = program( key );
    if ( prog && m_nextKey != key )
    {
        m_next = prog;
        m_nextKey = key;
    }
    return false;
}

GLuint ChainVariants::program( const std::string &key )
{
    const auto it = m_programs.find( key );
    if ( it != m_programs.end() )
        return it->second;
    const char *file = m_source.file().c_str();
    const auto  t0 = std::chrono::steady_clock::now();
    if ( !shaderVariantStart( file, key ) )
        return 0;
    const auto   t1 = std::chrono::steady_clock::now();
    const GLuint prog = shaderVariantTake( file, key );
    const double start = std::chrono::duration<double, std::milli>( t1 - t0 ).count();
    const double take = std::chrono::duration<double, std::milli>( std::chrono::steady_clock::now() - t1 ).count();
    if ( SpecLog && ( start > 5.0 || take > 5.0 ) )
        fprintf( stderr, "SPEC start %.1f ms  take %.1f ms\n", start, take );
    if ( prog )
        m_programs[key] = prog;
    return prog;
}

void ChainVariants::follow( const ChainWorld &w, bool held, float dt )
{
    if ( on() )
    {
        const std::string cur = defines( w );
        if ( !cur.empty() && cur != m_bound && m_nextKey.empty() )
        {
            if ( SpecLog && !m_programs.count( cur ) )
                fprintf( stderr, "SPEC want %zu bytes\n", cur.size() );
            if ( const GLuint prog = program( cur ) )
            {
                m_next = prog;
                m_nextKey = cur;
            }
            else if ( shaderVariantFailed( m_source.file().c_str(), cur ) )
                m_off = m_revert = true;
        }
        if ( !cur.empty() )
        {
            m_lru.erase( std::remove( m_lru.begin(), m_lru.end(), cur ), m_lru.end() );
            m_lru.push_back( cur );
            while ( m_lru.size() > 12 ) // keep a dozen variants per lab
            {
                const std::string old = m_lru.front();
                m_lru.erase( m_lru.begin() );
                const auto it = m_programs.find( old );
                if ( it != m_programs.end() && old != m_bound && old != m_nextKey )
                {
                    shaderProgramRelease( it->second );
                    m_programs.erase( it );
                }
            }
        }
    }
    else if ( m_generic )
        m_revert = true;
    m_wait = held ? m_wait + dt : 0.f;
    if ( m_wait > 4.f )
    {
        fprintf( stderr, "%s: specialised variant too slow, generic program\n", m_source.file().c_str() );
        m_off = m_revert = true;
        m_wait = 0.f;
    }
}

GLuint ChainVariants::next( GLuint prog )
{
    if ( m_revert )
    {
        m_revert = false;
        return revert( prog );
    }
    if ( !m_next )
        return prog;
    if ( !m_generic )
        m_generic = prog;
    prog = m_next;
    m_bound = m_nextKey;
    m_next = 0;
    m_nextKey.clear();
    m_exchanged = true;
    if ( SpecLog )
        fprintf( stderr, "SPEC bind %u for %s\n", prog, m_source.file().c_str() );
    return prog;
}

GLuint ChainVariants::revert( GLuint prog )
{
    if ( m_generic && m_generic != prog )
    {
        prog = m_generic;
        m_exchanged = true;
    }
    m_generic = 0;
    m_bound.clear();
    m_next = 0;
    m_nextKey.clear();
    m_wait = 0.f;
    return prog;
}

GLuint ChainVariants::release( GLuint prog )
{
    prog = revert( prog );
    for ( const auto &v : m_programs )
        shaderProgramRelease( v.second );
    m_programs.clear();
    m_lru.clear();
    return prog;
}

bool ChainVariants::exchanged()
{
    const bool was = m_exchanged;
    m_exchanged = false;
    return was;
}
