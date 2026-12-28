# Sixty-three abstract planes (28.12.2026)

Scenes of `Scene2D/`, generated from `Tools/scenegen/src/`. For each: what one sees, the one trick that carries it, and
which number inside it belongs to the music. What they share, and what building them found in the library and in the
modulation, stands in [engine-internals.md](engine-internals.md), chapter 156.

## Three to begin with

### SpaceFillingBearing

A ball bearing without a gap: round discs of every size fill the plane, each touching its neighbours, and all roll on each
other without slipping. The trick: every closed chain of touching discs has to have an even number of links, or two
neighbours would have to turn the same way; the packing that grows out of the eight corners of a cube by mirroring in its
six faces has only such chains. The eye sinks along a spiral that leads the packing into itself, and every disc turns by
its curvature on the screen, which is exactly the rolling that belongs to the sinking. Spokes fade where a disc is small:
fast small wheels blinked. Music: the way in runs on the integrated clock.

### ScrollPockets

The inside of a scroll compressor over the whole picture. Two spiral walls stand in each other; one stands still, the
other goes round in a small circle without ever turning, and where they touch they shut crescent-shaped pockets that slide
inwards, narrower and narrower. The trick is that nothing rotates: the whirl is only the place of the touching points.
Every pocket takes its own piece of the photo's world along, pressed together on the way.

### HyperCellDrift

A plane sinks through four-dimensional space, which is packed without a gap with 24-cells (the lattice D4). Where the
plane cuts one there is a polygon; polygons open out of a point, grow, change their number of corners, shove each other
aside and close again. The trick: the nearest point of D4 is found by rounding and one correction, and its class of four
gives the colour, so no two of one colour ever touch.

## Wheels, rollers, chambers

All twelve share one small helper of their own, `skin()`: the photo's moving world as a material whose lights are held
below white (`m = 1.4 l / (0.45 + l)`), mixed with a colour of the scene's family. It is written into every source. None
of them keeps a memory (no `//@state`): what looks like history is a closed form.

### GerotorNest

A gerotor pump in a gerotor pump: a wheel with n lobes in a ring with n + 1 hollows, whose own rim has n + 1 lobes and
rolls in the next ring. The rims are exact: the outer one is the trochoid `L d(s) - e d((n+1)s)` drawn inwards by the
rollers' radius (the point is folded into half a lobe and the nearest place found by nine halvings; Newton's way lost its
hold deep inside and left specks), the inner one a row of rollers in a round wall. The trick is the angle of the line
between two centres, `phi = (n+1) a' - n a`: it lets every ring turn at any pace it likes, and the depth of the lobes (e)
may differ from ring to ring and change while they run, because it does not occur in that angle. Pockets are parted on the
line from the roller to the rolling point. Music: the depth of each ring's lobes follows its part of the spectrum, the
rolling runs on the integrated clocks.

### TurntableNest

Turntables on turntables on turntables, cut out of one picture of broad stripes and carried exactly: the point is turned
back table by table and the picture read at `from + z`, so nothing is stretched. The trick: all tables turn at whole
multiples of one slow pace, so again and again every stripe runs through from edge to edge for a moment and the plane is
whole; keep the multiples whole, or that never happens. Three levels are the limit: a fourth (first draft) was crumbs, and
without the stripes the cut picture could not be read. Music: how wide the tables of each level open.

### RootsRotors

Lobe pumps side by side. Lobes and hollows are the epi- and hypocycloids of two small circles r1 and r2 with r1 + r2 = R /
lobes; what one kind of rotor uses for its lobes the other uses for its hollows, so r1 : r2 may glide while they run and
they still slide along each other without a gap. Three lobes need a honeycomb, four and six a square lattice; two would
collide across the diagonal, three on a square do not mesh. The touching point is known (it runs on the small circles),
and the line middle-touch-middle parts the chambers. Music: bass against highs decides which kind has the fat lobes.

### TusiCouples

A circle rolling in one twice its size moves its rim points on straight lines. Two half-size wheels with two or three
studs each roll in every large wheel, and a plate on each turns against it. The second wheel's studs are half a step on,
so every slot has one stud; neighbours are half a round apart, so studs meet at rest where two large wheels touch. Two
more levels of wheels in wheels were tried and thrown out (a heap of coins). Music: the studs' size (bass), the slots'
width (swell), the plates turn on with the harmony.

### SquareWheelRoads

Wheels with four, five and six corners on roads of catenaries (`turn = gd(x / a)`), between two roads each: the upper slab
slides on at twice the axle's speed, so it rolls on both. A five-cornered wheel needs the upper road half a bump on. Three
corners are impossible: the corner would cut into the next bump. Music: the wheels' windows open with the spectrum, the
slabs' second layer with the swell.

### HornGearBraid

A braiding machine: every second wheel is loaded, in the next step the others; so four families of bobbins pass over the
same wheels without meeting. `age = beat - parity - quarter fraction (mod 2)` is all there is: it gives the ribbon, which
one lies on top (the youngest) and, less the place's number along the family's way, who it is. Music: the breadth of two
and two families (bass, highs), the ribbons' length (swell).

### WiperFields

Wipers whose fields overlap everywhere; an arm at `A sin(t)` passes an angle at `asin(angle / A)` and at pi less that, and
the youngest pass of all wipers wins. The new picture goes on with the arm for a moment and comes to rest. What picks a
piece's colour (`PICK`, `STEP`) stands in `const` declarations, and must: as a plain number the program's modulation
(ShaderModScan) took it for free to move and slid it with the music, and pieces changed colour without being wiped (blink
0.5, jump 12 with one photo; 0.0 and 1.8 since, nothing else changed). `skin()` draws the photo's light and dark most of
the way to the mean here, so that the large fields are carried by the streaks of the arms. Music: every arm's reach has
its own band; the blades broaden with the swell.

### PrintRollers

Ink rollers in lanes, every second lane from the other end, set after set from another direction; for every place the
passing moment of ten possible rollers is computed and the last wins. On the cylinder the figure is read at `F + rho (pi -
asin(y / rho))`: it comes over the top at twice the speed and dips exactly into its print. Music: how fat the figures are
(bass), how long the ink stays wet (swell).

### BoustrophedonBelts

Bundles of belts that turn back in half-circles; the bends of the next bundle nest in between like closely packed discs.
The length of way is the same for every lane over one loop (a left and a right bend cancel), so plates keep their length
and number for ever. Measured on the belt's own middle line, not at the point: otherwise plates shear. Music: the plates'
length by band.

### RollingCubes

Cubes tip into empty places; the empty places travel. Blocks of 4 x 4: a ring of twelve and a ring of four, going round
opposite ways. A ray per pixel, cell by cell, and one more for the shadow. Which face is up: the steps since the start
(mod three rounds: a round is a commutator of two quarter turns and has order three) are undone one by one, on the hit
point only. Music: the inlays in the faces open by ring and band, the cubes stand apart with the swell.

### PivotFields

Circles packed as closely as they go (26 in a piece that repeats, computed beforehand: four large, then always the largest
that fits), arms that sweep them, crops that broaden in rings behind the arm. The number of the arm, not of the round,
gives the colour (otherwise the cut of atan shows). Music: how fast the rings broaden, by circle size and band.

### RakedSand

Grooves are lines of a stream function round stones, the potential tells when the rake was there, the last rake wins. The
number of rings round a stone goes by its place's size alone, never by the stone, which swells. Each stone's reach is cut
off softly before the next lattice cell begins (or the grooves would jump at cell borders). Music: the grooves' depth
(bass), the stones' size (swell).

## Folding, flapping, springing

### HexaflexagonField

A plane of paper hexagons, each a hexaflexagon: it pinches into a three-winged star, opens from the middle again and shows
another face; under the sheet lies a second one that flexes in the pauses of the first, so the plane stays covered.
The trick: the pinch is the true one. All triangles keep their sides, so from above only two radii change (three corners
that meet on the axis, three that swing half way down); two lines of algebra give the second radius from the first, and
the place on the paper is then an exact linear share of two corners.
Music: audioAdvance flexes, audioBassSlow bends the faces that rest, audioSwell sharpens the light on the facets.
Note: the middle changes from high to low where the round starts over; there the paper has to be quite flat (the window on
`bent`), or the light jumps.

### JacobsLadderCascade

The wooden toy in columns; tablets tumble end over end down (or up) the ladder and leave every slot turned to its other
side.
The trick: a slot changes its face in the moment when the tumbling tablet lies flat on it. One counter (`floor((now -
slot) / apart)`) does it, so nobody ever sees an exchange. The tumbling tablets are real boxes cut by the pixel's ray in
perspective, and the same cut gives their shadows.
Music: audioAdvance tumbles, audioBassSlow makes the tablets thicker, audioSwell deepens the shadows.

### SpidronSwirl

Hexagons of six spidron arms that twist down like whirlpools, come up and twist the other way, neighbours always elsewhere
in the dance.
The trick: one ring of twelve triangles is the whole figure. A pixel peels rings off (turn, divide by 0.577) until it
finds its own; a few degrees more per ring add up to a whirl. The rims stay the flat hexagons, so the hexagons need not
know of each other.
Music: audioAdvance twists to and fro, audioSwell widens the twist, audioMidSlow deepens the whirlpools.
Note: with rigid triangles this figure cannot move six-fold symmetrically; the triangles stretch by a few per cent.
Trap: a piece of the world chosen by `fract(who * 37.1)` blinked (every triangle another picture in every frame), because
the engine's modulation lets free factors wander; the arguments of a hash are left alone, so all scenes of this package
now say `hash21(vec2(who, 37.0))`.

### HyparPleats

Fields of the paper with concentric square pleats that throws itself into a saddle; the pleats are born in one square's
middle, run over the rim and close in on the next one's middle; the saddles swing through flat into their opposite.
The trick: the count of pleats is `d` in one square and `2 - d` in the next, so it simply goes on across the rim; the
saddle is a product of two triangle waves and has no seam either. Followed along slanting rays (34 steps), so ridges hide
valleys, with a short march to the lamp for the shadows.
Music: audioAdvance drives pleats and swing, audioSwell bends the saddles, audioBassSlow deepens the pleats.

### ReschTucks

Ron Resch's triangular folding: rigid triangles turn against each other and slide together, the paper between them folds
away in six-cornered tucks of the other colour; waves of closing and opening run through the sheet.
The trick: such a sheet can close differently from place to place exactly if the map from the open sheet to the picture
keeps angles. So the waves are complex exponentials, a pixel is taken back by four Newton steps, and every triangle takes
its place and turn from the map and its derivative: the corners meet everywhere, and no triangle is ever distorted. The
tucks are six folds down to a point whose depth follows from the paper's length.
Music: audioAdvance moves the waves, audioSwell opens the sheet, audioBassSlow deepens the tucks.
Note: gAmp * exp(1.35) + ... must stay well below gMean, or the map folds over in a corner of the picture.

### FlasherFold

Square hubs that wind the sheet round themselves in straight pleats and let it out again; what one takes the next gives,
squares become octagons and back.
The trick: the borders are a power diagram whose weights swing (always covered, whatever the weights), and a pleat is a
tangent to the coil on the hub (`acos(a / r)`), so it stays straight while the coil grows.
Music: audioAdvance winds, audioSwell steepens the pleats, audioBassSlow lets more paper change hands.

### BucklingHoles

A thick rubber sheet with round holes that buckles under slow waves of pressure: ellipses, alternately upright and lying,
down to slits, and back through the circle into the opposite order; another world drifts below.
The trick: one signed press per hole decides both axes, so the change of order goes through the circle. The rubber's
picture is carried by the curl of sin(pi x) sin(pi y), which is just the turning of the crosses between the holes.
Music: audioAdvance moves the waves, audioSwell widens the holes, audioBassSlow squeezes them.
Note: the holes read as holes and not as pebbles only through the sheet's shadow under the rim on the lamp's side and the
lit wall opposite (`dS`, `wall`).

### WindingRings

Rings joined by bands that touch them and cross between; turning they wind the bands up and draw together, turning back
they let go.
The trick: a band keeps its length, so what the straight piece loses lies on the ring, and the winding follows from the
distance alone; each wound layer lies a band's width deeper. The rings take their places from the same kind of
angle-keeping map as in ReschTucks. Between three rings two kinds of cloth are stretched in turn, found from the two bands
whose tangents enclose the pixel.
Music: audioAdvance moves the waves of winding, audioSwell stretches the sheet, audioMidSlow broadens the bands.

### ZipperSeams

A plane sewn with curved zippers; sliders travel in pairs, the front one opens, the one behind closes, and between them
the seam gapes over the world below.
The trick: only the gap travels. Every tooth is a rigid piece that stands on its bank at its own place and turns with the
bank's slope; where the gap is nothing, the two rows, half a step apart, mesh of themselves.
Music: audioAdvance drives the sliders, audioSwell widens the gaps, audioBassSlow plumps the cloth.

### ShiveWaveRods

The wave machine over the whole plane: flat rods across torsion wires, half twists travelling both ways and through each
other; lying flat the rods close to a floor, turning they show edge and back.
The trick: the turns of two rounded staircases simply add up, so twists pass through each other. Columns belong
alternately to the even and the odd wires, and a rod is as long as two wires are apart, so flat rods leave no gap. Real
boxes, cut exactly, with shadows.
Music: audioAdvance drives the twists, audioSwell adds small waves, audioBassSlow makes the rods thicker.

### KnitAndRavel

Knitting as large as a hand: behind long needles new fabric grows loop by loop, in front of them the old one ravels.
The trick: a row minus the needle's place is one number that says born, whole, slipping out or gone, and both ends of that
life have no thickness; the loops are the known curve x = t + a sin 2t, y = cos t, z = -cos 2t, which lies correctly over
and under by itself.
Music: audioAdvance moves the needles, audioSwell plumps the yarn, audioMidSlow twists it tighter.

### PeelingGlobes

Globes peeled in one spiral ribbon each; the ribbon stretches into an open helix, shows its inside, a smaller globe and
the globes behind, and winds itself up again.
The trick: a stretched globe is an ellipsoid, met twice by a ray; whether there is paper is `turns * latitude - angle` and
its share of a turn. The same test toward the lamp throws the ribbon's stripes of shadow inside.
Music: audioAdvance peels, audioPhase turns, audioSwell stretches the helices, audioBassSlow swells the globes inside.

## Tilings that rebuild themselves

### AztecDominoDrift

Domino shuffling on a torus: dominoes of four kinds each walk one field a step their own way, pairs that would meet
vanish, empty blocks of 2 x 2 fields open a new pair; the covering stays perfect for ever.
Half way through a step two dominoes that turn the same corner would overlap. The trick: every place belongs to the domino
whose inner line is the nearest (measured almost square, exponent 3), so there is neither gap nor overlap; at the whole
steps the outlines are true dominoes, between them they press each other into cobbles and back. A domino that shrinks or
grows counts as farther by 1.05 times what it lacks.
The last corner of a domino that goes would be a loose chip: it wears its neighbour's face, and the joints heal round it.
How nearly gone a domino is must be measured against its neighbour, not by itself: where a whole patch goes and comes at
once, all are half gone, and all would melt into one another.
A state field (64 x 40, both numbers even, or the chessboard does not close) holds for every field the way to the domino's
other half and the domino's number; `stateFrac` glides between two steps, linearly, because every domino goes on in the
same direction.
Music: the swell closes the joints, the slow bass bulges the backs, the sound's spread shifts the odds of lying and
standing pairs at birth (where they have no size yet).
In the first step there is no step before: `oldAt()` reads the same field then, and the kinds are taken as those of new
pairs (otherwise all colours changed places at the first step).

### VicinalSteps

A crystal face tilted a little against its lattice: every column's height is the whole part of a waved, gliding surface,
with a soft rise at the end of each block. So the steps' edges flow, bunch up and open islands without anything being
drawn as an edge.
Seen along the space diagonal; the ray of a pixel goes through at most 22 columns, starting above the highest that the
surface can reach there (the bound must follow `surfaceAt()` if that is changed).
Music: the swell deepens the hollows (more steps), the slow bass lengthens the rise of a block, the advance grows the
crystal.

### SlippedRings

A disc of ring-shaped belts, cut through its middle; the halves slide along the cut, and whenever they have slipped by
whole rows the rings close into spirals of the other hand or with more arms.
The trick is the tiles' length, pi / 2 times the belt's breadth: every half ring holds an odd whole number of tiles, all
belts have the same phase at the cut, and so the running tiles cross it without a fault in every whole slip.
Every tile is a loupe on the world at its own place on the screen, so its picture also runs on across the cut.
Music: the swell sharpens the arrows, the slow bass bulges the belts. The slip lingers a little at whole rows and turns
round at -2 and +3 rows.

### CairoPentagonDrift

The pentagons of Cairo as a family: every square of a lattice holds a bar whose ends are tied to the square's corners; a
tile lies across an edge of the lattice. Any lengths of the bars give an exact tiling, so each square has its own, driven
by two waves.
Bars of length 0 give slanted squares, middling ones Cairo, full ones a weave of bricks; through 0 a bar turns by 90
degrees and four tiles change neighbours. The waves must be long against the screen: with short ones it only looked like
random cells. Tiles across level and across upright edges have a colour family each and wear an inlay in the other's:
without it the pentagons did not read as such.
Music: the swell opens the bars, the slow bass deepens joints and edges.

### BreathingPinwheels

Four oblongs round a small square; the small squares grow until they are the chessboard, the oblongs thin out and vanish,
and the squares grow long in their turn. The breath never turns back: every tile is born as a point and ends as a blade.
The trick: the state "all small squares" is the state "all squares" of the next half life on the chessboard shifted by
half a square. The age differs from place to place; as every pixel decides with its own age, the covering stays exact and
the edges only bend a little.
Music: the swell widens the spread of ages, the slow bass deepens the frames.

### GosperRiver

The flowsnake as a river, with its left and right land in two colours, and an endless way in: each reach of the coarse
curve grows into the seven bends of the next.
Position along the curve per pixel: a cell of the hexagon lattice is written in base 3 - exp(i pi/3) (norm 7), digits up,
then down again with a table for order, side and direction (derived and checked by script). The eye stands on the middle
cell of all islands, where the pattern repeats exactly with every level.
The river's texture is two scales (1 : 7) that take over from each other; the flow is a function of the way in only, so
that it has the same speed on the screen at every level. The mirror worlds have a heart in the photo's middle that kick
and snare move directly. The river first ran along the photo's middle line and showed that heart in every bend: it blinked
with the beat (1.0 to 1.2 where 0.3 is the limit, in one world of several). Now it runs beside it, no part of the photo is
magnified (a push of the beat grows with the picture), and the tint carries more than the photo: 0.03 in the same world.
Music: the swell broadens the river, the slow bass steepens the banks.

### ParquetDeformation

A parquet whose outlines change from place to place (waves, whirls, bricks, fans), the slope itself wandering. No outline
is drawn: the plane is sheared and wound by maps that respect the lattice, and a tile is what falls into one square of it,
so neighbours always share their edge exactly.
The distance to the outline comes from the map's own slope by finite differences (three evaluations of the map).
Music: the swell strengthens all outlines, the slow bass winds up the whirls.

### MengerStars

A plane square to the space diagonal sinks through an endless Menger sponge: six-pointed stars open in stars and close.
Two sizes of shafts (a third one only made crumbs); the cut face shows the sponge's cubes, a look down the shafts is
marched with the sponge's distance.
Music: the swell bores the shafts wider, the slow bass lets the light reach deeper.

### IceRayLattice

Chinese ice-ray windows whose lead bars glide: a pane is split by bars that come out of one side and go into the other,
each piece again across, three times. A bar's two ends run at different times, which makes triangles and kites; pieces are
born and die with no size. A bar swells as it leaves its side and thins before it reaches the other, or it would blink at
the side.
Names are handed down (hash of the parent's name and the bar's whole number), so colour and picture stay for life.
Music: the swell slants the bars, the slow bass thickens the lead.

### EndlessStretch

A lattice pulled along the golden slant and pressed across it: after a while it is the same lattice again (the cat map),
so the flow never ends and never tears.
How far a body is drawn out is free and may differ from place to place: the cells are those of the lattice at an earlier
moment, stretched by what is missing (`drawn`); without it the lattice is always nearly square, and nothing seems to
stretch.
A body's name is its pair of whole numbers taken back through all laps, by twos (order 3) and by fives (order 10): four
colours, no two of one colour ever touch, and the pictures stay.
The place that stands still wanders in a small orbit near the middle; it must never leave the screen, because the flow
grows with the distance from it.
Music: the swell draws the bodies longer, the slow bass bulges them.

### BubbleRaftGlide

A raft of bubbles in the closest packing whose bands of rows slide past each other by faults that run along the border,
both hands against each other.
Closed form: a row of dislocations gives the angle seen from it; the part that grows with the place cancels between the
two hands, the part that grows with time is the bands' even slide. Away from a fault the slip is a whole number of
bubbles. Every band has a colour of its own, which shows the slide at once; the bubbles are kept round on the screen
although the rows are bent.
Music: the slow bass lifts the rows a fault runs through, the swell strengthens the lenses.

### MorphingMetricCells

Cells of the nearest point in a measure that glides from streets (diamonds) over the straight line (circles) to the longer
side (squares), different from place to place, with a handicap and a weight per point: borders bend, small cells open
inside large ones and are swallowed.
Broad steps of equal distance show the measure itself. The distance to a border is the difference of the two distances
over the difference of their slopes.
Music: the swell makes the weights differ, the slow bass raises the steps.

## Mathematics seen from above, waves and flows

The places and turns of a scene hang on `startSeed`, not on `hueP`, which wanders with the harmony. Where a map magnifies
the photo, `sharpOf()` (a small helper in HermanRing and EllipticJulia) goes over to finer copies of the piece by whole
octaves.

### SchmidtArrangement

All the circles that the whole numbers a + bi make out of the straight line by the maps (az + b) / (cz + d): they stand
inside each other and touch, and never cross. Every circle is a bowl in the bowl around it.
The trick: a pixel finds its circles by a billiard. A ray falls from high above the picture's middle down to the pixel and
is mirrored in the five walls of one small cell of the space above the plane; every time it meets the floor plane's own
wall it enters the next circle, and the mirrored coordinates (A, X, Y, D) hold that circle's equation ready.
A mirror of X or Y must change D as well (`D += A - 2X`); forgetting it still draws two or three circles and looks almost
right. The endless dive runs along the word (1+2i, 2-i, 2): after e^`SELF_LOG` the arrangement is itself again, turned by
`SELF_TURN`. The word must have even parity, or the two colours change places at the seam.
Music: the way in runs on the integrated clock, the swell opens smaller bowls, the middle range winds the floors' pictures
up, the bass widens the rims.

### OuterBilliardNecklaces

Billiard outside the table: jump over the corner on the right, as far again beyond it, and once more. Ten jumps are
followed for every pixel; a tile's border is where the choice of the corner changes, and the nearest miss gives the
distance to it.
The trick for colour: a smoothly weighted mean of the distances along the journey is nearly the same for all beads of one
necklace. It also shears the photo inside a tile -- that gives the marble its veins -- and `slope`, its derivative, tells
how soft the photo has to be read.
More than ten jumps give slats and crumbs round the table. Four corners look like a stone wall, five like a rose window.
Music: the table's corners wander on the integrated clock, the bass widens the joints, the swell raises the tiles.

### BallLatticeSlice

A plane sinks through the closest packing of balls and leans over while it sinks; discs open out of points, touch, and
close again, falling into rows, squares and hexagons. In the gaps one looks down on the caps of the balls below.
The packing is simply the points with whole coordinates and an even sum, so the nearest ball is found by rounding and one
correction. Shells round a core give every cut its rings; four colours, no two of one colour touching.
Music: the way down runs on the integrated clock, the leaning on the harmony's clock, the bass sizes the cores, the middle
range the seams between the shells.

### WalshCarpet

Three sheets, each cut out by one Walsh function across and one down; each walks from function to function: its borders
glide, a new one comes in from the edge of the repeat, two lie down on each other. The topmost is cut where either
function is minus, so it stays a few separate cards.
`CHANGES` holds the border places of the functions; walks to an odd function bring one border in, and the sign at the
repeat's edge has to be looked after. A sheet is one piece of the photo's world: with a piece for every rectangle the
picture jumped whenever a rectangle divided.
Music: the walk runs on the integrated clock, the swell lifts the sheets, the middle range makes the rectangles grow over
their borders.

### HermanRing

The map u z^2 (z - 4) / (1 - 4z) has a ring in which every point runs round for ever on a closed curve of its own, always
by the golden section of a turn; copies of it lie in all sizes in the fringes. The ring is laid with stones in tracks that
run against each other.
The trick: the mean of the orbit, each point turned back by the golden angle as often as it was thrown and weighted softly
(Hann), is the coordinate in which the map is a plain turn. Its derivative is carried along and gives the joints' width on
the screen.
`UNIT` (0.6151732 of a turn, not the golden section itself: the ring's own turn comes out as that) has to be exactly this:
a slip in it (the first draft had one) and the ring is gone. The joints are limited on the screen as well: in the
coordinate alone they grew thick and black in the middle of the ring.
Music: the procession runs on the integrated clock, the bass opens the joints, the middle range moves the tracks' borders,
the swell raises the stones.

### EllipticJulia

The Julia set of c p(z) + b with Weierstrass's p, which repeats in two directions: a carpet of whirls without end. c and b
are worked out for every frame so that one point stays where it is and draws everything in by the same factor; that point
goes round the pole, and the carpet turns its streams over.
In Koenigs' coordinate (one correction term is enough) the map is nothing but that factor, so the basin can be laid with
spiral pieces that flow in for ever. The lace round the poles is finer than any pixel; there a soft heart from the photo
takes over.
Music: the flow runs on the integrated clock, the staying point on the harmony's clock, the bass opens the joints, the
swell raises the pieces.

### BlaschkeDiscs

A product of three disc maps and then of two more winds the plane up; what is wound up is one blossom of layered petals.
Drawn back through the map there is a blossom at every zero, bent to fit its neighbours without a gap, and since the zeros
wander they swell, melt together and part.
The map keeps all angles, so the photo is never squashed, only magnified; where the map is flat `petalOf()` goes over to
the picture as it lies in the plane. (Magnified copies that hang on the petal rushed there and shimmered.) In such places
a small move of a petal's edge is a large one on the screen: the edges therefore answer the bass only a little (with four
times as much the scene blinked).
Music: growing and wandering run on the integrated clock, the blossoms' turn on the phase clock, the bass cuts the petals,
the swell curls their tips.

### SquareLimitTide

Tiles that halve in size toward a line, row after row; here the lines are waves that wander over the picture. Tiles are
born as an opening seam in the middle between two lines, drift toward the line on their side and split in two each time
they have come half the way.
After a split the halves still carry one picture; only on their way each takes on a colour and a piece of its own, so
nothing jumps. Rows that would be finer than some pixels end in the round coloured line.
Music: the drift runs on the integrated clock, the lines' waves on the phase clock, the bass bulges the tiles' sides into
each other, the swell raises the tiles.

### BranchedRiver

Branched flow: an even light through a slightly uneven medium gathers into arms. The state field is a wave that runs one
way (paraxial equation, a DuFort-Frankel scheme that neither gains nor loses), every row made from the two above.
The trick is the order: in one step only every third row moves, the next one in the next step, so a row always finds both
of its forerunners from the same wave; all rows at once mix waves of different ages, and that grows until the clamp (it
was so in the first draft and drew nothing).
The picture is the map of log2 of the light, one sheet for every doubling, the sheets' numbers walking with the clock.
Music: the medium wanders on the integrated clock, the middle range bends the light more strongly, the swell lifts the
sheets.

### WignerCats

Quantum states of the kind "here and there at once" in Wigner's picture: sixteen hills, and halfway between every two of
them ripples that belong to neither. The height is cut into terraces.
The ripples' pace is the hills' distance, so they turn and tighten when hills move apart; pairs that are too far apart
fade out before they get finer than the eye likes. Hills and phases hang on the grid cell, never on the place in the loop
-- that drew straight cuts.
Music: the hills walk on the integrated clock, the middle range gives the ripples' height, the harmony's clock turns their
phase, the swell deepens the shadows.

### ThreeProngStripes

Stripes that follow a field of directions with whole and half turns in it: round three-pronged and one-pronged places no
net of stripes can close, so they fork, end and join again. Six such places wander.
The state field makes the stripes itself: every cell looks along the direction (wants to be the same) and across it (wants
the opposite half a stripe away). Music: the places walk on the integrated clock, the harmony's clock turns the whole
field of directions, the bass shifts the balance of raised and sunken stripes, the swell raises them.

### DipolePartners

Six whirls, three turning left and three right, each driven by all the others: opposite ones pair up and run straight on,
and change partners when they meet. The velocity is the exact one for a plane that repeats (cosh/cos), so nothing happens
at a border.
The first six cells of the state field hold the whirls' places, the rest the photo's displacement, which fades back
slowly. Music: the level drives the pace of the dance, the bands move on with the integrated clock, the bass widens them,
the swell raises them.

## Painters' principles and tricks on the eye

All twelve paint in flat colours, so the whole frame hangs on one hue. Each but PrismTriangles has its own `steadyHue()`,
older than the library's steady `famHue()`: a hue rolled once for the appearance, pulled toward the hue of the picture's
mean by at most a ninth of the circle, by the sine of the way between the two, so that it never flips. The harmony moves
it only a little.

### WallArcs

Large squares with bands of arcs about two of their corners. The trick: the wall's corners take turns, from every second
one the bands run outwards, into the others they run back. On a side between two corners both then name the same band at
the same place, always, so any square may draw about either pair of corners and still meets its neighbours band to band.
That is why a square can change its rule at any moment (the new arcs open as a disc over the old ones) and why the arcs'
rule itself can bend from circles to squares with round corners: on a side one coordinate is zero, and every p-norm agrees
there.
Music: audioAdvance runs the bands, audioMidSlow bends the rule (p from 1.35 to 3.55), audioBassSlow gives every second
band room from its neighbour, audioSwell deepens the shadows.
Where the arcs of both corners overlap, the two bands together name the colour; a band's number is only used mod 6 (paint)
and mod 24 (its piece of the world).

### SupergraphicRoads

Two nets of striped roads over each other, the lower one without a gap. The trick: every row and every column of the plan
has a direction of its own, so in every tile one road comes in lying and one standing, and they either cross or exchange
their ways; whatever is rolled, all roads stay whole and directed. The phase of the running colours is a random number on
every tile's side, and along a tile it grows by one round plus the difference of its two ends: continuous modulo one
everywhere, and no two tiles in step.
Music: audioAdvance runs the colours, audioBassSlow broadens the roads, audioSwell lengthens the runs of the second
colour.
The direction must be used for the stripes' order too (left of the way), or roads would change sides at a tile's border.

### PrismTriangles

Written anew: the first version laid many translucent blades over each other, and that was mush with visible edges. Now
every row is one zigzag line between two lines of corners, so it never has a gap: pointing triangles, and the counter
triangles between them. The corners swing along the row like a wave of sound whose slope stays under one: the triangles
close to needles and open wide, and still are triangles. Every triangle is an opaque stair of five to seven steps through
a spectrum, running from its tip to its base; the counter triangles are the darker, colder stair and run the other way.
Rows point up and down by turns. Two layers lie over each other only in the narrow zone where neighbouring rows reach into
each other; there the upper row is printed as a translucent ink, because full colours of opposite hues multiply to black.
The photo is only a fine grain (the difference of two levels), never an ornament.
The counter triangles keep close to one hue; where that is yellow it is lifted to gold, because a dark yellow is olive
mud.
Music: audioAdvance glides the rows, runs the steps and the wave of opening, audioSwell opens and closes farther,
audioBassSlow lets the rows reach farther into each other.
This one uses the library's famHue().

### LightPlanes

Thirteen straight edges cut through the whole picture, each sharp on one side and fading on the other; each lifts or
lowers the tone, turns the hue and shoves the world behind it. The tone alone paints: cool shade, warm light. An edge
travels from beyond one corner to beyond the other and has faded at both ends; its direction, sign and reach belong to the
number of its passage.
Music: audioAdvance glides the edges, audioSwell lets the beams reach farther, audioBassSlow shoves the world farther.
The shove uses the hard side of the edge and the tone the soft one: with the soft one for both, the world was read half
way between two panes and the edges were dotted.

### StrataByways

Leaning ways side by side, their widths wandering, each laid with cross strips that are cut into halves (or thirds first),
quarters and eighths. A cut comes as a hair and opens while both halves take on their own colours, so the count changes
smoothly.
Music: audioAdvance runs the ways (neighbours against each other), audioSwell cuts finer, audioBassSlow folds the screen
deeper.

### FloatingPlanes

Six sheets of slabs, bars, discs, rings and crosses, each an endless field of cells with one body per cell, looked up in
the four nearest cells. All bodies stand along or square to one slant and only sway about it: when each turned freely at
its own rate the picture was a heap of confetti.
Music: audioAdvance floats the sheets, audioBassSlow broadens the large bodies, audioHighSlow lengthens the small ones,
audioSwell lifts the sheets off each other (the shadows move off).

### ColourLamellae

A relief of upright fins: one picture on the ground, one on the fins' left sides, one on their right sides. Every ray is
followed from the eye down between the fins (the hit that lies highest hides the others), and the wall itself bends to and
fro in long waves, so the three pictures change places in large areas that wander. A fin's side carries its own slice of
the picture, so a picture closes up where only sides are seen; two pure colours take turns from fin to fin, and the eye
mixes them. Each of the three pictures has shapes and ground in opposite hues, one light and one dark; before that a
picture that won the whole frame made it one-coloured.
Music: audioAdvance glides the shapes and the eye, audioBassSlow raises the fins, audioSwell grows the shapes.

### SpeedMakesDepth

A flat pattern of patches in four colours that moves at every place as fast as the surface of a turning body would there:
pillars side by side, balls over them. Two copies flow half a round out of step; they are mixed as heights (divided by the
root of the squared weights, so the contrast stays) and only then cut into flat colours, so shapes melt into each other
instead of cross-fading. Two heights that know nothing of each other choose the colour: with one height and five steps the
patches were nests of rings and looked like eyes. A breath of shading helps the still picture.
Music: audioAdvance turns the bodies, audioBassSlow grows the balls, audioSwell lets near things run faster, audioMidSlow
moves the cuts between the colours.

### BreathingSquares

Written anew and much simpler: a dark ground, turning squares in one pair of colours (a square in a square), covers in
another pair, broad soft shadows, nothing else. Through the cross-shaped gap between four covers one sees only how far a
square reaches there, and it seems to swell and shrink. A slow wave over the plane draws the covers together
(`coverSize()`): there the same squares stand free and are plainly seen to turn, so the picture shows the illusion and its
cause side by side. The squares' half side (at most 0.35 of a cell) keeps their corners inside the cell. The soft shadows
do reach into the next cells: the nearest of four cells throws them, or they would be cut off along the middle of the
gaps.
Music: audioAdvance turns the squares and moves the wave, audioBassSlow grows the squares, audioSwell draws the covers
together.

### TrencadisWaves

Benches that bend in waves, clad with broken tiles: exact bisector cells about jittered points in five rows a bench, the
middle rows large, the outer ones small, each row with its own step along the bench. The cells live in the bench's own
coordinates, so the shards ride on the waves; each has a tilt of its own and lights up at another moment.
Music: audioAdvance runs the waves and the shards, audioSwell raises the waves, audioBassSlow opens the joints.

### ImpossibleBeams

Beams in the three directions of the isometric plane, on lines whose three offsets add up to one half, so that three never
meet in a point (possible up to a half breadth of one sixth). At most two are over each other, and the rule 0 before 1
before 2 before 0 is therefore always decidable: every triangle of the net is an impossible figure. Three tones by the way
a face looks, the same for all beams, make them solid; the blocks' ends follow the other two axes.
Music: audioAdvance slides the beams, audioBassSlow thickens them, audioSwell sets the nets farther apart.

### RuinMarble

Banded stone broken by three generations of faults. Each generation maps the place back into the stone as it was before
(`unbroken()`): block by block, every block sliding along its fault at a constant rate of its own; the bands have no end,
so neither has the sliding. The next generation breaks what the elder has moved. Beside a fault the bands bend by the
difference of the two rates.
Music: audioAdvance slides the blocks, audioBassSlow opens the cracks (white spar), audioSwell bends the bands farther.
