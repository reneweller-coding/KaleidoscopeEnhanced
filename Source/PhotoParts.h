//---------------------------------------------------------------------------
//                              PhotoParts
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  The parts of a photo along its own outlines (23.12.2026): a leaf, a stone, a figure, a stretch of sky.
 *
 *  The chain labs cut the photo into pieces (stage P, Tools/scenegen/piece_lib.glsl); the classes of the group `motif`
 *  cut it where the picture itself has its edges.  Which pixel belongs to which part cannot be told by a pixel shader,
 *  so it is worked out once per photo, on the loader's thread, from the photo's colours and its depth map:
 *
 *  1. the photo averaged onto a grid of 192 x 108, colours as lightness and two opponent channels, the depth beside
 * them;
 *  2. a graph segmentation (Felzenszwalb and Huttenlocher 2004) into some hundred small regions: an edge between two
 *     regions stays where it is stronger than what varies inside them;
 *  3. neighbours merged by Ward's rule (the least growth of the variance) until `PartsMax` or fewer are left -- a rule
 *     that favours parts of like size, so neither one giant part nor a crowd of crumbs is left;
 *  4. the labels drawn at full size with smooth outlines (every label's mask blurred, the strongest one wins), and the
 *     distance of every pixel to the nearest outline (Felzenszwalb and Huttenlocher 2012, exact).
 *
 *  A finished picture of the show is cut the same way for the transitions of the group `motif` (frameMap(),
 *  FrameParts.h): there large parts are split further, so a black sky does not leave in one piece, the parts are
 *  numbered from the darkest to the lightest, and a table of their middles stands beside the row of their radii.
 *
 *  The result is one RGBA8 texture: red and green the middle of the pixel's part, blue its number, alpha the distance
 * to the outline (`PartsReach` picture heights = 255).  The bottom row holds one texel per part instead: its radius,
 * its depth and its lightness.  Free of Qt and GL, so a test can call it on plain memory.
 *
 *  @author René Weller
 */

#pragma once

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <numeric>
#include <vector>

namespace PhotoParts
{

static const int   PartsW = 1024;      ///< Width of the map in texels.
static const int   PartsH = 576;       ///< Height of the map: 16:9 as the screen, so distances mean the same both ways.
static const int   PartsMax = 40;      ///< The most parts a photo is cut into.
static const float PartsReach = 0.25f; ///< Distance to the outline that alpha 255 stands for, picture heights.
static const int   GridW = 192;        ///< Width of the small grid the cut is made on.
static const int   GridH = 108;        ///< Height of the small grid.
static const int   GridCh = 4;         ///< What the grid holds per cell: lightness, red-green, blue-yellow, depth.
static const int   FrameCut = 24;      ///< The most parts along a picture's own outlines, before large ones are split.
static const int   FrameMax = 48;      ///< The most parts frameMap() returns.
static const int   TableAt = 64;       ///< frameMap(): the column of the bottom row where the table of middles starts.

/** The map of one photo's parts. */
struct Map
{
    int                  w = 0;     ///< Width, texels (0: no map).
    int                  h = 0;     ///< Height, texels; row 0 is the photo's bottom edge, as OpenGL reads it.
    int                  parts = 0; ///< How many parts there are.
    std::vector<uint8_t> rgba;      ///< The texels, four bytes each (see the file's description).
};

/** A picture on the small grid, cut into parts. */
struct Grid
{
    std::vector<float> g;         ///< GridCh values a cell: lightness, red-green, blue-yellow, depth.
    std::vector<int>   label;     ///< The part of each cell, 0..parts-1.
    int                parts = 0; ///< How many parts there are.
};

/**  The root of a region in a union-find forest, with the path shortened on the way.
 *
 * @param up  Each element's parent. (in,out)
 * @param i   The element. (in)
 *
 * @return
 *   The root's index.
 **/
inline int findRoot( std::vector<int> &up, int i )
{
    while ( up[static_cast<size_t>( i )] != i )
    {
        up[static_cast<size_t>( i )] = up[static_cast<size_t>( up[static_cast<size_t>( i )] )];
        i = up[static_cast<size_t>( i )];
    }
    return i;
}

/**  One pass of the exact squared distance transform along a line (the lower envelope of parabolas).
 *
 * @param f     The squared distances so far, one per cell. (in)
 * @param n     Cells in the line. (in)
 * @param step  Distance between two cells. (in)
 * @param d     The squared distances along the line as well. (out)
 * @param v     Room for n ints. (in,out)
 * @param z     Room for n + 1 floats. (in,out)
 **/
inline void distanceLine( const float *f, int n, float step, float *d, int *v, float *z )
{
    int k = 0;
    v[0] = 0;
    z[0] = -1e20f;
    z[1] = 1e20f;
    const float s2 = step * step;
    for ( int q = 1; q < n; ++q )
    {
        float s = 0.f;
        while ( true )
        {
            const int p = v[k];
            s = ( ( f[q] + s2 * static_cast<float>( q * q ) ) - ( f[p] + s2 * static_cast<float>( p * p ) ) )
                / ( 2.f * s2 * static_cast<float>( q - p ) );
            if ( s > z[k] || k == 0 )
                break;
            --k;
        }
        if ( s <= z[k] ) // k is 0: the new parabola lies under the first one everywhere
        {
            v[0] = q;
            z[1] = 1e20f;
            continue;
        }
        ++k;
        v[k] = q;
        z[k] = s;
        z[k + 1] = 1e20f;
    }
    k = 0;
    for ( int q = 0; q < n; ++q )
    {
        while ( z[k + 1] < static_cast<float>( q ) )
            ++k;
        const float e = static_cast<float>( q - v[k] );
        d[q] = s2 * e * e + f[v[k]];
    }
}

/**  Cuts a picture into its parts on the small grid (steps 1 to 3 of the file's description).
 *
 * @param bgra    The picture, four bytes a pixel in the order blue, green, red, alpha; row 0 the bottom edge. (in)
 * @param w       Its width, pixels. (in)
 * @param h       Its height, pixels. (in)
 * @param stride  Bytes from one row to the next. (in)
 * @param depth   Whether alpha is the picture's depth map (PhotoDepth.h). (in)
 * @param most    The most parts to leave. (in)
 * @param grid    The grid's colours and each cell's part; its colours are filled even when there is no cut. (out)
 *
 * @return
 *   Whether the picture could be cut: false without pixels or without any outline (one colour).
 **/
inline bool cutGrid( const uint8_t *bgra, int w, int h, size_t stride, bool depth, int most, Grid &grid )
{
    grid = Grid();
    if ( !bgra || w < 8 || h < 8 )
        return false;
    const int GW = GridW, GH = GridH, N = GW * GH;
    const int Ch = GridCh;
    // 1. the photo on the small grid
    std::vector<float> &g = grid.g;
    g.resize( static_cast<size_t>( N * Ch ) );
    for ( int y = 0; y < GH; ++y )
        for ( int x = 0; x < GW; ++x )
        {
            const int x0 = x * w / GW, x1 = std::max( ( x + 1 ) * w / GW, x0 + 1 );
            const int y0 = y * h / GH, y1 = std::max( ( y + 1 ) * h / GH, y0 + 1 );
            float     s[4] = { 0.f, 0.f, 0.f, 0.f };
            for ( int j = y0; j < y1; ++j )
            {
                const uint8_t *p = bgra + stride * static_cast<size_t>( j ) + 4 * static_cast<size_t>( x0 );
                for ( int i = x0; i < x1; ++i, p += 4 )
                    for ( int c = 0; c < 4; ++c )
                        s[c] += static_cast<float>( p[c] );
            }
            const float n = 1.f / ( 255.f * static_cast<float>( ( x1 - x0 ) * ( y1 - y0 ) ) );
            const float b = sqrtf( s[0] * n ), gr = sqrtf( s[1] * n ), r = sqrtf( s[2] * n );
            float      *o = &g[static_cast<size_t>( ( y * GW + x ) * Ch )];
            o[0] = 0.9f * ( 0.3f * r + 0.6f * gr + 0.1f * b );
            o[1] = 1.3f * ( r - gr );
            o[2] = 0.9f * ( 0.5f * ( r + gr ) - b );
            o[3] = depth ? 0.55f * s[3] * n : 0.f;
        }
    // a light blur, twice: single leaves and pebbles are no parts of their own
    std::vector<float> t( g.size() );
    for ( int k = 0; k < 2; ++k )
    {
        for ( int y = 0; y < GH; ++y )
            for ( int x = 0; x < GW; ++x )
                for ( int c = 0; c < Ch; ++c )
                    t[static_cast<size_t>( ( y * GW + x ) * Ch + c )] =
                        0.25f * g[static_cast<size_t>( ( y * GW + std::max( x - 1, 0 ) ) * Ch + c )]
                        + 0.5f * g[static_cast<size_t>( ( y * GW + x ) * Ch + c )]
                        + 0.25f * g[static_cast<size_t>( ( y * GW + std::min( x + 1, GW - 1 ) ) * Ch + c )];
        for ( int y = 0; y < GH; ++y )
            for ( int x = 0; x < GW; ++x )
                for ( int c = 0; c < Ch; ++c )
                    g[static_cast<size_t>( ( y * GW + x ) * Ch + c )] =
                        0.25f * t[static_cast<size_t>( ( std::max( y - 1, 0 ) * GW + x ) * Ch + c )]
                        + 0.5f * t[static_cast<size_t>( ( y * GW + x ) * Ch + c )]
                        + 0.25f * t[static_cast<size_t>( ( std::min( y + 1, GH - 1 ) * GW + x ) * Ch + c )];
    }
    // 2. the graph segmentation
    struct Edge
    {
        float w;
        int   a, b;
    };
    std::vector<Edge> edges;
    edges.reserve( static_cast<size_t>( N * 4 ) );
    auto far_apart = [&]( int a, int b )
    {
        float d = 0.f;
        for ( int c = 0; c < Ch; ++c )
        {
            const float e = g[static_cast<size_t>( a * Ch + c )] - g[static_cast<size_t>( b * Ch + c )];
            d += e * e;
        }
        return sqrtf( d );
    };
    for ( int y = 0; y < GH; ++y )
        for ( int x = 0; x < GW; ++x )
        {
            const int i = y * GW + x;
            if ( x + 1 < GW )
                edges.push_back( { far_apart( i, i + 1 ), i, i + 1 } );
            if ( y + 1 < GH )
                edges.push_back( { far_apart( i, i + GW ), i, i + GW } );
            if ( x + 1 < GW && y + 1 < GH )
                edges.push_back( { far_apart( i, i + GW + 1 ), i, i + GW + 1 } );
            if ( x > 0 && y + 1 < GH )
                edges.push_back( { far_apart( i, i + GW - 1 ), i, i + GW - 1 } );
        }
    std::sort( edges.begin(), edges.end(), []( const Edge &a, const Edge &b )
    { return a.w < b.w; } );
    std::vector<int> up( static_cast<size_t>( N ) ), size( static_cast<size_t>( N ), 1 );
    std::iota( up.begin(), up.end(), 0 );
    std::vector<float> inner( static_cast<size_t>( N ), 0.f );
    auto               join = [&]( int a, int b, float weight )
    {
        up[static_cast<size_t>( b )] = a;
        size[static_cast<size_t>( a )] += size[static_cast<size_t>( b )];
        inner[static_cast<size_t>( a )] = weight;
    };
    const float Scale = 0.4f; // how much a region may vary before an edge holds; a pixel's share falls with its size
    for ( const Edge &e : edges )
    {
        const int a = findRoot( up, e.a ), b = findRoot( up, e.b );
        if ( a != b
             && e.w <= std::min(
                    inner[static_cast<size_t>( a )] + Scale / static_cast<float>( size[static_cast<size_t>( a )] ),
                    inner[static_cast<size_t>( b )] + Scale / static_cast<float>( size[static_cast<size_t>( b )] ) ) )
            join( a, b, e.w );
    }
    for ( const Edge &e : edges ) // crumbs go to the neighbour they differ from least
    {
        const int a = findRoot( up, e.a ), b = findRoot( up, e.b );
        if ( a != b && std::min( size[static_cast<size_t>( a )], size[static_cast<size_t>( b )] ) < 16 )
            join( a, b, std::max( e.w, inner[static_cast<size_t>( a )] ) );
    }
    // 3. the regions merged by Ward's rule, neighbours only
    std::vector<int> &label = grid.label;
    std::vector<int>  number( static_cast<size_t>( N ), -1 );
    int               R = 0;
    label.assign( static_cast<size_t>( N ), -1 );
    for ( int i = 0; i < N; ++i )
    {
        const int r = findRoot( up, i );
        if ( number[static_cast<size_t>( r )] < 0 )
            number[static_cast<size_t>( r )] = R++;
        label[static_cast<size_t>( i )] = number[static_cast<size_t>( r )];
    }
    if ( R < 2 )
        return false;
    const int          F = Ch + 2; // the colours, the depth, and faintly the place: parts keep together
    std::vector<float> mean( static_cast<size_t>( R * F ), 0.f ), mass( static_cast<size_t>( R ), 0.f );
    for ( int i = 0; i < N; ++i )
    {
        const size_t r = static_cast<size_t>( label[static_cast<size_t>( i )] );
        for ( int c = 0; c < Ch; ++c )
            mean[r * static_cast<size_t>( F ) + static_cast<size_t>( c )] += g[static_cast<size_t>( i * Ch + c )];
        mean[r * static_cast<size_t>( F ) + 4] += 0.28f * static_cast<float>( i % GW ) / static_cast<float>( GH );
        mean[r * static_cast<size_t>( F ) + 5] += 0.28f * static_cast<float>( i / GW ) / static_cast<float>( GH );
        mass[r] += 1.f;
    }
    for ( int r = 0; r < R; ++r )
        for ( int c = 0; c < F; ++c )
            mean[static_cast<size_t>( r * F + c )] /= mass[static_cast<size_t>( r )];
    std::vector<char> near_( static_cast<size_t>( R * R ), 0 ), alive( static_cast<size_t>( R ), 1 );
    auto              touch = [&]( int a, int b )
    {
        if ( a != b )
            near_[static_cast<size_t>( a * R + b )] = near_[static_cast<size_t>( b * R + a )] = 1;
    };
    for ( int y = 0; y < GH; ++y )
        for ( int x = 0; x < GW; ++x )
        {
            const int i = y * GW + x;
            if ( x + 1 < GW )
                touch( label[static_cast<size_t>( i )], label[static_cast<size_t>( i + 1 )] );
            if ( y + 1 < GH )
                touch( label[static_cast<size_t>( i )], label[static_cast<size_t>( i + GW )] );
        }
    std::vector<int> into( static_cast<size_t>( R ) );
    std::iota( into.begin(), into.end(), 0 );
    int left = R;
    while ( left > 2 )
    {
        float best = 1e30f;
        int   ba = -1, bb = -1;
        for ( int a = 0; a < R; ++a )
            for ( int b = a + 1; alive[static_cast<size_t>( a )] && b < R; ++b )
                if ( alive[static_cast<size_t>( b )] && near_[static_cast<size_t>( a * R + b )] )
                {
                    float d = 0.f;
                    for ( int c = 0; c < F; ++c )
                    {
                        const float e = mean[static_cast<size_t>( a * F + c )] - mean[static_cast<size_t>( b * F + c )];
                        d += e * e;
                    }
                    const float ma = mass[static_cast<size_t>( a )], mb = mass[static_cast<size_t>( b )];
                    d *= ma * mb / ( ma + mb );
                    if ( d < best )
                    {
                        best = d;
                        ba = a;
                        bb = b;
                    }
                }
        // Few enough parts, and the two most alike differ clearly: the picture has no more parts to give away.
        if ( ba < 0
             || ( left <= most && ( left <= std::min( 18, most ) || best > 0.0004f * static_cast<float>( N ) ) ) )
            break;
        const float ma = mass[static_cast<size_t>( ba )], mb = mass[static_cast<size_t>( bb )];
        for ( int c = 0; c < F; ++c )
            mean[static_cast<size_t>( ba * F + c )] = ( ma * mean[static_cast<size_t>( ba * F + c )]
                                                        + mb * mean[static_cast<size_t>( bb * F + c )] )
                                                      / ( ma + mb );
        mass[static_cast<size_t>( ba )] = ma + mb;
        alive[static_cast<size_t>( bb )] = 0;
        for ( int c = 0; c < R; ++c )
        {
            if ( near_[static_cast<size_t>( bb * R + c )] && c != ba )
                near_[static_cast<size_t>( ba * R + c )] = near_[static_cast<size_t>( c * R + ba )] = 1;
            if ( into[static_cast<size_t>( c )] == bb )
                into[static_cast<size_t>( c )] = ba;
        }
        --left;
    }
    std::fill( number.begin(), number.end(), -1 );
    int P = 0;
    for ( int i = 0; i < N; ++i )
    {
        const int r = into[static_cast<size_t>( label[static_cast<size_t>( i )] )];
        if ( number[static_cast<size_t>( r )] < 0 )
            number[static_cast<size_t>( r )] = P++;
        label[static_cast<size_t>( i )] = number[static_cast<size_t>( r )];
    }
    grid.parts = P;
    return P >= 2 && P <= 255;
}

/**  Splits the large parts of a cut into organic pieces of like size, along no outline (there is none).
 *
 * @param grid  The cut. (in,out)
 * @param want  The size of a piece: the grid's cells divided by this. (in)
 *
 * A part gets as many pieces as the wanted size fits into it: seeds as far from each other as the part allows, then
 * six rounds of Lloyd's relaxation; the distances are taken on a grid bent by a few slow waves, so the borders are
 * curved like those of clouds or floes rather than straight.  Nothing in it is random: the same picture, the same
 * pieces.
 **/
inline void splitLarge( Grid &grid, int want )
{
    const int          N = GridW * GridH, P = grid.parts;
    const float        piece = static_cast<float>( N ) / static_cast<float>( std::max( want, 1 ) );
    std::vector<float> px( static_cast<size_t>( N ) ), py( static_cast<size_t>( N ) );
    for ( int i = 0; i < N; ++i )
    {
        const float x = static_cast<float>( i % GridW ), y = static_cast<float>( i / GridW );
        px[static_cast<size_t>( i )] = x + 2.6f * sinf( 0.19f * y + 0.07f * x ) + 1.3f * sinf( 0.43f * y - 0.11f * x );
        py[static_cast<size_t>( i )] = y + 2.6f * sinf( 0.17f * x - 0.05f * y ) + 1.3f * sinf( 0.39f * x + 0.13f * y );
    }
    for ( int k = 0; k < P; ++k )
    {
        std::vector<size_t> cells;
        for ( size_t i = 0; i < static_cast<size_t>( N ); ++i )
            if ( grid.label[i] == k )
                cells.push_back( i );
        const int n = std::min( static_cast<int>( static_cast<float>( cells.size() ) / piece + 0.5f ),
                                FrameMax - grid.parts + 1 );
        if ( n < 2 )
            continue;
        std::vector<float> sx, sy, away( cells.size(), 1e30f );
        size_t             next = 0; // the first seed: the part's first cell, at its lower edge
        for ( int s = 0; s < n; ++s )
        {
            sx.push_back( px[cells[next]] );
            sy.push_back( py[cells[next]] );
            float far_ = -1.f;
            for ( size_t c = 0; c < cells.size(); ++c )
            {
                const float dx = px[cells[c]] - sx.back(), dy = py[cells[c]] - sy.back();
                away[c] = std::min( away[c], dx * dx + dy * dy );
                if ( away[c] > far_ )
                {
                    far_ = away[c];
                    next = c;
                }
            }
        }
        std::vector<int> of( cells.size(), 0 );
        for ( int round = 0; round < 7; ++round )
        {
            std::vector<double> mx( sx.size(), 0.0 ), my( sx.size(), 0.0 ), m( sx.size(), 0.0 );
            for ( size_t c = 0; c < cells.size(); ++c )
            {
                float best = 1e30f;
                for ( size_t s = 0; s < sx.size(); ++s )
                {
                    const float dx = px[cells[c]] - sx[s], dy = py[cells[c]] - sy[s], d = dx * dx + dy * dy;
                    if ( d < best )
                    {
                        best = d;
                        of[c] = static_cast<int>( s );
                    }
                }
                const size_t s = static_cast<size_t>( of[c] );
                mx[s] += px[cells[c]];
                my[s] += py[cells[c]];
                m[s] += 1.0;
            }
            for ( size_t s = 0; s < sx.size() && round < 6; ++s ) // the last round only assigns
                if ( m[s] > 0.0 )
                {
                    sx[s] = static_cast<float>( mx[s] / m[s] );
                    sy[s] = static_cast<float>( my[s] / m[s] );
                }
        }
        for ( size_t c = 0; c < cells.size(); ++c )
            if ( of[c] > 0 )
                grid.label[cells[c]] = grid.parts + of[c] - 1;
        grid.parts += n - 1;
    }
}

/**  Numbers the parts from the darkest to the lightest; a part without a cell drops out.
 *
 * @param grid  The cut. (in,out)
 **/
inline void orderByLight( Grid &grid )
{
    const size_t       P = static_cast<size_t>( grid.parts );
    std::vector<float> light( P, 0.f ), n( P, 0.f );
    for ( size_t i = 0; i < grid.label.size(); ++i )
    {
        const size_t k = static_cast<size_t>( grid.label[i] );
        light[k] += grid.g[i * static_cast<size_t>( GridCh )];
        n[k] += 1.f;
    }
    std::vector<size_t> rank;
    for ( size_t k = 0; k < P; ++k )
        if ( n[k] > 0.f )
        {
            light[k] /= n[k];
            rank.push_back( k );
        }
    std::stable_sort( rank.begin(), rank.end(), [&]( size_t a, size_t b )
    { return light[a] < light[b]; } );
    std::vector<int> number( P, 0 );
    for ( size_t r = 0; r < rank.size(); ++r )
        number[rank[r]] = static_cast<int>( r );
    for ( int &l : grid.label )
        l = number[static_cast<size_t>( l )];
    grid.parts = static_cast<int>( rank.size() );
}

/**  Draws a cut at full size: smooth outlines, distances, and what is true of a whole part (step 4 of the file's
 *  description).
 *
 * @param grid   The cut. (in)
 * @param depth  Whether the grid holds a depth. (in)
 *
 * @return
 *   The map.
 **/
inline Map drawMap( const Grid &grid, bool depth )
{
    Map                       out;
    const int                 GW = GridW, GH = GridH, N = GW * GH, Ch = GridCh, P = grid.parts;
    const std::vector<float> &g = grid.g;
    const std::vector<int>   &label = grid.label;
    const int                 Reach = std::max( PartsMax + 4, FrameMax );
    // the labels at full size: every label's mask blurred (two box blurs of 3 x 3), the strongest one wins
    std::vector<float> soft( static_cast<size_t>( N * P ), 0.f ), tmp( static_cast<size_t>( N ) );
    for ( int k = 0; k < P; ++k )
    {
        float *m = &soft[static_cast<size_t>( k * N )];
        for ( int i = 0; i < N; ++i )
            m[i] = label[static_cast<size_t>( i )] == k ? 1.f : 0.f;
        for ( int pass = 0; pass < 2; ++pass )
        {
            for ( int y = 0; y < GH; ++y )
                for ( int x = 0; x < GW; ++x )
                    tmp[static_cast<size_t>( y * GW + x )] = ( m[y * GW + std::max( x - 1, 0 )] + m[y * GW + x]
                                                               + m[y * GW + std::min( x + 1, GW - 1 )] )
                                                             / 3.f;
            for ( int y = 0; y < GH; ++y )
                for ( int x = 0; x < GW; ++x )
                    m[y * GW + x] = ( tmp[static_cast<size_t>( std::max( y - 1, 0 ) * GW + x )]
                                      + tmp[static_cast<size_t>( y * GW + x )]
                                      + tmp[static_cast<size_t>( std::min( y + 1, GH - 1 ) * GW + x )] )
                                    / 3.f;
        }
    }
    const int            W = PartsW, H = PartsH;
    std::vector<uint8_t> lab( static_cast<size_t>( W * H ) );
    std::vector<int>     cand( static_cast<size_t>( Reach ) );
    for ( int y = 0; y < H; ++y )
    {
        const float gy = ( static_cast<float>( y ) + 0.5f ) * GH / static_cast<float>( H ) - 0.5f;
        const int   j0 = std::clamp( static_cast<int>( floorf( gy ) ), 0, GH - 2 );
        const float fy = std::clamp( gy - static_cast<float>( j0 ), 0.f, 1.f );
        int         last_cell = -1, only = -1, cands = 0;
        for ( int x = 0; x < W; ++x )
        {
            const float gx = ( static_cast<float>( x ) + 0.5f ) * GW / static_cast<float>( W ) - 0.5f;
            const int   i0 = std::clamp( static_cast<int>( floorf( gx ) ), 0, GW - 2 );
            const float fx = std::clamp( gx - static_cast<float>( i0 ), 0.f, 1.f );
            const int   at = j0 * GW + i0;
            if ( at != last_cell ) // which labels reach into this cell of the grid
            {
                last_cell = at;
                cands = 0;
                for ( int k = 0; k < P && cands < Reach; ++k )
                {
                    const float *m = &soft[static_cast<size_t>( k * N + at )];
                    if ( m[0] + m[1] + m[GW] + m[GW + 1] > 0.f )
                        cand[static_cast<size_t>( cands++ )] = k;
                }
                only = cands == 1 ? cand[0] : -1;
            }
            int best = only;
            if ( best < 0 )
            {
                float top = -1.f;
                for ( int c = 0; c < cands; ++c )
                {
                    const float *m = &soft[static_cast<size_t>( cand[static_cast<size_t>( c )] * N + at )];
                    const float  v = ( 1.f - fy ) * ( ( 1.f - fx ) * m[0] + fx * m[1] )
                                     + fy * ( ( 1.f - fx ) * m[GW] + fx * m[GW + 1] );
                    if ( v > top )
                    {
                        top = v;
                        best = cand[static_cast<size_t>( c )];
                    }
                }
            }
            lab[static_cast<size_t>( y * W + x )] = static_cast<uint8_t>( best < 0 ? 0 : best );
        }
    }
    // the distance to the nearest outline, in picture heights
    std::vector<float> dist( static_cast<size_t>( W * H ), 1e6f );
    for ( int y = 0; y < H; ++y )
        for ( int x = 0; x < W; ++x )
        {
            const size_t  i = static_cast<size_t>( y * W + x );
            const uint8_t l = lab[i];
            if ( ( x + 1 < W && lab[i + 1] != l ) || ( y + 1 < H && lab[i + static_cast<size_t>( W )] != l )
                 || ( x > 0 && lab[i - 1] != l ) || ( y > 0 && lab[i - static_cast<size_t>( W )] != l ) )
                dist[i] = 0.f;
        }
    const float        cell = 1.f / static_cast<float>( H );
    const int          L = std::max( W, H );
    std::vector<int>   v( static_cast<size_t>( L ) );
    std::vector<float> z( static_cast<size_t>( L + 1 ) ), line( static_cast<size_t>( L ) ),
        res( static_cast<size_t>( L ) );
    for ( int y = 0; y < H; ++y )
    {
        distanceLine( &dist[static_cast<size_t>( y * W )], W, cell, res.data(), v.data(), z.data() );
        std::copy( res.begin(), res.begin() + W, dist.begin() + y * W );
    }
    for ( int x = 0; x < W; ++x )
    {
        for ( int y = 0; y < H; ++y )
            line[static_cast<size_t>( y )] = dist[static_cast<size_t>( y * W + x )];
        distanceLine( line.data(), H, cell, res.data(), v.data(), z.data() );
        for ( int y = 0; y < H; ++y )
            dist[static_cast<size_t>( y * W + x )] = res[static_cast<size_t>( y )];
    }
    // each part's middle, radius, depth and lightness
    std::vector<double> cx( static_cast<size_t>( P ), 0.0 ), cy( static_cast<size_t>( P ), 0.0 ),
        n( static_cast<size_t>( P ), 0.0 );
    for ( int y = 0; y < H; ++y )
        for ( int x = 0; x < W; ++x )
        {
            const size_t k = lab[static_cast<size_t>( y * W + x )];
            cx[k] += x;
            cy[k] += y;
            n[k] += 1.0;
        }
    std::vector<float> reach( static_cast<size_t>( P ), 0.f ), dep( static_cast<size_t>( P ), 0.f ),
        lig( static_cast<size_t>( P ), 0.f ), cnt( static_cast<size_t>( P ), 0.f );
    for ( int k = 0; k < P; ++k )
    {
        const double m = std::max( n[static_cast<size_t>( k )], 1.0 );
        cx[static_cast<size_t>( k )] = ( cx[static_cast<size_t>( k )] / m + 0.5 ) / W;
        cy[static_cast<size_t>( k )] = ( cy[static_cast<size_t>( k )] / m + 0.5 ) / H;
    }
    for ( int i = 0; i < N; ++i )
    {
        const size_t k = static_cast<size_t>( label[static_cast<size_t>( i )] );
        const float  dx = ( ( static_cast<float>( i % GW ) + 0.5f ) / GW - static_cast<float>( cx[k] ) ) * GW / GH;
        const float  dy = ( static_cast<float>( i / GW ) + 0.5f ) / GH - static_cast<float>( cy[k] );
        reach[k] = std::max( reach[k], sqrtf( dx * dx + dy * dy ) );
        dep[k] += g[static_cast<size_t>( i * Ch + 3 )] / 0.55f;
        lig[k] += g[static_cast<size_t>( i * Ch )] / 0.9f;
        cnt[k] += 1.f;
    }
    out.w = W;
    out.h = H;
    out.parts = P;
    out.rgba.resize( static_cast<size_t>( W * H * 4 ) );
    auto byte = []( float x )
    { return static_cast<uint8_t>( std::clamp( 255.f * x + 0.5f, 0.f, 255.f ) ); };
    for ( int y = 0; y < H; ++y )
        for ( int x = 0; x < W; ++x )
        {
            const size_t i = static_cast<size_t>( y * W + x ), k = lab[i];
            uint8_t     *o = &out.rgba[i * 4];
            o[0] = byte( static_cast<float>( cx[k] ) );
            o[1] = byte( static_cast<float>( cy[k] ) );
            o[2] = static_cast<uint8_t>( k );
            o[3] = byte( sqrtf( dist[i] ) / PartsReach );
        }
    for ( int k = 0; k < P; ++k )
    {
        const float m = 1.f / std::max( cnt[static_cast<size_t>( k )], 1.f );
        uint8_t    *o = &out.rgba[static_cast<size_t>( k ) * 4];
        o[0] = byte( 0.8f * reach[static_cast<size_t>( k )] );
        o[1] = depth ? byte( dep[static_cast<size_t>( k )] * m ) : 128;
        o[2] = byte( lig[static_cast<size_t>( k )] * m );
        // (alpha keeps the distance: a bilinear reading of the row above touches it)
    }
    return out;
}

/**  Cuts a photo into its parts.
 *
 * @param bgra    The photo, four bytes a pixel in the order blue, green, red, alpha; row 0 the bottom edge. (in)
 * @param w       Its width, pixels. (in)
 * @param h       Its height, pixels. (in)
 * @param stride  Bytes from one row to the next. (in)
 * @param depth   Whether alpha is the photo's depth map (PhotoDepth.h). (in)
 *
 * @return
 *   The map; empty (w = 0) for a photo without pixels or without any outline (one colour).
 **/
inline Map build( const uint8_t *bgra, int w, int h, size_t stride, bool depth )
{
    Grid grid;
    return cutGrid( bgra, w, h, stride, depth, PartsMax, grid ) ? drawMap( grid, depth ) : Map();
}

/**  Cuts a finished picture of the show for a transition: along its outlines, large parts split further, the parts
 *  numbered from the darkest to the lightest.
 *
 * @param bgra    The picture, as build() takes it; null for no picture. (in)
 * @param w       Its width, pixels. (in)
 * @param h       Its height, pixels. (in)
 * @param stride  Bytes from one row to the next. (in)
 *
 * @return
 *   The map, never empty: a picture without an outline (or none at all) is cut into organic pieces of like size.  The
 *   bottom row holds, from column TableAt on, one texel a part: red and green its middle, exactly as inside the part,
 *   blue the number of parts.
 **/
inline Map frameMap( const uint8_t *bgra, int w, int h, size_t stride )
{
    Grid grid;
    if ( !cutGrid( bgra, w, h, stride, false, FrameCut, grid ) )
    {
        grid.g.resize( static_cast<size_t>( GridW * GridH * GridCh ), 0.f );
        grid.label.assign( static_cast<size_t>( GridW * GridH ), 0 );
        grid.parts = 1;
    }
    splitLarge( grid, FrameCut );
    orderByLight( grid );
    Map                  out = drawMap( grid, false );
    std::vector<uint8_t> mid( static_cast<size_t>( out.parts ) * 2, 128 );
    for ( int i = out.w; i < out.w * out.h; ++i )
    {
        const uint8_t *t = &out.rgba[static_cast<size_t>( i ) * 4];
        mid[static_cast<size_t>( t[2] ) * 2] = t[0];
        mid[static_cast<size_t>( t[2] ) * 2 + 1] = t[1];
    }
    for ( int k = 0; k < out.parts; ++k )
    {
        uint8_t *o = &out.rgba[static_cast<size_t>( TableAt + k ) * 4];
        o[0] = mid[static_cast<size_t>( k ) * 2];
        o[1] = mid[static_cast<size_t>( k ) * 2 + 1];
        o[2] = static_cast<uint8_t>( out.parts );
    }
    return out;
}

} // namespace PhotoParts
