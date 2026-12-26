#version 330 core
/*****************************************************************************\
 *                              CloisonneEnamelCells.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CLOISONNE ENAMEL CELLS: a copper plate with gold wires bent into a scrolling pattern, the compartments between
 *  them filled with coloured enamel.
 *
 *  Over the scene arc the cells are filled one after another and then fired: the enamel sinks, wets out and comes
 *  up glassy, so each cell goes from powder to a domed pane of colour.  The chroma classes pick the enamels, the
 *  treble is the gold wire catching the light, and the swell is the light in the workshop.  Camera fixed above the
 *  plate.
 *
 *  Audio Reactivity:
 *    sceneProgress   -> cells fill and fire (the arc)
 *    audioChroma[12] -> the enamel colours (light)
 *    audioHigh       -> the gold wire's shine (light)
 *    audioSwell      -> the workshop light (slow)
 *    audioKick       -> a spark from the kiln lights one cell (light)
 *
 *  Per-activation variety: cellsP, wireP, hueP.
 *
 *  @author René Weller
 */
out vec4          fragColor;     ///< The pixel's colour (output).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneAdvance;    ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float sceneTime;       ///< Seconds since this scene was activated.
uniform float sceneProgress;   ///< Progress through this scene's solo time, 0..1.
uniform float audioAdvance;    ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                               ///< backwards).
uniform float audioChroma[12]; ///< Pitch-class energies (12 values).
uniform float audioSwell;      ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioHigh;       ///< High band level, 0..1.
uniform float audioKick;       ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioLevel;      ///< Overall loudness, 0..1.
uniform float audioChromaHue;  ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;    ///< Mood valence: 0 dark .. 1 bright.

uniform float cellsP; ///< Cells knob, 0..1.
uniform float wireP;  ///< Wire knob, 0..1.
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
    vec3 col = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float g = dot( col, vec3( 0.333 ) );
    return mix( vec3( g ), col, 0.55 + 0.45 * audioValence );
}

/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
}
/**  Pseudo-random 2D vector (each 0..1) from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   Two pseudo-random numbers 0..1.
 **/
vec2 hash22( vec2 p )
{
    p = vec2( dot( p, vec2( 127.1, 311.7 ) ), dot( p, vec2( 269.5, 183.3 ) ) );
    return fract( sin( p ) * 43758.5453 );
}
/**  Smooth 2D value noise, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float valueNoise2( vec2 p )
{
    vec2 i = floor( p ), f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( hash21( i ), hash21( i + vec2( 1.0, 0.0 ) ), f.x ),
                mix( hash21( i + vec2( 0.0, 1.0 ) ), hash21( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}

/**  Voronoi over a swirled coordinate: the cells then follow the scroll of the pattern instead of sitting on a grid.
 *
 * @param x         The (swirled) point. (in)
 * @param seam      Receives the distance to the cell boundary. (out)
 * @param id        Receives the cell's id. (out)
 * @param centre    Receives the cell's centre. (out)
 * @param toCentre  Receives the distance to the centre. (out)
 **/
void cellAt( vec2 x, out float seam, out float id, out vec2 centre, out float toCentre )
{
    vec2  n = floor( x ), f = fract( x );
    float d1 = 8.0, d2 = 8.0;
    id = 0.0;
    centre = vec2( 0.0 );
    for ( int j = -1; j <= 1; ++j )
        for ( int i = -1; i <= 1; ++i )
        {
            vec2  g = vec2( float( i ), float( j ) );
            vec2  h = hash22( n + g );
            vec2  r = g + h - f;
            float d = dot( r, r );
            if ( d < d1 )
            {
                d2 = d1;
                d1 = d;
                id = h.x;
                centre = n + g + h;
            }
            else if ( d < d2 )
            {
                d2 = d;
            }
        }
    seam = sqrt( d2 ) - sqrt( d1 );
    toCentre = sqrt( d1 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  uv = gl_FragCoord.xy / resolution;
    vec2  p = ( uv - 0.5 ) * vec2( aspect, 1.0 );

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float cells = 7.0 + 6.0 * clamp( cellsP, 0.0, 1.0 );
    float wire_w = 0.012 + 0.014 * clamp( wireP, 0.0, 1.0 );
    float lamp = 0.7 + 0.5 * clamp( audioSwell, 0.0, 1.0 );
    float hi = clamp( audioHigh * 2.0, 0.0, 1.0 );
    float prog = clamp( sceneProgress, 0.0, 1.0 );
    float clock = sceneAdvance * 0.45 + sceneTime * 0.09;

    // The copper plate: warm metal with a hammered surface, the photo as
    // its patina.
    vec3 copper = mix( vec3( 0.62, 0.34, 0.2 ), imgPalette( hue * 0.159 + 0.06 ), 0.25 );
    copper *= 0.75 + 0.4 * valueNoise2( p * 22.0 );
    copper = mix( copper, copper * ( 0.6 + 0.9 * img( uv ) ), 0.35 );
    vec3 col = copper * lamp * 0.8;

    // The scroll: the cell field is laid on a swirled coordinate, so the
    // compartments curl around the plate like a drawn design.
    float r = length( p );
    float a = atan( p.y, p.x ) + r * 2.2;
    vec2  swirl = vec2( cos( a ), sin( a ) ) * r;
    float seam, id;
    vec2  centre;
    float toCentre;
    cellAt( swirl * cells + 5.3, seam, id, centre, toCentre );

    // Fill order: cells fill by their distance from the plate's centre, so
    // the work spreads outward.  Each has its own slice of the arc.
    float centre_r = length( centre / cells );
    float fill_front = smoothstep( 0.0, 0.7, prog ) * 1.1;
    float filled = smoothstep( fill_front + 0.1, fill_front - 0.1, centre_r );
    // Firing follows a little later: the enamel sinks and comes up glassy.
    float fire_front = smoothstep( 0.2, 0.95, prog ) * 1.15;
    float fired = smoothstep( fire_front + 0.1, fire_front - 0.1, centre_r );

    // The enamel in this cell.
    int   cls = int( mod( floor( id * 12.0 ), 12.0 ) );
    float e = clamp( audioChroma[cls] * 1.6, 0.0, 1.0 );
    vec3  enamel = imgPalette( hue * 0.159 + float( cls ) / 12.0 ) * 1.35 + 0.12;
    enamel *= 0.7 + 0.6 * e;
    // Unfired it is a matt powder; fired it is a glassy dome.
    float dome = 1.0 - smoothstep( 0.0, 0.55, toCentre );
    vec3  powder = enamel * 0.75 * ( 0.85 + 0.25 * valueNoise2( swirl * 90.0 ) );
    vec3  glass = enamel * ( 0.6 + 0.7 * dome );
    // The glass catches a highlight up and to the left of each cell's centre.
    vec2 to_hi = ( p - centre / cells * 1.0 );
    glass += vec3( 1.0, 0.98, 0.95 ) * exp( -length( to_hi + vec2( 0.012, -0.012 ) ) * 55.0 ) * ( 0.4 + 0.8 * hi );
    // A little of the copper shows through the thin enamel at the rim.
    glass = mix( copper * 1.2, glass, smoothstep( 0.0, 0.25, toCentre * 2.0 ) );
    vec3  cell_col = mix( powder, glass, fired );
    float in_cell = smoothstep( wire_w * 0.9, wire_w * 1.6, seam ) * filled;
    col = mix( col, cell_col * lamp, in_cell );
    // A spark from the kiln lights one cell at a time on the kick.
    // (each spark is out before the next cells are chosen)
    float turn = fract( clock * 0.7 );
    float spark_cell = step( 0.93, hash21( vec2( id, floor( clock * 0.7 ) ) ) ) * smoothstep( 0.0, 0.12, turn )
                       * smoothstep( 1.0, 0.88, turn );
    col += enamel * in_cell * spark_cell * audioKick * 0.7;

    // The gold wire: the cloison itself, standing proud of the enamel.
    float wire = smoothstep( wire_w * 1.5, wire_w * 0.6, seam );
    vec3  gold = mix( vec3( 1.0, 0.82, 0.35 ), imgPalette( hue * 0.159 + 0.12 ), 0.25 );
    // Round wire: bright along its crown, dark at its feet.
    float crown = smoothstep( wire_w * 1.2, 0.0, seam );
    vec3  wire_col = gold * ( 0.45 + 0.85 * crown ) * lamp;
    wire_col += vec3( 1.0, 0.98, 0.9 ) * pow( crown, 3.0 ) * ( 0.35 + 0.9 * hi );
    // The shadow the wire casts into the cell beside it.
    col *= 1.0 - 0.35 * smoothstep( wire_w * 2.4, wire_w * 1.4, seam ) * ( 1.0 - wire ) * filled;
    col = mix( col, wire_col, wire );
    // The plate's rim.
    float rim = smoothstep( 0.47, 0.46, length( p * vec2( 1.0, 1.05 ) ) );
    col = mix( copper * lamp * 0.5, col, rim );
    col += gold * smoothstep( 0.008, 0.0, abs( length( p * vec2( 1.0, 1.05 ) ) - 0.465 ) ) * ( 0.4 + 0.6 * hi );
    col *= 0.9 + 0.2 * audioLevel;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
