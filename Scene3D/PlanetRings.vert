#version 330 core
/*****************************************************************************\
 *                              PlanetRings.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to PlanetRings.frag -- see that file's header for this scene's description.
 *
 *  @author René Weller
 */
// PlanetRings.vert — a pointillist gas giant with particle rings and a far
// starfield.  The rings orbit Kepler-style (inner faster), a kick sends a
// density wave rolling outward through the rings, the bass wobbles them,
// and the swell pulls the orbiting camera closer.

in vec4 attrA; ///< Vertex attribute A (meaning per geometry kind, see the stage's header; e.g. position or u/v and an
               ///< index).
in vec4 attrB; ///< Vertex attribute B (meaning per geometry kind; e.g. normal or per-element seeds).

uniform mat4  projM;      ///< Projection matrix.
uniform float eyeOff;     ///< Stereo eye offset (0 in mono).
uniform float time;       ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform vec2  resolution; ///< Size of the render target in pixels.

uniform float audioPhase;         ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioAdvance;       ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                  ///< backwards).
uniform float     audioBass;      ///< Bass band level, 0..1.
uniform float     audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float     audioBeatPhase; ///< Position within the current beat, 0..1.
uniform float     audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float     audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float     audioCentroid;  ///< Spectral centroid (brightness of the sound), 0..1.
uniform float     audioDrop;      ///< Drop envelope: high after a detected drop, decaying.
uniform sampler2D tex0;           ///< The current photo.
uniform sampler2D tex1;           ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation;  ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform float     audioValence;   ///< Mood valence: 0 dark .. 1 bright.

out vec4 vCol; ///< Colour (from the vertex stage).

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


/**  House tint: bend a colour toward the photo palette while keeping its luminance -- the identity look survives,
 * only the hue follows the photos.
 *
 * @param c  The colour. (in)
 * @param t  Position on the palette, 0..1. (in)
 * @param k  Strength of the tint, 0..1. (in)
 *
 * @return
 *   The tinted colour.
 **/
vec3 palTint( vec3 c, float t, float k )
{
    vec3 tp = imgPalette( t );
    tp *= dot( c, vec3( 0.3333 ) ) / max( dot( tp, vec3( 0.3333 ) ), 1e-3 );
    return mix( c, tp, k );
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float r1 = attrB.x, r2 = attrB.y, r3 = attrB.z, r4 = attrB.w;

    vec3  world;
    vec3  col;
    float base_size;

    if ( r1 < 0.10 )
    {
        // ---- Planet body: points on a sphere, day-side lit, banded. ----
        float th = r2 * 6.2831853;
        float ph = acos( 2.0 * r3 - 1.0 );
        vec3  n = vec3( sin( ph ) * cos( th ), cos( ph ), sin( ph ) * sin( th ) );
        float ra = time * 0.03 + audioPhase * 0.05; // slow spin
        n.xz = mat2( cos( ra ), -sin( ra ), sin( ra ), cos( ra ) ) * n.xz;
        world = n * 8.0;
        float lit = clamp( dot( n, normalize( vec3( 1.0, 0.4, 0.6 ) ) ), 0.05, 1.0 );
        float band = 0.5 + 0.5 * sin( ph * 11.0 + sin( th * 3.0 + ra ) * 0.4 );
        col = palTint( mix( vec3( 0.85, 0.55, 0.30 ), vec3( 0.95, 0.85, 0.65 ), band ), 0.20 * band, 0.18 );
        col = col * lit * 1.7;
        base_size = 110.0;
    }
    else if ( r1 < 0.80 )
    {
        // ---- Rings: Kepler orbits, kick density wave, bass wobble. ----
        float rad = 13.0 + 13.0 * pow( r2, 1.4 );
        float om = 9.0 * pow( rad, -1.5 );
        float ang = r4 * 6.2831853 + ( time + audioPhase * 1.5 ) * om * 2.0;
        // (the wobble with the swell: on the bass the whole ring plane heaved with every note, 02.12.2026)
        float y = ( r3 - 0.5 ) * 0.5
                  + sin( ang * 2.0 + time * 0.2 ) * 0.35 * clamp( audioSwell, 0.0, 1.0 );
        world = vec3( cos( ang ) * rad, y, sin( ang ) * rad );
        // The density wave fades in at the inner edge and out at the outer one: at full strength at both ends it
        // left the rim and stood at the inner edge from one frame to the next, once a beat (02.12.2026).
        float wave = exp( -abs( rad - ( 14.0 + audioBeatPhase * 12.0 ) ) * 0.5 )
                     * audioKick
                     * smoothstep( 0.0, 0.12, audioBeatPhase ) * ( 1.0 - smoothstep( 0.8, 1.0, audioBeatPhase ) );
        float gap = smoothstep( 0.02, 0.10, abs( r2 - 0.55 ) ); // Cassini gap
        col = hueRot( vec3( 0.75, 0.65, 0.55 ), audioChromaHue * 0.6 + r2 * 0.5 )
              * ( 0.45 + 0.6 * r3 ) * gap * ( 1.0 + 2.2 * wave + 1.2 * audioDrop );
        base_size = 80.0;
    }
    else
    {
        // ---- Far starfield sphere. ----
        float th = r2 * 6.2831853;
        float ph = acos( 2.0 * r3 - 1.0 );
        world = vec3( sin( ph ) * cos( th ), cos( ph ), sin( ph ) * sin( th ) ) * 130.0;
        col = vec3( 0.7, 0.75, 0.9 ) * ( 0.25 + 0.55 * r4 );
        base_size = 40.0;
    }

    // Orbiting camera with a gentle inclination swing; swell pulls closer.
    float ca = time * 0.045 + audioAdvance * 0.08;
    float cr = 46.0 - 8.0 * audioSwell;
    vec3  cam = vec3( cos( ca ) * cr, 12.0 + 8.0 * sin( time * 0.04 ), sin( ca ) * cr );
    vec3  fwd = normalize( -cam );
    vec3  rgt = normalize( cross( fwd, vec3( 0.0, 1.0, 0.0 ) ) );
    vec3  up = cross( rgt, fwd );
    vec3  rel = world - cam;
    vec3  vp = vec3( dot( rel, rgt ), dot( rel, up ), dot( rel, fwd ) );

    vp.x -= eyeOff;
    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.04 * gl_Position.w;
    if ( vp.z < 0.4 )
        gl_Position = vec4( 0.0, 0.0, -3.0, 1.0 );

    float px = resolution.y / 1080.0;
    float dist = max( vp.z, 0.5 );
    gl_PointSize = clamp( base_size * ( 0.9 + 0.7 * r4 ) * px / dist, 1.5, 47.4 * px ); // sprite sweep 2026-08-22:
                                                                                        // measured luma 0.042, area
                                                                                        // x3.3

    col *= 0.75 + 0.5 * audioCentroid;
    vCol = vec4( col * 2.4, 1.0 );
}
