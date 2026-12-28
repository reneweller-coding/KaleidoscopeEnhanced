#version 330 core
/*****************************************************************************\
 *                              WiperFields.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  WIPER FIELDS: a plane full of windscreen wipers, set so closely that their fields overlap everywhere.
 *
 *  Every arm swings to and fro at its own moment, and with every sweep it wipes a new picture over its field: a
 *  piece of the photo's world that at first still goes along with the arm and then comes to rest.  Whoever wiped a
 *  place last is seen there. When that was is known exactly: an arm at the angle A sin(t) passes a place twice a
 *  round, at asin(angle / A) and half a round less that, and the youngest of all these passes wins.  So the whole
 *  plane is cut anew all the time into arcs and straight edges, and none of it is ever remembered.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance, audioPhase -> the arms' swing (integrated)
 *    audioSpectrumSlow        -> how far each arm reaches: every wiper has a part of the sound of its own
 *    audioSwell               -> how broad the blades are
 *
 *  Knobs: sizeP (how far apart the wipers stand), swingP (how far they swing), orderP (how much their moments
 *  differ), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;             ///< Seconds since this scene was activated.
uniform float sceneAdvance;          ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;          ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                     ///< backwards).
uniform float audioLevel;            ///< Overall loudness, 0..1.
uniform float audioValence;          ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                              ///< 0..1 level.
uniform float audioPhase;            ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;            ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioSpectrumSlow[32]; ///< The spectrum bands over half a second, 0..1: geometry may follow them (rule
                                     ///< V7d).

uniform float sizeP;  ///< Size knob, 0..1.
uniform float swingP; ///< Swing knob: how far they swing.
uniform float orderP; ///< Order of the chain's four stages (one of 24), 0..1.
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

const vec2  Lamp = vec2( -0.55, 0.835 ); ///< Where the light comes from.
const float Pi = 3.1415927;              ///< Half a turn.
const float Pick = 5.7;   ///< Which colour a wiper begins with.  A constant on purpose: the program's modulation moves
                          ///< plain numbers with the music, and the pieces changed colour without being wiped.
const float Step = 0.382; ///< How far the colour goes on from wipe to wipe (a constant for the same reason).

/**  A piece of the photo's world as a material: its lights held below white, mixed with a colour of the scene.
 *
 * @param uv    Where in the world. (in)
 * @param lod   The mip level. (in)
 * @param tint  The colour of the scene. (in)
 * @param k     How much of that colour, 0..1. (in)
 *
 * @return
 *   The material's colour.
 *
 * Its light and dark are drawn most of the way to the picture's mean: the fields are large, and the streaks of the arms
 * shall carry them.
 **/
vec3 skin( vec2 uv, float lod, vec3 tint, float k )
{
    vec3  c = richOf( uv, lod );
    float l = luma( c ), mean = luma( richOf( vec2( 0.5 ), 9.0 ) ),
          m = 1.4 * mix( l / ( 0.45 + l ), mean / ( 0.45 + mean ), 0.78 );
    c = max( mix( vec3( m ), c * ( m / max( l, 0.004 ) ), 1.3 ), 0.0 );
    return mix( c, tint * ( 0.06 + 1.25 * m ), k );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float space = 0.42 + 0.14 * clamp( sizeP, 0.0, 1.0 ); // from wiper to wiper on the screen
    float lean = 0.2 + 0.009 * sceneTime;
    vec2  p = ( rot2( lean ) * screenP() + vec2( 0.012, -0.015 ) * sceneTime ) / space, lamp = rot2( lean ) * Lamp;
    float run = 0.26 * sceneTime + 0.07 * audioAdvance + 0.02 * audioPhase;
    float px = 1.0 / ( space * resolution.y );
    float fh = famHue();
    float swing = 1.45 + 0.75 * clamp( swingP, 0.0, 1.0 );
    float row0 = floor( p.y / 0.8660254 + 0.5 );

    float best = 1e3, best_who = 0.0, best_no = 0.0, best_dir = 1.0, best_r = 1.0, best_reach = 1.0;
    vec2  best_v = vec2( 0.0 );
    float blade = 1e3, blade_along = 0.0, blade_side = 0.0, blade_who = 0.0, shadow = 1e3, cap = 1e3;
    vec2  cap_v = vec2( 0.0 ), blade_n = vec2( 0.0 );
    for ( int j = -2; j <= 2; ++j )
    {
        float row = row0 + float( j ), shift = 0.5 * mod( row, 2.0 ), col0 = floor( p.x - shift + 0.5 );
        for ( int i = -1; i <= 1; ++i )
        {
            vec2  g = vec2( col0 + float( i ), row ), c = vec2( g.x + shift, row * 0.8660254 ), v = p - c;
            float r = length( v );
            if ( r > 1.45 )
                continue;
            float who = hash21( g + 0.5 );
            float reach = 1.12 + 0.15 * clamp( 1.4 * audioSpectrumSlow[int( 2.0 + 22.0 * who )], 0.0, 1.0 );
            float home = 2.0 * Pi * fract( who * 7.31 ),
                  beat = run + ( g.x * 1.9 + g.y * 1.1 ) * 0.55
                         + 6.2831853 * clamp( orderP, 0.0, 1.0 ) * fract( who * 91.3 );
            float now = home + swing * sin( beat );
            vec2  arm = vec2( cos( now ), sin( now ) );
            if ( r < reach )
            {
                float an = atan( v.y, v.x ) - home;
                an -= 2.0 * Pi * floor( an / ( 2.0 * Pi ) + 0.5 );
                if ( abs( an ) < swing )
                {
                    float x = asin( an / swing );
                    float n1 = floor( ( beat - x ) / ( 2.0 * Pi ) ), n2 = floor( ( beat - Pi + x ) / ( 2.0 * Pi ) );
                    float a1 = beat - x - 2.0 * Pi * n1, a2 = beat - Pi + x - 2.0 * Pi * n2;
                    float age = min( a1, a2 );
                    if ( age < best )
                    {
                        best = age;
                        best_who = who;
                        best_no = a1 < a2 ? 2.0 * n1 : 2.0 * n2 + 1.0;
                        best_dir = a1 < a2 ? 1.0 : -1.0;
                        best_v = v;
                        best_r = r;
                        best_reach = reach;
                    }
                }
            }
            // the arm: slim at the pivot, a blade further out
            float t = clamp( dot( v, arm ), 0.0, reach - 0.02 ), s = dot( v, vec2( -arm.y, arm.x ) );
            float wide = mix( 0.018, 0.032 + 0.024 * clamp( audioSwell, 0.0, 1.0 ), smoothstep( 0.2, 0.34, t ) );
            float d = length( v - t * arm ) - wide;
            if ( d < blade )
            {
                blade = d;
                blade_along = t;
                blade_side = s / wide;
                blade_who = who;
                blade_n = vec2( -arm.y, arm.x );
            }
            vec2 w = v + 0.05 * lamp;
            shadow = min( shadow, length( w - clamp( dot( w, arm ), 0.0, reach - 0.02 ) * arm ) - wide );
            if ( r < cap )
            {
                cap = r;
                cap_v = v;
            }
        }
    }
    vec3 col = skin( 0.2 * p, 3.2, famCol( fract( fh + 0.24 ), 0.3 ), 0.75 ) * 0.75;
    if ( best < 1e2 )
    {
        float pick = fract( best_who * Pick + Step * best_no );
        vec3  tint = pick < 0.27   ? famCol( fract( fh + 0.02 ), 0.5 ) * 0.85
                     : pick < 0.54 ? famCol( fract( fh + 0.46 ), 0.4 )
                     : pick < 0.78 ? famLight( fh, 0.5, 0.75 )
                                   : famCol( fract( fh + 0.56 ), 0.6 ) * 0.6;
        float still = -best_dir * 0.5 * exp( -1.5 * best ); // the picture still goes along with the arm, then comes to
                                                            // rest
        vec2 own = vec2( hash21( vec2( best_who * 71.0, best_no ) ), hash21( vec2( best_no, best_who * 53.0 ) ) );
        vec2 z = rot2( -still ) * best_v;
        col = skin( own + 0.3 * z, 4.0, tint, 0.78 );
        col *= 0.72 + 0.55 * exp( -0.9 * best ); // wet, then dry
        // streaks along the way of the arm, and the rim of drops where the blade's end went
        float ring = 0.5 + 0.5 * cos( 2.0 * Pi * best_r * 9.0 + 6.0 * best_who );
        col *= 1.0 - ring * ( 0.14 + 0.2 * exp( -0.8 * best ) );
        col *= 1.0 - 0.55 * exp( -( best_reach - best_r ) / 0.008 );
        col *= 0.75 + 0.25 * smoothstep( 0.0, 0.12, best_reach - best_r );
    }
    col *= 0.66 + 0.34 * smoothstep( -0.05, 0.13, shadow );
    float on = smoothstep( px, -px, blade );
    vec3  rod = skin( vec2( blade_who, fract( blade_who * 17.0 ) ) + 0.2 * vec2( blade_along, 0.1 * blade_side ), 2.0,
                      famLight( fh, 0.5, 0.6 ), 0.7 );
    rod *= 0.72 + 0.38 * blade_side * dot( blade_n, lamp ) - 0.22 * exp( -abs( blade_side ) / 0.2 );
    rod *= 0.45 + 0.55 * smoothstep( 0.0, 2.0 * px, -blade );
    col = mix( col, rod, on );
    float dc = 0.085 - cap;
    vec3  nut = famLight( fract( fh + 0.46 ), 0.4, 0.35 ) * ( 0.6 + 0.55 * dot( cap_v / 0.085, lamp ) );
    nut *= 1.0 - 0.7 * exp( -abs( cap - 0.045 ) / 0.006 );
    col = mix( col, nut * ( 0.12 + 0.88 * smoothstep( 0.0, 2.5 * px, dc ) ), smoothstep( -px, px, dc ) );
    finish( col );
}
