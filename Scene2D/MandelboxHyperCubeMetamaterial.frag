#version 330 core
/*****************************************************************************\
 *                              MandelboxHyperCubeMetamaterial.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MANDELBOX HYPERCUBE METAMATERIAL: Raymarched 3D Mandelbox fractal generating infinite metallic
 *  cyber-architectural megastructures.
 *
 *  Recursive box folds, sphere folds, scale inversions, neon edge lighting, and continuous multi-planar photo
 *  texture reflections.
 *
 *    audioAdvance -> navigates camera through Mandelbox corridors
 *    audioKick    -> flashes neon edge channels and metallic specular reflections
 *    audioBass    -> pulses Mandelbox scale factor & box folding boundaries
 *    audioChromaHue-> shifts cybernetic architectural color grading
 *
 *  Per-activation variety:
 *    scaleP float Mandelbox scale factor (1.5..3.0)
 *    foldP  float box folding limit threshold (0.5..2.0)
 *    speedP float camera traversal velocity   (0.5..2.0)
 *    hueP   float neon palette hue offset     (0..6.28)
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
uniform float audioSubBass;   ///< Sub-bass band level, 0..1.
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioMid;       ///< Mid band level, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioFlux;      ///< Spectral flux (how fast the spectrum changes), 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform float scaleP; ///< Scale knob.
uniform float foldP;  ///< Fold knob, 0..1.
uniform float speedP; ///< Speed knob, 0..1.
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

/**  3D Mandelbox Distance Estimator
 *
 * @param p     The point. (in)
 * @param scl   Scale of the box. (in)
 * @param fld   Folding limit. (in)
 * @param trap  Receives the orbit trap. (out)
 *
 * @return
 *   The distance estimate.
 **/
float mandelboxSDF( vec3 p, float scl, float fld, out float trap )
{
    vec3  offset = p;
    float dr = 1.0;
    float r_min2 = 0.25;
    float r_max2 = 1.0;
    trap = 1e5;

    for ( int i = 0; i < 7; ++i )
    {
        // Box fold: clamp(p, -limit, limit) * 2 - p
        p = clamp( p, -fld, fld ) * 2.0 - p;

        // Sphere fold
        float r2 = dot( p, p );
        trap = min( trap, abs( p.x * p.y ) );

        if ( r2 < r_min2 )
        {
            float factor = ( r_max2 / r_min2 );
            p *= factor;
            dr *= factor;
        }
        else if ( r2 < r_max2 )
        {
            float factor = ( r_max2 / r2 );
            p *= factor;
            dr *= factor;
        }

        p = p * scl + offset;
        dr = dr * abs( scl ) + 1.0;
    }

    return length( p ) / abs( dr );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float scl = ( scaleP > 0.0 ) ? scaleP : 2.0;
    float fld = ( foldP > 0.0 ) ? foldP : 1.0;
    float spd = ( speedP > 0.0 ) ? speedP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;
    vec2 st = gl_FragCoord.xy / resolution;

    float t = time * 0.18 * spd + audioAdvance * 0.12; // ruhigerer Orbit

    // Camera setup
    // USER-FEEDBACK: the old fly-through sat INSIDE the solid core (flat
    // brown wall).  Orbit outside, looking at the metamaterial lattice.
    // The orbit stays outside the box's corners -- its half-size is 2 fold (s + 1) / (s - 1) for the scale s, and
    // scaleP follows the swell down to 1.5, where the box reaches 10 and the orbit's 7.5 ran through it (the frame a
    // flat colour, then the far side at once; the recheck of the catalogue bench, 03.12.2026) -- and the lens and the
    // march grow with it, so the box fills the frame as before.
    float box = 2.0 * fld * ( scl + 1.0 ) / max( scl - 1.0, 0.25 );
    float orbit = max( 7.5, 1.9 * box ), k_o = orbit / 7.5;
    vec3  ro = vec3( sin( t * 0.3 ) * orbit, 2.6 * k_o * sin( t * 0.21 ), cos( t * 0.3 ) * orbit );
    vec3  ww = normalize( -ro );
    vec3  uu = normalize( cross( ww, vec3( 0.0, 1.0, 0.0 ) ) );
    vec3  vv = cross( uu, ww );
    vec3  rd = normalize( uv.x * uu + uv.y * vv + 1.25 * k_o * ww ); // Kick-FOV-Pumpen raus

    float d_o = 0.0;
    float hit_dist = -1.0;
    float trap_min = 1e5;
    vec3  hit_p = vec3( 0.0 ); // guarded by hit_dist, but the compiler cannot see that

    for ( int i = 0; i < 48; ++i )
    {
        vec3  p = ro + rd * d_o;
        float cur_trap;
        float d_s = mandelboxSDF( p, scl, fld, cur_trap );
        trap_min = min( trap_min, cur_trap );

        if ( d_s < 0.003 )
        {
            hit_dist = d_o;
            hit_p = p;
            break;
        }
        if ( d_o > 22.0 * k_o )
            break;
        d_o += d_s * 0.65;
    }

    // Orbit-trap aura for miss rays: the box's energy field fills the frame
    // instead of near-black (metric scan: luma 8, saturation 0 -- most rays
    // miss the thin metamaterial lattice).
    vec3 col = vec3( 0.02, 0.03, 0.06 );
    vec3 aura = imgPalette( ( trap_min * 7.0 + audioPhase ) * 0.159 + 0.05 )
                * exp( -trap_min * 1.8 ) * ( 0.5 + 0.5 * audioLevel );
    col += aura * 0.8;

    if ( hit_dist > 0.0 )
    {
        vec2  e = vec2( 0.005, 0.0 );
        float t_u;
        vec3  n = normalize( vec3(
            mandelboxSDF( hit_p + e.xyy, scl, fld, t_u ) - mandelboxSDF( hit_p - e.xyy, scl, fld, t_u ),
            mandelboxSDF( hit_p + e.yxy, scl, fld, t_u ) - mandelboxSDF( hit_p - e.yxy, scl, fld, t_u ),
            mandelboxSDF( hit_p + e.yyx, scl, fld, t_u ) - mandelboxSDF( hit_p - e.yyx, scl, fld, t_u ) ) );

        vec3  light_dir = normalize( vec3( 0.5, 0.9, -0.6 ) );
        float diff = max( dot( n, light_dir ), 0.0 );
        float spec = pow( max( dot( reflect( -light_dir, n ), -rd ), 0.0 ), 32.0 );

        // Photo mapping from normal and world coords
        vec2 photo_uv = 1.0 - abs( fract( 0.5 * ( vec2( dot( hit_p.xy, n.yx ) * 0.1, hit_p.z * 0.1 ) ) ) * 2.0 - 1.0 );
        vec3 photo = img( photo_uv );

        // Cyberpunk neon architecture palette
        vec3 cyber = imgPalette( ( trap_min * 10.0 + audioPhase ) * 0.159 );

        col = mix( photo * 0.85, cyber, 0.45 );
        col = col * ( 0.35 + 0.65 * diff ) + spec * vec3( 1.0, 0.95, 0.85 );

        // Neon edge line glow
        float edge = smoothstep( 0.05, 0.01, abs( dot( n, normalize( hit_p ) ) ) );
        // (03.12.2026: the drums' light at 40 %, the catalogue bench counted it as flicker or a jump)
        col += edge * vec3( 0.1, 0.9, 1.0 ) * ( 1.2 + audioKick * 1.0 );

        // Distance fog
        col = mix( col, vec3( 0.02, 0.03, 0.07 ), 1.0 - exp( -hit_dist * 0.15 / k_o ) );
    }

    // A veil as the eye nears a wall, should the orbit still meet one (the bound above is an estimate).
    float t_c;
    float d_cam = mandelboxSDF( ro, scl, fld, t_c );
    vec3  veil = vec3( 0.02, 0.03, 0.06 ) + imgPalette( 0.3 + 0.02 * t ) * 0.12;
    col = mix( col, veil, 1.0 - smoothstep( 0.06, 0.5, d_cam ) );

    if ( audioChromaHue != 0.0 )
        if ( hue > 0.001 )
            col = hueRot( col, hue );

    fragColor = vec4( col, 1.0 );
}
