#version 330 core
/*****************************************************************************\
 *                              BinaryStarSystem.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BINARY STAR SYSTEM: Two massive stars orbit each other in a close binary system, tearing stellar material from
 *  one another.
 *
 *  Solar flares and the shared plasma stream react violently to the beat.
 *
 *    audioAdvance -> camera orbit speed
 *    audioKick    -> intense solar flares and plasma bursts
 *    audioSwell   -> brightness of the stellar coronas
 *    audioChromaHue-> palette offset for the star types
 *
 *  Per-activation variety:
 *    distP float distance between the two stars (0.5..1.5)
 *    flareP float intensity of the solar flares (0.5..2.0)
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

uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioCentroid;  ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform float distP;  ///< Dist knob: distance between the two stars (0.5..1.5).
uniform float flareP; ///< Flare knob: intensity of the solar flares (0.5..2.0).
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
    vec3  pc = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
}

/**  Rotates a colour's hue by an angle (about the grey axis).
 *
 * @param c  The colour. (in)
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The colour with its hue turned.
 **/
vec3 hueRot( vec3 c, float a )
{
    vec3  k = vec3( 0.57735026919 );
    float cs = cos( a ), sn = sin( a );
    return c * cs + cross( k, c ) * sn + k * dot( k, c ) * ( 1.0 - cs );
}

/**  Pseudo-random number 0..1 from a float.
 *
 * @param n  The input value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash11( float n )
{
    return fract( sin( n * 127.1 ) * 43758.5453 );
}

/**  Smooth value noise.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float noise( vec3 p )
{
    vec3 i = floor( p );
    vec3 f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    float n = i.x + i.y * 57.0 + i.z * 113.0;
    return mix(
        mix( mix( hash11( n + 0.0 ), hash11( n + 1.0 ), f.x ),
             mix( hash11( n + 57.0 ), hash11( n + 58.0 ), f.x ), f.y ),
        mix( mix( hash11( n + 113.0 ), hash11( n + 114.0 ), f.x ),
             mix( hash11( n + 170.0 ), hash11( n + 171.0 ), f.x ), f.y ),
        f.z );
}

/**  Fractal noise: octaves of value noise.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, about 0..1.
 **/
float fbm( vec3 p )
{
    float f = 0.0, a = 0.5;
    for ( int i = 0; i < 5; ++i )
    {
        f += a * noise( p );
        p *= 2.0;
        a *= 0.5;
    }
    return f;
}

/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot( float a )
{
    float s = sin( a ), c = cos( a );
    return mat2( c, -s, s, c );
}

/**  Cheap 3D value noise + fbm for the background nebula wash.
 *
 * @param q  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float valueNoise3( vec3 q )
{
    vec3 i = floor( q ), f = fract( q );
    f = f * f * ( 3.0 - 2.0 * f );
    float n = dot( i, vec3( 1.0, 57.0, 113.0 ) );
    return mix( mix( mix( hash11( n ), hash11( n + 1.0 ), f.x ),
                     mix( hash11( n + 57.0 ), hash11( n + 58.0 ), f.x ), f.y ),
                mix( mix( hash11( n + 113.0 ), hash11( n + 114.0 ), f.x ),
                     mix( hash11( n + 170.0 ), hash11( n + 171.0 ), f.x ), f.y ),
                f.z );
}
/**  Fractal noise of three octaves, 0..1.
 *
 * @param q  The point. (in)
 *
 * @return
 *   The fractal noise value, 0..1.
 **/
float fbm3( vec3 q )
{
    float v = 0.0, a2 = 0.5;
    for ( int i = 0; i < 3; ++i )
    {
        v += a2 * valueNoise3( q );
        q *= 2.1;
        a2 *= 0.5;
    }
    return v;
}

/**  Function for a star surface (displaced sphere)
 *
 * @param p  The point. (in)
 * @param r  Radius of the star. (in)
 * @param t  Phase of the surface turbulence. (in)
 *
 * @return
 *   The signed distance (a bound where the shape has no exact one).
 **/
float sdStar( vec3 p, float r, float t )
{
    float d = length( p ) - r;
    // intense surface turbulence
    d += fbm( p * 5.0 - vec3( t ) ) * 0.1 * r;
    d += fbm( p * 2.0 + vec3( 0.0, t * 2.0, 0.0 ) ) * 0.05 * r;
    return d;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float sep = ( distP > 0.01 ? distP : 1.0 );
    float fp = ( flareP > 0.01 ? flareP : 1.0 );
    float hue = ( hueP > 0.01 ? hueP : 0.0 );

    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;

    float t = time * 0.2 + audioAdvance * 0.5;

    // Camera orbit
    vec3 ro = vec3( 5.0 * cos( t * 0.5 ), 1.0 * sin( t * 0.3 ), 5.0 * sin( t * 0.5 ) );
    vec3 ta = vec3( 0.0 );

    vec3 ww = normalize( ta - ro );
    vec3 uu = normalize( cross( ww, vec3( 0.0, 1.0, 0.0 ) ) );
    vec3 vv = cross( uu, ww );

    // Camera roll
    float roll = 0.1 * sin( t * 0.2 );
    vec2  ruv = mat2( cos( roll ), -sin( roll ), sin( roll ), cos( roll ) ) * uv;
    vec3  rd = normalize( ruv.x * uu + ruv.y * vv + 1.2 * ww );

    float d = 0.0;
    vec3  col = vec3( 0.0 );

    // Binary positions (orbiting each other)
    float orbit_speed = time * 0.5 + audioPhase;
    vec3  p1 = vec3( cos( orbit_speed ) * sep, 0.0, sin( orbit_speed ) * sep );
    vec3  p2 = vec3( -cos( orbit_speed ) * sep, 0.0, -sin( orbit_speed ) * sep );

    vec3 c1 = imgPalette( 0.1 + audioCentroid * 0.2 ); // Blue/white giant
    vec3 c2 = imgPalette( 0.8 + audioKick * 0.1 );     // Red/orange dwarf

    // Volumetric raymarching for the stars and plasma
    for ( int i = 0; i < 70; ++i )
    {
        vec3 p = ro + rd * d;

        // Star 1
        float d1 = sdStar( p - p1, 0.8, time * 0.5 );
        // Star 2
        float d2 = sdStar( p - p2, 0.6, time * 0.8 );

        // Plasma bridge connecting them
        float line_dist = length( cross( p - p1, p2 - p1 ) ) / length( p2 - p1 );
        float along_line = dot( p - p1, p2 - p1 ) / length( p2 - p1 );
        float plasma = 1e10;

        if ( along_line > 0.0 && along_line < length( p2 - p1 ) )
        {
            plasma = line_dist - 0.2;
            plasma += fbm( p * 3.0 - vec3( time * 2.0 ) ) * 0.3; // turbulent flow
        }

        float ds = min( min( d1, d2 ), plasma );

        // Soft rendering of the surfaces and plasma
        if ( ds < 0.1 )
        {
            float alpha = ( 0.1 - ds ) * 10.0;

            // Influence blending
            float w1 = 1.0 / ( length( p - p1 ) + 0.1 );
            float w2 = 1.0 / ( length( p - p2 ) + 0.1 );
            vec3  local_col = mix( c1, c2, w2 / ( w1 + w2 ) );

            // Solar flares triggering on kick
            // the selection fades into the next one over the interval instead of switching in a frame (the jump
            // screening of 02.12.2026)
            float sel = time * 4.00;
            float flare = mix( step( 0.9, hash11( floor( p.x * 5.0 ) + floor( sel ) ) ),
                               step( 0.9, hash11( floor( p.x * 5.0 ) + floor( sel ) + 1.0 ) ),
                               smoothstep( 0.0, 1.0, fract( sel ) ) );
            local_col *= 1.0 + flare * audioKick * 3.0 * fp;

            // Core brightness
            local_col *= 1.5 + audioSwell * 2.0;

            col += local_col * alpha * 0.1;
        }

        // Coronal glow (volumetric)
        float glow1 = exp( -length( p - p1 ) * 1.5 );
        float glow2 = exp( -length( p - p2 ) * 2.0 );
        col += c1 * glow1 * ( 0.02 + audioSwell * 0.05 );
        col += c2 * glow2 * ( 0.02 + audioSwell * 0.05 );

        d += max( 0.05, ds * 0.8 );
        if ( d > 10.0 )
            break;
    }

    // Background: a soft palette nebula wash behind everything, then three
    // parallax star layers with per-star twinkle and a few diffraction-cross
    // sparklers -- the old two sparse dim layers read as empty black.
    float nb = fbm3( rd * 2.0 + vec3( 0.0, 0.0, time * 0.02 ) );
    col += imgPalette( 0.35 + nb * 0.3 ) * nb * nb * 0.16 * ( 0.6 + 0.4 * audioSwell );

    vec3 bg_col = vec3( 0.0 );
    for ( int i = 0; i < 3; ++i )
    {
        float sc = 40.0 + 45.0 * float( i );
        vec3  st = rd * sc;
        vec3  cell = floor( st );
        vec3  f = fract( st ) - 0.5;
        // hash11(dot(...)) squares the sin argument into the ~1e6 range where
        // GPU sin() precision collapses and the 'random' field degenerates --
        // the starfield vanished. The classic direct fract(sin(dot)) stays
        // in a sane range.
        float h = fract( sin( dot( cell, vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 );
        if ( h > 0.90 )
        {
            float tw = 0.65 + 0.35 * sin( time * ( 1.5 + 3.0 * fract( h * 7.0 ) ) + h * 40.0 );
            float b2 = exp( -dot( f, f ) * ( 150.0 + 130.0 * fract( h * 13.0 ) ) );
            vec3  scol = mix( mix( c1, c2, fract( h * 5.0 ) ), vec3( 1.0 ), 0.45 );
            if ( h > 0.985 )
            {
                // bright sparkler: diffraction cross
                b2 += ( exp( -( abs( f.x ) + 8.0 * abs( f.y ) ) * 30.0 )
                        + exp( -( abs( f.y ) + 8.0 * abs( f.x ) ) * 30.0 ) )
                      * 0.4;
                scol = mix( scol, vec3( 1.0 ), 0.5 );
            }
            bg_col += scol * b2 * tw;
        }
    }
    col += bg_col * ( 1.3 + audioSwell * 0.7 );

    if ( hue > 0.001 )
        col = hueRot( col, 0.2 * sin( hue ) );

    // Soft-knee exposure
    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
