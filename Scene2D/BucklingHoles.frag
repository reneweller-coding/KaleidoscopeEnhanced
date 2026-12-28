#version 330 core
/*****************************************************************************\
 *                              BucklingHoles.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BUCKLING HOLES: a thick rubber sheet with a square lattice of round holes.
 *
 *  Pressed, it buckles all at once: every hole turns into an ellipse, one upright, the next lying, and pressed
 *  further they close to slits; let go, they swing back through the circle and into the opposite order.  The rubber
 *  between them turns to and fro in little crosses and carries its picture along.  The press comes in slow waves
 *  from three directions; through the holes, past their thick walls, another world drifts by.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance  -> the waves of pressure (integrated)
 *    audioSwell    -> how wide the holes are punched
 *    audioBassSlow -> how far the holes are squeezed
 *
 *  Knobs: sizeP (the holes' distance), thickP (how thick the rubber is), waveP (the direction of the waves), hueP.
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
uniform float thickP; ///< Thick knob: how thick the rubber is.
uniform float waveP;  ///< Wave knob.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

uniform vec3 startSeed;                    ///< Three random numbers of this appearance.
const vec2   Lamp2 = vec2( -0.59, 0.807 ); ///< The direction to the lamp, in the plane.
float        gRound;                       ///< An unpressed hole's radius.
float        gPress;                       ///< How far the press squeezes at most, 0..1.
vec3         gWay;                         ///< The three waves' phases.
float        gTurn;                        ///< The waves' direction.

/**  The press at a place: 0 let go, 1 and -1 the two orders of upright and lying holes.
 *
 * @param x  The place, in holes. (in)
 *
 * @return
 *   The press.
 **/
float pressAt( vec2 x )
{
    vec2  a = rot2( gTurn ) * x;
    float s = sin( 0.62 * a.x - gWay.x ) + 0.85 * sin( 0.31 * a.x + 0.50 * a.y - gWay.y )
              + 0.6 * sin( -0.27 * a.x + 0.66 * a.y - gWay.z );
    s *= 1.05;
    return s / sqrt( 1.0 + s * s ); // it gives way soon and then holds
}

/**  How far a place is from the holes round it.
 *
 * @param x     The place, in holes. (in)
 * @param lean  The slope away from the holes, all of them together. (out)
 *
 * @return
 *   The distance to the nearest rim, negative inside a hole.
 **/
float holesAt( vec2 x, out vec2 lean )
{
    vec2  c = floor( x + 0.5 );
    float best = 1e3;
    lean = vec2( 0.0 );
    for ( int k = 0; k < 5; ++k )
    {
        vec2  i = c + ( k == 0 ? vec2( 0.0 ) : k == 1 ? vec2( 1.0, 0.0 )
                                           : k == 2   ? vec2( -1.0, 0.0 )
                                           : k == 3   ? vec2( 0.0, 1.0 )
                                                      : vec2( 0.0, -1.0 ) );
        float odd = i.x + i.y;
        odd -= 2.0 * floor( 0.5 * odd );
        float e = pressAt( i ) * gPress * ( odd < 0.5 ? 1.0 : -1.0 ), t = abs( e );
        float longer = mix( gRound, 0.61, t ), shorter = mix( gRound, 0.055, t * ( 1.2 - 0.2 * t ) );
        vec2  ab = e > 0.0 ? vec2( longer, shorter ) : vec2( shorter, longer ), q = x - i;
        float k1 = length( q / ab ), k2 = length( q / ( ab * ab ) );
        float d = k1 * ( k1 - 1.0 ) / max( k2, 1e-4 );
        vec2  g = q / ( ab * ab );
        lean += g / max( length( g ), 1e-4 ) * exp( -max( d, 0.0 ) / 0.085 );
        best = min( best, d );
    }
    return best;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float many = 4.4 - 1.3 * clamp( sizeP, 0.0, 1.0 ); // holes over the screen's height
    float way = 0.52 * sceneTime + 0.75 * audioAdvance + 6.28 * startSeed.x;
    gWay = way * vec3( 1.0, 0.77, 0.61 );
    gTurn = 6.2831853 * clamp( waveP, 0.0, 1.0 );
    gRound = 0.375 + 0.045 * clamp( audioSwell, 0.0, 1.0 );
    gPress = 0.76 + 0.22 * clamp( audioBassSlow, 0.0, 1.0 );
    float slant = 0.35 + 0.05 * sin( 0.03 * sceneTime );
    vec2  x = rot2( slant ) * p * many + vec2( 0.09, 0.055 ) * sceneTime + 20.0 * startSeed.yz;
    vec2  a = rot2( gTurn ) * x;
    x += 0.10 * rot2( -gTurn )
         * vec2( cos( 0.62 * a.x - gWay.x ), 0.7 * cos( 0.31 * a.x + 0.50 * a.y - gWay.y ) ); // it is shoved along, too
    vec2  lean, lean_b, lean_s;
    float d = holesAt( x, lean ), px = many / resolution.y;
    lean = rot2( -slant ) * lean;
    float fh = famHue();
    float lod = clamp( log2( 1024.0 * 0.34 * many / resolution.y ) + 0.3, 0.5, 5.0 );
    // the world below
    float thick = 0.07 + 0.09 * clamp( thickP, 0.0, 1.0 );
    vec2  see = rot2( slant ) * ( p * 0.75 + vec2( 0.35, -0.5 ) ); // the eye looks into the holes a little from aside
    float d_b = holesAt( x + see * thick * 2.0, lean_b );
    vec3  photo = richOf( 0.55 * p + vec2( -0.031, 0.022 ) * sceneTime + 0.2, lod + 0.3 );
    photo /= 1.0 + 0.3 * luma( photo );
    vec3 low = mix(
        photo, mix( famCol( fract( fh + 0.48 ), 0.5 ), vec3( 1.0, 0.93, 0.8 ), 0.25 ) * ( 0.18 + 1.25 * luma( photo ) ),
        0.5 );
    float d_s = holesAt( x + rot2( slant ) * Lamp2 * ( 0.10 + 0.55 * thick ), lean_s ); // the sheet's shadow falls in
                                                                                        // from the lamp's side
    low *= ( 0.22 + 1.05 * smoothstep( 0.03, -0.06, d_s ) ) * ( 0.80 + 0.20 * smoothstep( 0.0, 0.10, -d_b ) );
    // the hole's wall
    lean_b = rot2( -slant ) * lean_b;
    lean_b /= max( length( lean_b ), 1e-3 );
    float press = pressAt( x ) * gPress;
    vec3  tint = mix( famCol( fract( fh + 0.13 * press ), 0.5 ), vec3( 1.0, 0.9, 0.78 ), 0.12 + 0.18 * press * press );
    vec3  wall = tint * ( 0.10 + 0.78 * max( -dot( lean_b, Lamp2 ), 0.0 ) )
                 * ( 0.62 + 0.38 * smoothstep( 0.12, 0.0, -d ) );
    vec3  col = mix( low, wall, smoothstep( -px, px, d_b ) );
    // the rubber: its picture turns with the crosses between the holes
    const float PI = 3.14159265;
    vec2        m = x - 0.17 * press * vec2( sin( PI * x.x ) * cos( PI * x.y ), -cos( PI * x.x ) * sin( PI * x.y ) );
    photo = richOf( 0.31 * m, lod );
    photo /= 1.0 + 0.3 * luma( photo );
    vec3  rub = mix( photo, tint * ( 0.26 + 0.95 * luma( photo ) ), 0.74 ) * 0.92;
    vec3  n = normalize( vec3( -1.25 * lean, 1.0 ) ); // it rounds off toward every hole
    vec3  lamp = normalize( vec3( Lamp2, 0.85 ) );
    float lit = max( dot( n, lamp ), 0.0 ) / lamp.z;
    rub *= 0.16 + 0.80 * lit;
    float gloss = pow( max( dot( n, normalize( lamp + vec3( 0.0, 0.0, 1.0 ) ) ), 0.0 ), 38.0 );
    rub += mix( tint, vec3( 1.0, 0.97, 0.9 ), 0.65 ) * 0.42 * gloss * smoothstep( 0.35, 0.05, d );
    col = mix( col, rub, smoothstep( -px, px, d ) );
    finish( col * 1.1 );
}
