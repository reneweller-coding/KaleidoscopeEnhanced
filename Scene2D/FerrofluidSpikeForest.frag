#version 330 core
/*****************************************************************************\
 *                              FerrofluidSpikeForest.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FERROFLUID SPIKE FOREST: 3D raymarched pool of magnetic liquid ferrofluid rising into sharp Rosensweig
 *  instability spikes under dynamic electromagnets.
 *
 *  Metallic liquid specular reflections, oily rainbow thin-film sheen, and photo projection.
 *
 *    audioSubBass -> pulls ferrofluid spikes up into tall sharp needles
 *    audioKick    -> triggers magnetic pulse shockwaves across the fluid pool
 *    audioCentroid-> shifts thin-film oil-slick iridescent colors
 *    audioSwell   -> undulates electromagnetic coil magnetic fields
 *
 *  Per-activation variety:
 *    spikeP   float Rosensweig spike height & sharpness     (0.5..2.2)
 *    ringP    float concentric magnetic mandala rings       (0.5..2.0)
 *    oilP     float rainbow thin-film iridescence           (0.5..2.0)
 *    hueP     float specular reflection color offset        (0..6.28)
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
uniform float audioSubBass;   ///< Sub-bass band level, 0..1.
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioMid;       ///< Mid band level, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioFlux;      ///< Spectral flux (how fast the spectrum changes), 0..1.

uniform float spikeP; ///< Spike knob: Rosensweig spike height & sharpness, 0.5..2.2.
uniform float ringP;  ///< Ring knob, 0..1.
uniform float oilP;   ///< Oil knob: rainbow thin-film iridescence, 0.5..2.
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

/**  IMG-PALETTE (house standard, replaces the generic cos-rainbow): colours come from a rotating arc in the CURRENT
 * slideshow image, so every activation inherits a fresh palette from the photos, and the arc follows the musical
 * key (chromaHue is circular-slewed = jump-free) with a slow advance drift.
 *
 * @param t  Position on the palette arc, 0..1 for one turn. (in)
 *
 * @return
 *   The palette colour (RGB).
 *
 * Valence shapes saturation toward the mood.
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

/**  Ferrofluid surface height function
 *
 * @param p    Position on the fluid. (in)
 * @param spk  Spike knob. (in)
 * @param rng  Range knob (how far the spikes spread). (in)
 *
 * @return
 *   The height of the fluid surface.
 **/
float ferroHeight( vec2 p, float spk, float rng )
{
    float r = length( p );
    float a = atan( p.y, p.x );

    float t = time * 0.4 + audioAdvance * 0.2;

    // Hexagonal / concentric Rosensweig magnetic spikes
    float rings = sin( r * 14.0 * rng - t * 2.0 );
    float petals = cos( a * 6.0 + sin( r * 8.0 ) );
    float spikes = max( rings * petals, 0.0 );
    // (03.12.2026: the frame follows the slow swell, V7d)

    // Height of spikes driven by sub-bass
    float spike_h = pow( spikes, 2.5 ) * ( 0.8 + 1.2 * audioSwell + 0.5 * audioSwell ) * spk;
    return spike_h * exp( -r * 0.6 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float spk = ( spikeP > 0.0 ) ? spikeP : 1.0;
    float rng = ( ringP > 0.0 ) ? ringP : 1.0;
    float oil = ( oilP > 0.0 ) ? oilP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;
    vec2 st = gl_FragCoord.xy / resolution;

    // Ray setup for 3D ferrofluid pool
    vec3 ro = vec3( 0.0, 1.8, -2.8 );
    vec3 rd = normalize( vec3( uv.x, uv.y - 0.35, 1.2 ) );

    // Raymarch onto the ferrofluid heightfield
    float t = 1.0;
    vec3  p = ro;
    bool  hit = false;

    for ( int i = 0; i < 60; ++i )
    {
        p = ro + rd * t;
        float h = ferroHeight( p.xz, spk, rng );
        float d = p.y - h;

        if ( d < 0.002 )
        {
            hit = true;
            break;
        }
        if ( t > 7.0 )
            break;
        t += max( d * 0.5, 0.01 );
    }

    vec3 col = vec3( 0.02, 0.02, 0.04 );

    if ( hit )
    {
        // Compute surface normal
        float eps = 0.005;
        float h_l = ferroHeight( p.xz - vec2( eps, 0.0 ), spk, rng );
        float h_r = ferroHeight( p.xz + vec2( eps, 0.0 ), spk, rng );
        float h_d = ferroHeight( p.xz - vec2( 0.0, eps ), spk, rng );
        float h_u = ferroHeight( p.xz + vec2( 0.0, eps ), spk, rng );
        vec3  n = normalize( vec3( h_l - h_r, 2.0 * eps, h_d - h_u ) );

        // Specular reflections on deep black oily liquid
        vec3  light_dir = normalize( vec3( 0.5, 1.0, -0.6 ) );
        vec3  ref = reflect( rd, n );
        float diff = max( dot( n, light_dir ), 0.0 ) * 0.3 + 0.1;
        float spec = pow( max( dot( ref, light_dir ), 0.0 ), 64.0 );

        // Reflected photo mapping
        vec2 ref_uv = 1.0 - abs( fract( 0.5 * ( ref.xy * 0.5 + 0.5 ) ) * 2.0 - 1.0 );
        vec3 photo = img( ref_uv );

        // Oil-slick thin-film iridescence.  The colour phase now also drifts
        // with radius, so the rainbow sheen forms concentric mandala bands
        // that follow the spike rings instead of a single flat tint.
        float cos_theta = max( dot( -rd, n ), 0.0 );
        vec3  oil_irid = imgPalette( ( ( 1.0 - cos_theta ) * 8.0 * oil
                                       + length( p.xz ) * 2.2 + audioCentroid * 3.0 )
                                     * 0.159 );

        // Deep glossy black ferrofluid body + sharp chrome specular highlights.
        // The iridescence used to be a pure Fresnel-edge effect (pow(...,3) is
        // near zero across most of a head-on surface), so almost the whole
        // pool read as flat black with colour only right at the silhouette.
        // A gentler falloff plus a small always-on floor spreads the rainbow
        // sheen across the visible spikes instead of just their rims.
        vec3  ferro_body = vec3( 0.03, 0.03, 0.04 );
        float irid_spread = 0.30 + 0.70 * pow( 1.0 - cos_theta, 1.6 );
        col = mix( ferro_body, photo, 0.3 ) * diff + oil_irid * irid_spread * 1.3 * oil;
        // (03.12.2026: the drums' light at 40 %, as in the scenes that write the factor first -- the recheck of the
        // catalogue bench)
        col += vec3( 1.0, 1.0, 1.0 ) * spec * ( 1.5 + audioKick * 1.2 );
    }
    else
    {
        col = img( st ) * 0.2;
    }

    if ( hue > 0.001 )
        col = hueRot( col, hue );

    fragColor = vec4( col, 1.0 );
}
