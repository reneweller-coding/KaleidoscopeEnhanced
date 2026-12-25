#version 330 core
/*****************************************************************************\
 *                              CalabiYauManifold.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CALABI-YAU MANIFOLD: 3D raymarched projection of a 6-dimensional Calabi-Yau Kähler manifold (quintic threefold
 *  z1^5 + z2^5 + z3^5 + z4^5 + z5^5 = 0) with audio-reactive topological genus morphing and iridescent metallic
 *  highlights.
 *
 *    audioPhase   -> rotates 6D slicing angle into 3D Euclidean space
 *    audioKick    -> flashes Ricci-flat curvature metric energy pulses
 *    audioCentroid-> morphs complex moduli parameters
 *    audioSwell   -> expands manifold genus chambers
 *
 *  Per-activation variety:
 *    genusP   float topological complexity parameter        (0.5..2.0)
 *    zoomP    float camera viewing distance                 (0.5..1.8)
 *    glowP    float manifold internal glow intensity        (0.5..2.2)
 *    hueP     float color spectrum phase offset             (0..6.28)
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioPhase;    ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioAdvance;  ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                             ///< backwards).
uniform float sceneAdvance;  ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float sceneTime;     ///< Seconds since this scene was activated.
uniform float audioSwell;    ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;    ///< Overall loudness, 0..1.
uniform float audioKick;     ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioCentroid; ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioValence;  ///< Mood valence: 0 dark .. 1 bright.
uniform float audioSubBass;  ///< Sub-bass band level, 0..1.
uniform float audioBass;     ///< Bass band level, 0..1.
uniform float audioMid;      ///< Mid band level, 0..1.
uniform float audioHigh;     ///< High band level, 0..1.
uniform float audioFlux;     ///< Spectral flux (how fast the spectrum changes), 0..1.

uniform float genusP; ///< Genus knob: topological complexity parameter, 0.5..2.
uniform float zoomP;  ///< Zoom knob, 0..1.
uniform float glowP;  ///< Glow / afterglow knob, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.


uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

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


/**  IMG-PALETTE (house standard): colours come from a rotating arc in the CURRENT slideshow image, so every
 * activation inherits a fresh palette from the photos; the arc follows the musical key (audioChromaHue is circular-
 * slewed = jump-free) with a slow advance drift, valence shapes saturation.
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

/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot2D( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
}

/**  6D Calabi-Yau cross-section distance function
 *
 * @param p           The point. (in)
 * @param gen         Genus knob. (in)
 * @param genusField  Receives the field value (for colouring). (out)
 *
 * @return
 *   The distance to the nearest surface.
 **/
float mapCalabiYau( vec3 p, float gen, out float genusField )
{
    float t = sceneTime * 0.3 + sceneAdvance * 0.2;

    // Complex coordinates z1, z2, z3
    float r = length( p );
    float theta = atan( p.y, p.x );
    float phi = acos( clamp( p.z / max( r, 0.001 ), -1.0, 1.0 ) );

    // Quintic threefold 6D hypersurface harmonics
    float n = 5.0 * gen;
    // (whole counts round the axis, one melting into the next: a broken one did not meet itself behind)
    float n0 = floor( n );
    float around = mix( cos( n0 * theta ), cos( ( n0 + 1.0 ) * theta ), smoothstep( 0.0, 1.0, n - n0 ) );
    float harmonic1 = around * sin( n * phi + t );
    float harmonic2 = sin( 3.0 * theta - t * 1.5 ) * cos( 4.0 * phi );
    float harmonic3 = cos( theta * 2.0 + phi * 3.0 + audioPhase );

    genusField = harmonic1 * 0.5 + harmonic2 * 0.3 + harmonic3 * 0.2;

    float surface = abs( r - ( 1.4 + 0.35 * genusField * ( 0.8 + 0.4 * audioSwell ) ) ) - 0.03;
    return surface * 0.6;
}

// Its flight runs on the scene clocks (sceneTime, sceneAdvance): on `time` and `audioAdvance`, counted since the
// program started, a run with the clocks a day ahead found it collapsed (17.10.2026).
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float gen = ( genusP > 0.0 ) ? genusP : 1.0;
    float zm = ( zoomP > 0.0 ) ? zoomP : 1.0;
    float glw = ( glowP > 0.0 ) ? glowP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;
    vec2 st = gl_FragCoord.xy / resolution;

    float t = sceneTime * 0.25 + sceneAdvance * 0.15;
    vec3  ro = vec3( sin( t ) * 3.0, 1.2 * cos( t * 0.7 ), cos( t ) * 3.0 ) / zm;
    vec3  ta = vec3( 0.0, 0.0, 0.0 );

    vec3 ww = normalize( ta - ro );
    vec3 uu = normalize( cross( ww, vec3( 0.0, 1.0, 0.0 ) ) );
    vec3 vv = cross( uu, ww );
    vec3 rd = normalize( uv.x * uu + uv.y * vv + 1.4 * ww );

    float total_dist = 0.0;
    float g_field = 0.0;
    float glow = 0.0;
    bool  hit = false;

    for ( int i = 0; i < 72; ++i )
    {
        vec3  p = ro + rd * total_dist;
        float d = mapCalabiYau( p, gen, g_field );

        glow += exp( -max( d, 0.0 ) * 16.0 ) * ( 0.018 * glw );

        if ( d < 0.002 )
        {
            hit = true;
            break;
        }
        if ( total_dist > 8.0 )
            break;
        total_dist += max( d * 0.6, 0.005 );
    }

    vec3 col = vec3( 0.01, 0.02, 0.05 );

    if ( hit )
    {
        vec3 p = ro + rd * total_dist;

        // Surface normal
        float dummy_g;
        float eps = 0.003;
        vec3  n = normalize( vec3( mapCalabiYau( p + vec3( eps, 0.0, 0.0 ), gen, dummy_g )
                                       - mapCalabiYau( p - vec3( eps, 0.0, 0.0 ), gen, dummy_g ),
                                   mapCalabiYau( p + vec3( 0.0, eps, 0.0 ), gen, dummy_g )
                                       - mapCalabiYau( p - vec3( 0.0, eps, 0.0 ), gen, dummy_g ),
                                   mapCalabiYau( p + vec3( 0.0, 0.0, eps ), gen, dummy_g )
                                       - mapCalabiYau( p - vec3( 0.0, 0.0, eps ), gen, dummy_g ) ) );

        // Ricci-flat specular iridescence
        vec3  light = normalize( vec3( 0.8, 1.0, -0.6 ) );
        float diff = max( dot( n, light ), 0.0 );
        float spec = pow( max( dot( reflect( rd, n ), light ), 0.0 ), 32.0 );

        // Photo texture mapped to manifold coordinates
        // (there and back, round the turn and along: neither the photo's edges nor the angle's jump shows)
        vec2 photo_uv = abs( fract( vec2( atan( p.y, p.x ) * 0.31830989, p.z * 0.25 + 0.25 ) ) * 2.0 - 1.0 );
        vec3 photo = img( photo_uv );

        vec3 manifold_color = imgPalette( ( g_field * 8.0 + audioCentroid * 3.0 ) * 0.159 );
        col = mix( manifold_color, photo, 0.35 ) * ( diff * 0.8 + 0.2 );
        // (03.12.2026: the drums' light at 40 %, the catalogue bench counted it as flicker or a jump)
        // (03.12.2026: the drums' light at 40 % here and on the glow, the catalogue bench counted the rim lit for
        // three frames on a kick as flicker)
        col += vec3( 1.0, 0.95, 0.8 ) * spec * ( 1.5 + audioKick * 0.5 );
    }

    // Add internal energy glow
    vec3 glow_col = imgPalette( 0.45 + 0.20 * sin( sceneTime * 2.0 ) );
    // (03.12.2026: the drums' light at 40 %, the catalogue bench counted it as flicker or a jump)
    col += glow_col * glow * ( 1.0 + audioKick * 0.4 );

    if ( hue > 0.001 )
        col = hueRot( col, hue );

    fragColor = vec4( col, 1.0 );
}
