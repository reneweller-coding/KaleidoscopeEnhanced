#version 330 core
/*****************************************************************************\
 *                              FlasherFold.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FLASHER FOLD: origami flashers.
 *
 *  A square hub turns and winds the whole sheet round itself in a spiral of pleats; turning back it lets the sheet
 *  out again to wide, almost radial blades.  Here hubs stand in a square lattice, neighbours wind opposite ways,
 *  and what one takes up the next gives away: the borders between them swing to and fro, squares become octagons
 *  and octagons squares, and the plane stays covered.  That comes from the power diagram -- a place belongs to the
 *  hub whose squared distance minus its weight is least -- and the pleats are straight because every one is a
 *  tangent to the coil on its hub.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance  -> the winding to and fro (integrated)
 *    audioSwell    -> how steeply the pleats stand up
 *    audioBassSlow -> how much paper goes from hub to hub
 *
 *  Knobs: sizeP (the hubs' distance), pleatP (how many pleats), hubP (the hubs' size), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;      ///< Seconds since this scene was activated.
uniform float sceneAdvance;   ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                              ///< 0..1 level.
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioBassSlow;  ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).

uniform float sizeP;  ///< Size knob, 0..1.
uniform float pleatP; ///< Pleat knob: how many pleats.
uniform float hubP;   ///< Hub knob: the hubs' size.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.x + p3.y ) * p3.z );
}
/**  Mirror-repeat in the shader (the engine's textures mirror, the editor's repeat -- doing it here makes both
 * identical).
 *
 * @param uv  The coordinate, any range. (in)
 *
 * @return
 *   The coordinate mirror-repeated into 0..1.
 *
 * Identity inside [0,1].
 **/
vec2 mirrorUV( vec2 uv )
{
    return 1.0 - abs( fract( uv * 0.5 ) * 2.0 - 1.0 );
}
/**  The photo at a mip level: lod 0 is full detail, ~4 a soft field, ~7 broad masses.
 *
 * @param uv   Coordinate in the photo (mirror-repeated outside 0..1). (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 imgLod( vec2 uv, float lod )
{
    uv = mirrorUV( uv );
    return ( interpolation * textureLod( tex0, uv, lod ) + ( 1.0 - interpolation ) * textureLod( tex1, uv, lod ) ).rgb;
}
/**  Luminance of a colour (Rec. 601 weights).
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The luminance.
 **/
float luma( vec3 c )
{
    return dot( c, vec3( 0.299, 0.587, 0.114 ) );
}
/**  HSV (all 0..1) to RGB.
 *
 * @param c  Hue, saturation and value, all 0..1. (in)
 *
 * @return
 *   The RGB colour.
 **/
vec3 hsv2rgb( vec3 c )
{
    vec3 k = clamp( abs( mod( c.x * 6.0 + vec3( 0.0, 4.0, 2.0 ), 6.0 ) - 3.0 ) - 1.0, 0.0, 1.0 );
    return c.z * mix( vec3( 1.0 ), k, c.y );
}
/**  The photo's picture at a place with its light and shade drawn apart and its colours further from grey: about 1 on
 * the mean.
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The colour, about 1 on the mean.
 *
 * A material: multiplied with a light, or as it is.
 **/
vec3 richOf( vec2 uv, float lod )
{
    vec3  c = imgLod( uv, lod );
    float l = max( luma( c ), 0.004 ), x = log2( l / max( luma( imgLod( vec2( 0.5 ), 9.0 ) ), 0.04 ) );
    c = c / l * exp2( 1.5 * x / ( 1.0 + 0.22 * abs( x ) ) );
    return max( mix( vec3( luma( c ) ), c, 1.4 ), 0.0 );
}
/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot2( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
}
/**  Centred coordinates: y in -0.5..0.5, x scaled by the aspect.
 *
 * @return
 *   The pixel's centred coordinate (y in -0.5..0.5, x scaled by the aspect).
 **/
vec2 screenP()
{
    return ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( resolution.x / resolution.y, 1.0 );
}
/**  House finish: loudness brightness and the soft highlight roll-off.
 *
 * @param col  The scene's colour; written to fragColor after the finish. (in)
 **/
void finish( vec3 col )
{
    col *= 0.9 + 0.2 * audioLevel;
    vec3 t = max( col, 0.0 );
    t /= 1.0 + 0.35 * max( t.r, max( t.g, t.b ) );
    fragColor = vec4( clamp( t, 0.0, 1.0 ), 1.0 );
}


// ---- the scene's colour family ----
float gFamSat = 1.0; ///< How far to trust famHue() (1, less where the two photos' hues are opposite): famCol()'s
                     ///< saturation follows it (04.12.2026).

/**  Which way a photo's mean colour lies from grey: its direction is the hue, its length the saturation.
 *
 * @param m  The mean colour. (in)
 *
 * @return
 *   The way, at most 1 long.
 *
 * Smooth in the colour everywhere, grey and black included, where a hue is noise.
 **/
vec2 famWay( vec3 m )
{
    return vec2( m.r - 0.5 * ( m.g + m.b ), 0.8660254 * ( m.g - m.b ) ) / max( max( m.r, max( m.g, m.b ) ), 0.1 );
}

/**  The hue the scene is built on, steady beside a running picture: the hue knob's, drawn toward the hue of the
 * picture's mean by at most a tenth of the circle.
 *
 * @return
 *   The hue in turns, 0..1.
 *
 * The pull grows with the part of the mean's colour that stands square to the knob's hue, so it is nothing at grey,
 * nothing where the two are opposite, and never changes sides in one frame.
 **/
float famHue()
{
    vec2  w = mix( famWay( textureLod( tex1, vec2( 0.5 ), 12.0 ).rgb ),
                   famWay( textureLod( tex0, vec2( 0.5 ), 12.0 ).rgb ), interpolation );
    float away = w.y * cos( hueP ) - w.x * sin( hueP );
    return fract( ( hueP + 0.9 * away / ( 0.45 + abs( away ) ) ) / 6.2831853 + 2.0 );
}

/**  A colour of the family: t walks the neighbouring hues (a tenth of the circle around the base), at a fixed
 * saturation and full value.
 *
 * @param h  The family's hue (famHue()). (in)
 * @param t  Where in the family, 0..1. (in)
 *
 * @return
 *   The colour.
 **/
vec3 famCol( float h, float t )
{
    return hsv2rgb( vec3( fract( h + 0.1 * ( t - 0.5 ) ), 0.7 * gFamSat, 1.0 ) );
}

/**  A family colour lifted toward warm white light: the highlights and cores of glowing things.
 *
 * @param h  The family's hue. (in)
 * @param t  Where in the family, 0..1. (in)
 * @param w  How far toward warm white, 0..1. (in)
 *
 * @return
 *   The colour.
 **/
vec3 famLight( float h, float t, float w )
{
    return mix( famCol( h, t ), vec3( 1.0, 0.93, 0.82 ), clamp( w, 0.0, 1.0 ) );
}

uniform vec3 startSeed;                    ///< Three random numbers of this appearance.
const vec2   Lamp2 = vec2( -0.59, 0.807 ); ///< The direction to the lamp, in the plane.
const float  Pi = 3.14159265;              ///< Pi.
float        gRun;                         ///< The winding's clock.
float        gGive;                        ///< How much paper changes hands.

/**  How a hub stands: let out or wound up.
 *
 * @param i  The hub's whole numbers. (in)
 *
 * @return
 *   -1 wound up .. 1 let out.
 **/
float letOut( vec2 i )
{
    float odd = i.x + i.y;
    odd -= 2.0 * floor( 0.5 * odd );
    return ( odd < 0.5 ? 1.0 : -1.0 ) * sin( gRun + 0.45 * sin( 1.1 * i.x + 0.6 * i.y ) + 0.35 * i.x );
}

/**  The colour of a pleat: the two kinds of hubs have sheets of their own, each with a dark and a light side.
 *
 * @param fh    The family's hue. (in)
 * @param odd   1 or -1: which kind of hub. (in)
 * @param kind  0 or 1: which side of the paper. (in)
 *
 * @return
 *   The colour.
 **/
vec3 sheetTint( float fh, float odd, float kind )
{
    if ( odd > 0.0 )
        return kind < 0.5 ? famCol( fh, 0.4 ) : famLight( fract( fh + 0.06 ), 0.5, 0.62 );
    return kind < 0.5 ? famCol( fract( fh + 0.46 ), 0.5 )
                      : mix( famCol( fract( fh + 0.42 ), 0.5 ), vec3( 1.0, 0.90, 0.72 ), 0.55 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float many = 1.0 / ( 0.52 + 0.16 * clamp( sizeP, 0.0, 1.0 ) ); // hubs over the screen's height
    float folds = 12.0 + 4.0 * floor( 1.99 * clamp( pleatP, 0.0, 1.0 ) );
    gRun = 0.40 * sceneTime + 0.40 * audioAdvance + 6.28 * startSeed.x;
    gGive = 0.15 + 0.055 * clamp( audioBassSlow, 0.0, 1.0 );
    float slant = 0.29;
    vec2  x = rot2( slant ) * p * many + vec2( 0.041, 0.027 ) * sceneTime + 9.0 * startSeed.yz;
    // the hub this place belongs to, and how far the border is
    vec2  c0 = floor( x + 0.5 ), hub = c0;
    float best = 1e3, out1 = 0.0;
    for ( int k = 0; k < 9; ++k )
    {
        vec2  i = c0 + vec2( float( k % 3 ) - 1.0, float( k / 3 ) - 1.0 ), d = x - i;
        float o = letOut( i ), w = dot( d, d ) - gGive * o;
        if ( w < best )
        {
            best = w;
            hub = i;
            out1 = o;
        }
    }
    float rim = 1e3;
    vec2  to_rim = vec2( 0.0 );
    for ( int k = 0; k < 9; ++k )
    {
        vec2 i = hub + vec2( float( k % 3 ) - 1.0, float( k / 3 ) - 1.0 ), d = x - i, e = i - hub;
        if ( k == 4 )
            continue;
        float b = ( dot( d, d ) - gGive * letOut( i ) - best ) / ( 2.0 * length( e ) );
        if ( b < rim )
        {
            rim = b;
            to_rim = e / length( e );
        }
    }
    float odd = hub.x + hub.y;
    odd = odd - 2.0 * floor( 0.5 * odd ) < 0.5 ? 1.0 : -1.0; // which way it winds
    vec2  q = x - hub;
    float r = length( q ), ang = odd * atan( q.y, q.x ), px = many / resolution.y;
    float up = 0.5 - 0.5 * out1;                        // 0 let out, 1 wound up
    float a0 = 0.088 + 0.035 * clamp( hubP, 0.0, 1.0 ); // half the hub's side
    float a = 1.32 * a0 + 0.105 * up;                   // the coil's radius
    float reach = 0.5 + gGive * out1;                   // where the sheet passes to the neighbours
    float at_rim = acos( clamp( a / reach, 0.0, 1.0 ) ), spun = at_rim + 2.6 * up;
    float fh = famHue();
    float lod = clamp( log2( 1024.0 * 0.55 * many / resolution.y ) + 0.3, 0.5, 5.0 );
    vec2  lamp = rot2( slant ) * Lamp2;
    float steep = 0.55 + 0.45 * clamp( audioSwell, 0.0, 1.0 );
    vec3  col;
    vec2  h = rot2( odd * spun ) * q; // the hub's own plate, turned with what it has wound up
    float d_hub = max( abs( h.x ), abs( h.y ) ) - a0;
    if ( r > a )
    {
        // a blade: straight, a tangent to the coil
        float len = sqrt( r * r - a * a ), turn = ang - ( acos( a / r ) - at_rim );
        float g = folds * turn / ( 2.0 * Pi ), blade = floor( g ), f = g - blade;
        blade -= folds * floor( blade / folds );
        float wide = 2.0 * Pi / folds * ( len + 0.35 * a ); // a blade's width here
        float kind = blade - 2.0 * floor( 0.5 * blade ), who = hash21( hub + vec2( 3.7 * blade, 1.3 * blade ) + 0.5 );
        float slid = len + 0.42 * up; // the paper is drawn in along the blade
        vec3  photo = richOf( vec2( hash21( vec2( who, 29.0 ) ), hash21( vec2( who, 71.0 ) ) )
                                  + 0.55 * vec2( slid, wide * ( f - 0.5 ) ),
                              lod );
        photo /= 1.0 + 0.3 * luma( photo );
        vec3 tint = sheetTint( fh, odd, kind );
        col = mix( photo, tint * ( 0.18 + 1.2 * luma( photo ) ), 0.66 ) * ( kind < 0.5 ? 0.82 : 1.10 );
        // the direction across the blade, toward its high edge
        float at = odd * ( ang - acos( a / r ) );
        vec2  across = vec2( cos( at ), sin( at ) );
        float flat1 = smoothstep( 0.0, 0.10, rim ); // toward the border the pleats lie down
        float tall = steep * ( 0.35 + 0.9 * smoothstep( 0.5, 0.0, len ) ) * ( 0.45 + 0.75 * up )
                     * ( 0.35 + 0.65 * flat1 );
        vec2  slope = odd * across * tall;
        float side = dot( slope, lamp );
        col *= clamp( 0.95 - 0.95 * side * odd, 0.25, 1.9 ) * ( 0.62 + 0.55 * f );
        // the higher neighbour's edge throws its shadow on it, and catches the light
        float edge = f * wide;
        col *= 1.0 - ( 0.55 + 0.25 * flat1 ) * exp( -edge / ( 0.030 + 0.030 * up ) ) * ( 0.35 + 0.65 * flat1 );
        col += tint * 0.24 * smoothstep( 0.016 + px, 0.004, wide - edge ) * flat1;
        // the fold between two hubs' sheets
        float ridge = dot( to_rim, lamp );
        col *= 1.0 + 0.30 * ridge * exp( -rim / 0.035 );
        col *= 0.62 + 0.38 * smoothstep( 0.0, 0.012 + px, rim );
        col *= 0.60 + 0.40 * smoothstep( 0.0, 0.05, r - a ); // and the coil's own shade
    }
    else
    {
        // the coil: the pleats' upper edges, layer on layer
        float layer = 0.030, g = folds * ( ang + spun ) / ( 2.0 * Pi ) * 0.5 + ( a - r ) / layer;
        float n = floor( g ), f = g - n;
        n -= folds * floor( n / folds );
        float who = hash21( hub + vec2( 5.1 * n, 0.7 * n ) + 0.5 ), kind = n - 2.0 * floor( 0.5 * n );
        vec3  photo = richOf( vec2( who, hash21( vec2( who, 31.0 ) ) ) + 0.3 * vec2( ang, r ), lod + 1.0 );
        photo /= 1.0 + 0.3 * luma( photo );
        vec3 tint = sheetTint( fh, odd, kind );
        col = mix( photo, tint * ( 0.3 + 1.0 * luma( photo ) ), 0.7 ) * ( 0.45 + 0.75 * sin( Pi * f ) );
        col *= 1.0 + 0.45 * dot( q / max( r, 1e-3 ), lamp );
    }
    // the hub on top
    col *= 0.45 + 0.55 * smoothstep( -0.01, 0.035, d_hub + 0.02 * dot( q / max( r, 1e-3 ), lamp ) );
    float who = hash21( hub + 17.5 );
    vec3  photo = richOf( vec2( hash21( vec2( who, 37.0 ) ), hash21( vec2( who, 87.0 ) ) ) + 0.9 * h, lod );
    photo /= 1.0 + 0.3 * luma( photo );
    vec3 plate = mix(
        photo, famLight( fract( fh + ( odd > 0.0 ? 0.46 : 0.0 ) ), 0.5, 0.35 ) * ( 0.2 + 1.2 * luma( photo ) ), 0.60 );
    vec2 nh = abs( h.x ) > abs( h.y ) ? vec2( sign( h.x ), 0.0 ) : vec2( 0.0, sign( h.y ) );
    nh = rot2( -odd * spun ) * nh;
    plate *= 1.0 + 0.75 * dot( nh, lamp ) * smoothstep( -0.020, -0.012, d_hub );
    col = mix( col, plate, smoothstep( px, -px, d_hub ) );
    finish( col * 1.1 );
}
