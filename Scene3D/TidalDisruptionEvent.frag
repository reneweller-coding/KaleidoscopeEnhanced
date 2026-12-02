#version 330 core
/*****************************************************************************\
 *                              TidalDisruptionEvent.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Fragment stage for TidalDisruptionEvent: soft star particles, the black hole as a shadow disc with a photon ring
 *  that glows with the bass, and a deep-space sky with round stars.
 *
 *  Audio Reactivity: audioKick flashes the particles; audioBass glows the
 *                    photon ring; audioDrop floods the ring (the tearing).
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).
in vec4  vColor;    ///< Color (from the vertex stage).
in vec2  vTexCoord; ///< Texture coordinate (from the vertex stage).
in float vDepth;    ///< Depth (from the vertex stage).
in float vKind;     ///< Element kind (from the vertex stage).
in float vSpeed;    ///< Speed (from the vertex stage).

uniform sampler2D tex0;           ///< The current photo.
uniform sampler2D tex1;           ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation;  ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform float     audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float     audioBass;      ///< Bass band level, 0..1.
uniform float     audioDrop;      ///< Drop envelope: high after a detected drop, decaying.
uniform float     audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float     audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                  ///< backwards).
uniform float audioValence;       ///< Mood valence: 0 dark .. 1 bright.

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec3 col;
    if ( vKind < 0.0 )
    {
        vec3  deep = imgPalette( 0.55 ) * 0.04;
        vec2  su = vTexCoord * vec2( 240.0, 140.0 );
        vec2  cell = floor( su );
        vec2  f = fract( su ) - 0.5;
        float hs = fract( sin( dot( cell, vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
        vec2  off = vec2( fract( hs * 57.0 ), fract( hs * 113.0 ) ) - 0.5;
        float star = smoothstep( 0.14, 0.02, length( f - off * 0.6 ) ) * step( 0.985, hs )
                     * ( 0.5 + 0.5 * fract( hs * 31.0 ) );
        col = deep + vec3( star );
    }
    else if ( vKind > 1.5 )
    {
        // The hole: black inside the shadow, a thin photon ring outside.
        vec2  d = vTexCoord - 0.5;
        float r = length( d ) * 2.0;
        float ring = exp( -abs( r - 0.42 ) * 30.0 );
        float halo = exp( -max( r - 0.42, 0.0 ) * 6.0 ) * 0.3;
        float a = smoothstep( 0.35, 0.4, r );
        if ( r > 0.95 )
            discard;
        vec3 ring_col = imgPalette( 0.9 ) * 1.6 + vec3( 0.3, 0.2, 0.1 );
        col = ring_col * ( ring * ( 0.6 + 1.2 * audioBass + 2.0 * clamp( audioDrop, 0.0, 1.0 ) ) + halo ) * a;
        if ( r < 0.38 )
            col = vec3( 0.0 );
    }
    else
    {
        vec2  d = vTexCoord - 0.5;
        float r = length( d ) * 2.0;
        float a = exp( -r * r * 4.0 ) - 0.02;
        if ( a < 0.04 )
            discard;
        col = vColor.rgb * a * ( 1.6 + 0.8 * audioKick );
        col *= clamp( 1.5 - vDepth * 0.06, 0.35, 1.0 );
    }
    // x2.50 (17.10.2026): the screen showed 0.010 of full brightness on the average, after the auto exposure.
    vec3 cat_tone = max( col * 2.5, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
