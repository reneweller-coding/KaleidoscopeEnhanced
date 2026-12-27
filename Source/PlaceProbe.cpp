//---------------------------------------------------------------------------
//                              PlaceProbe
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  Which numbers of a scene may move, measured (PlaceProbe.h).
 *
 *  @author René Weller
 */

#include "PlaceProbe.h"

#include "Audition.h"
#include "MusicPatch.h"
#include "ShaderModScan.h"
#include "glcore.h"

#include <algorithm>
#include <array>
#include <cctype>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <limits>
#include <sstream>
#include <unordered_map>

#if defined( _M_X64 ) || defined( __SSE2__ )
#include <emmintrin.h>
#define PLACEPROBE_SSE2 1
#endif

namespace placeprobe
{

const char *file()
{
    static const char *const File = getenv( "KALEIDO_PLACES" );
    return File && *File ? File : nullptr;
}

bool proving()
{
    static const char *const Proof = getenv( "KALEIDO_PLACES_PROOF" );
    return file() && Proof && *Proof && *Proof != '0';
}

std::vector<double> KnownS::values( bool shape ) const
{
    std::vector<double> v;
    for ( const NumberS &n : numbers )
        v.push_back( n.shape == shape ? n.value : std::numeric_limits<double>::quiet_NaN() );
    return v;
}

namespace
{
/**  Reads a number of the table: "0.42:0.38z/6.2/0.12/0.01/0.3", its value (with a v in front if it stands in the
 * vertex stage), its way, a z if the music must not have it, and its largest effects.
 *
 * @param item  The text. (in)
 * @param n     The number. (out)
 *
 * @return
 *   False for something else.
 **/
bool readNumber( const std::string &item, KnownS::NumberS &n )
{
    const char *e = nullptr, *from = item.c_str();
    n.shape = *from == 'v';
    from += n.shape ? 1 : 0;
    n.value = modscan::number( from, &e );
    if ( e == from || *e != ':' )
        return false;
    n.way = static_cast<float>( modscan::number( e + 1, &e ) );
    n.still = *e == 'z';
    e += n.still ? 1 : 0;
    for ( float *x : { &n.vis, &n.disp, &n.carry, &n.gain } )
        if ( *e == '/' )
            *x = static_cast<float>( modscan::number( e + 1, &e ) );
    return true;
}
/**  Reads a knob of the table: "foldP:0.90z@-0.98,0.25", its name, its way, a z if the music must not have it, and
 * where it may not pass.
 *
 * @param item  The text. (in)
 * @param name  Its name. (out)
 * @param k     The knob. (out)
 *
 * @return
 *   False for something else.
 **/
bool readKnob( const std::string &item, std::string &name, KnownS::KnobS &k )
{
    const size_t at = item.find( ':' );
    if ( at == std::string::npos )
        return false;
    name = item.substr( 0, at );
    const char *e = nullptr;
    k.way = static_cast<float>( modscan::number( item.c_str() + at + 1, &e ) );
    k.still = *e == 'z';
    e += k.still ? 1 : 0;
    while ( *e == '@' || *e == ',' )
        k.cuts.push_back( static_cast<float>( modscan::number( e + 1, &e ) ) );
    return true;
}

/**  The table: a scene's name, the hash of its source, its numbers and its knobs.
 *
 * @return
 *   The lines by name, with the hash in front; empty without the file.
 **/
const std::unordered_map<std::string, std::pair<std::string, KnownS>> &table()
{
    static const std::unordered_map<std::string, std::pair<std::string, KnownS>> Table = []
    {
        std::unordered_map<std::string, std::pair<std::string, KnownS>> t;
        std::ifstream                                                   in( "../Engine/places.tsv" );
        std::string                                                     line;
        while ( std::getline( in, line ) )
        {
            if ( !line.empty() && line.back() == '\r' )
                line.pop_back();
            if ( line.empty() || line[0] == '#' )
                continue;
            std::string  name, hash;
            const KnownS k = KnownS::of( line, name, hash );
            t[name] = { hash, k };
        }
        return t;
    }();
    return Table;
}

/**  A scene's name in the tables: "..\\Scene2D\\X.frag", "..\Scene2D\X.frag" and "../Scene2D/X.frag" are one file.
 *
 * @param scene  The shader's file. (in)
 *
 * @return
 *   "Scene2D/X" or "Scene3D/X"; empty for no such file.
 **/
std::string tableName( const std::string &scene )
{
    const size_t dot = scene.rfind( ".frag" ), at = scene.find_last_of( "\\/" );
    if ( at == std::string::npos || dot == std::string::npos || dot < at )
        return std::string();
    const std::string folder = scene.find( "Scene3D" ) != std::string::npos ? "Scene3D/" : "Scene2D/";
    return folder + scene.substr( at + 1, dot - at - 1 );
}
} // namespace

uint32_t drumsAsLight( const std::string &scene )
{
    static const std::unordered_map<std::string, uint32_t> Table = []
    {
        std::unordered_map<std::string, uint32_t> t;
        std::ifstream                             in( "../Engine/drum_light.tsv" );
        std::string                               line;
        while ( std::getline( in, line ) )
        {
            const size_t tab = line.find( '\t' );
            if ( line.empty() || line[0] == '#' || tab == std::string::npos )
                continue;
            const std::string drums = line.substr( tab );
            uint32_t          bits = 0u;
            for ( int v : { musicpatch::KICK, musicpatch::SNARE, musicpatch::HAT } )
                if ( drums.find( musicpatch::voice( v ).name ) != std::string::npos )
                    bits |= 1u << v;
            t[line.substr( 0, tab )] = bits;
        }
        return t;
    }();
    const auto it = Table.find( tableName( scene ) );
    return it == Table.end() ? 0u : it->second;
}

float tempo( const std::string &scene )
{
    static const std::unordered_map<std::string, float> Table = []
    {
        std::unordered_map<std::string, float> t;
        std::ifstream                          in( "../Engine/pace.tsv" );
        std::string                            line;
        while ( std::getline( in, line ) )
            if ( const size_t tab = line.find( '\t' ); !line.empty() && line[0] != '#' && tab != std::string::npos )
                t[line.substr( 0, tab )] =
                    std::clamp( static_cast<float>( std::atof( line.c_str() + tab + 1 ) ), 0.25f, 8.f );
        return t;
    }();
    const auto it = Table.find( tableName( scene ) );
    return it == Table.end() ? 1.f : it->second;
}

KnownS KnownS::of( const std::string &line, std::string &name, std::string &hash )
{
    std::istringstream s( line );
    std::string        numbers, knobs, item;
    std::getline( s, name, '\t' );
    std::getline( s, hash, '\t' );
    std::getline( s, numbers, '\t' );
    std::getline( s, knobs, '\t' );
    KnownS             k;
    std::istringstream ns( numbers ), ks( knobs );
    k.line = line;
    NumberS n;
    while ( ns >> item )
        if ( readNumber( item, n = NumberS() ) )
            k.numbers.push_back( n );
    while ( ks >> item )
    {
        std::string knob;
        KnobS       o;
        if ( readKnob( item, knob, o ) )
            k.knobs[knob] = o;
    }
    return k;
}

const KnownS *known( const std::string &name, const std::string &src )
{
    static const bool Off = getenv( "KALEIDO_NO_PLACES" ) != nullptr; // to compare with what the scan alone finds
    const auto        at = table().find( name );
    if ( Off || at == table().end() )
        return nullptr;
    uint64_t h = 1469598103934665603ull; // as Tools/place_table.py: FNV-1a, whatever the line ends are
    for ( unsigned char c : src )
        if ( c != '\r' )
            h = ( h ^ c ) * 1099511628211ull;
    char hs[24];
    snprintf( hs, sizeof hs, "%016llx", static_cast<unsigned long long>( h ) );
    return at->second.first == hs ? &at->second.second : nullptr;
}

std::string SweepS::curve() const
{
    std::string s;
    for ( int j : jumps )
    {
        int d = 0;
        for ( ; j > 0; j >>= 1 )
            ++d;
        s += static_cast<char>( d < 10 ? '0' + d : 'a' + d - 10 );
    }
    return s;
}

namespace
{

/** Difference of a channel that counts, of 255. */
constexpr int Seen = 13;

/** A picture of one bit a texel. */
struct BitsS
{
    int                   w = 0;     ///< Width in texels.
    int                   h = 0;     ///< Height.
    int                   words = 0; ///< Words a row.
    std::vector<uint64_t> b;         ///< The bits, row by row, the first texel in the lowest bit.

    /**  An empty picture.
     *
     * @param width   Width. (in)
     * @param height  Height. (in)
     **/
    BitsS( int width, int height )
        : w( width ),
          h( height ),
          words( ( width + 63 ) / 64 ),
          b( static_cast<size_t>( words ) * height, 0u )
    {
    }
    /**  A row.
     *
     * @param y  Its number; beyond the picture the nearest one. (in)
     *
     * @return
     *   Its first word.
     **/
    const uint64_t *row( int y ) const { return b.data() + static_cast<size_t>( words ) * std::clamp( y, 0, h - 1 ); }
    /**  The number of set texels.
     *
     * @return
     *   The count.
     **/
    int count() const
    {
        int n = 0;
        for ( uint64_t x : b )
            for ( ; x; x &= x - 1 )
                ++n;
        return n;
    }
};

/**  A row moved by one texel.
 *
 * @param r     The row. (in)
 * @param i     The word wanted. (in)
 * @param n     Words a row. (in)
 * @param left  True: from the texel before, false: from the one after. (in)
 *
 * @return
 *   The word; nothing comes in at the ends.
 **/
uint64_t beside( const uint64_t *r, int i, int n, bool left )
{
    return left ? ( r[i] << 1 ) | ( i > 0 ? r[i - 1] >> 63 : 0u ) : ( r[i] >> 1 ) | ( i + 1 < n ? r[i + 1] << 63 : 0u );
}

/**  The texels whose whole neighbourhood of nine is set.
 *
 * @param a  The picture. (in)
 *
 * @return
 *   The inside of its areas.
 **/
BitsS inside( const BitsS &a )
{
    BitsS o( a.w, a.h );
    for ( int y = 1; y + 1 < a.h; ++y )
        for ( int i = 0; i < a.words; ++i )
        {
            uint64_t all = ~uint64_t( 0 );
            for ( int k = -1; k <= 1; ++k )
            {
                const uint64_t *r = a.row( y + k );
                all &= r[i] & beside( r, i, a.words, true ) & beside( r, i, a.words, false );
            }
            o.b[static_cast<size_t>( y ) * a.words + i] = all;
        }
    return o;
}

/**  The texels with a set one in reach.
 *
 * @param a     The picture. (in)
 * @param reach How far, texels. (in)
 *
 * @return
 *   Its areas grown by that much.
 **/
BitsS grown( BitsS a, int reach )
{
    for ( int n = 0; n < reach; ++n )
    {
        BitsS o( a.w, a.h );
        for ( int y = 0; y < a.h; ++y )
            for ( int i = 0; i < a.words; ++i )
            {
                uint64_t any = 0u;
                for ( int k = -1; k <= 1; ++k )
                {
                    const uint64_t *r = a.row( y + k );
                    any |= r[i] | beside( r, i, a.words, true ) | beside( r, i, a.words, false );
                }
                o.b[static_cast<size_t>( y ) * a.words + i] = any;
            }
        a = std::move( o );
    }
    return a;
}

/**  The strongest channel's difference between two texels.
 *
 * @param a  The one. (in)
 * @param b  The other. (in)
 *
 * @return
 *   The difference, 0..255.
 **/
inline int apart( const unsigned char *a, const unsigned char *b )
{
    return std::max( std::abs( a[0] - b[0] ), std::max( std::abs( a[1] - b[1] ), std::abs( a[2] - b[2] ) ) );
}

/**  Where two pictures differ.
 *
 * @param p     The one, four bytes a texel. (in)
 * @param q     The other. (in)
 * @param w     Width. (in)
 * @param h     Height. (in)
 * @param mean  The mean difference of the strongest channel, 0..1. (out)
 * @param much  The same without the texels that do not count (a sky that goes one level down); null: not wanted. (out)
 *
 * @return
 *   The texels that count as changed.
 **/
BitsS changed( const unsigned char *p, const unsigned char *q, int w, int h, float &mean, float *much = nullptr )
{
    BitsS     o( w, h );
    long long sum = 0, counts = 0;
    for ( int y = 0; y < h; ++y )
    {
        const unsigned char *a = p + static_cast<size_t>( y ) * w * 4, *b = q + static_cast<size_t>( y ) * w * 4;
        uint64_t            *r = o.b.data() + static_cast<size_t>( y ) * o.words;
        int                  x = 0;
#ifdef PLACEPROBE_SSE2
        // four texels at a time: a measuring run compares ten million pictures
        const __m128i rgb = _mm_set1_epi32( 0x00ffffff ), low = _mm_set1_epi32( 0xff ), seen = _mm_set1_epi32( Seen );
        __m128i       row = _mm_setzero_si128(), strong = _mm_setzero_si128();
        for ( ; x + 4 <= w; x += 4 )
        {
            const __m128i u = _mm_loadu_si128( reinterpret_cast<const __m128i *>( a + 4 * x ) ),
                          v = _mm_loadu_si128( reinterpret_cast<const __m128i *>( b + 4 * x ) );
            __m128i       d = _mm_and_si128( _mm_or_si128( _mm_subs_epu8( u, v ), _mm_subs_epu8( v, u ) ), rgb );
            d = _mm_max_epu8( d, _mm_srli_epi32( d, 8 ) );
            d = _mm_and_si128( _mm_max_epu8( d, _mm_srli_epi32( d, 16 ) ), low ); // the strongest channel
            row = _mm_add_epi32( row, d );
            const __m128i more = _mm_cmpgt_epi32( d, seen );
            strong = _mm_add_epi32( strong, _mm_and_si128( d, more ) );
            r[x >> 6] |= static_cast<uint64_t>( _mm_movemask_ps( _mm_castsi128_ps( more ) ) ) << ( x & 63 );
        }
        alignas( 16 ) int part[4];
        _mm_store_si128( reinterpret_cast<__m128i *>( part ), row );
        sum += part[0] + part[1] + part[2] + part[3];
        _mm_store_si128( reinterpret_cast<__m128i *>( part ), strong );
        counts += part[0] + part[1] + part[2] + part[3];
#endif
        for ( ; x < w; ++x )
        {
            const int m = apart( a + 4 * x, b + 4 * x );
            sum += m;
            counts += m > Seen ? m : 0;
            r[x >> 6] |= static_cast<uint64_t>( m > Seen ) << ( x & 63 );
        }
    }
    mean = static_cast<float>( static_cast<double>( sum ) / ( 255. * w * h ) );
    if ( much )
        *much = static_cast<float>( static_cast<double>( counts ) / ( 255. * w * h ) );
    return o;
}

/** How far round a change its neighbour in time may have been: what moves on passes through there. */
constexpr int Passes = 5;

/**  Whether far more changes in one moment than in the ones before and after: a leap, though nothing in it is an area
 * (a net of thin lines that springs) or though everything moves already (a picture that is shifted at one point).
 *
 * @param much    The change (changed()). (in)
 * @param before  The change before. (in)
 * @param after   The change after. (in)
 * @param times   How many times as much. (in)
 *
 * @return
 *   True for a leap.
 **/
inline bool leaps( float much, float before, float after, float times )
{
    return much > 0.0015f && much > times * std::max( before, after );
}

/**  How much of the picture changes all at once in each part of a step.
 *
 * @param px  The step's pictures, Parts + 3 of them: one part more on either side. (in)
 * @param w   Width. (in)
 * @param h   Height. (in)
 *
 * @return
 *   Per part the number of texels that change in it, and nothing near them in the parts beside it.
 **/
std::array<int, Parts> atOnce( const unsigned char *px, int w, int h )
{
    const size_t       size = static_cast<size_t>( w ) * h * 4;
    std::vector<BitsS> area, around;
    std::vector<int>   texels;
    std::vector<float> much;
    for ( int k = 0; k < Parts + 2; ++k )
    {
        float       mean = 0.f, m = 0.f;
        const BitsS diff = changed( px + size * k, px + size * ( k + 1 ), w, h, mean, &m );
        texels.push_back( diff.count() );
        much.push_back( m );
        area.push_back( inside( diff ) );
        around.push_back( grown( diff, Passes ) ); // (an edge that goes on by two texels a part has no inside)
    }
    std::array<int, Parts> all;
    for ( size_t k = 1; k <= Parts; ++k )
    {
        BitsS o = area[k];
        for ( size_t i = 0; i < o.b.size(); ++i )
            o.b[i] &= ~( around[k - 1].b[i] | around[k + 1].b[i] );
        all[k - 1] = o.count();
        if ( leaps( much[k], much[k - 1], much[k + 1], 4.f ) )
            all[k - 1] = std::max( all[k - 1], texels[k] );
    }
    return all;
}

/** Suspicious steps that are looked at in parts, at most. */
constexpr int Looks = 6;

/** How far a dot stands out of what is round it, of 255. */
constexpr int Dot = 26;

/**  The light of a texel.
 *
 * @param px    The picture. (in)
 * @param w     Its width. (in)
 * @param x     Column. (in)
 * @param y     Row. (in)
 * @param sign  1, or -1 for the darkness. (in)
 *
 * @return
 *   0..255, or 0..-255.
 **/
inline int lit( const unsigned char *px, int w, int x, int y, int sign )
{
    const unsigned char *t = px + ( static_cast<size_t>( y ) * w + x ) * 4;
    return sign * ( ( t[0] + 2 * t[1] + t[2] ) >> 2 );
}

/**  Whether a texel is the top of a dot: it stands out of the whole ring three texels round it.
 *
 * @param px    The picture. (in)
 * @param w     Its width. (in)
 * @param x     Column, at least three texels from the rim. (in)
 * @param y     Row, the same. (in)
 * @param sign  1 a bright dot, -1 a dark one. (in)
 * @param base  The highest of the ring. (out)
 *
 * @return
 *   How far it stands out; 0 for no dot.
 **/
int dotAt( const unsigned char *px, int w, int x, int y, int sign, int &base )
{
    const int top = lit( px, w, x, y, sign );
    base = -1000;
    for ( int k = -3; k <= 3; ++k )
    {
        base = std::max( { base, lit( px, w, x + k, y - 3, sign ), lit( px, w, x + k, y + 3, sign ),
                           lit( px, w, x - 3, y + k, sign ), lit( px, w, x + 3, y + k, sign ) } );
        if ( top - base <= Dot )
            return 0;
    }
    for ( int j = -1; j <= 1; ++j ) // its highest texel only, the first of equal ones
        for ( int i = -1; i <= 1; ++i )
        {
            const int o = lit( px, w, x + i, y + j, sign );
            if ( o > top || ( o == top && ( j < 0 || ( j == 0 && i < 0 ) ) ) )
                return 0;
        }
    return top - base;
}

/**  Dots that come or go between two pictures: where the other picture has no such spot near.
 *
 * @param p     The one picture. (in)
 * @param q     The other. (in)
 * @param diff  Where they differ. (in)
 *
 * @return
 *   Their number (an estimate where nearly everything differs).
 **/
int popped( const unsigned char *p, const unsigned char *q, const BitsS &diff )
{
    constexpr int Rim = 8, Most = 6000;
    const int     every = diff.count() / Most + 1;
    const auto    stands = [&]( const unsigned char *px, int x, int y, int sign, int level )
    {
        for ( int j = -4; j <= 4; ++j )
            for ( int i = -4; i <= 4; ++i )
                if ( lit( px, diff.w, x + i, y + j, sign ) >= level )
                    return true;
        return false;
    };
    int seen = 0, dots = 0;
    for ( int y = Rim; y < diff.h - Rim; ++y )
        for ( int x = Rim; x < diff.w - Rim; ++x )
        {
            if ( !( diff.row( y )[x >> 6] >> ( x & 63 ) & 1u ) || seen++ % every )
                continue;
            const int d = lit( q, diff.w, x, y, 1 ) - lit( p, diff.w, x, y, 1 );
            if ( std::abs( d ) <= Dot )
                continue;
            // it rose: there is a bright dot now, or a dark one was there; it sank: the other way round
            const unsigned char *high = d > 0 ? q : p, *low = d > 0 ? p : q;
            int                  base = 0;
            const int            bright = dotAt( high, diff.w, x, y, 1, base );
            if ( bright > 0 && !stands( low, x, y, 1, base + bright * 2 / 5 ) )
            {
                ++dots;
                continue;
            }
            const int dark = dotAt( low, diff.w, x, y, -1, base );
            dots += dark > 0 && !stands( high, x, y, -1, base + dark * 2 / 5 );
        }
    return dots * every;
}

} // namespace

int differs( const unsigned char *a, const unsigned char *b, int w, int h )
{
    float mean = 0.f;
    return inside( changed( a, b, w, h, mean ) ).count();
}

SweepS sweep( const ShootF &shoot, float way, int steps, int w, int h, bool all )
{
    SweepS s;
    steps = std::clamp( steps, 2, MaxSteps ) / 2 * 2; // a picture in the middle
    const float  d = 2.f * way / static_cast<float>( steps );
    const size_t size = static_cast<size_t>( w ) * h * 4;
    // one step more on either side, so that the first and the last have neighbours too, then the steps of a sixteenth
    std::vector<float> at;
    for ( int i = -1; i <= steps + 1; ++i )
        at.push_back( -way + d * static_cast<float>( i ) );
    int beside[Fine];
    for ( int k = 0; k < Fine; ++k )
    {
        beside[k] = ( 2 * k + 1 ) * steps / ( 2 * Fine );
        at.push_back( -way + d * ( static_cast<float>( beside[k] ) + 0.0625f ) );
    }
    std::vector<int> limit; // per step: how large an area may jump (where everything moves, a little more is not seen)
    shoot( at, [&]( const unsigned char *px )
    {
        std::vector<BitsS> area, around;
        std::vector<float> mean( static_cast<size_t>( steps + 2 ), 0.f ), much( mean );
        std::vector<int>   texels;
        for ( int i = 0; i < steps + 2; ++i )
        {
            const BitsS diff = changed( px + size * i, px + size * ( i + 1 ), w, h, mean[static_cast<size_t>( i )],
                                        &much[static_cast<size_t>( i )] );
            texels.push_back( diff.count() );
            if ( i > 0 && i <= steps )
                s.pops += popped( px + size * i, px + size * ( i + 1 ), diff );
            area.push_back( inside( diff ) );
            around.push_back( grown( area.back(), Passes ) );
        }
        for ( size_t i = 1; i <= static_cast<size_t>( steps ); ++i )
        {
            BitsS o = area[i];
            for ( size_t k = 0; k < o.b.size(); ++k )
                o.b[k] &= ~( around[i - 1].b[k] | around[i + 1].b[k] );
            const int alone = o.count();
            s.jumps.push_back( leaps( much[i], much[i - 1], much[i + 1], 2.5f ) ? std::max( alone, texels[i] )
                                                                                : alone );
            limit.push_back( std::max( JumpTexels, area[i].count() / 300 ) );
            s.step += mean[i] / static_cast<float>( steps );
        }
        float little = 0.f, large = 0.f;
        for ( int k = 0; k < Fine; ++k )
        {
            float     m = 0.f;
            const int i = beside[k] + 1;
            s.fine += inside( changed( px + size * i, px + size * ( steps + 3 + k ), w, h, m ) ).count();
            little += m;
            large += mean[static_cast<size_t>( i )];
        }
        s.stay = large > 1e-5f ? little / large : 0.f;
    } );
    // the suspicious steps, the largest first, in parts
    const auto nearest = [&]( int i )
    {
        return std::max( std::min( std::fabs( -way + d * static_cast<float>( i ) ),
                                   std::fabs( -way + d * static_cast<float>( i + 1 ) ) ),
                         0.f );
    };
    s.free = way;
    std::vector<char> seen( static_cast<size_t>( steps ), 0 );
    int               real = 0;
    const auto        next = [&]
    {
        int worst = -1;
        for ( int i = 0; i < steps; ++i )
            if ( !seen[static_cast<size_t>( i )] && s.jumps[static_cast<size_t>( i )] > limit[static_cast<size_t>( i )]
                 && ( all || nearest( i ) < s.free )
                 && ( worst < 0 || s.jumps[static_cast<size_t>( i )] > s.jumps[static_cast<size_t>( worst )] ) )
                worst = i;
        return worst;
    };
    // a jump between two places of the way
    const auto found = [&]( float from, float to, int size )
    {
        const float middle = 0.5f * ( from + to ), near_end = std::min( std::fabs( from ), std::fabs( to ) );
        if ( near_end < s.free )
        {
            s.free = near_end;
            s.hard = size;
            s.ends = middle;
        }
        if ( all )
            s.cuts.push_back( middle );
    };
    for ( int i = next(); i >= 0; i = next() )
    {
        int        &jump = s.jumps[static_cast<size_t>( i )];
        const int   most = limit[static_cast<size_t>( i )];
        const float from = -way + d * static_cast<float>( i ), part = d / Parts;
        seen[static_cast<size_t>( i )] = 1;
        if ( s.looked < ( all ? 2 * Looks : Looks ) )
        {
            ++s.looked;
            std::vector<float> parts;
            for ( int k = -1; k <= Parts + 1; ++k )
                parts.push_back( -way + d * ( static_cast<float>( i ) + static_cast<float>( k ) / Parts ) );
            jump = 0;
            shoot( parts, [&]( const unsigned char *px )
            {
                const std::array<int, Parts> each = atOnce( px, w, h );
                for ( size_t k = 0; k < Parts; ++k )
                {
                    jump = std::max( jump, each[k] );
                    if ( each[k] > most )
                        found( from + part * static_cast<float>( k ), from + part * static_cast<float>( k + 1 ),
                               each[k] );
                }
            } );
            real += jump > most;
        }
        else if ( 2 * real < s.looked ) // the others are like the ones that were looked at
            jump = 0;
        else
            found( from, from + d, jump );
    }
    return s;
}

/**  Draws the scene n times, small and out of sight, and hands every picture on once all of them are drawn.
 *
 * @param n      How many pictures; more than the buffer holds are left out. (in)
 * @param paint  Draws the scene; its argument says whether the whole screen is meant. (in)
 * @param set    Called with a picture's number before it is drawn: sets what that picture is to show. (in)
 * @param read   Called with the pixels of each picture in turn, RGBA, W x H. (in)
 **/
void draw( int n, const std::function<void( bool )> &paint, const std::function<void( int )> &set,
           const std::function<void( const unsigned char * )> &read )
{
    static GLuint tex = 0, fbo = 0, pbo = 0;
    const size_t  size = static_cast<size_t>( W ) * H * 4;
    GLint         unit_tex = 0;
    glGetIntegerv( GL_TEXTURE_BINDING_2D, &unit_tex ); // (the unit Audition::begin() turned to)
    if ( !tex )
    {
        glGenTextures( 1, &tex );
        glBindTexture( GL_TEXTURE_2D, tex );
        glTexImage2D( GL_TEXTURE_2D, 0, GL_RGBA8, W, H, 0, GL_RGBA, GL_UNSIGNED_BYTE, nullptr );
        glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR );
        glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR );
        glBindTexture( GL_TEXTURE_2D, static_cast<GLuint>( unit_tex ) );
        glGenFramebuffers( 1, &fbo );
        glBindFramebuffer( GL_FRAMEBUFFER, fbo );
        glFramebufferTexture2D( GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, tex, 0 );
        Audition::addDepth( W, H );
        glGenBuffers( 1, &pbo );
        glBindBuffer( GL_PIXEL_PACK_BUFFER, pbo );
        glBufferData( GL_PIXEL_PACK_BUFFER, static_cast<GLsizeiptr>( size * ( MaxSteps + 3 + Fine ) ), nullptr,
                      0x88E1 /* GL_STREAM_READ */ );
    }
    n = std::min( n, MaxSteps + 3 + Fine );
    glBindFramebuffer( GL_FRAMEBUFFER, fbo );
    glViewport( 0, 0, W, H );
    glBindBuffer( GL_PIXEL_PACK_BUFFER, pbo );
    for ( int i = 0; i < n; ++i )
    {
        set( i );
        paint( false );
        glReadPixels( 0, 0, W, H, GL_RGBA, GL_UNSIGNED_BYTE, reinterpret_cast<void *>( size * i ) );
    }
    if ( const void *p = glMapBuffer( GL_PIXEL_PACK_BUFFER, GL_READ_ONLY ) )
    {
        read( static_cast<const unsigned char *>( p ) );
        glUnmapBuffer( GL_PIXEL_PACK_BUFFER );
    }
}

bool saves()
{
    static const char *const Dir = getenv( "KALEIDO_PLACES_SHOTS" );
    return Dir && *Dir;
}

void save( const std::string &name, const unsigned char *px, int n )
{
    if ( !saves() )
        return;
    std::string file;
    for ( char c : name )
        file += std::isalnum( static_cast<unsigned char>( c ) ) || c == '.' || c == '-' ? c : '_';
    std::ofstream o( std::string( getenv( "KALEIDO_PLACES_SHOTS" ) ) + "/" + file + ".ppm", std::ios::binary );
    o << "P6\n"
      << W * n << " " << H << "\n255\n";
    std::vector<char> row( static_cast<size_t>( W ) * 3 );
    for ( int y = H - 1; y >= 0; --y )
        for ( int k = 0; k < n; ++k )
        {
            const unsigned char *t = px + ( static_cast<size_t>( k ) * H + y ) * W * 4;
            for ( size_t x = 0; x < static_cast<size_t>( W ); ++x )
                for ( size_t i = 0; i < 3; ++i )
                    row[3 * x + i] = static_cast<char>( t[4 * x + i] );
            o.write( row.data(), static_cast<std::streamsize>( row.size() ) );
        }
}

namespace
{

/** @class Bench
 *
 * A scene at one moment: its clocks and places, and what is asked of its pictures.
 **/
class Bench
{
public:
    /** A round of a clock that does not end as it began. */
    struct WrapS
    {
        int    site = 0;    ///< The call, counted from 1 (SceneS::sites).
        int    nth = 0;     ///< Its n-th run in the shader (a loop).
        float  rate = 0.f;  ///< Rounds a second.
        size_t spot = 0;    ///< Where in the grid of values, and which component (drive()).
        int    size = 0;    ///< Texels inside areas that differ before and after; 0: it closes.
        bool   met = false; ///< The end of a round was found and looked at.
    };

    /**  Keeps the GL state and finds the uniforms.
     *
     * @param s  The scene. (in)
     **/
    explicit Bench( SceneS &s );
    /** Puts the GL state back. */
    ~Bench() { Audition::end( m_state ); }
    Bench( const Bench & ) = delete;
    Bench &operator=( const Bench & ) = delete;

    /**  Turns to a moment of the scene: other knobs, other clocks, soft or loud, another part of the piece.
     *
     * @param k  Which one; the same in every run. (in)
     **/
    void look( int k );
    /**  The numbers and the knobs.
     *
     * @return
     *   How many there are.
     **/
    size_t places() const { return m_s.numbers.size() + m_s.knobs.size(); }
    /**  A place's name.
     *
     * @param p  The place. (in)
     *
     * @return
     *   "0.42 in main..." or the knob's name.
     **/
    const std::string &name( size_t p ) const
    {
        return p < m_s.numbers.size() ? m_s.numbers[p] : m_s.knobs[p - m_s.numbers.size()].name;
    }
    /**  Whether the program has the place.
     *
     * @param p  The place. (in)
     *
     * @return
     *   False for a knob the compiler has left out.
     **/
    bool there( size_t p ) const { return p < m_s.numbers.size() || m_knobs[p - m_s.numbers.size()] >= 0; }
    /**  Moves every place.
     *
     * @param x  How far each: relative for a number, halves of the range for a knob. (in)
     **/
    void put( const std::vector<float> &x ) const;
    /**  What a place does, as the audition finds it (musicpatch::measure()).
     *
     * @param p       The place. (in)
     * @param step    How far it is moved to either side. (in)
     * @param broken  Raised to the number of values in the picture that are no numbers. (in,out)
     *
     * @return
     *   Its effect.
     **/
    musicpatch::EffectS effect( size_t p, float step, int &broken );
    /**  Draws pictures with the places moved.
     *
     * @param n     How many. (in)
     * @param to    The places in the i-th. (in)
     * @param read  Gets all of them. (in)
     **/
    void shoot( int n, const std::function<std::vector<float>( int )> &to,
                const std::function<void( const unsigned char * )> &read );
    /**  Lets the scene run for some seconds with the places where they are told: a body that starts its way anew, a
     * round that ends in a stage the bench does not see into -- whatever springs there.
     *
     * @param x  The places. (in)
     *
     * @return
     *   What springs, as on the way of a place (sweep()); SweepS::cuts in seconds.
     **/
    SweepS run( const std::vector<float> &x );
    /**  How much of the picture says something else when the angles jump in another place.
     *
     * @param x     The places. (in)
     * @param shot  The name of a picture to keep if anything does (save()); empty: none. (in)
     *
     * @return
     *   Texels inside areas that differ.
     **/
    int seam( const std::vector<float> &x, const std::string &shot );
    /**  Drives every clock to the end of a round and compares the picture before and after; and what the program itself
     * starts anew: the beat, the bar, the phrase, the day, the ring of the tune, the part of the piece (CycleE).
     *
     * @param x      The places. (in)
     * @param picks  At how many spots of the picture, where each has a round of its own. (in)
     * @param shot   The name of the pictures to keep where a round does not close. (in)
     *
     * @return
     *   What was found, one entry per spot.
     **/
    std::vector<WrapS> wraps( const std::vector<float> &x, int picks, const std::string &shot );
    /**  The end of the same round at the same spot with the places somewhere else: whether they are to blame.
     *
     * @param w  What wraps() has found. (in)
     * @param x  The other places. (in)
     *
     * @return
     *   What is there; WrapS::met is false where no round ends there now.
     **/
    WrapS again( const WrapS &w, const std::vector<float> &x );
    /**  What starts a new round there.
     *
     * @param site  WrapS::site. (in)
     *
     * @return
     *   The call in the shader, or which of the music's positions.
     **/
    std::string what( int site ) const;

    int pictures = 0; ///< How many were drawn.

    static constexpr int CycleSite = 1000; ///< WrapS::site of the first thing the program starts anew itself (CycleE).
    static constexpr float RunWay = 6.4f;    ///< Half the seconds of a run, ten pictures each (run()).

private:
    /** What the program starts anew. */
    enum CycleE
    {
        PhraseEnds,  ///< audioPhrasePos, and the bar and the beat with it.
        BarEnds,     ///< audioBarPhase and the beat, in the middle of a phrase.
        BeatEnds,    ///< audioBeatPhase, in the middle of a bar.
        DayEnds,     ///< dayPhase.
        MelodyMoves, ///< audioMelodyPhase: the ring's next sample is there.
        PartEnds,    ///< audioSectionAge, and the numbers of the part.
        CycleCount   ///< Their number.
    };
    /** The uniforms they are read by. */
    enum AtE
    {
        PhrasePos,
        PhraseLeft,
        BarPhase,
        BeatPhase,
        DayPhase,
        MelodyPhase,
        MelodyHead,
        SectionAge,
        SectionId,
        SectionPrev,
        SectionCount,
        AtCount
    };
    /**  Whether the scene reads something that starts anew there.
     *
     * @param c  CycleE. (in)
     *
     * @return
     *   False: the test can be left out.
     **/
    bool turns( int c ) const;
    /**  Stands the music's positions round such an end.
     *
     * @param c      CycleE; -1: where the look has them. (in)
     * @param beats  How many beats after the end; below 0 before it. (in)
     **/
    void stand( int c, float beats ) const;
    /**  What two pictures round an end say, with a third one from a little earlier.
     *
     * @param px    The three, the end between the second and the third. (in)
     * @param shot  The name of the picture to keep if it does not close; empty: none. (in)
     *
     * @return
     *   Texels inside areas that differ, 0 if the scene changes as much without an end.
     **/
    int unclosed( const unsigned char *px, const std::string &shot ) const;

    static constexpr int GridW = 16; ///< Width of the picture the shader writes values into.
    static constexpr int GridH = 9;  ///< Its height.

    /** A clock of the scene. */
    struct ClockS
    {
        GLint loc = -1;   ///< Its uniform.
        float at = 0.f;   ///< Its time at this moment.
        float rate = 1.f; ///< How fast it runs against the others.
    };
    /**  Turns all the clocks.
     *
     * @param dt  Seconds from the moment of the look. (in)
     **/
    void clock( float dt ) const
    {
        m_s.build( m_time + dt, m_progress );
        for ( const ClockS &c : m_clocks )
            glUniform1f( c.loc, c.at + c.rate * dt );
    }
    /**  How far the clocks may be turned back: the scene has not begun before.
     *
     * @return
     *   Seconds.
     **/
    float begun() const
    {
        float t = 1e9f;
        for ( const ClockS &c : m_clocks )
            if ( c.at >= 0.f ) // (the hue has no beginning)
                t = std::min( t, c.at / c.rate - 0.5f );
        return m_s.solid ? std::min( t, m_time - 0.5f ) : t;
    }
    /**  Sets the picture's size.
     *
     * @param w  Width. (in)
     * @param h  Height. (in)
     **/
    void size( int w, int h ) const
    {
        glUniform2f( m_s.size, static_cast<float>( w ), static_cast<float>( h ) );
    }
    /**  Reads what goes into a call that starts a new round at whole numbers.
     *
     * @param site  The call, from 1. (in)
     * @param nth   Its n-th run. (in)
     * @param dt    The time. (in)
     * @param v     GridW x GridH times three values and a one where the shader came by. (out)
     **/
    void values( int site, int nth, float dt, std::vector<float> &v ) const;
    /**  Follows one spot's value to a whole number and compares the pictures round that moment.
     *
     * @param w     The call and the spot (4 times the texel, plus the component 0..2); gets the result. (in,out)
     * @param e     Its value now. (in)
     * @param shot  See wraps(). (in)
     **/
    void drive( WrapS &w, float e, const std::string &shot );
    /**  A die.
     *
     * @return
     *   0..1.
     **/
    float next()
    {
        m_dice ^= m_dice >> 13;
        m_dice *= 0x5bd1e995u;
        m_dice ^= m_dice >> 15;
        return static_cast<float>( m_dice & 0xffffu ) / 65535.f;
    }

    SceneS             &m_s;              ///< The scene.
    Audition::StateS    m_state;          ///< The GL state before.
    unsigned            m_pair = 0;       ///< The audition's pair of pictures.
    uint32_t            m_dice;           ///< next()
    GLint               m_numbers = -1;   ///< kmodC_
    GLint               m_cut = -1;       ///< kmodCut
    GLint               m_show = -1;      ///< kmodShow
    GLint               m_nth = -1;       ///< kmodNth
    std::vector<GLint>  m_knobs;          ///< The knobs' uniforms.
    std::vector<ClockS> m_clocks;         ///< The clocks the program has.
    GLint               m_at[AtCount];    ///< The uniforms of what starts anew; -1: not read.
    float               m_phrase = 0.f;   ///< Where the phrase stands at this moment, 0..1.
    float               m_day = 0.f;      ///< The day.
    float               m_tune = 0.f;     ///< The way to the tune's next sample.
    float               m_age = 0.f;      ///< Seconds since the part began.
    float               m_time = 0.f;     ///< The scene's time at this moment.
    float               m_progress = 0.f; ///< Its progress.
    int                 m_part = 0;       ///< The part of the piece.
    std::vector<float>  m_rgba;           ///< The audition's pictures.
};

Bench::Bench( SceneS &s )
    : m_s( s ),
      m_pair( Audition::begin( m_state ) ),
      m_dice( 2166136261u ),
      m_numbers( glGetUniformLocation( s.prog, "kmodC_" ) ),
      m_cut( glGetUniformLocation( s.prog, "kmodCut" ) ),
      m_show( glGetUniformLocation( s.prog, "kmodShow" ) ),
      m_nth( glGetUniformLocation( s.prog, "kmodNth" ) )
{
    for ( char c : s.name ) // the same moments in every run
        m_dice = ( m_dice ^ static_cast<unsigned char>( c ) ) * 16777619u;
    for ( const SceneS::KnobS &k : s.knobs )
        m_knobs.push_back( glGetUniformLocation( s.prog, k.name.c_str() ) );
    static const char *const At[AtCount] = { "audioPhrasePos", "audioPhraseLeft", "audioBarPhase",
                                             "audioBeatPhase", "dayPhase", "audioMelodyPhase",
                                             "audioMelodyHead", "audioSectionAge", "audioSectionId",
                                             "audioSectionPrev", "audioSectionCount" };
    for ( int k = 0; k < AtCount; ++k )
        m_at[k] = glGetUniformLocation( s.prog, At[k] );
}

void Bench::look( int k )
{
    const auto set = [&]( const char *name, float v )
    {
        const GLint l = glGetUniformLocation( m_s.prog, name );
        if ( l >= 0 )
            glUniform1f( l, v );
    };
    // (a flight goes by the time and by the progress: a scene with a camera of its own has the two in step)
    static const float At[5] = { 4.f, 40.f, 160.f, 15.f, 80.f }, Flown[5] = { 4.f, 26.f, 75.f, 13.f, 50.f };
    const float        t = ( m_s.solid ? Flown : At )[k % 5] * ( 0.8f + 0.4f * next() ),
                       loud = k % 2 == 1 ? 1.f : 0.3f * next();
    m_time = t;
    m_progress = t / 95.f;
    m_s.roll();
    m_clocks.clear();
    const auto runs = [&]( const char *name, float at, float rate )
    {
        const GLint l = glGetUniformLocation( m_s.prog, name );
        if ( l >= 0 )
            m_clocks.push_back( { l, at, rate } );
    };
    runs( "sceneTime", t, 1.f );
    runs( "time", t + 500.f * next(), 1.f );
    runs( "sceneAdvance", 0.8f * t, 0.8f );
    runs( "audioAdvance", 0.8f * t + 40.f * next(), 0.8f );
    runs( "audioPhase", 0.2f * t + 60.f * next(), 0.2f );
    runs( "audioHarmAdvance", 0.3f * t, 0.3f );
    m_age = 4.f + 20.f * next();
    runs( "audioSectionAge", m_age, 1.f );
    runs( "audioChromaHue", -0.1f - 6.f * next(), 0.1f );
    clock( 0.f );
    const float share = next();
    set( "sceneProgress", m_s.solid ? m_progress : 0.05f + 0.9f * share );
    // another part of the piece: a scene that has a pattern for each shows another one
    m_part = k;
    m_phrase = next();
    m_day = next();
    m_tune = next();
    stand( -1, 0.f );
    // a tune that wanders, in the ring of its last 96 notes
    const GLint tune = glGetUniformLocation( m_s.prog, "audioMelody[0]" );
    if ( tune >= 0 )
    {
        float notes[96], a = 0.5f;
        for ( float &n : notes )
            n = a = std::clamp( a + 0.24f * ( next() - 0.5f ), 0.1f, 0.9f );
        glUniform1fv( tune, 96, notes );
    }
    for ( const char *n : { "audioMode", "audioSpread", "audioCentroid", "audioValence", "audioMelodyPitch",
                            "audioRolloff" } )
        set( n, next() );
    for ( const char *n : { "audioKick", "audioSnare", "audioHat", "audioBeat", "audioLevel", "audioSwell",
                            "audioArousal", "audioOnset", "audioBass", "audioMid", "audioHigh", "audioSubBass" } )
        set( n, loud * ( 0.5f + 0.5f * next() ) );
    put( std::vector<float>( places(), 0.f ) );
}

bool Bench::turns( int c ) const
{
    switch ( c )
    {
        case PhraseEnds:
            return m_at[PhrasePos] >= 0 || m_at[PhraseLeft] >= 0;
        case BarEnds:
            return m_at[BarPhase] >= 0;
        case BeatEnds:
            return m_at[BeatPhase] >= 0;
        case DayEnds:
            return m_at[DayPhase] >= 0;
        case MelodyMoves:
            return m_at[MelodyPhase] >= 0;
        default:
            return m_at[SectionAge] >= 0 || m_at[SectionId] >= 0 || m_at[SectionPrev] >= 0;
    }
}

void Bench::stand( int c, float beats ) const
{
    const auto put1 = [this]( AtE a, float v )
    {
        if ( m_at[a] >= 0 )
            glUniform1f( m_at[a], v );
    };
    const auto part = []( float v )
    { return v - std::floor( v ); };
    const bool after = beats >= 0.f;
    // a phrase has eight bars, a bar four beats: the third bar ends at 3/8, its second beat a 32nd later
    const float phrase = c == PhraseEnds ? part( beats / 32.f )
                         : c == BarEnds  ? 0.375f + beats / 32.f
                         : c == BeatEnds ? 0.40625f + beats / 32.f
                                         : m_phrase;
    put1( PhrasePos, phrase );
    put1( PhraseLeft, 16.f * ( 1.f - phrase ) );
    put1( BarPhase, part( 8.f * phrase ) );
    put1( BeatPhase, part( 32.f * phrase ) );
    put1( DayPhase, part( c == DayEnds ? beats / 560.f : m_day ) );
    // (a note of the ring lasts 80 ms)
    put1( MelodyPhase, part( c == MelodyMoves ? 6.f * beats : m_tune ) );
    put1( MelodyHead, ( c == MelodyMoves && after ? 21.f : 20.f ) / 96.f );
    const int here = m_part + ( c == PartEnds && after ? 1 : 0 );
    put1( SectionId, static_cast<float>( here ) );
    put1( SectionPrev, static_cast<float>( here > 0 ? here - 1 : 3 ) );
    put1( SectionCount, static_cast<float>( here + 1 ) );
    put1( SectionAge, c == PartEnds ? 0.5f * beats + ( after ? 0.f : 40.f ) : m_age );
}

void Bench::put( const std::vector<float> &x ) const
{
    const size_t n = m_s.numbers.size();
    if ( n > 0 && m_numbers >= 0 )
        glUniform1fv( m_numbers, static_cast<GLsizei>( n ), x.data() );
    for ( size_t i = 0; i < m_knobs.size(); ++i )
        if ( m_knobs[i] >= 0 )
        {
            const SceneS::KnobS &k = m_s.knobs[i];
            glUniform1f( m_knobs[i],
                         k.lo + 0.5f * ( k.hi - k.lo ) * ( 1.f + std::clamp( k.at + x[n + i], -1.f, 1.f ) ) );
        }
}

musicpatch::EffectS Bench::effect( size_t p, float step, int &broken )
{
    std::vector<float> x( places(), 0.f );
    size( Audition::W, Audition::H );
    for ( int side = 0; side < 2; ++side )
    {
        x[p] = side ? -step : step;
        put( x );
        Audition::shoot( m_pair, side, [this]
        { m_s.paint( false ); } );
    }
    x[p] = 0.f;
    put( x );
    size( W, H );
    if ( !Audition::read( m_pair, 2, m_rgba ) )
        return musicpatch::EffectS();
    broken = std::max( broken, static_cast<int>( std::count_if( m_rgba.begin(), m_rgba.end(), []( float v )
    { return !std::isfinite( v ); } ) ) );
    // the pairs themselves, to try another judgement on them (KALEIDO_PLACES_PAIRS=<file>)
    static const char *const Pairs = getenv( "KALEIDO_PLACES_PAIRS" );
    if ( Pairs && *Pairs )
        if ( FILE *o = fopen( Pairs, "ab" ) )
        {
            fprintf( o, "%s\t%s\t%d\t%d\t%.4f\n", m_s.name.c_str(), name( p ).c_str(), Audition::ReadW, Audition::ReadH,
                     step );
            fwrite( m_rgba.data(), sizeof( float ), m_rgba.size(), o );
            fclose( o );
        }
    return musicpatch::measure( m_rgba.data(), m_rgba.data() + m_rgba.size() / 2, Audition::ReadW, Audition::ReadH,
                                step );
}

void Bench::shoot( int n, const std::function<std::vector<float>( int )> &to,
                   const std::function<void( const unsigned char * )> &read )
{
    pictures += n;
    size( W, H );
    draw( n, m_s.paint, [&]( int i )
    { put( to( i ) ); }, read );
}

SweepS Bench::run( const std::vector<float> &x )
{
    if ( m_clocks.empty() && !m_s.solid )
        return SweepS();
    const float late = std::max( RunWay + 0.2f - begun(), 0.f );
    put( x );
    const SweepS s = sweep(
        [&]( const std::vector<float> &at, const std::function<void( const unsigned char * )> &read )
    {
        pictures += static_cast<int>( at.size() );
        size( W, H );
        draw( static_cast<int>( at.size() ), m_s.paint, [&]( int i )
        { clock( late + at[static_cast<size_t>( i )] ); }, read );
    }, RunWay, MaxSteps, W, H, true );
    clock( 0.f );
    return s;
}

int Bench::seam( const std::vector<float> &x, const std::string &shot )
{
    if ( m_cut < 0 )
        return 0;
    int n = 0;
    pictures += 2;
    size( W, H );
    put( x );
    draw( 2, m_s.paint, [&]( int i )
    { glUniform1f( m_cut, static_cast<float>( i ) ); }, [&]( const unsigned char *px )
    {
        n = differs( px, px + static_cast<size_t>( W ) * H * 4, W, H );
        if ( n > JumpTexels && !shot.empty() )
            save( shot, px, 2 );
    } );
    glUniform1f( m_cut, 0.f );
    return n;
}

void Bench::values( int site, int nth, float dt, std::vector<float> &v ) const
{
    static GLuint tex = 0, fbo = 0;
    if ( !tex )
    {
        GLint unit_tex = 0;
        glGetIntegerv( GL_TEXTURE_BINDING_2D, &unit_tex );
        glGenTextures( 1, &tex );
        glBindTexture( GL_TEXTURE_2D, tex );
        glTexImage2D( GL_TEXTURE_2D, 0, GL_RGBA32F, GridW, GridH, 0, GL_RGBA, GL_FLOAT, nullptr );
        glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST );
        glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_NEAREST );
        glBindTexture( GL_TEXTURE_2D, static_cast<GLuint>( unit_tex ) );
        glGenFramebuffers( 1, &fbo );
        glBindFramebuffer( GL_FRAMEBUFFER, fbo );
        glFramebufferTexture2D( GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, tex, 0 );
        Audition::addDepth( GridW, GridH );
    }
    v.assign( static_cast<size_t>( GridW ) * GridH * 4, 0.f );
    glBindFramebuffer( GL_FRAMEBUFFER, fbo );
    glViewport( 0, 0, GridW, GridH );
    glClearBufferfv( GL_COLOR, 0, v.data() );
    size( GridW, GridH );
    clock( dt );
    glUniform1i( m_show, site );
    glUniform1i( m_nth, nth );
    m_s.paint( true );
    glUniform1i( m_show, 0 );
    glBindBuffer( GL_PIXEL_PACK_BUFFER, 0 );
    glReadPixels( 0, 0, GridW, GridH, GL_RGBA, GL_FLOAT, v.data() );
    size( W, H );
}

void Bench::drive( WrapS &w, float e, const std::string &shot )
{
    const size_t       i = w.spot, reached = i / 4 * 4 + 3;
    std::vector<float> v;
    // the whole number nearer in time, but not before the scene has begun
    float       to = w.rate > 0.f ? std::floor( e ) + 1.f : std::ceil( e ) - 1.f, x = ( to - e ) / w.rate;
    const float before = w.rate > 0.f ? std::floor( e ) : std::ceil( e ), y = ( before - e ) / w.rate;
    const float begins = begun();
    if ( -y < x && -y < begins )
    {
        to = before;
        x = y;
    }
    if ( std::fabs( x ) > 400.f )
        return;
    float at0 = 0.f, e0 = e, rate = w.rate;
    bool  met = false;
    for ( int k = 0; k < 7 && !met; ++k )
    {
        values( w.site, w.nth, x, v );
        const float now = v[i];
        if ( v[reached] < 0.5f || !std::isfinite( now ) )
            return;
        met = std::fabs( to - now ) <= 0.001f * std::fabs( rate );
        if ( met )
            break;
        if ( std::fabs( x - at0 ) > 1e-5f && std::fabs( now - e0 ) > 1e-7f )
            rate = ( now - e0 ) / ( x - at0 );
        at0 = x;
        e0 = now;
        x += ( to - now ) / rate;
        if ( !( std::fabs( x ) < 500.f ) || x < -begins )
            return;
    }
    if ( !met )
        return;
    // a little before and a little after, as near as the numbers can tell apart
    const float half = std::max( 0.003f, 5e-7f * std::max( std::fabs( to ), 1.f ) / std::fabs( rate ) );
    if ( half > 0.05f )
        return;
    float side[2] = {};
    for ( int k = 0; k < 2; ++k )
    {
        values( w.site, w.nth, x + ( k ? half : -half ), v );
        side[k] = ( v[i] - to ) * ( rate > 0.f ? 1.f : -1.f );
        if ( v[reached] < 0.5f )
            return;
    }
    if ( side[0] >= 0.f || side[1] <= 0.f )
        return;
    w.met = true;
    pictures += 3;
    draw( 3, m_s.paint, [&]( int k )
    { clock( x + half * static_cast<float>( 2 * k - 3 ) ); }, [&]( const unsigned char *px )
    {
        w.size = unclosed( px, shot.empty() ? shot : shot + "-wrap" + std::to_string( w.site ) );
    } );
}

int Bench::unclosed( const unsigned char *px, const std::string &shot ) const
{
    const size_t one = static_cast<size_t>( W ) * H * 4;
    // (a scene that changes all the time, with or without the end of a round, says nothing)
    float       mean = 0.f, before = 0.f, much = 0.f;
    const int   same = inside( changed( px, px + one, W, H, mean, &before ) ).count();
    const BitsS diff = changed( px + one, px + 2 * one, W, H, mean, &much );
    int         over = inside( diff ).count();
    if ( over <= JumpTexels + 2 * same )
        over = leaps( much, before, before, 4.f ) ? diff.count() : 0; // (thin lines that spring are no area)
    if ( over <= JumpTexels )
        return 0;
    if ( !shot.empty() )
        save( shot, px + one, 2 );
    return over;
}

std::string Bench::what( int site ) const
{
    static const char *const Ends[CycleCount] = { "the phrase ends", "a bar ends", "a beat ends",
                                                  "the day ends", "the tune moves on", "a new part begins" };
    return site >= CycleSite ? Ends[site - CycleSite] : m_s.sites[static_cast<size_t>( site ) - 1];
}

Bench::WrapS Bench::again( const WrapS &w, const std::vector<float> &x )
{
    constexpr float    Later = 0.05f;
    WrapS              o = w;
    std::vector<float> now, then;
    o.size = 0;
    o.met = false;
    put( x );
    values( w.site, w.nth, 0.f, now );
    values( w.site, w.nth, Later, then );
    o.rate = ( then[w.spot] - now[w.spot] ) / Later;
    const size_t reached = w.spot / 4 * 4 + 3;
    if ( now[reached] > 0.5f && then[reached] > 0.5f && std::isfinite( o.rate ) && std::fabs( o.rate ) > 1e-4f )
        drive( o, now[w.spot], "" );
    clock( 0.f );
    size( W, H );
    return o;
}

std::vector<Bench::WrapS> Bench::wraps( const std::vector<float> &x, int picks, const std::string &shot )
{
    std::vector<WrapS> out;
    constexpr float    Later = 0.05f;
    std::vector<float> now, then;
    put( x );
    for ( int site = 1; m_show >= 0 && site <= static_cast<int>( m_s.sites.size() ); ++site )
        for ( int nth = 0; nth < 2; ++nth )
        {
            values( site, nth, 0.f, now );
            values( site, nth, Later, then );
            struct SpotS
            {
                float  wait; ///< Seconds until its next round.
                float  rate; ///< Rounds a second.
                size_t i;    ///< Where.
            };
            std::vector<SpotS> spots;
            bool               reached = false;
            for ( size_t i = 0; i < now.size(); ++i )
            {
                if ( i % 4 == 3 || now[i / 4 * 4 + 3] < 0.5f || then[i / 4 * 4 + 3] < 0.5f )
                    continue;
                reached = true;
                const float rate = ( then[i] - now[i] ) / Later;
                // (more than twenty rounds a second are a grain, less than one in three hours never ends)
                if ( !std::isfinite( rate ) || std::fabs( rate ) < 1e-4f || std::fabs( rate ) > 20.f
                     || ( i % 4 > 0 && now[i] == now[i - 1] ) )
                    continue;
                const float part = now[i] - std::floor( now[i] );
                spots.push_back( { ( rate > 0.f ? 1.f - part : part ) / std::fabs( rate ), rate, i } );
            }
            if ( spots.empty() )
            {
                if ( !reached )
                    break; // the shader does not come by so often
                continue;
            }
            std::sort( spots.begin(), spots.end(), []( const SpotS &a, const SpotS &b )
            { return a.wait < b.wait; } );
            // where every spot has the same round one is enough; otherwise some that end at other times
            const bool one = spots.back().wait - spots.front().wait < 0.01f;
            for ( int k = 0; k < ( one ? 1 : picks ); ++k )
            {
                const SpotS &q = spots[k == 0 ? 0 : static_cast<size_t>( next() * ( spots.size() - 1 ) )];
                WrapS        w;
                w.site = site;
                w.nth = nth;
                w.rate = q.rate;
                w.spot = q.i;
                drive( w, now[q.i], shot );
                out.push_back( w );
            }
        }
    clock( 0.f );
    size( W, H );
    for ( int c = 0; c < CycleCount; ++c )
    {
        if ( !turns( c ) )
            continue;
        WrapS w;
        w.site = CycleSite + c;
        w.met = true;
        pictures += 3;
        draw( 3, m_s.paint, [&]( int k )
        { stand( c, 0.004f * static_cast<float>( 2 * k - 3 ) ); }, [&]( const unsigned char *px )
        { w.size = unclosed( px, shot.empty() ? shot : shot + "-wrap" + std::to_string( w.site ) ); } );
        out.push_back( w );
    }
    stand( -1, 0.f );
    return out;
}

/**  A shader's name without its folder.
 *
 * @param s  The scene. (in)
 *
 * @return
 *   "AuroraVeil.frag".
 **/
std::string stem( const SceneS &s )
{
    return s.name.substr( s.name.find_last_of( "\\/" ) + 1 );
}

/** Where a knob may stand off a jump, halves of its range. */
constexpr float KnobMargin = 0.03f;

} // namespace

void KnownS::KnobS::span( float at, float &lo, float &hi ) const
{
    lo = -1.f;
    hi = 1.f;
    for ( float c : cuts )
        if ( c < at )
            lo = std::max( lo, c + KnobMargin );
        else
            hi = std::min( hi, c - KnobMargin );
    // (rolled right beside a jump: it stays there)
    lo = std::min( lo, at );
    hi = std::max( hi, at );
}

float KnownS::KnobS::rest( float at, float &need ) const
{
    float lo, hi;
    span( at, lo, hi );
    need = std::min( need, 0.5f * ( hi - lo ) );
    return std::clamp( at, lo + need, std::max( hi - need, lo + need ) );
}

void measure( SceneS &s )
{
    FILE *out = fopen( file(), "a" );
    if ( !out )
        return;
    const auto began = std::chrono::steady_clock::now();
    for ( const std::string &n : s.notes )
        fprintf( out, "%s\t-1\t%s\n", s.name.c_str(), n.c_str() );
    int swept = 0, broken = 0, pictures = 0;
    {
        Bench                    b( s );
        const std::vector<float> rest( b.places(), 0.f );
        for ( int look = 0; look < s.looks; ++look )
        {
            b.look( look );
            const std::string shot = stem( s ) + "-" + std::to_string( look );
            const int         own = b.seam( rest, shot + "-seam" );
            fprintf( out, "%s\t%d\tcut\t%d\n", s.name.c_str(), look, own );
            for ( const Bench::WrapS &w : b.wraps( rest, 2, shot ) )
                fprintf( out, "%s\t%d\twrap\t%d\t%d\t%.4f\t%d\t%d\t%s\n", s.name.c_str(), look, w.site, w.nth, w.rate,
                         w.met, w.size, b.what( w.site ).c_str() );
            for ( size_t p = 0; p < b.places(); ++p )
            {
                if ( !b.there( p ) )
                    continue;
                const bool                is_const = p < s.numbers.size();
                const float               at = is_const ? 0.f : s.knobs[p - s.numbers.size()].at;
                const musicpatch::EffectS e = b.effect( p, is_const ? 0.012f : 0.03f, broken );
                // Whether it does so without a jump, as far as anything may move it; a step is about what the music
                // does in a frame at the most.  A knob is looked at over its whole range: it starts anywhere.
                const float most = std::min( is_const ? 0.45f : 0.9f, 0.2f / std::max( e.disp, 1e-3f ) ),
                            way = is_const ? most : 1.f;
                SweepS      w;
                int         steps = 0, seam = 0;
                if ( e.vis * most > 0.04f )
                {
                    steps = std::clamp( static_cast<int>( way * std::max( 580.f * e.disp, 25.f * e.vis ) ), 12,
                                        MaxSteps );
                    const auto moved = [&]( float to )
                    {
                        std::vector<float> x = rest;
                        x[p] = to - at;
                        return x;
                    };
                    w = sweep(
                        [&]( const std::vector<float> &to, const std::function<void( const unsigned char * )> &read )
                    {
                        b.shoot( static_cast<int>( to.size() ), [&]( int i )
                        { return moved( to[static_cast<size_t>( i )] ); }, read );
                    }, way, steps, W, H, !is_const );
                    const float end = is_const ? w.free : 1.f;
                    seam = std::max( { b.seam( moved( -end ), "" ) - own, b.seam( moved( end ), "" ) - own, 0 } );
                    if ( saves() && look < 2 )
                        b.shoot( 3, [&]( int i )
                        { return moved( end * static_cast<float>( i - 1 ) ); }, [&]( const unsigned char *px )
                        { save( shot + "-" + b.name( p ), px, 3 ); } );
                    ++swept;
                }
                // (its mark in short, a hexadecimal digit a number)
                std::string mark, cuts;
                float       top = 1e-9f, m64[64] = {};
                for ( size_t m = 0; m < e.mark.size(); ++m )
                    m64[m % 64] += e.mark[m];
                for ( float m : m64 )
                    top = std::max( top, std::fabs( m ) );
                for ( float m : m64 )
                    mark += "0123456789abcdef"[static_cast<int>( std::lround( 7.5f + 7.5f * m / top ) )];
                for ( float c : w.cuts )
                    cuts += ( cuts.empty() ? "" : "," ) + std::to_string( c );
                fprintf(
                    out,
                    "%s\t%d\t%s\t%s\t%.4f\t%.4f\t%.3f\t%.4f\t%.3f\t%.3f\t%.4f\t%.4f\t%.4f\t%d\t%.5f\t%.3f\t%d\t%d\t%d\t"
                    "%.4f\t%d\t%d\t%.3f\t%s\t%s\t%s\n",
                    s.name.c_str(), look, is_const ? "const" : "knob", b.name( p ).c_str(), e.vis, e.disp, e.glob,
                    e.whole, e.light, e.gain, e.mean, e.contrast, most, steps, w.step, w.stay, w.fine, w.pops, seam,
                    steps && is_const ? w.free : most, w.hard, w.looked, at, cuts.empty() ? "-" : cuts.c_str(),
                    steps ? w.curve().c_str() : "-", mark.c_str() );
            }
        }
        b.put( rest );
        pictures = b.pictures;
    }
    const std::chrono::duration<double> took = std::chrono::steady_clock::now() - began;
    fprintf( out, "%s\t-1\tdone\t%d numbers, %d knobs, %d sweeps, %d pictures, %.2f s, %d no numbers\n", s.name.c_str(),
             static_cast<int>( s.numbers.size() ), static_cast<int>( s.knobs.size() ), swept, pictures, took.count(),
             broken );
    fclose( out );
}

void prove( SceneS &s )
{
    FILE *out = fopen( file(), "a" );
    if ( !out )
        return;
    const auto began = std::chrono::steady_clock::now();
    int        pictures = 0, failed = 0;
    {
        Bench                    b( s );
        const std::vector<float> rest( b.places(), 0.f );
        uint32_t                 dice = 88172645u;
        for ( char c : s.name )
            dice = ( dice ^ static_cast<unsigned char>( c ) ) * 16777619u;
        const size_t numbers = s.numbers.size();
        for ( int look = 0; look < ( b.places() ? s.looks : 0 ); ++look )
        {
            b.look( look );
            // where each stands, and how far it goes: a knob as in the show, all the way from one jump to the next
            std::vector<float> home = rest, far_off = rest;
            for ( size_t p = 0; p < rest.size(); ++p )
                if ( p < numbers )
                    far_off[p] = s.ways[p];
                else
                {
                    const SceneS::KnobS &k = s.knobs[p - numbers];
                    far_off[p] = k.known.way;
                    home[p] = k.known.rest( k.at, far_off[p] ) - k.at;
                }
            const auto posed = [&]( const std::vector<float> &to, float t )
            {
                std::vector<float> x = home;
                for ( size_t p = 0; p < x.size(); ++p )
                    x[p] += t * to[p];
                return x;
            };
            const std::string  shot = stem( s ) + "-" + std::to_string( look );
            const int          own = b.seam( home, "" );
            std::map<int, int> closes; // per call the size of what jumps there anyway
            for ( const Bench::WrapS &w : b.wraps( home, 1, "" ) )
                closes[w.site] = std::max( closes[w.site], w.size );
            /** What went wrong. */
            struct FailS
            {
                const char *kind = "-"; ///< "jump", "seam", "round", "run" or "-": nothing.
                int         size = 0;   ///< Texels.
                float       free = 1.f; ///< How much of the way was good.
                float       at = 0.f;   ///< Where on the way it happens, -1..1.
                int         pops = 0;   ///< Dots that came or went.
                int         site = 0;   ///< The round that does not close (Bench::WrapS::site).
            };
            const auto jumps = [&]( const std::vector<float> &to )
            {
                const SweepS w = sweep(
                    [&]( const std::vector<float> &at, const std::function<void( const unsigned char * )> &read )
                {
                    b.shoot( static_cast<int>( at.size() ), [&]( int i )
                    { return posed( to, at[static_cast<size_t>( i )] ); }, read );
                }, 1.f, MaxSteps, W, H, true );
                return FailS{ w.hard > 0 ? "jump" : "-", w.hard, w.free, w.ends, w.pops, 0 };
            };
            const auto breaks = [&]( const std::vector<float> &to ) // at both ends of the way
            {
                FailS f;
                for ( float side : { -1.f, 1.f } )
                {
                    const std::vector<float> x = posed( to, side );
                    const int                seam = own > 2 * JumpTexels ? 0 : b.seam( x, "" );
                    if ( seam > own + 2 * JumpTexels && seam > f.size )
                        f = { "seam", seam, 0.f, side, 0, 0 };
                    for ( const Bench::WrapS &w : b.wraps( x, 1, "" ) )
                        if ( w.size > f.size
                             && closes[w.site] == 0
                             // (seen at another spot than before: the scene's own fault if it is there with all at
                             // home)
                             && ( w.site >= Bench::CycleSite || b.again( w, home ).size == 0 ) )
                            f = { "round", w.size, 0.f, side, 0, w.site };
                }
                b.put( rest );
                return f;
            };
            // the scene as it runs on, at both ends of the way: what springs there, unless something as large does so
            // with all at home
            int        own_run = -1;
            const auto runs = [&]( const std::vector<float> &to )
            {
                FailS f;
                for ( float side : { -1.f, 1.f } )
                {
                    const SweepS w = b.run( posed( to, side ) );
                    if ( w.cuts.empty() )
                        continue;
                    const auto most = []( const SweepS &x )
                    { return x.cuts.empty() ? 0 : *std::max_element( x.jumps.begin(), x.jumps.end() ); };
                    if ( own_run < 0 )
                        own_run = most( b.run( home ) );
                    if ( most( w ) > std::max( f.size, 2 * own_run + JumpTexels ) )
                        f = { "run", most( w ), 0.f, side, 0, 0 };
                }
                b.put( rest );
                return f;
            };
            for ( int dir = 0; dir < 4; ++dir )
            {
                std::vector<float> to = rest;
                for ( size_t p = 0; p < to.size(); ++p )
                {
                    dice ^= dice << 13;
                    dice ^= dice >> 17;
                    dice ^= dice << 5;
                    // (all of them, then about half: the more go, the faster everything moves and hides a jump)
                    const bool goes = dir < 2 || ( dice >> 17 & 1u );
                    to[p] = goes ? ( dice >> 9 & 1u ? 1.f : -1.f ) * far_off[p] : 0.f;
                }
                std::function<FailS( const std::vector<float> & )> test = jumps;
                FailS                                              f = test( to );
                const int                                          pops = f.pops;
                if ( *f.kind == '-' )
                    f = ( test = breaks )( to );
                if ( *f.kind == '-' && dir == 0 )
                    f = ( test = runs )( to );
                // Who takes part in it: one after the other stays at home, the best first; without whom it still
                // happens is innocent.
                std::string who;
                if ( *f.kind != '-' && ++failed <= 6 )
                {
                    std::vector<float> set = to;
                    for ( float &one : set )
                    {
                        const float was = one;
                        one = 0.f;
                        if ( was != 0.f && *test( set ).kind == '-' )
                            one = was;
                    }
                    // (they alone: another jump may have come first with all of them)
                    const FailS alone = test( set );
                    f = *alone.kind != '-' ? alone : f;
                    for ( size_t p = 0; p < set.size(); ++p )
                    {
                        if ( set[p] == 0.f )
                            continue;
                        // with where it stood when it happened: a number how far off, a knob where in its range
                        char stood[24];
                        snprintf( stood, sizeof stood, "=%.3f",
                                  f.at * set[p] + ( p < numbers ? 0.f : s.knobs[p - numbers].at + home[p] ) );
                        who += ( who.empty() ? "" : "," ) + b.name( p ) + stood;
                    }
                }
                fprintf( out, "%s\t%d\tjoint\t%d\t%s\t%d\t%.3f\t%d\t%s\t%s\n", s.name.c_str(), look, dir, f.kind,
                         f.size, f.free, pops, who.empty() ? "-" : who.c_str(),
                         f.site ? b.what( f.site ).c_str() : "-" );
                if ( *f.kind != '-' && saves() )
                    b.shoot( 3, [&]( int i )
                    { return posed( to, static_cast<float>( i - 1 ) ); }, [&]( const unsigned char *px )
                    { save( shot + "-joint" + std::to_string( dir ), px, 3 ); } );
            }
        }
        b.put( rest );
        pictures = b.pictures;
    }
    const std::chrono::duration<double> took = std::chrono::steady_clock::now() - began;
    fprintf( out, "%s\t-1\tdone\tproof: %d numbers, %d knobs, %d failed, %d pictures, %.2f s\n", s.name.c_str(),
             static_cast<int>( s.numbers.size() ), static_cast<int>( s.knobs.size() ), failed, pictures, took.count() );
    fclose( out );
}

} // namespace placeprobe
