#version 330 core
/*****************************************************************************\
 *                              HurricaneEyeWall.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HURRICANE EYE WALL: standing in the eye.
 *
 *  All around, the stadium of the eyewall rises -- a tilted amphitheatre of cloud turning steadily on the scene
 *  clock -- and above, the calm blue sky.  The wall's height is the swell, lightning flickers in it on the kick,
 *  the sea below heaves with the bass, and the photo is the cloud texture of the wall.  Camera fixed, looking
 *  across the eye.
 *
 *  Audio Reactivity:
 *    sceneAdvance -> the wall's rotation (continuous)
 *    audioSwell   -> wall height (slow)
 *    audioKick    -> lightning in the wall (light)
 *    audioBass    -> the sea's light (light)
 *    audioLevel   -> brightness
 *
 *  Per-activation variety: radiusP, tiltP, hueP.
 *
 *  @author René Weller
 */
out vec4          fragColor;     ///< The pixel's colour (output).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneAdvance;   ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float sceneTime;      ///< Seconds since this scene was activated.
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.

uniform float radiusP; ///< Radius knob, 0..1.
uniform float tiltP;   ///< Tilt knob, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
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
        p = p * 2.03 + 5.0;
        a *= 0.5;
    }
    return v;
}

/**  Weight that closes atan's cut: 0 over most of the circle, 1 at a = pi.
 *
 * @param a  The angle, -pi..pi. (in)
 *
 * @return
 *   The weight, 0..1.
 *
 * A noise of an angle from atan() does not repeat after a turn and tears along the cut; mixed toward the same noise of
 * a - 2*pi near a = pi it meets, at the cut, exactly the value on the other side (17.10.2026).
 **/
float seamW( float a )
{
    return smoothstep( 2.5, 3.14159265, a );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float R = 6.0 + 4.0 * clamp( radiusP, 0.0, 1.0 );    // eye radius (world units)
    float tilt = 0.15 + 0.25 * clamp( tiltP, 0.0, 1.0 ); // the wall leans outward
    float wall_h = ( 5.0 + 5.0 * clamp( radiusP, 0.0, 1.0 ) ) * ( 0.7 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) );
    float rot = sceneAdvance * 0.12 + sceneTime * 0.06; // 0.06 (17.10.2026): the eye wall all but stood
    float bass = clamp( audioBass, 0.0, 1.0 );

    // Camera at the eye centre, 1.5 units above the sea, looking +z; a ray
    // per pixel: it hits the wall cylinder (radius R, leaning by tilt) or
    // the sea plane, or escapes to the sky above the wall.
    vec3 ro = vec3( 0.0, 1.5, 0.0 );
    vec3 rd = normalize( vec3( p.x, p.y, 1.1 ) );
    vec3 col;
    // Sea plane y = 0.
    float t_sea = ( rd.y < -1e-3 ) ? -ro.y / rd.y : 1e9;
    // Wall: a cone opening upward: radius(y) = R + tilt * y.  Solve
    // |xz(t)| = R + tilt * y(t) approximately by iteration.
    float t_wall = 1e9;
    {
        float t = R;
        for ( int i = 0; i < 6; ++i )
        {
            vec3  q = ro + rd * t;
            float rr = length( q.xz );
            float target = R + tilt * max( q.y, 0.0 );
            float f = rr - target;
            float df = dot( normalize( q.xz ), rd.xz ) - tilt * rd.y;
            t -= f / max( abs( df ), 0.2 ) * sign( df );
            t = max( t, 0.5 );
        }
        vec3 q = ro + rd * t;
        if ( q.y < wall_h && t > 0.5 )
            t_wall = t;
    }
    if ( t_sea < t_wall )
    {
        // The sea: dark, heaving swell lines, lit by the bass and the sky.
        vec3  q = ro + rd * t_sea;
        float swell_lines = 0.5 + 0.5 * sin( length( q.xz ) * 1.5 - sceneAdvance * 0.8 + fbm( q.xz * 0.3 ) * 4.0 );
        vec3  sea = mix( vec3( 0.05, 0.12, 0.18 ), vec3( 0.15, 0.3, 0.35 ), swell_lines * ( 0.4 + 0.6 * bass ) );
        sea += vec3( 0.3, 0.5, 0.6 ) * pow( swell_lines, 6.0 ) * bass * 0.4;
        float fog = 1.0 - exp( -t_sea * 0.05 );
        col = mix( sea, vec3( 0.5, 0.55, 0.6 ), fog * 0.6 );
    }
    else if ( t_wall < 1e8 )
    {
        // The wall: cloud texture (the photo) turning; lit from the top,
        // dark at the base; lightning on the kick.
        vec3  q = ro + rd * t_wall;
        float ang = atan( q.z, q.x ) + rot;
        vec2  wuv = vec2( ang / 6.2831853 * 3.0, q.y / wall_h );
        vec3  cloud = img( fract( wuv ) ) * 0.6 + 0.35;
        float bil = mix( fbm( vec2( ang * 3.0, q.y * 0.4 ) + vec2( 0.0, -sceneAdvance * 0.05 ) ),
                         fbm( vec2( ( ang - 6.2831853 ) * 3.0, q.y * 0.4 ) + vec2( 0.0, -sceneAdvance * 0.05 ) ),
                         seamW( ang ) );
        cloud *= 0.6 + 0.6 * bil;
        cloud = mix( cloud, cloud * imgPalette( hue * 0.159 + 0.6 ) * 1.5, 0.2 );
        float height_light = 0.25 + 0.75 * pow( q.y / wall_h, 0.7 );
        col = cloud * height_light;
        // Lightning: a localised branching flash (never the whole wall) on the kick.
        float bolt = pow( mix( fbm( vec2( ang * 6.0, q.y * 0.5 + sceneAdvance ) ),
                               fbm( vec2( ( ang - 6.2831853 ) * 6.0, q.y * 0.5 + sceneAdvance ) ),
                               seamW( ang ) ),
                          5.0 )
                     * 8.0;
        float sector = exp( -pow( sin( ang * 0.5 - sceneAdvance * 0.2 ), 2.0 ) * 12.0 );
        col += vec3( 1.0, 0.95, 0.9 ) * bolt * sector * audioKick * 0.5;
        float fog = 1.0 - exp( -t_wall * 0.03 );
        col = mix( col, vec3( 0.6, 0.65, 0.7 ), fog * 0.4 );
    }
    else
    {
        // The sky above the wall: calm blue, the sun.
        col = mix( vec3( 0.45, 0.65, 0.95 ), vec3( 0.8, 0.9, 1.0 ), smoothstep( 0.6, 0.0, rd.y ) );
        col += vec3( 1.0, 0.95, 0.85 ) * pow( max( dot( rd, normalize( vec3( 0.3, 0.8, 0.5 ) ) ), 0.0 ), 60.0 ) * 1.5;
    }
    col *= 0.75 + 0.5 * audioLevel;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
