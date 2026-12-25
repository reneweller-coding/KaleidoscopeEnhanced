#version 330 core
/*****************************************************************************\
 *                              HyperbolicEscherFish.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HYPERBOLIC ESCHER FISH: Escher's Circle Limit with the fish actually swimming.
 *
 *  The Poincare disc is tiled by a {p,q} polygon; in every chamber a fish (body, tail, eye) is drawn from the same
 *  fundamental-domain coordinates, alternating light and dark by chamber parity.  The shoal swims toward the rim: a
 *  hyperbolic translation by one polygon step is a symmetry of the tiling, so the swim is periodic and its wrap
 *  invisible, and the fish shrink into the infinite edge as they go.  Tails wag on the scene clock; the melody
 *  tints the shoal.
 *
 *  Audio Reactivity:
 *    sceneAdvance     -> the swim (music-paced, periodic, seamless)
 *    sceneTime        -> tail wag (object motion, continuous)
 *    audioMelodyPitch -> shoal tint (light)
 *    audioKick        -> the eyes flash (light)
 *    audioSwell       -> disc breath (slow)
 *    audioLevel       -> brightness
 *
 *  Per-activation variety: sidesP (p = 4, 6 or 8), qP, dirP (swim sense), hueP.
 *
 *  @author René Weller
 */
out vec4          fragColor;     ///< The pixel's colour (output).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioMelodyPitch; ///< Pitch of the melody, 0..1 over the tracked range.
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.

uniform float sidesP; ///< Sides knob: p = 4, 6 or 8, 0..2.99.
uniform float qP;     ///< Polygons meeting at each vertex of the hyperbolic tiling (knob).
uniform float dirP;   ///< Dir knob: swim sense, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  The photo at a coordinate: the cross-fade of tex0 and tex1.
 *
 * @param uv  Coordinate in the photo, 0..1. (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 img( vec2 uv )
{
    return ( interpolation * texture( tex0, uv ) + ( 1.0 - interpolation ) * texture( tex1, uv ) ).rgb;
}

/**  The house palette: a colour of the photo on an arc that turns with the music's hue.
 *
 * @param t  Position on the palette arc, 0..1 for one turn. (in)
 *
 * @return
 *   The palette colour (RGB).
 **/
vec3 imgPalette( float t )
{
    float ang = audioChromaHue + audioAdvance * 0.04 + t * 6.2831853;
    float rad = 0.16 + 0.08 * sin( audioAdvance * 0.013 );
    // the photo at a coarse mip (~64 texels): the point drifts with the key, and at full detail every fine line it
    // crossed flashed the palette for a few frames (the jump screening of 02.12.2026)
    vec2  puv = clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 );
    vec3 col = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float g = dot( col, vec3( 0.333 ) );
    return mix( vec3( g ), col, 0.55 + 0.45 * audioValence );
}

/**  Complex multiplication.
 *
 * @param a  One complex number. (in)
 * @param b  The other. (in)
 *
 * @return
 *   The product a b.
 **/
vec2 cmul( vec2 a, vec2 b )
{
    return vec2( a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x );
}
/**  Complex division.
 *
 * @param a  The numerator. (in)
 * @param b  The denominator. (in)
 *
 * @return
 *   The quotient a / b.
 **/
vec2 cdiv( vec2 a, vec2 b )
{
    return vec2( a.x * b.x + a.y * b.y, a.y * b.x - a.x * b.y ) / max( dot( b, b ), 1e-9 );
}

/**  A fish in local coordinates: nose at +x, tail at -x, spanning ~[-0.5, 0.5].
 *
 * @param q    The point in the fish's frame. (in)
 * @param wag  Wag of the tail. (in)
 *
 * @return
 *   The signed distance.
 **/
float fishSdf( vec2 q, float wag )
{
    // Body: an ellipse.
    vec2  b = q / vec2( 0.42, 0.2 );
    float body = length( b ) - 1.0;
    // Tail: a triangle behind the body, wagging.
    vec2 t = q - vec2( -0.42, 0.0 );
    t.y -= wag * ( t.x < 0.0 ? -t.x : 0.0 ) * 1.5;
    float tail = max( -t.x - 0.28, abs( t.y ) - ( -t.x ) * 0.9 );
    return min( body * 0.2, tail );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    float pp = 4.0 + 2.0 * floor( clamp( sidesP, 0.0, 2.99 ) );
    float qmin = ( pp < 5.0 ) ? 5.0 : ( ( pp < 7.0 ) ? 4.0 : 3.0 );
    float qq = qmin + floor( clamp( qP, 0.0, 0.99 ) * 2.0 );
    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float dir = ( dirP > 0.5 ) ? 1.0 : -1.0;

    float re = acosh( cos( 3.14159265 / qq ) / sin( 3.14159265 / pp ) );
    float u = tanh( re * 0.5 );
    float cx = ( 1.0 + u * u ) / ( 2.0 * u );
    float R = ( 1.0 - u * u ) / ( 2.0 * u );

    float disc_r = 0.6 * ( 1.0 + 0.04 * clamp( audioSwell, 0.0, 1.0 ) );
    vec2  z = p / disc_r;
    float rim_d = abs( length( z ) - 1.0 );
    if ( dot( z, z ) > 1.0 )
        z = z / dot( z, z );

    // The swim: translation along x by t, periodic in two polygon steps -- after one, light and dark have changed
    // places where the polygon has four or eight corners.
    float L = 2.0 * re;
    float t = mod( dir * ( sceneAdvance * 0.22 + sceneTime * 0.04 ), 2.0 * L ) - L;
    float ch = cosh( t * 0.5 ), sh = sinh( t * 0.5 );
    z = cdiv( z * ch + vec2( sh, 0.0 ), cmul( z, vec2( sh, 0.0 ) ) + vec2( ch, 0.0 ) );

    // Fold into the fundamental domain, counting inversions and remembering
    // the mirror parity of the sector fold too.
    float sector = 6.2831853 / pp;
    float inv = 0.0, flip = 0.0;
    for ( int i = 0; i < 18; ++i )
    {
        float a = atan( z.y, z.x );
        float k = floor( a / sector );
        a = a - k * sector;
        flip += k;
        if ( a > sector * 0.5 )
        {
            a = sector - a;
            flip += 1.0;
        }
        z = length( z ) * vec2( cos( a ), sin( a ) );
        vec2  d = z - vec2( cx, 0.0 );
        float dd = dot( d, d );
        if ( dd < R * R )
        {
            z = vec2( cx, 0.0 ) + d * ( R * R / max( dd, 1e-9 ) );
            inv += 1.0;
        }
        else
            break;
    }

    // Fish in the domain: local frame centred at the polygon's edge midpoint
    // side, nose pointing along the swim.
    vec2  local = ( z - vec2( u * 0.55, u * 0.22 ) ) / ( u * 0.9 );
    float par = mod( inv + flip, 2.0 );
    float wag = 0.25 * sin( sceneTime * 4.0 + par * 1.3 ); // (the count of inversions is another one after a round)
    float f = fishSdf( local, wag );
    float fish = 1.0 - smoothstep( -0.02, 0.02, f );
    float outline = exp( -abs( f ) * 40.0 );
    // Eye.
    float eye = exp( -dot( local - vec2( 0.22, 0.05 ), local - vec2( 0.22, 0.05 ) ) * 900.0 );

    vec3 light = imgPalette( hue * 0.159 + 0.1 + 0.3 * audioMelodyPitch ) * 1.4 + 0.2;
    vec3 dark = imgPalette( hue * 0.159 + 0.6 ) * 0.35;
    vec3 fish_col = mix( light, dark, par );
    vec3 water = mix( dark * 0.5, light * 0.35, par );
    vec3 col = mix( water, fish_col, fish );
    col += imgPalette( hue * 0.159 + 0.9 ) * outline * 0.35;
    col += vec3( 1.0 ) * eye * ( 0.6 + 1.5 * audioKick );
    // Photo grain on the fish.
    col *= 0.8 + 0.4 * dot( img( 1.0 - abs( fract( 0.5 * ( local * 0.5 + 0.5 ) ) * 2.0 - 1.0 ) ), vec3( 0.333 ) );
    col *= 0.7 + 0.5 * audioLevel;
    col += imgPalette( hue * 0.159 + 0.5 ) * exp( -rim_d * 30.0 ) * 0.5;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
