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

#include "glcore.h"

#include <algorithm>
#include <cstdint>
#include <cstdlib>
#include <fstream>
#include <sstream>
#include <unordered_map>

namespace placeprobe
{

const char *file()
{
    static const char *const File = getenv( "KALEIDO_PLACES" );
    return File && *File ? File : nullptr;
}

namespace
{
/**  The table: a scene's name, the hash of its source, its numbers and its knobs, each "what:how way".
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
            std::istringstream s( line );
            std::string        name, hash, numbers, knobs, item;
            std::getline( s, name, '\t' );
            std::getline( s, hash, '\t' );
            std::getline( s, numbers, '\t' );
            std::getline( s, knobs, '\t' );
            KnownS             k;
            std::istringstream ns( numbers ), ks( knobs );
            k.line = line;
            while ( ns >> item )
            {
                const size_t at = item.find( ':' );
                if ( at == std::string::npos )
                    continue;
                k.numbers.push_back( atof( item.substr( 0, at ).c_str() ) );
                k.way.push_back( static_cast<float>( atof( item.substr( at + 1 ).c_str() ) ) );
            }
            while ( ks >> item )
            {
                const size_t at = item.find( ':' );
                if ( at != std::string::npos )
                    k.knobs[item.substr( 0, at )] = static_cast<float>( atof( item.substr( at + 1 ).c_str() ) );
            }
            t[name] = { hash, std::move( k ) };
        }
        return t;
    }();
    return Table;
}
} // namespace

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

int SweepS::worst() const
{
    return jumps.empty() ? 0 : *std::max_element( jumps.begin(), jumps.end() );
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

/**  Where two pictures differ.
 *
 * @param p     The one, four bytes a texel. (in)
 * @param q     The other. (in)
 * @param w     Width. (in)
 * @param h     Height. (in)
 * @param mean  The mean difference of the strongest channel, 0..1. (out)
 *
 * @return
 *   The texels that count as changed.
 **/
BitsS changed( const unsigned char *p, const unsigned char *q, int w, int h, float &mean )
{
    BitsS     o( w, h );
    long long sum = 0;
    for ( int y = 0; y < h; ++y )
    {
        const unsigned char *a = p + static_cast<size_t>( y ) * w * 4, *b = q + static_cast<size_t>( y ) * w * 4;
        uint64_t            *r = o.b.data() + static_cast<size_t>( y ) * o.words;
        unsigned char        d[4096];
        const int            n = std::min( w, 4096 );
        int                  row = 0;
        for ( int x = 0; x < n; ++x )
        {
            const int dr = std::abs( a[4 * x] - b[4 * x] ), dg = std::abs( a[4 * x + 1] - b[4 * x + 1] ),
                      db = std::abs( a[4 * x + 2] - b[4 * x + 2] );
            const int m = std::max( dr, std::max( dg, db ) );
            row += m;
            d[x] = static_cast<unsigned char>( m );
        }
        sum += row;
        for ( int x = 0; x < n; ++x )
            r[x >> 6] |= static_cast<uint64_t>( d[x] > Seen ) << ( x & 63 );
    }
    mean = static_cast<float>( static_cast<double>( sum ) / ( 255. * w * h ) );
    return o;
}

} // namespace

int fineAt( int k, int steps )
{
    return std::clamp( ( 2 * k + 1 ) * steps / ( 2 * Fine ), 0, steps - 1 );
}

SweepS judge( const unsigned char *rgba, int steps, int w, int h )
{
    SweepS       s;
    const size_t size = static_cast<size_t>( w ) * h * 4;
    // the areas each step changes
    std::vector<BitsS> area;
    std::vector<BitsS> around;
    std::vector<float> mean( static_cast<size_t>( std::max( steps, 0 ) ), 0.f );
    for ( int i = 0; i < steps; ++i )
    {
        area.push_back( inside( changed( rgba + size * i, rgba + size * ( i + 1 ), w, h, mean[i] ) ) );
        around.push_back( grown( area.back(), 5 ) );
        s.step += mean[i] / static_cast<float>( steps );
    }
    for ( int i = 0; i < steps; ++i )
    {
        BitsS only = area[i];
        for ( size_t k = 0; k < only.b.size(); ++k )
            only.b[k] &= ~( ( i > 0 ? around[i - 1].b[k] : 0u ) | ( i + 1 < steps ? around[i + 1].b[k] : 0u ) );
        s.jumps.push_back( only.count() );
    }
    // the steps of a sixteenth
    float little = 0.f, large = 0.f;
    for ( int k = 0; k < Fine && steps > 0; ++k )
    {
        const int at = fineAt( k, steps );
        float     m = 0.f;
        s.fine += inside( changed( rgba + size * at, rgba + size * ( steps + 1 + k ), w, h, m ) ).count();
        little += m;
        large += mean[static_cast<size_t>( at )];
    }
    s.stay = large > 1e-5f ? little / large : 0.f;
    return s;
}

void draw( int n, const std::function<void( int )> &set, const std::function<void( const unsigned char * )> &read )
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
        glGenBuffers( 1, &pbo );
        glBindBuffer( GL_PIXEL_PACK_BUFFER, pbo );
        glBufferData( GL_PIXEL_PACK_BUFFER, static_cast<GLsizeiptr>( size * ( MaxSteps + 1 + Fine ) ), nullptr,
                      0x88E1 /* GL_STREAM_READ */ );
    }
    n = std::min( n, MaxSteps + 1 + Fine );
    glBindFramebuffer( GL_FRAMEBUFFER, fbo );
    glViewport( 0, 0, W, H );
    glBindBuffer( GL_PIXEL_PACK_BUFFER, pbo );
    for ( int i = 0; i < n; ++i )
    {
        set( i );
        glDrawArrays( GL_TRIANGLES, 0, 3 );
        glReadPixels( 0, 0, W, H, GL_RGBA, GL_UNSIGNED_BYTE, reinterpret_cast<void *>( size * i ) );
    }
    if ( const void *p = glMapBuffer( GL_PIXEL_PACK_BUFFER, GL_READ_ONLY ) )
    {
        read( static_cast<const unsigned char *>( p ) );
        glUnmapBuffer( GL_PIXEL_PACK_BUFFER );
    }
}

} // namespace placeprobe
