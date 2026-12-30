# 40 planes of solid things (29.12.2026)

Scenes of `Scene2D/`, generated from `Tools/scenegen/src/` with the material library `mat_lib.glsl`. For each: what one
sees, the trick that carries it, which number inside it belongs to the music, and what to keep in mind when changing it.
The number behind the name is the mean of two blind jurors' marks out of ten. How the jury worked and what building the
scenes found in the library and in the end stage stands in [engine-internals.md](engine-internals.md), chapter 157.

## Kaleidoscopes of solid things

### MirroredRegalia (8.5)

A real kaleidoscope of loose jewellery: a band of stones, twisted cords, a string of pearls, a leafed rosette and a great
cut stone wander over one another behind the mirrors, over one great enamelled rosette.
The trick: three mirrors at 30, 60 and 90 degrees fill the plane; the place is folded, but the lamp is not, so the whole
reads as one carved thing and not as copies. The ground is a rosette round a wandering middle: a wreath of tongues, a row
of round stones, a wreath of tongues that look inward and a smooth moulding by turns, each piece in a golden wire on deep
enamel; rings of equal cushions looked like a brick wall.
Music: audioAdvance moves the pieces and runs stones and pearls, audioSwell opens the rosette, audioBassSlow rounds the
stones.
For later: the ground's pieces keep to one hue and only the round stones carry the second, or the ground competes with the
jewels

### QuartzBurst (8)

A druse of coloured quartz grows straight at the viewer: from one spark six-sided prisms shoot out to all sides, needles
in the heart, as large as the picture at its rim; every moment another one shoots up out of the crowd to nearly twice its
length.
The trick: every crystal is a true solid of twelve planes and a foot; the look goes in, is broken and runs on to up to
three walls. In a large one stand its phantom and its growth zones, pointed veils with one keen edge: each is the place
where its point once stood, so they keep still while the point grows on beyond them. The larger a crystal, the slimmer it
is, and the oldest sink into the dark.
Music: audioAdvance makes them grow, audioSwell clears the stone, audioBassSlow lets the light in its depth shine.
For later: growth zones drawn as light lines look laid over; only the veil's own edge may show. Every plane must take the
lamp in its own way, or a large crystal becomes a smear. manyP how many crystals, slimP how slim, schemeP the palette

## Endless ways in

### TileAmphitheatre (8.75)

Three stairs of hand-laid glazed tiles, treads and risers with raised lozenges, wind side by side down into each of three
unequal wells; far out they run round all three, nearer they part, and where they part the tiles grow large and smooth,
join and let go again.
The trick: depth is the logarithm of the distances to the three points, the way round the sum of their angles, and the two
are leant against each other so that a step has come down by three after one round; so it meets its own colour, and the
well with the double weight gets twice the tiles.
Music: audioAdvance lets the stairs run down into the wells, audioSwell makes the risers higher, audioBassSlow rounds the
noses.
For later: the glaze is a function of its own (`glazeOf()`): one lamp, one crisp glint, a shade in the neighbours' colour.
matGloss() mirrors the photo's soft light, and on faces as large as these that looks like smoke. Closed rings round three
wells looked like a face with eyes; as spirals they do not. A tile's own number must be counted along the spiral (`own1`),
or its tone changes at the cut

### GlassMarquise (8.5)

Two jewelled hearts go round each other; wreath after wreath of petals is born at the one and drunk by the other: cut
stones between pearls, light enamel with a drop of the accent, chased golden leaves.
The trick: the logarithm of the quotient of two distances is one map with two centres that keeps angles, so a wreath grows
from a bud to a third of the picture without being bent out of shape. Facets are the lowest of many planes; the lower ones
are seen through the upper ones, shifted by their slope, and flash in turn.
Music: audioAdvance carries the wreaths, audioBassSlow broadens the petals, audioSwell lights the stones.
For later: petals beyond 2.45 times the root are cut off by the distance test; with a wider STEP that would be seen

### RingMail (8.25)

Mail of rubber rings, each through its four neighbours, plain and striped, drawn into a row of whirls; under every ring
lies a stepped square hollow with a cut stud, and round the heart of every whirl one closing ring, banded and turning,
gathers the smallest under it.
The trick: the logarithm of a tangent is a row of whirls of alternate hand; the rings of one row lean one way, those of
the next the other, so two neighbours lie once over and once under each other and are truly linked. With a radius of 0.427
and rubber up to 0.073 thick no ring cuts another. The closing ring is as large as the place at which the rubber would get
thinner than about seven pixels (`hub`).
Music: audioAdvance draws the rings through and turns the stripes, audioBassSlow thickens the rubber, audioSwell leans the
rings more.
For later: the two highest rings are both worked out, or the upper one gets a torn dark rim. The studs are square on
purpose: round buttons and eyelets on the same mat looked like eyes. The mat has the main colour in two depths; with the
second colour in it, it went brown

## Ribbons, lanes and courts

### LoopedBraids (8.75)

A mighty plait of three strands, a flat one of five and a middling one run side by side with strings of large pearls
between; one strand is a rope, one a garland, one a lacquered band with beads. Waves of slack open the plaits into loops,
stones come to light in the eyes, and they are pulled tight again.
The trick: x = A sin u, height = sin 2u for every strand, each a part of a period later: over and under come right by
themselves for any odd number. Crossings and eyes follow from the count, so the stones need no search.
Music: audioAdvance pulls the plaits, audioSwell deepens the slack, audioBassSlow rounds the strands.
For later: take the true distance to the strand found, never the distance across it, or a search gone astray sprinkles
dots

### LoxodromeBasket (8.75)

A basket woven three ways: broad splints come winding out of one whirl, pass over and under each other in six-cornered
stars and wind down into the other; through the holes one sees a second, finer basket that glides the other way over a
pleated cloth.
The trick: the logarithm of (z - a) / (z - b) makes a straight strip of the plane; three sets of bands whose numbers add
up to nought never meet three at one place, and one rule (first over second, second over third, third over first) weaves
them.
Music: audioAdvance pulls the splints through, audioBassSlow arches them, audioSwell loosens the plait.
For later: the finer basket carries the accent; a mixture of accent and main colour turned grey in half the palettes

### HyperbolicPlait (8.5)

A great wheel, plaited of five kinds of heavy trimming (leaves, cabochons, a plait round stones, a thick cord, pearls in
rows): out of a dark lacquer bowl with a golden rim the bands come as fine as thread, grow to a third of the picture's
breadth and sweep round. Between them lie five-sided pleated wells whose blossoms open and close in waves that travel
round the wheel.
The trick: pentagons with five right angles, folded by mirrors that keep each band's number, so every band keeps its kind
and over and under are right everywhere. One of the plane's own shifts (5.225 long) leaves the plait as it is; the
logarithm of the picture lays exactly this shift once round the eye, so the wheel closes without a seam, and going along
it turns the wheel. Cured in round six: it used to lie there like a cloth. Now it has one focus and one movement, the
bands run more than twice as fast, and a well whose blossom is shut shows its pleats.
Music: audioAdvance turns the wheel, carries the bands and the waves of blossoms, audioBassSlow rounds the bands,
audioSwell opens blossoms and spreads the leaves.
For later: only the shift along its own axis closes round the eye, no other way through the plane does. The axis's normal
must be folded along with the point; which side of it a band shows tells which way it runs

### RunningSpirals (8.5)

Rows of double spirals in satin, pearls, cords, leaves and thick rope: the bands coil up round a jewelled knob, coil out
and run on to the next one; each row turns the other way and slides past its neighbours, and between two rows the bands
part round a blossom and join again.
The trick: a row is the logarithm of a tangent, a zero and a pole in turn, which gives spirals of one hand joined by
S-shaped bands. From one row away a row is only a constant, so three rows suffice and they may slip past each other for
ever; the constant (half the number of arms a row) is put right by `0.5 * ARMS * j0`.
Music: audioAdvance winds the bands on and drives the rows, audioSwell opens leaves and blossoms, audioBassSlow rounds the
rolls.
For later: the first try turned the plane round points instead; that shears, and every bead between two whirls became a
splinter

### WhiplashVines (8.5)

Broad limbs of lacquer with golden hems and a garland of leaves shoot out of one curl, swing round, let go and find
another; below them flutes of satin, pearls and cords stream into curls of their own, and blossoms sit where four fields
meet.
The trick: the lines are those of equal phase of an elliptic function with two zeros and two poles in a cell; its other
half runs along the lines, so pearls and leaves are drawn in a measure that is everywhere square. Where the function
stands still (`gusset()`, four steps of Newton) a blossom covers the pinch; it closes when two such places run into each
other.
Music: audioAdvance streams, audioSwell broadens the limbs and opens leaves and blossoms, audioBassSlow rounds the flutes.
For later: the search for a gusset must be thrown away where it has not settled, or its borders show as dotted lines

### RunningMouldings (8.25)

laurel rope, egg and dart, plait round stones, beads, reels and cords side by side along one winding middle line.
Everything is measured along and across it (`y + dx sl / L^2`, `dx / L`), so motifs keep upright in the bends. `lay()`
puts one rounded piece over the others with its shadow; the motif's steps have a fixed length, only its breadth follows
the swaying borders. Runs of neighbours go opposite ways. Music: the runs (integrated), leaves and shells (swell), beads
(bass)

### StarStraps (8.25)

An endless cupola of interlaced star straps seen from below: satin straps with a sunken way and a row of let-in lozenges
run over and under round twelve-, six- and four-pointed stars, small as a thumb at the top and larger than half the
picture at its edge. Every star is closed by a shutter of curved satin blades, fluted or pressed like feathers; one after
the other they open and close in waves that go round the cupola, and in the opening a second, smaller star turns the other
way round a cut stone. At the top hangs a dark lacquer bowl in a brushed rim.
The trick: the logarithm wraps the plane of twelve-, six- and four-sided plates round a point; one of the lattice's own
steps is a full turn, so it closes without a seam. The angle at which two straps cross belongs to the edge of two plates,
so both agree on it and no strap breaks. Cured in round seven: the pinwheels, which only turned, have become shutters that
open; straps that come near show a second level of drawing; the panels between them are step-cut stones; the fine centre
is covered by the bowl before the stars get too small.
Music: audioAdvance draws one upward and carries the waves of opening on, audioSwell deepens them, audioBassSlow makes the
straps broader.
For later: the lozenges are counted from crossing to bend (6, 4 or 3, by the plate), so that they always fit the mitre
whatever the angle does. Below 0.785 the straps of a square miss each other; the angle stays between 0.80 and 1.28

### CloudVolutes (8)

cloud heads of three curls. The bands are the levels of `distance / breadth + 3 * (sum of the angles seen from the curls)
/ turn`: a sum of angles has no seam, once round a curl it grows by three whole bands and the colours repeat after three,
so there are true three-armed spirals whose arms flow into one another. Keep ARMS equal to the number of colours. A fourth
disc (the body) hangs down far enough to fill the front bank's valleys wherever that has slid.
Music: the bands wind on (integrated), the curls puff up (swell), the rolls get rounder (bass).
EngineTurnedEnamel -- plates of a power diagram with soft corners (`-log sum exp` of the distances to the bisectors), so
weights can wander without a gap; where three plates meet, the level lines of the same distance make a golden stud. The
engraving is ONE phase, `n * angle + w sin(k r - clock)`, lit as threads (matSatin): where neighbouring lines lean alike
they shine together, so lenses and rings of light travel that are much larger than the lines. n is a multiple of six and
stays the plate's own. Music: the waves run outward and the lamp goes round (integrated), the lines bend (swell), pearls
and cups (bass)

### FeatherCoat (8)

A coat of peacocks' fans, great ones and small ones: out of the heart of every open wheel a new one rises as a folded
bundle of plumes, spreads to both sides until its ends meet at the back, and lies over its parent and its neighbours. So
one after another opens, somewhere every moment. Three rings of feathers: short ones round a scaly bud, plain ones with a
laced hem, broad ones with eyes outside.
The trick: a ring always has the same feathers (8, 11, 14), only the angle from one to the next grows. How broad a feather
is at a place's distance from the root tells at once which one lies uppermost there, in a closed bundle as in an open
wheel; nothing is searched for. A vane is made of barbs, and every barb carries its own piece of the eye. Cured in round
seven: the clip-art shine is gone (silk with little white, a slim quill in the feather's own colour), the eyes are grown
barb by barb and no longer stuck on, large feathers show barbs that split into finer ones instead of a blur, there are
three colours in every palette, and the opening of the fans is the event that was missing.
Music: audioAdvance spreads the fans, audioBassSlow lifts the feathers, audioSwell makes the eyes larger.
For later: in a tightly folded bundle single hems must be left out (`thin`), or it turns black

## Mechanisms

### TumblingCupolas (9)

Nests of thick half globes, one inside the other, tumble about slanting axes round a glowing twisted core: a closed dome
turns into a crescent, the crescent into a bowl, and in the bowl the next dome turns already. The domes are of four makes:
melons with lancets let in, turbans of two colours, coffered vaults, and pierced lanterns whose windows throw their light
into the bowls. Between the great nests one looks down on a second layer of them that lies in their shadow; there is no
empty ground any more.
The trick: a half globe keeps its room when it turns about its middle, so any number of them can lie nested and tumble
each its own way, and the nests can be packed like balls. Every look downward is cut exactly with both faces and the cut
edge of every shell, and so is the way from there to the lamp; nothing is marched. Coffers and windows sit in a net that
keeps angles on the globe, so they are squares everywhere and only grow smaller toward the crown. The plane is bent by a
map that keeps angles as well: circles stay circles at many sizes.
Music: audioAdvance carries the tumbling on, audioSwell deepens the flutes of the domes and brings up the light of the
cores, audioBassSlow widens the coffers. sizeP how large, waveP how the tumbling runs over the plane, fluteP how many
flutes, schemeP the palette. To keep in mind: a window must be cut out of the look and out of the way to the lamp by the
same rule, or light falls through where no window is seen. Pale colours are given their own hue back before they are
lacquered; as white shells they were what made the scene look empty

### GimbalField (8.75)

Broad enamelled hoops, five in each other, hung like a ship's compass over a plane of turned dishes. Every hoop turns on
two pins in the next larger one and takes all the smaller ones along: ellipses open and shut, line up to a target for a
moment and fall apart into a cage again. A slow wave decides where in the picture the nests stand open and where they lie
nearly flat.
The trick: a hoop is the belt of a ball between two cuts, so it can take any turn inside the next belt without ever
touching it. The stand of a hoop is that of the one outside times its own turn, and the pins sit by turns on two axles
square to each other. The look downward is cut exactly with each belt's outside, inside and flat sides, without a march;
the shadows are the same cuts, seen from the lamp.
Music: audioAdvance turns the hoops, audioBassSlow broadens the belts, audioSwell widens the inlay on them.
For later: STEP1 (0.165) must stay greater than WALL (0.100) plus the bulge of a belt, or two hoops cut each other when
they stand square

### HoleDive (8.75)

A dive through lattice after lattice of bent laminated wood: each is glued from veneers that run round its holes, a lip, a
thin pale one, a carved border, a thin one, the back; through its holes lie the next ones, ever smaller, down to a warm
light. The borders are eggs, slanting flutes or cut lozenges by turns, in lit relief, and run slowly round their holes.
The holes are the cells of a lattice's own scattered points with their corners filled in (a soft minimum), so the webs run
on without an end, and the lines at even distance from the webs' middle are the veneers. The carving is counted by the
angle round the hole, a whole number of pieces, so it closes. Every lattice is laid so that the middle of a hole comes to
the picture's middle well before it reaches the eye; so no beam stands in the view. Four plans of colour follow each
other: main, second, the main colour raised to full light, and the second again with borders of ivory; the accent is only
carved work (and stands in for the second in that last plan where the second is a yellow, which would go to mustard in the
shade).
Music: audioAdvance carries the dive, audioBassSlow swells the webs, audioSwell opens the holes. sizeP the holes' size,
webP how stout the webs are, plyP how the veneers follow each other, schemeP the palette

### RejoiningLanes (8.5)

Large and small turntables touch each other in one great whirl, from grains round its eye to wheels as large as half the
picture; over their enamel flowers run thick twisted cords in golden troughs: two bends, two S-bends of which one bridges
the other, or four arms of a whirl that run into a dome. A wave turns the tables by quarters, one after another, and all
the roads across the picture join anew under golden clasps, while everything wells up out of the eye. Every cord meets the
rim square and always at the same four places, so after a quarter turn everything fits again; while a table turns its
cords end in golden caps. The S-bend leaves the rim square too (its bow dies away with the square of the distance to it),
and the whirl is a turn that dies away at the rim. A logarithm rolls the lattice of tables up: once round the eye is a
step from a table to one of its own kind (seven and five, or nine and five tables on), so there is no seam and the growing
never ends. A table's kind and its turn hang on one number that is the same after a round. Large tables have cords of the
accent, small ones of the main colour, both with a pale strand. A pale accent gets its own hue back, or the cords would be
white on white. Too small to be read, a table goes over at once to one calm disc.
Music: audioAdvance turns the tables and lets the whirl grow, audioSwell lets the cords arch higher over the dishes,
audioBassSlow swells the stones. sizeP how many to a round, mixP how much larger the large tables are, waveP which way the
wave runs, schemeP the palette

### ClockworkBuds (8.25)

Enamelled globes that blossom, great ones and middling ones by turns: six shells hinged at the globe's foot lean outward
all together, six smaller ones inside follow a moment later and give a ball of lacquer free; where a great one opens, its
four smaller neighbours shut. Between them spin tops of lacquer, ten twisted gores each under a pale crown, in turned
dishes. A petal is a sixth of a hollow ball from pole to foot, so shut petals make an unbroken globe. A look is turned
back into the petal's own stand and cut with one ball, and the same is done on the way to the lamp for the shadow, whose
edge is the softer the farther the petal is away. Outside every great petal carries a tongue of light enamel, inside it is
ribbed in the accent colour; a brass edge, no wires. The enamel has one small round light of its own and does not mirror
the room: the room's windows were the clouds on the petals and the boxes on the balls. In the shade a yellow goes to
amber, not to olive.
Music: audioAdvance opens and shuts them, audioSwell opens them wider, audioBassSlow swells the petals' backs. sizeP how
large, waveP how the opening runs over the plane, veinP how broad the tongue is, schemeP the palette

### EvertingRings (8)

Fat rings lie flank to flank and roll through their own holes without end: gadroons, scales with gilt hems, quilted
lozenges and strings of pearls well up at the outer rim and vanish in the hole. One ring after another opens wide and
shows a flower, a melon or a small counter-rolling ring in its heart, and shuts over it again. A rolling ring keeps its
shape, only its skin runs, so a still picture streams. A ring that grows fatter goes on touching its neighbours; only its
hole shuts. The packing has three classes of which no two alike touch: each has a skin and colours of its own. The skins
are drawn on the tube's own two angles and tilt its true normal. The plane is bent by a map that keeps angles
(`swellMap`), so circles stay circles at many sizes; its waves are long enough that no two rings fuse any more. In the
gaps lie stones in golden settings on fluted ground.
Music: audioAdvance rolls the rings and opens and shuts them, audioBassSlow blows the tubes up, audioSwell slants the
skins. sizeP how many, bendP how different the sizes are, armsP how many pieces to a ring, schemeP the palette

## Rosettes, fans and glass

### WanderingCoffers (9)

A hall without an end: slender columns open upward like trumpets and flow into one ceiling. Two families of ribs in two
colours are woven over and under each other, and in every coffer sits a shutter cut like a diamond, which draws back from
its point and lets the coloured window behind it shine. The opening runs through the net in rings, the net itself wanders
out of one column, over the vault and down into the next, and we glide beneath it toward a golden light; the floor is
black glass and shows it all once more.
The trick: an elliptic function (`planOf`, two theta series, three terms in all) has a zero in every second column and a
pole in every other one. Its logarithm turns the whole ceiling into a plain strip; lozenges drawn there come back as ribs
that wind round every column, meet without a seam and keep their angles. Pushed along, the net streams from the zeros to
the poles for ever; turned, it turns neighbouring columns against each other like wheels. In the crown between four
columns the function stands still: there the coffers become windows, and ribs meet, part and leave with another partner.
The ceiling's height comes from the same function, so the form and its ribs are one thing. The surface is found by
marching (about 12 steps on the average, 64 at most), then the last step is halved six times and drawn straight. The
coffers are not marched: the look goes on behind the ribs' faces in the net's own measure, and wall, step, shutter or
window is worked out. Two looks a pixel, and two places in the coffer for each, keep the edges clean: the jagged ones were
the step against the window, which no smoothing reached.
Music: audioAdvance carries us and the net and opens the shutters, audioSwell raises the vault, audioBassSlow deepens the
coffers. Knobs: cofferP 10, 12 or 14 ribs round a column, slantP how long the coffers are, tallP the height, schemeP the
palette. To keep in mind: the series change their sign from lap to lap; `planOf` gives the sign back, without it a
hairline crack runs through the net. A drawing with a middle (a rose) falls to pieces in the crown, where the net's
measure is doubled; level lines of the pane's own shape do not. What stands between is not FanVaultFlight (a stone chapel,
ribs drawn in light): no nave, no walls, and the ribs move

### DecoSunrise (8.5)

Hills and valleys of suns in lacquer, chrome, enamel and mother-of-pearl: they come up from afar, small as buttons, ride
over a long swell that runs through the whole land, roll past each other to the left and right, become giants and sink
away in front. Four faces: a shell of enamelled scales that are born at a boss, grow and slip under the moulding; rays of
nacre; a stair whose steps are born in the middle and run outward, every other one reeded when it is near; stars in stars.
The trick: distances and sizes shrink by one factor from row to row, so the way forward never ends. The nearer row always
covers the farther one, and in a row the large wheels (even numbers) cover the small ones. The swell (`swellOf`) is a wave
in the measure in which all rows are alike, so neighbouring rows rise and sink together and no gap opens; its slope lights
one side of a hill and shades the other.
Music: audioAdvance brings the rows nearer, rolls the wheels, drives the swell, the scales and the steps, audioSwell lets
suns rise higher, audioBassSlow rounds them. Round six: "a stiff wallpaper row by row" had three causes: every row a
straight line, every row of one colour, wheels of almost one size. Now the land heaves, colours lie in drifts over many
wheels with a stray one here and there (one rim in nine takes the third colour), and sizes differ more.
For later: `step1` may not grow beyond about 0.45, or the ground is seen between two rows; `swellOf` may not rise above
0.10, or the first row that is asked shows a straight upper edge

### IrisWells (8.5)

A heap of lacquered irises in golden rings: the curved blades of one stand shut round a stone, fly open to the rim, and in
the well a second iris lies, wound the other way, which opens after it; both shut, and the stone turns out to be the next
iris, comes up and spreads over them.
The trick: at a given distance from the middle a blade's edge has one angle, so the uppermost blade is known without a
search; an iris has three ages at once, and it opens and shuts (`wideAt`) while its successor is still a stone, so nothing
is ever cut. Three kinds of work on the blades (studs, plain lacquer with one line, reeds) and four settings (pearls,
rope, gadroons, a plain roll); the plain ones with few blades are where the eye rests.
Music: audioAdvance lets them grow and open, audioSwell opens them wider, audioBassSlow arches the blades. sizeP how
large, bladeP how many blades, mixP how unequal, schemeP the palette. Round seven: the blotches on the balls were the
photo mirrored in them; beads now stand under one lamp (`beadOf`). Yellow made darker is olive, so `rich` turns it toward
amber. Ivory only for single pearls

### PliqueAJour (8.5)

Panes of clear coloured glass in a net of gold wire: peacock's eyes, leaves and shell fans in pointed cells. Knots meet,
part and meet again; eyes widen until their rings crowd at the wire, leaves swell out of their buds, scales are born at
the fans' roots, two breaths swell the net.
The trick: every great wire swings with a phase of its own (`slipOf`). Half the sum of two such swings is again one swing,
with their mean phase and a height of cos(half their difference), so a cell always knows its middle, its tips and its
widest place. The phases are bounded: were they to run apart, that cosine would go through nought and the cells would jump
by half a length.
Music: audioAdvance lets cells rise and panes be born, audioBassSlow broadens the jewels, audioSwell swings the wires
wider. tallP how slender the cells, veinsP how many panes, swayP how far the net bends, schemeP the palette. Round seven:
a third fewer wires, veins only in the inner leaf; the wire is lit by a lamp (`goldOf`), the mirrored room made it olive
and stringy. Never mix the two main colours in a pane: they lie opposite each other and give grey

### CarouselOfBowls (8.25)

In every bowl a ring of bowls rolls round a ball, off the middle, and in each of these another; the way leads down into
one of them for ever. The ball in the middle is a wound melon of glazed clay with a polished stalk; when it comes near it
bears a second storey: reeds on its lobes, a stone in each, and a small turban wound the other way.
The trick: Steiner's chain under the maps that keep a circle; the step into the next bowl is such a map too, with a place
that stands still, so a fraction of it can be taken. The whole map is carried along as a matrix, which tells how large a
bowl or a ball is on the screen: below 33 to 67 pixels of radius a bowl is a calm stone, which opens from its middle like
an iris.
Music: audioAdvance dives and rolls, audioBassSlow domes the balls, audioSwell pushes the rings aside. Round five: the
smeary cream swirl was three things: the light colour on the largest form, the photo mirrored in it as a cloud, and no
detail for a near ball. Now a tint, one crisp lamp (`glazeOf`) and the second storey, which grows from nothing with the
ball's true size.
For later: dive and roll must stay slow (0.05 and 0.11 per unit of audioAdvance); two pictures laid over each other half
transparent look like a mistake, an opening does not

### FlutedMedallions (8.25)

Leaning towers of glazed plates seen from above, giant ones and small ones: every plate is born as a button, lies folded
under the next one, then bursts open: flutes shoot out like petals, gadroons unwind, hollow dishes push their lip outward;
it becomes a wreath and slides under the plates of the next tower like the leaf of a book.
The trick: which plate lies on top is one number for the whole plane, its place in its own tower less where that tower's
clock began. That number never changes, however unevenly a tower grows, so every tower may rest and push in its own time
without a plate ever changing its place in the pile.
Music: audioAdvance grows and turns the plates, audioBassSlow deepens the flutes, audioSwell draws the scallops longer.
Round seven: the order used to hang on the size, so all towers had to grow at one rate; now they rest and push. Colours go
in a round of twelve through three strong ones (`strong`); an accent too like the main colour gives way to gold; ivory
only on the lips, for a whole plate of it with a dark middle looks like an eyeball. To keep in mind: a folded plate must
reach at least 0.70 of its radius (exp(-GROW) is 0.67), or a place falls between two plates

### GlassBlisters (8.25)

A flight through a cloud of glass balls: weights with ribbons drawn into a whirl under their domes, ribbed balls of deep
glass, and clear ones in which all that lies behind stands upside down and small. They come out of a dark, clear depth as
beads, swell to half the picture and pass by at the sides.
The trick: the balls hang in layers whose sizes shrink by one factor; in every layer the eye's way goes through a gap
between four balls, which outgrows the picture, so nothing need be taken away. A clear ball only moves the place and lets
the loop go on to the next layers: a true lens for one multiplication. Every ball stays inside its own cell, four cells
are asked per layer, one place in five is empty.
Music: audioAdvance flies and turns the whirls, audioBassSlow deepens the funnels, audioSwell bends the clear balls' look
farther. Round six: no haze any more. The fog hole and the ghosts were one thing: from a tenth of the picture's height
downward every ball was blended toward a glow. Now a far ball is multiplied by a deep tint (`deepTint`) and keeps its
whole drawing; only the very last layer fades in from the dark. At a clear ball's rim the size of a pixel grows with the
lens's true reduction, so crowds of tiny balls there melt instead of turning to grit. The flight is two fifths faster.
For later: the shade of a layer must run out before the layer is dropped (at 5.8 of its size), else the picture brightens
within one frame. A soft lamp in the middle was tried: it looks like a blurred spot

## Growing things

### GrowingWhorls (8.5)

(rebuilt): nautilus shells of knife-pleated silk with a smooth pale cord along the back swell and grow over one another,
giants here and small ones there; every shell begins in the heart of an older one. A logarithmic spiral made larger is the
same spiral, turned, so the shell simply swells and its lip needs to travel only a third of a turn. The second colour is
grown over by the first toward the lip. The beat makes them grow, the slow bass raises the pleats, the swell lets the silk
shimmer

### PaperLanterns (8.5)

(rebuilt): honeycomb balls of tissue paper are folded flat and open round their axis like a fan, from a thin wedge to the
whole ball; each comes out of the brass knot of an older one and rights itself until its own knot stands in its midst,
where the next one begins. Every pixel's look is cut exactly with the ball and with the two end leaves; the cells follow
the leaves' glue points, rows of lenses that fill the ball without a gap, light on their edges and glowing inside. The
lanterns differ in the number of their leaves and rows of cells. The beat opens them, the swell makes them glow, the slow
bass deepens the cells

### PearlingSteel (8.5)

(rebuilt): an endless whirl of steel discs, brushed in circles and tempered in colours, rises out of a small glowing eye;
they grow from grains of dust to shields as large as half the picture and lie over one another like coins poured into a
funnel. The middles form a hexagonal lattice in the logarithm of the plane, where zoom and turn are one shift; the larger
disc always lies on top, so nobody ever changes places. Threads brushed in circles shine only across their run: every disc
carries an hourglass of light that swings as the disc rocks. Every third arm is fluted and turns. The beats' energy drives
the whirl and carries the lamp round, the slow bass dishes the discs, the swell tempers the steel

### WindingTerraces (8.5)

(rebuilt; round six: a stair for a floor, stairs in the rooms, no soft light; round seven: doors that open and shut,
stairs that run, no shadow band): one and the same arcaded ramp winds down into a bottomless well, comes up out of the
next one as a tower without a top, and goes on so along a line. Round arches, some with a slim column and two ribs, stand
from as large as half the picture down to a few pixels. The ramp's floor is a stair, three broad slabs a bay with rounded
noses and an inlaid border, and the light of the rooms lies on it in clear arches, on each step a little farther out. In
every arch hangs a pair of doors with sunk panels, and a wave of opening runs along the ramp: the leaves swing, light
falls out only as broad as they stand open, behind them a stair runs upward, and they close again. Every arch has one of
the two colours for itself, over every column an inlaid fan fills the spandrel, and the wall throws no shadow band on the
floor any more, only a soft darkness at its foot. The logarithm of a tangent makes the wells and summits: its real part
with a little of its imaginary part is the height, the other half counts the arches, so arches stay arches everywhere and
none is torn. The beats' energy winds the ramps and drives the doors and the running stairs, the slow bass makes the walls
steeper, the swell lights the rooms. For later: the floor always has the main colour, for a light accent on a floor of the
second one gave brown; two colours mixed by halves in one arch gave mud, so an arch has the one or the other; where the
accent is pale or of the stone's own hue, the rooms burn amber

### BismuthHoppers (8.25)

(rebuilt, round five: three ways of building instead of one): square hopper crystals with soft corners grow out of each
other's hearts and wind their stairs in one spiral. Some wind round a square stone, some are a canyon round a long cut bar
that stretches as the crystal grows, some are a window of four small hoppers in one frame; the rim outside is always the
same square, so order and shadows know nothing of it. The way from the middle is measured in squares with round corners,
and the angle taken away from it joins every stair to the next; for the canyon the squares are drawn out along one axis
and are square again at the rim. The stones are cut in steps. Lime, olive and brown are turned to mint, sea-green and
garnet (`cleanHue()`), and in a palette that has gold already the risers are silver. The beat makes them grow, the slow
bass makes the risers steeper, the swell thickens the film

### AgateChambers (8)

(round five: quartz instead of gravel): chambers open in the stone, band after band of agate is laid on their walls, and
ring behind ring of clear six-sided points pushes from the wall toward a polished drop in the middle. The rings' radii
shrink by the same factor each time, so a hollow of any size is always filled and moving the rings inward never ends.
Every point is the lowest of its planes, the whole bed the highest of its points: flat faces, true edges, nothing that
could change its order. A clear stone's shade is its own colour to a power (`clearStone()`), so yellow goes to amber and
never to olive. The bands follow the bent distance itself and are not smeared where the wall bends; the lamp is mirrored
only where the stone is round. The beat opens and fills the chambers and drives the points inward, the slow bass deepens
the bowls, the swell keeps the hollows open longer.
TwistingTerraces (cured in round six): the four-sided plates between the towers are now flat inlaid paving instead of
small towers, so there are no crumbs; the narrow treads are brushed gold, which keeps its warm colour in the coloured
shade too, and the broad ones have a satin sheen that goes round a storey from side to side while it turns. Two looks a
pixel are enough where they agree. For later: a face that is lit evenly looks like paper, one that mirrors a lamp flashes
as a whole; threads that shine across their run do neither

### ConeScales (8)

Big egg-shaped cones from above, their scales in crossing spirals round a polished bud in a ring of pearls; a wave runs
along the spirals, the scales part and pairs of bright seeds lie in the gaps.
The trick: scales at the golden angle form a square lattice in the globe's Mercator map (5 and 8, or 8 and 13 spirals), so
a place finds its scale by two multiplications; the younger always lies on the older.
Music: audioAdvance grows the scales and drives the wave, audioSwell opens them wider, audioBassSlow raises the knobs.
For later: small scales (fineP above 0.7) look busy from afar; do not lower that border. sizeP how large, fineP broad or
fine scales, waveP how many waves, schemeP the palette

### GillCaps (8)

Wide caps from below nod in a slow wave like umbrellas in a current; a pleated skin of silk draws back, twisting, from the
rim into the hollow and lays hundreds of standing gills open; small caps and a few fluted parasols crowd below.
The trick: a cap is a true hollow: when it nods its rim becomes an ellipse and its middle moves the other way, and every
place asks in four steps which spot of the hollow it sees. Three generations of gills, each risen out of the valley
between the older ones.
Music: audioAdvance opens and closes the skins and sends the wave of nodding, audioSwell opens them wider, audioBassSlow
cuts the gills deeper.
For later: plain round domes between the caps looked like a pool of balls; do not bring them back. sizeP how large, manyP
how many gills, waveP how the wave runs, schemeP the palette

### HoneyWells (8)

(new) A comb of wax whose six-sided wells wind out of one depth, as small as grains there and as large as a window at the
picture's edge; the floor of every large well is a small comb once more, honey rises and sinks, and lids of six wax blades
turn open like a shutter and close again.
The trick: the logarithm of the plane turns a plain honeycomb into a spiral of cells of one form in every size; in that
map the look into a depth is the same shift outward for every cell, so one short line from the mouth to the wall or the
honey is the true perspective of all wells. The windings are chosen so that three kinds of cells take turns and no two
alike touch. In a shutter a place belongs to the last blade whose edge it lies behind; the opening turns by a sixth as it
widens and so fits the well when it is open.
Music: audioAdvance draws the comb outward, audioSwell lets the honey rise, audioBassSlow makes the drops in the small
comb tremble.
For later: lids that drew back to one side looked odd half open, lids opening round from the middle were eyes; the shutter
reads in every state. Wax and honey of opposite hues mix to grey, so the wall changes from the one to the other within a
short way. manyP how many cells to a turn, deepP how deep the wells, schemeP the palette

### SpiralPress (8)

(rebuilt, round five: ornament along the coils, a wire between them; round six: gold wire, softer creases, livelier
cells): thick lacquered spirals of two, three or four arms press against each other until each has its neighbours' shape,
and stream through a great lens in which a coil swells to a giant and is squeezed small again. A thin gold wire holds them
apart as in cloisonne, with deep enamel in the little places where three meet; the coils come up out of a small enamel
dish in a ring of the same gold. Broad coils carry gadroons, three reeds or an inlaid band of lozenges; these are counted
by the square of the turn, for so the length of a winding grows, and so a gadroon is as broad on the last turn as on the
first. A coil always keeps its thickness: a cell that swells winds more of it on, and where the wall cuts a coil its inner
edge swings out to the wall instead of thinning to a sliver. The beat winds them on and lets the cells wander past each
other, the swell makes them unequal, the slow bass makes the coils rounder. For later: a white wire and black creases look
like a drawn cartoon; and a round wire of two pixels must lose its roundness, or its light breaks into dashes

### TurkeyTailTiers (8)

Down a hollow trunk without an end: tier under tier of waved shelves, zoned like a turkey tail, stand from the wall toward
a glowing middle; one sinks past shelves as large as the picture to others as small as a fingernail, and the zones of
velvet, pleated satin and enamel wander from foot to lip.
The trick: a tier is a ring of six to eight shelves, each tier the one above made smaller by 1.62; only eleven are asked,
from the top down to the first that lies there. A shelf is what its growth has reached, fast to the front and slow to the
back; every line of equal time is a zone.
Music: audioAdvance lets us sink and pushes the zones outward, audioBassSlow ruffles the shelves, audioSwell broadens the
lip.
For later: WIDEST must keep the uppermost tier outside the picture when it is taken away, for every place of the wandering
middle. sizeP how many shelves to a tier, ruffleP how ruffled, fineP how fine the zones, schemeP the palette

### TwinRamps (8)

A country of screw towers and wells without an end, seen at a slant in long shadows. Two stairs in two colours wind up
round every tower, over its shoulder, across a square and down into the next shaft; there they part and each runs on to
another tower. Under every coping stand lit arches, the shafts have a round eye of light at the bottom, the towers a
fluted post with a lantern; every tread is a frame of stone round a sunk panel, and the squares are paved with slabs in
two tones. The ramps wander out of the towers and down into the wells without ever stopping, a light runs up from arch to
arch, and a slow wave turns the country inside out: towers sink through the square and become shafts, shafts rise as
towers (round seven).
The trick: round every tower the stairs climb two storeys a turn, round every shaft two storeys the other way. The sum of
all these angles is a height that lacks nowhere more than a whole number of storeys; so crystals grow on screw
dislocations. A whole row of screws in turn left and right has a closed form, the angle of (sin(pi x), sinh(pi y)), and
five rows, multiplied together as complex numbers with a single arc tangent at the end, are as good as all of them. The
number of storeys that is lacking follows a rolling mean height, and where it changes there is a wall one storey high; its
parity names the ramp and gives it its colour. A pixel's look goes down to the storey in which the ground must lie in long
steps, through it in short ones.
Music: audioAdvance turns the towers, drives the wave that turns them inside out and the light that runs along the arches,
audioBassSlow makes the storeys higher, audioSwell brings up the light in the arches and wells.
For later:
A look that passes an edge which falls away must be asked whether it has cut the corner (four halvings, only there);
without that every far coping is a saw.
The number of storeys must be taken modulo two wherever it is compared, for the sum of the angles jumps by two along a
line nobody may see.
The wave needs a wall with a breadth of its own. A wall that takes no room makes islands of one storey vanish and ramps
join within one picture (42 broken places); now it is narrow everywhere but in the middle of a square, where ramps join
and part: there it is a terraced bank, and the stones' lines fade (5 single tiles and 0).
A look meets a wall a hair behind its face. Asking the ground there gives the tread above and ragged white icicles under
every coping; ask instead how far under the tread the meeting lies.
A summit or a hollow of the lacking height beside an axis comes up as a smooth hump without stones. They arose where the
wave changed within one tower and its slope ran level beside the stairs' own. So every axis swings as a whole, and its
slope ends level at the border to the next one; the rolling of the whole country is long and low (0.5 storeys). Counted
over forty views no summit was left, with the old mean height about six a view; a tower becomes a shaft by way of a level
fan of steps.
White saw teeth along far copings: behind the edge the wall can fall as steeply as the look, which then slips past. The
search after a cut corner must go to the very end of the tread and ask at every halving whether the look is under the
ground, not aim at half the wall's height (wrong looks 0.6 to 0.7 of a hundred before, 0.1 to 0.2 after).
Still weak: where two ramps join in the middle of a square the bank is a soft saddle for a moment, and the edges of the
cast shadows are a little ragged.
It costs about 1.9 ms at 1920x1080 (reckoned from 0.825 at 1280x720). The four looks of a pixel share the first part of
their way, and two that meet the same face share its shadow; do not add a look-up of the ground without taking one away

## Ornaments

### PassementerieKnots (8.75)

Discs of heavy plaited cord and rolls of silk bound with a slender cord grow out of several hearts, one ring out of the
other without end, and slide over and under the rings of the next heart, each turning against the one before it.
The trick: a strand swings to and fro once while it rises and falls twice; three strands a third apart pass over and under
by turns and close when the ring holds a whole number of swings. The smaller disc always lies on top and all grow at one
rate, so no two ever change places and a disc is born as a point. The cord round the silk, the pleats in it and the yarns
of the plait come in with a ring's size on the screen.
Music: audioAdvance grows the rings and runs the cords, audioSwell widens the plaits, audioBassSlow rounds them.
For later: a strand's breadth must be taken from the foot on its middle line (three Newton steps), or it is kinked in
every bend. Every third roll is dark, that gives the others their glow. Balls in the hearts looked like eyes and beach
balls, keep them out
