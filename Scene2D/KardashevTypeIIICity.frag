#version 330 core
/*****************************************************************************\
 *                              KardashevTypeIIICity.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KARDASHEV TYPE III CITY: a whole spiral galaxy turned into one machine.
 *
 *  The galaxy lies tilted in the frame -- golden bulge, blue arms with pink star-forming knots and dark dust lanes
 *  -- and over its disc a luminous network is woven from star to star, densest along the arms, packets of light
 *  running along its links from node to node.  The galaxy turns with slow, rigid majesty; the network hums with the
 *  music's light.
 *
 *    sceneAdvance  -> the galaxy's turn and the packets on the links: the music carries them (integrated; without
 *                     music they creep on sceneTime)
 *    audioSwell    -> the arms wind tighter while the music swells, more links of the network light up and it
 *                     brightens (slow)
 *    audioKick     -> the nodes flare (light only)
 *    audioChromaHue-> photo tint of the network
 *
 *  Per-activation variety:
 *    techP float density of the network (0.85..1.5)
 *    glowP float brightness of the packets (0.5..2.0)
 *    hueP float palette offset (0..6.28)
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
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform float techP; ///< Tech knob: density of the network (0.85..1.5).
uniform float glowP; ///< Glow / afterglow knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    vec3  pc = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
}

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
/**  Pseudo-random 2D vector (each 0..1) from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   Two pseudo-random numbers 0..1.
 **/
vec2 hash22( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.xx + p3.yz ) * p3.zy );
}
/**  Smooth 2D value noise, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float valueNoise2( vec2 p )
{
    vec2 i = floor( p ), f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( hash21( i ), hash21( i + vec2( 1.0, 0.0 ) ), f.x ),
                mix( hash21( i + vec2( 0.0, 1.0 ) ), hash21( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
/**  Fractal noise: octaves of value noise.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, about 0..1.
 **/
float fbm( vec2 p )
{
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 5; ++i )
    {
        v += a * valueNoise2( p );
        p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 2.1;
        a *= 0.5;
    }
    return v;
}

/**  Arm density at disc point g (disc coordinates, already rotated).
 *
 * @param g     The point in disc coordinates. (in)
 * @param wind  How tightly the arms wind (2.6 at rest). (in)
 *
 * @return
 *   The arm density, 0..1.
 **/
float arms( vec2 g, float wind )
{
    float r = length( g );
    float a = atan( g.y, g.x );
    float s = cos( 2.0 * ( a - log( r + 0.02 ) * wind ) );
    return smoothstep( 0.1, 1.0, s ) * smoothstep( 0.02, 0.15, r );
}

/**  Distance from a point to a line segment.
 *
 * @param p  The point. (in)
 * @param a  One end of the segment. (in)
 * @param b  The other end. (in)
 * @param h  Receives the parameter of the closest point, 0..1. (out)
 *
 * @return
 *   The distance.
 **/
float sdSeg( vec2 p, vec2 a, vec2 b, out float h )
{
    vec2 pa = p - a, ba = b - a;
    h = clamp( dot( pa, ba ) / dot( ba, ba ), 0.0, 1.0 );
    return length( pa - ba * h );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  uv = gl_FragCoord.xy / resolution;
    vec2  p = ( uv - 0.5 ) * vec2( aspect, 1.0 );
    float tp = ( techP > 0.01 ) ? techP : 1.0;
    float gp = ( glowP > 0.01 ) ? glowP : 1.0;
    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float kick = clamp( audioKick, 0.0, 1.0 );
    // The music carries the turn and the packets (sceneAdvance runs about 0.05 a second under music, 0 in silence);
    // the swell winds the arms (B2, 20.11.2026: the scene measured among the 5 % least reactive).
    float T = 0.5 * sceneTime + 6.0 * sceneAdvance;
    float wind = 2.6 + 0.9 * swell;

    // Background: faint distant galaxies and stars.
    vec3 col = vec3( 0.005, 0.006, 0.014 );
    {
        vec2 g = p * 60.0;
        vec2 gi = floor( g ), gf = fract( g );
        vec2 c = 0.2 + 0.6 * hash22( gi );
        col += vec3( 0.8, 0.85, 1.0 ) * smoothstep( 0.1, 0.0, length( gf - c ) ) * step( 0.96, hash21( gi + 3.0 ) )
               * 0.6;
    }

    // Into the disc plane: tilt (the disc is seen at ~60 degrees) and a
    // slow rigid turn.
    vec2  q = p - vec2( 0.02, 0.0 );
    float tilt_rot = 0.35;
    q = mat2( cos( tilt_rot ), -sin( tilt_rot ), sin( tilt_rot ), cos( tilt_rot ) ) * q;
    vec2  g = vec2( q.x, q.y / 0.5 ) / 0.95;
    float spin = -( 0.004 * sceneTime + 0.25 * sceneAdvance );
    g = mat2( cos( spin ), -sin( spin ), sin( spin ), cos( spin ) ) * g;
    float r = length( g );

    // The galaxy itself.
    float arm_d = arms( g + 0.06 * ( vec2( fbm( g * 4.0 ), fbm( g * 4.0 + 5.0 ) ) - 0.5 ), wind );
    float disc = exp( -r * 1.7 );
    float bulge = exp( -r * r * 40.0 );
    float dust = smoothstep( 0.35, 0.75, arms( g * 1.0 + vec2( 0.03, -0.02 ), wind ) ) * smoothstep( 0.08, 0.3, r )
                 * ( 0.5 + 0.5 * fbm( g * 9.0 ) );
    float clumps = pow( fbm( g * 14.0 ), 3.0 ) * 3.0;
    vec3  gal = vec3( 1.0, 0.85, 0.6 ) * bulge * 2.2
                + vec3( 0.55, 0.7, 1.0 ) * disc * ( 0.2 + 1.8 * arm_d * ( 0.6 + clumps ) )
                + vec3( 1.0, 0.45, 0.65 ) * disc * arm_d * smoothstep( 0.55, 0.9, fbm( g * 20.0 ) ) * 1.5;
    gal *= 1.0 - 0.75 * dust;
    col += gal * ( r < 1.6 ? 1.0 : 0.0 );

    // The network: a node per cell in the disc plane (star systems), linked
    // to its right and upper neighbours; links bright where the arms are.
    float cell_s = 13.0 * tp;
    vec2  gc = g * cell_s;
    vec2  gi = floor( gc );
    vec3  net_c = mix( vec3( 0.35, 0.95, 1.0 ), imgPalette( 0.55 + hue * 0.159 ), 0.3 );
    vec3  node_c = mix( vec3( 1.0, 0.8, 0.45 ), imgPalette( 0.1 + hue * 0.159 ), 0.25 );
    float net = 0.0, pk = 0.0, node = 0.0;
    // How much of the network is lit: half of the links in a quiet passage, nearly all while it swells.
    float link_at = 0.5 - 0.42 * swell;
    float node_at = 0.4 - 0.3 * swell;
    for ( int j = -1; j <= 1; ++j )
        for ( int i = -1; i <= 1; ++i )
        {
            vec2  c = gi + vec2( i, j );
            vec2  a = c + 0.2 + 0.6 * hash22( c );
            float ha = hash21( c + 7.7 );
            // Node.
            float dn = length( gc - a );
            node += exp( -dn * dn * 60.0 ) * smoothstep( node_at, node_at + 0.08, ha );
            // Links to the right and up neighbours (present or not by hash).
            for ( int k = 0; k < 2; ++k )
            {
                vec2  cb = c + ( ( k == 0 ) ? vec2( 1.0, 0.0 ) : vec2( 0.0, 1.0 ) );
                float lw = smoothstep( link_at, link_at + 0.1, hash21( c * 3.1 + float( k ) * 5.0 ) );
                if ( lw <= 0.0 )
                    continue;
                vec2  b = cb + 0.2 + 0.6 * hash22( cb );
                float h;
                float ds = sdSeg( gc, a, b, h );
                net += exp( -ds * 30.0 ) * lw;
                float pos = fract( T * 0.25 * ( 0.5 + hash21( c + float( k ) ) ) + hash21( c * 1.7 + float( k ) ) );
                pk += exp( -ds * 30.0 ) * exp( -pow( ( h - pos ) * 12.0, 2.0 ) ) * lw;
            }
        }
    // The network lives on the disc: dense along the arms, thin in between.
    float on_disc = smoothstep( 1.2, 0.7, r ) * ( 0.15 + 1.4 * arm_d + 0.6 * bulge );
    col += net_c * net * 0.22 * on_disc * ( 0.7 + 0.5 * swell );
    col += net_c * pk * 0.9 * gp * on_disc;
    col += node_c * node * 0.7 * on_disc * ( 0.8 + 1.2 * kick );

    col *= 0.9 + 0.2 * audioLevel;
    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
