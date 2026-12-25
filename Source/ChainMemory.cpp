//---------------------------------------------------------------------------
//                              ChainMemory
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  What the viewer has seen of the chain laboratories' classes, and what they liked; see ChainMemory.h.
 *
 *  @author René Weller
 */

#include "ChainMemory.h"

#include <algorithm>
#include <cstdio>
#include <cstring>
#include <deque>

#include "ChainWalk.h"
#include "LongRunVariety.h"

std::map<std::string, float>  ChainMemory::M_ClassTaste;
std::map<std::string, double> ChainMemory::M_ClassSeen;
std::set<std::string>         ChainMemory::M_ClassSeenDirty;
bool                          ChainMemory::M_ClassNovelty = true;

static std::deque<std::string> s_last[WalkN]; ///< Per stage the classes the labs showed last, the newest at the end.

/**  Whether a stage's class was among the last ones the labs showed: up to nine, at most half of the stage's classes.
 *
 * @param s      Walk stage. (in)
 * @param names  The stage's classes. (in)
 * @param k      The class. (in)
 *
 * @return
 *   True if it should wait until others have been shown.
 **/
static bool repeats( int s, const std::vector<std::string> &names, int k )
{
    const std::deque<std::string> &q = s_last[s];
    const size_t                   most = std::min( q.size(), names.size() / 2 );
    return std::find( q.end() - static_cast<std::ptrdiff_t>( most ), q.end(), names[static_cast<size_t>( k )] )
           != q.end();
}

std::string ChainMemory::key( int s, const std::string &cls )
{
    std::string k = std::string( kWalkKnob[s] ) + "/" + cls;
    for ( size_t i = std::strlen( kWalkKnob[s] ) + 1; i < k.size(); ++i )
        if ( k[i] == '/' || k[i] == '\\' )
            k[i] = '_';
    return k;
}

float ChainMemory::odds( int s, const std::vector<std::string> &names, int k, double now )
{
    if ( k < 0 || k >= static_cast<int>( names.size() ) )
        return 1.f;
    const std::string cls = key( s, names[static_cast<size_t>( k )] );
    const auto        liked = M_ClassTaste.find( cls );
    const float       taste = liked == M_ClassTaste.end() ? 1.f : liked->second;
    float             novelty = 1.f;
    if ( M_ClassNovelty && !M_ClassSeen.empty() )
    {
        const auto t = M_ClassSeen.find( cls );
        // a stamp from the future (the clock was set back) counts as just seen
        novelty = classNovelty( t == M_ClassSeen.end() ? -1.0 : ( now > t->second ? now - t->second : 0.0 ) );
    }
    float w = taste * novelty;
    if ( s != OrderStage && repeats( s, names, k ) )
        w *= 0.02f; // the others first
    return w;
}

void ChainMemory::begins( int s, const std::string &cls )
{
    std::deque<std::string> &q = s_last[s];
    q.erase( std::remove( q.begin(), q.end(), cls ), q.end() );
    q.push_back( cls );
    if ( q.size() > 9 )
        q.pop_front();
}

void ChainMemory::seen( int s, const std::string &cls, double now )
{
    const std::string k = key( s, cls );
    M_ClassSeen[k] = now;
    M_ClassSeenDirty.insert( k );
}

std::pair<std::string, float> ChainMemory::bump( int s, const std::string &cls, float mul )
{
    const std::string k = key( s, cls );
    float             v = ( M_ClassTaste.count( k ) ? M_ClassTaste[k] : 1.f ) * mul;
    v = v < 0.6f ? 0.6f : ( v > 1.6f ? 1.6f : v );
    M_ClassTaste[k] = v;
    fprintf( stderr, "Class taste: %s -> %.2f\n", k.c_str(), v );
    return { k, v };
}
