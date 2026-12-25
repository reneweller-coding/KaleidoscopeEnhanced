#version 330 core
/*****************************************************************************\
 *                              GlassNaveFlight.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Fragment stage for GlassNaveFlight: stone (pillars, floor) and sky in the opaque pass, backlit glass panes in
 *  the weighted-blended OIT pass.
 *
 *  Each pane's glow is its spectrum band; the sun's height and colour come from the host day clock; the floor takes
 *  the coloured light of the panes as a soft wash.  Declares oitPass, so the host runs the transparent pass.
 *
 *  Audio Reactivity: audioSpectrum[32] -> pane glow (light); audioKick ->
 *    stone rim flash; audioLevel -> overall; dayPhase -> sun.
 *
 *  @author René Weller
 */
layout( location = 0 ) out vec4 outAccum;  ///< Accum (output).
layout( location = 1 ) out vec4 outReveal; ///< Reveal (output).

in vec3  vPos;      ///< Position (from the vertex stage).
in vec3  vNormal;   ///< Surface normal (from the vertex stage).
in vec2  vTexCoord; ///< Texture coordinate (from the vertex stage).
in float vBand;     ///< Band (from the vertex stage).
in float vKind;     ///< Element kind (from the vertex stage).
in float vFace;     ///< Face (from the vertex stage).

uniform sampler2D tex0;              ///< The current photo.
uniform sampler2D tex1;              ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation;     ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform float     oitPass;           ///< Order-independent transparency pass flag.
uniform vec2      nearFar;           ///< Near and far clip distances.
uniform float     time;              ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float     dayPhase;          ///< Phase of the slow day cycle, 0..1.
uniform float     audioSpectrum[32]; ///< Spectrum bands, 0..1.
uniform float     audioKick;         ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float     audioLevel;        ///< Overall loudness, 0..1.
uniform float     audioSwell;        ///< Slow loudness envelope, 0..1 (seconds).
uniform float     audioChromaHue;    ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float     audioAdvance;      ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                     ///< backwards).
uniform float audioValence;          ///< Mood valence: 0 dark .. 1 bright.
uniform float hueP;                  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    // The sun: height from the day clock (continuous through the wrap).
    float dp = dayPhase * 6.2831853;
    vec3  sun_dir = normalize( vec3( 0.5 * cos( dp ), 0.35 + 0.5 * sin( dp ), 0.7 ) );
    float sun_up = clamp( sun_dir.y, 0.0, 1.0 );
    vec3  sun_col = mix( vec3( 1.0, 0.55, 0.3 ), vec3( 1.0, 0.97, 0.9 ), sun_up );

    if ( oitPass < 0.5 )
    {
        vec3 col;
        if ( vKind > 1.5 )
        {
            // Sky at the end of the nave: the photo as a distant window, the
            // sun as a glow.
            vec2 uv = vTexCoord;
            col = img( uv ) * 0.5 * sun_col
                  + sun_col * exp( -length( uv - vec2( 0.5 + 0.3 * cos( dp ), 0.55 + 0.25 * sin( dp ) ) ) * 6.0 ) * 0.8;
        }
        else
        {
            vec3  n = normalize( vNormal );
            float sun = max( dot( n, sun_dir ), 0.0 );
            vec3  stone = vec3( 0.55, 0.52, 0.48 ) * ( 0.15 + 0.6 * sun * sun_up );
            // The glass throws its coloured light onto the stone: a wash
            // from the pane beside this bay.
            int   band = int( clamp( vBand, 0.0, 31.0 ) );
            float e = clamp( audioSpectrum[band] * 1.6, 0.0, 1.0 );
            vec3  wash = imgPalette( hue * 0.159 + vBand / 32.0 ) * ( 0.15 + 0.6 * e );
            col = stone + wash * 0.5 * ( 0.5 + 0.5 * sun_up );
            col *= 0.7 + 0.5 * audioLevel;
            // Floor detail: the photo as inlay, faint.
            if ( vFace > 1.5 && vFace < 2.5 )
                col += img( 1.0 - abs( fract( 0.5 * ( vTexCoord * vec2( 2.0, 12.0 ) ) ) * 2.0 - 1.0 ) ) * 0.08;
            col += vec3( 0.6, 0.55, 0.5 ) * audioKick * 0.15;
            // Fog with distance, the colour of the sun.
            float fog = 1.0 - exp( -vPos.z * 0.02 );
            col = mix( col, sun_col * 0.15, clamp( fog, 0.0, 0.8 ) );
        }
        vec3 t = max( col, 0.0 );
        t /= 1.0 + 0.35 * max( t.r, max( t.g, t.b ) );
        outAccum = vec4( clamp( t, 0.0, 1.0 ), 1.0 );
        outReveal = vec4( 0.0 );
        return;
    }

    // ---- glass pane (OIT) ----
    int   band = int( clamp( vBand, 0.0, 31.0 ) );
    float e = clamp( audioSpectrum[band] * 1.6, 0.0, 1.0 );
    vec3  pane_col = imgPalette( hue * 0.159 + vBand / 32.0 );
    // Tracery: lead lines on the pane.
    vec2  g = fract( vTexCoord * vec2( 3.0, 5.0 ) );
    float lead = 1.0 - smoothstep( 0.0, 0.04, min( min( g.x, 1.0 - g.x ), min( g.y, 1.0 - g.y ) ) );
    // Backlit: emissive by the sun behind it and the band's energy.
    vec3 col = pane_col * ( 0.25 + 0.9 * sun_up ) * ( 0.4 + 1.2 * e ) * ( 0.8 + 0.4 * audioSwell );
    col += img( vTexCoord ) * pane_col * 0.4;
    col = mix( col, vec3( 0.05 ), lead );
    col = col / ( 1.0 + col * 0.22 );
    float alpha = mix( 0.45, 0.9, lead );

    float zn = nearFar.x, zf = nearFar.y;
    float ndc = gl_FragCoord.z * 2.0 - 1.0;
    float z = ( 2.0 * zn * zf ) / ( zf + zn - ndc * ( zf - zn ) );
    float w = alpha * max( 1e-2, 2.5e2 * pow( 1.0 - z / zf, 3.0 ) );
    w = clamp( w, 1e-2, 2.5e2 );
    outAccum = vec4( col * alpha, alpha ) * w;
    outReveal = vec4( alpha );
}
