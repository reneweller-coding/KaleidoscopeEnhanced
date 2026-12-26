#version 330 core
/*****************************************************************************\
 *                              Bubble.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Soap bubbles rise and pop over a dimmed backdrop of the current photo, each one refracting the picture like a
 *  tiny lens with an iridescent rim.
 *
 *  audioAdvance integrates travel so the bubbles climb faster with the music without ever jump-cutting; audioFlux
 *  (plus
 *  audioLevel and audioBeat) sets how many of the 32 bubble slots are alive at once, audioKick puffs each bubble's
 *  radius and slams the pop-ring flash, and audioLevel brightens and saturates the backdrop and refracted
 *  highlights.
 *  Colour comes from an imgPalette-style arc sampled from the photo itself, rotated by audioChromaHue and driven by
 *  audioAdvance, with audioValence controlling how saturated versus grey the iridescent tint reads. Optional
 *  negative
 *  and vigneting toggles invert the image or darken the corners.
 *
 *  @author René Weller; contains code by Inigo Quilez (iq, 2013, CC BY-NC-SA 3.0)
 */
out vec4          fragColor;      ///< The pixel's colour (output).
uniform vec2      resolution;     ///< Size of the render target in pixels.
uniform float     time;           ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;           ///< The current photo.
uniform sampler2D tex1;           ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation;  ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform float     speed;          ///< = 2.0; //1.0
uniform float     speedColor;     ///< = 1.0; //1.0
uniform int       negative;       ///< 1: the picture is inverted.
uniform int       vigneting;      ///< 1: the corners are darkened.
uniform float     audioAdvance;   ///< integrated travel: bubbles rise faster with the music (jump-free)
uniform float     audioKick;      ///< kick puff on the bubble radius
uniform float     audioLevel;     ///< louder music = more saturated bubbles
uniform float     audioSwell;     ///< slow envelope -> how many bubbles are alive
uniform float     audioFlux;      ///< musical complexity -> how many bubbles are alive
uniform float     audioBeat;      ///< beat adds a few extra bubbles
uniform float     audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float     audioValence;   ///< Mood valence: 0 dark .. 1 bright.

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

/**  IMG-PALETTE (house standard): colours come from a rotating arc in the CURRENT slideshow image; the arc follows
 * the musical key, valence shapes saturation.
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

// void main() {

// normalize to the center
//	vec2 p;
//  p.x = gl_FragCoord.x;
//  p.y = gl_FragCoord.y;
//	p.x /= resolution.x;
//	p.y /= resolution.y;

//  fragColor = interpolation * texture(tex0,p) + (1.0-interpolation)*texture(tex1, p);

//}


// Created by inigo quilez - iq/2013 : https://www.shadertoy.com/view/4dl3zn
// License Creative Commons Attribution-NonCommercial-ShareAlike 3.0 Unported License.
// Messed up by Weyland

const int NrBubbles = 32; ///< Number of bubbles.

// USER-FEEDBACK-REDESIGN: soap bubbles with a real LIFE CYCLE over the photo.
// - how many are alive follows the music's complexity (flux/level/beat)
// - each bubble is born small at the bottom, rises, refracts the photo like
//   a lens, wears an iridescent photo-arc rim - and POPS near the top with
//   an expanding ring (kick makes the pop flash harder)

/** Entry point of this shader stage (the file description says what it draws). */
void main( void )
{
    vec2 uv = -1.0 + 2.0 * gl_FragCoord.xy / resolution.xy;
    uv.x *= resolution.x / resolution.y;
    vec2 screen_uv = gl_FragCoord.xy / resolution.xy;

    // Dim photo backdrop - the bubbles are the bright thing.
    vec3 color = img( screen_uv ) * ( 0.42 + 0.12 * audioLevel );

    // Musical activity level -- SLOW signals only. The old gate rode
    // audioFlux/audioBeat, which jump per frame, and clamp(nAct - i) switched
    // bubbles on/off MID-FLIGHT: the user-reported discontinuous appearing
    // and vanishing. Activity is now rolled per bubble LIFE (constant during
    // one rise, re-rolled at respawn when the bubble is invisibly small).
    float act = clamp( 0.40 + 0.45 * audioSwell + 0.25 * audioLevel, 0.0, 1.0 );

    for ( int i = 0; i < NrBubbles; ++i )
    {
        // bubble seeds
        float pha = sin( float( i ) * 546.13 + 1.0 ) * 0.5 + 0.5;
        float siz = pow( sin( float( i ) * 651.74 + 5.0 ) * 0.5 + 0.5, 4.0 );
        float pox = sin( float( i ) * 321.55 + 4.1 ) * resolution.x / resolution.y;

        // Life phase 0..1 = the same wrap that carries the bubble bottom->top,
        // so every wrap IS a respawn: born at 0, pops just before 1.
        float life_arg = pha + 0.1 * ( speed * time / 5.0 + 0.8 * audioAdvance ) * ( 0.2 + 0.8 * siz );
        float ly = fract( life_arg );
        // Per-life random vs. the slow activity level; the soft window means
        // a drifting act value fades a bubble over seconds, never pops it.
        float h = fract( sin( float( i ) * 91.17 + floor( life_arg ) * 57.3 ) * 43758.5453 );
        float gate = smoothstep( h - 0.10, h + 0.10, act );
        if ( gate <= 0.001 )
            continue;
        float born_t = smoothstep( 0.0, 0.07, ly );  // scale-in at birth
        float pop_t = smoothstep( 0.90, 0.985, ly ); // burst near the top
                                                     // (03.12.2026: the frame follows the slow swell, V7d)

        float rad = ( 0.09 + 0.45 * siz
                      + sin( speed * time / 60.0 + pha * 500.0 + siz ) / 22.0 )
                        * born_t * ( 1.0 + 0.55 * pop_t )
                    + 0.025 * audioSwell * ( 0.3 + 0.7 * siz );
        vec2  pos = vec2( pox + sin( speed * time / 40.0 + 0.15 * audioAdvance + pha + siz ),
                          -1.0 - rad + ( 2.0 + 2.0 * rad ) * ly );

        float dis = length( uv - pos );
        float f = dis / max( rad, 1e-4 );
        if ( f > 1.35 )
            continue;

        float inside = 1.0 - smoothstep( 0.92, 1.0, f );
        float rim = smoothstep( 0.62, 0.97, f ) * ( 1.0 - smoothstep( 0.97, 1.04, f ) );

        // The bubble is a lens: the photo refracts toward its centre.
        vec3 refr = img( clamp( screen_uv - ( uv - pos ) * 0.16 * inside, 0.0, 1.0 ) );
        vec3 tint = imgPalette( pha + f * 0.35 ); // iridescent film

        float alive = inside * ( 1.0 - pop_t ) * gate;
        color = mix( color, refr * ( 1.05 + 0.25 * audioLevel ) + tint * 0.20, alive * 0.85 );
        color += tint * rim * ( 0.55 + 0.45 * audioLevel ) * ( 1.0 - pop_t ) * gate;

        // The POP: a bright expanding ring where the skin just was.
        float ring = exp( -abs( dis - rad * 1.12 ) * 55.0 )
                     * pop_t * smoothstep( 1.0, 0.985, ly ) // gone before the next bubble starts
                     * ( 1.1 + 1.4 * audioKick );
        color += tint * ring * gate;
    }

    if ( vigneting == 1 )
        color *= sqrt( 1.5 - 0.5 * length( uv ) );
    if ( negative == 1 )
        color = 1.0 - color;

    color /= 1.0 + 0.60 * max( color.r, max( color.g, color.b ) ); // over-bright tail (final review)
    fragColor = vec4( color, 1.0 );
}
