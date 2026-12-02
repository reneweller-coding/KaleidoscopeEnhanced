#version 330 core
/*****************************************************************************\
 *                              BeyondTheEdge.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BEYOND THE EDGE: Looking past the absolute edge of the observable universe into the Cosmic Microwave Background
 *  and the true unknown.
 *
 *  The CMB ripples gently in ancient patterns, while audio kicks create massive, glowing anomalies that tear
 *  through the cosmic horizon.
 *
 *    audioAdvance -> slow panning across the cosmic horizon
 *    audioKick    -> massive, glowing anomalies piercing the CMB
 *    audioSwell   -> ambient brightness of the primordial radiation
 *    audioChromaHue-> palette offset for the CMB mapping
 *
 *  Per-activation variety:
 *    cmbP float contrast and detail of the cosmic microwave background (0.5..1.5)
 *    anomalyP float intensity of the unknown anomalies (0.5..2.0)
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

uniform float cmbP;     ///< Cmb knob: contrast and detail of the cosmic microwave background (0.5..1.5).
uniform float anomalyP; ///< Anomaly knob: intensity of the unknown anomalies (0.5..2.0).
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    for ( int i = 0; i < 6; ++i )
    {
        f += a * noise( p );
        p *= 2.0;
        a *= 0.5;
    }
    return f;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float cp = ( cmbP > 0.01 ? cmbP : 1.0 );
    float ap = ( anomalyP > 0.01 ? anomalyP : 1.0 );
    float hue = ( hueP > 0.01 ? hueP : 0.0 );

    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;

    // Zoom OUT far enough that the edge of the observable universe actually
    // fits on screen: before, the sphere overfilled the frame and the scene
    // read as flat noise wallpaper with no edge anywhere.
    uv *= 1.35;

    // Slow drift across the sky
    float drift = time * 0.05 + audioAdvance * 0.1;

    float dist = length( uv );
    vec3  col;

    if ( dist > 1.0 )
    {
        // THE VOID beyond the edge: near-black, with a faint breathing mist
        // so "outside" reads as a place, not as dead letterbox.
        float mist = fbm( vec3( uv * 2.0, drift * 0.6 ) );
        col = imgPalette( 0.72 ) * mist * 0.10 * smoothstep( 2.4, 1.02, dist );
    }
    else
    {
        // Spherical coordinates on the universe-sphere
        float z = sqrt( 1.0 - dist * dist );
        vec3  p3 = vec3( uv.x, uv.y, z );

        // Two-axis rotation so the poles travel too
        float rot = drift;
        mat2  rot_m = mat2( cos( rot ), -sin( rot ), sin( rot ), cos( rot ) );
        p3.xz = rot_m * p3.xz;
        float rot2 = drift * 0.37;
        p3.yz = mat2( cos( rot2 ), -sin( rot2 ), sin( rot2 ), cos( rot2 ) ) * p3.yz;

        // CMB with DOMAIN WARP: the flow-like curl patterns of the real map,
        // instead of the flat contour mush of plain fbm.
        vec3  warp = vec3( fbm( p3 * 2.0 + drift * 0.3 ),
                           fbm( p3 * 2.0 + 4.7 ),
                           fbm( p3 * 2.0 + 9.1 ) );
        float cmb_base = fbm( p3 * 3.0 + ( warp - 0.5 ) * 1.8 );
        float cmb_detail = fbm( p3 * 15.0 + ( warp - 0.5 ) * 2.5 );
        float cmb = mix( cmb_base, cmb_detail, 0.3 ) * cp;

        vec3 cmb_color = imgPalette( cmb * 0.8 + 0.1 );
        col = cmb_color * ( 0.35 + audioSwell * 0.3 );

        // Hot filaments: the brightest temperature ridges glow.
        float fil = smoothstep( 0.52, 0.72, cmb );
        col += imgPalette( 0.9 ) * fil * ( 0.35 + 0.5 * audioLevel );

        // Anomalies: persistent hotspot cells that IGNITE on kicks. The old
        // trigger resampled at 5 Hz (floor(time * 4.00)) and strobed; selection
        // now drifts on the slow clock, the envelope is the kick itself.
        vec3  cell_p = p3 * 4.0;
        vec3  i_cell = floor( cell_p );
        float cell_hash = hash11( i_cell.x * 12.3 + i_cell.y * 45.6 + i_cell.z * 78.9 );
        if ( cell_hash > 0.6 )
        {
            vec3  center = i_cell + vec3( 0.5 );
            float d_to_center = length( cell_p - center );
            // The selection blends into the next one instead of switching when floor( drift * 2 ) counts on, and
            // the ignition is half as strong (02.12.2026: cells lit or went dark in a frame when the count moved
            // during a kick, and every kick read as a jump in the jump screening).
            float sel = drift * 2.0;
            float trigger = mix( step( 0.5, hash11( cell_hash * 10.0 + floor( sel ) ) ),
                                 step( 0.5, hash11( cell_hash * 10.0 + floor( sel ) + 1.0 ) ),
                                 smoothstep( 0.0, 1.0, fract( sel ) ) );
            float flash = trigger * audioKick * 1.75 * ap;
            float fracture = fbm( p3 * 20.0 + drift * 3.0 );
            float mask = smoothstep( 0.45, 0.0, d_to_center ) * fracture;
            vec3  anomaly_col = imgPalette( 0.9 + audioCentroid * 0.1 );
            col += anomaly_col * mask * flash * ( 1.0 + audioSwell );
            col += anomaly_col * exp( -d_to_center * 5.0 ) * flash * 0.4;
        }
    }

    // THE EDGE itself: a luminous horizon ring on both sides of dist = 1,
    // breathing with the swell and flaring on kicks -- the scene's subject,
    // finally visible.
    float rim = exp( -abs( dist - 1.0 ) * ( 16.0 - 6.0 * audioSwell ) );
    col += imgPalette( 0.15 ) * rim * ( 0.4 + 0.5 * audioSwell + 0.6 * audioKick );

    if ( hue > 0.001 )
        col = hueRot( col, 0.2 * sin( hue ) );

    // Soft-knee exposure
    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
