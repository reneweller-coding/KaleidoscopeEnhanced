#version 330 core
/*****************************************************************************\
 *                              ChaoticScatteringFractal.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CHAOTIC SCATTERING FRACTAL: three mirrored spheres touching a triangle -- a light ray that enters the gap
 *  between them may bounce from sphere to sphere many times before it escapes, and which way it leaves is chaotic:
 *  in the gaps the spheres show reflections of reflections of reflections, a fractal of ever smaller copies of the
 *  world.
 *
 *  The world is the photo, wrapped round like a sky; the spheres turn slowly and breathe apart and together.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the spheres' spacing (they nearly touch in quiet passages: the fractal deepens)
 *    audioPhase      -> the arrangement turns (integrated)
 *    audioKick       -> the deepest reflections flash (light)
 *
 *  Knobs: spheresP (three or four spheres), closeP (how close the camera is), tintP (each sphere's tint), hueP.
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
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float spheresP; ///< Spheres knob: three or four spheres, 0..1.
uniform float closeP;   ///< Close knob: how close the camera is, 0..1.
uniform float tintP;    ///< Tint knob, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    vec3  pc = imgLod( clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 ), 4.0 );
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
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

/**  The photo as a sky round the scene: a direction looks up a point on the photo (mirrored, so it has no seam).
 *
 * @param d  The direction (unit). (in)
 *
 * @return
 *   The sky's colour in that direction.
 **/
vec3 sky( vec3 d )
{
    // two photos round the horizon, one there and one back: nine tenths of that left a cut behind the camera, and the
    // spheres mirrored it into the picture
    vec2 uv = vec2( atan( d.z, d.x ) / 3.14159265, 0.9 * asin( clamp( d.y, -1.0, 1.0 ) ) / 1.5707963 ) + 0.5;
    return imgLod( uv, 0.8 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    int   n = 3 + int( clamp( spheresP, 0.0, 0.999 ) * 2.0 );
    float sp = 1.0 + 0.2 * clamp( audioSwell, 0.0, 1.0 ); // centre distance in sphere radii (1: touching)
    float spin = 0.08 * audioPhase + 0.03 * sceneTime;
    // the camera on the axis of the arrangement, looking at its centre
    float dist = 2.6 - 1.2 * clamp( closeP, 0.0, 1.0 );
    vec3  ro = vec3( 0.0, 0.0, dist );
    vec3  rd = normalize( vec3( p, -1.3 ) );
    vec3  c[4];
    float rr = 1.0;
    float R = n == 3 ? sp * 2.0 / 1.7320508 : sp * 1.4142136; // ring radius so neighbours are sp * 2 apart
    for ( int i = 0; i < 4; ++i )
    {
        float a = 6.2831853 * float( i ) / float( n ) + spin;
        c[i] = vec3( R * cos( a ), R * sin( a ), 0.0 ) * rr;
    }
    vec3  att = vec3( 1.0 );
    float bounces = 0.0;
    int   last_s = -1;
    for ( int b = 0; b < 12; ++b )
    {
        float t_best = 1e9;
        int   hit = -1;
        for ( int i = 0; i < 4; ++i )
        {
            if ( i >= n || i == last_s )
                continue;
            vec3  o = ro - c[i];
            float bq = dot( o, rd ), cq = dot( o, o ) - rr * rr, disc = bq * bq - cq;
            if ( disc > 0.0 )
            {
                float t = -bq - sqrt( disc );
                if ( t > 1e-4 && t < t_best )
                {
                    t_best = t;
                    hit = i;
                }
            }
        }
        if ( hit < 0 )
            break;
        ro += rd * t_best;
        vec3 nrm = normalize( ro - c[hit] );
        rd = reflect( rd, nrm );
        vec3 tint = mix( vec3( 1.0 ), imgPalette( float( hit ) / float( n ) + 0.03 * audioPhase ) * 1.4,
                         0.3 * clamp( tintP, 0.0, 1.0 ) );
        att *= 0.88 * tint;
        bounces += 1.0;
        last_s = hit;
    }
    vec3 col = sky( rd ) * att;
    col += imgPalette( 0.5 + 0.03 * audioPhase ) * smoothstep( 4.0, 9.0, bounces ) * 0.3
           * ( 0.4 + clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
