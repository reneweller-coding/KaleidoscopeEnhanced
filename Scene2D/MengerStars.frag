#version 330 core
/*****************************************************************************\
 *                              MengerStars.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MENGER STARS: a slanted cut through a Menger sponge that goes on without an end in all three directions.
 *
 *  The cutting plane stands square to the space diagonal and sinks along it, and where it meets the sponge's shafts
 *  there are six-pointed stars: they open as a triangle, become a star with smaller stars at its points, close
 *  again and hand on to the next ones.  Nothing is drawn as a star; it is only the place in the lattice that
 *  decides, a third at a time.  The cut face shows the sponge's own cubes, each with a piece of the photo's world;
 *  through the stars the eye falls down the shafts to the walls below.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance   -> the plane sinks (integrated)
 *    audioSwell     -> how wide the shafts are bored
 *    audioBassSlow  -> how far down the light reaches into the shafts
 *
 *  Knobs: sizeP (the cubes' size), tiltP (a little out of the diagonal: the stars grow lopsided), pairP (how far
 *  the colours
 *  lie apart), hueP.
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

uniform float sizeP; ///< Size knob, 0..1.
uniform float tiltP; ///< Tilt knob, 0..1.
uniform float pairP; ///< Pair knob: how far the colours lie apart.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The endless sponge.
 *
 * @param x     The place; the largest shafts stand one apart. (in)
 * @param bore  Half the shafts' breadth, in their own cells. (in)
 *
 * @return
 *   x the distance to the sponge (below zero in the solid), y which size of shaft is the nearest, 0 or 1.
 **/
vec2 sponge( vec3 x, float bore )
{
    float d = -1e3, kind = 0.0, s = 1.0;
    for ( int i = 0; i < 2; ++i )
    {
        vec3  r = abs( fract( x * s ) - 0.5 );
        float shaft = min( max( r.x, r.y ), min( max( r.y, r.z ), max( r.z, r.x ) ) );
        float in1 = ( bore - shaft ) / s;
        if ( in1 > d )
        {
            d = in1;
            kind = float( i );
        }
        s *= 3.0;
    }
    return vec2( d, kind );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float many = 1.25 - 0.4 * clamp( sizeP, 0.0, 1.0 ); // large cubes over the screen's height
    float lean = 0.018 * sceneTime + 0.03 * audioPhase;
    vec2  p = rot2( -lean ) * screenP() * many;
    float t = 0.4 * clamp( tiltP, 0.0, 1.0 );
    vec3  n = normalize( vec3( 1.0, 1.0 + 0.35 * t, 1.0 - 0.3 * t ) );
    vec3  e1 = normalize( cross( n, vec3( 0.0, 0.0, 1.0 ) ) ), e2 = cross( n, e1 );
    float sink = 0.036 * sceneTime + 0.08 * audioAdvance;
    vec3  x = p.x * e1 + p.y * e2 - n * sink + 0.021 * sceneTime * e1 + vec3( 0.31, 0.77, 0.13 );
    float px = many / resolution.y;
    float bore = 0.145 + 0.035 * clamp( audioSwell, 0.0, 1.0 );
    vec2  s = sponge( x, bore );
    float fh = famHue(), apart = 0.25 + 0.25 * clamp( pairP, 0.0, 1.0 );
    vec3  lamp = normalize( -0.5 * e1 + 0.7 * e2 + 0.75 * n );
    // the cut face: the sponge's cubes, a third of the large ones
    vec3  cube = floor( x * 3.0 ), mid = ( cube + 0.5 ) / 3.0, off = x - mid;
    float who = hash21( cube.xy + 17.0 * cube.z + 5.0 );
    float three = mod( cube.x + cube.y + cube.z, 3.0 );
    vec2  loc = vec2( dot( off, e1 ), dot( off, e2 ) );
    float uv_scale = 0.42;
    vec3  photo = richOf( vec2( fract( who * 17.3 ), fract( who * 91.7 ) ) + loc * uv_scale,
                          clamp( log2( 1024.0 * uv_scale * px ) + 0.3, 0.4, 5.0 ) );
    float l = luma( photo );
    vec3  tint = three < 0.5   ? famLight( fh, 0.5, 0.45 ) * 0.92
                 : three < 1.5 ? famCol( fh, 0.2 )
                               : famCol( fract( fh + apart ), 0.6 ) * 0.75;
    vec3  face = mix( photo, tint * ( 0.22 + 1.3 * l ), 0.62 );
    vec3  near3 = 0.5 - abs( fract( x * 3.0 ) - 0.5 ); // the joints between the cubes, as they are cut
    vec3  flatness = sqrt( max( 1.0 - n * n, 0.05 ) );
    vec3  j3 = near3 / ( 3.0 * flatness );
    float joint = min( j3.x, min( j3.y, j3.z ) );
    face *= 0.4 + 0.6 * smoothstep( 0.0, 0.012 + 1.5 * px, joint );
    float       rim = 1.0 - smoothstep( 0.0, 0.03, -s.x ); // the edge of a shaft is broken and catches the light
    const float E = 0.004;
    vec2        slope = vec2( sponge( x + E * e1, bore ).x - sponge( x - E * e1, bore ).x,
                              sponge( x + E * e2, bore ).x - sponge( x - E * e2, bore ).x )
                        / ( 2.0 * E );
    face *= 1.0 + 0.8 * rim * dot( slope, vec2( -0.6, 0.8 ) );
    vec3  col = face;
    float open = smoothstep( -px, px, s.x );
    if ( open > 0.0 )
    { // down the shafts
        float go = 0.003;
        vec2  h = s;
        for ( int i = 0; i < 26; ++i )
        {
            h = sponge( x - n * go, bore );
            if ( h.x < 0.0015 || go > 1.8 )
                break;
            go += h.x;
        }
        vec3        y = x - n * go;
        const float D = 0.002;
        vec3 g = vec3( sponge( y + vec3( D, 0.0, 0.0 ), bore ).x - h.x, sponge( y + vec3( 0.0, D, 0.0 ), bore ).x - h.x,
                       sponge( y + vec3( 0.0, 0.0, D ), bore ).x - h.x );
        vec3        m = g / max( length( g ), 1e-6 );
        vec3        am = abs( m );
        vec2        on = am.x > am.y && am.x > am.z ? y.yz : am.y > am.z ? y.zx
                                                                         : y.xy;
        vec3        wall = richOf( 0.42 * on + 0.27 * h.y, clamp( log2( 1024.0 * 0.42 * px ) + 0.8, 0.8, 5.0 ) );
        float       lw = luma( wall );
        vec3        wt = h.y < 0.5   ? famCol( fract( fh + apart ), 0.3 )
                         : h.y < 1.5 ? famCol( fract( fh + 0.5 * apart ), 0.6 )
                                     : famCol( fh, 0.8 );
        wall = mix( wall, wt * ( 0.3 + 1.3 * lw ), 0.6 );
        float reach = 0.35 + 0.5 * clamp( audioBassSlow, 0.0, 1.0 );
        wall *= ( 0.25 + 0.95 * max( dot( m, lamp ), 0.0 ) ) * exp( -go / reach )
                * ( 0.35 + 0.65 * smoothstep( 0.0, 0.05, go ) );
        col = mix( col, wall, open );
    }
    finish( col );
}
