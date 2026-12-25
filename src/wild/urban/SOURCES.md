# Settlement surface atlas

Blackpine uses the [CC0](https://polyhaven.com/license) diffuse textures
linked below, packed and graded with locally drawn windows, signage,
roof details and doors. The photographic horizon reflected in the windows
is from [Gamrig](https://polyhaven.com/a/gamrig), also CC0.

- [red brick 03](https://polyhaven.com/a/red_brick_03)
- [concrete wall 004](https://polyhaven.com/a/concrete_wall_004)
- [asphalt 02](https://polyhaven.com/a/asphalt_02)
- [concrete pavement](https://polyhaven.com/a/concrete_pavement)
- [grey roof tiles](https://polyhaven.com/a/grey_roof_tiles)
- [weathered plank siding](https://polyhaven.com/a/weathered_plank_siding)
- [corrugated iron](https://polyhaven.com/a/corrugated_iron)
- [white bricks](https://polyhaven.com/a/white_bricks)

The town and city street trees use the same stand atlas as the forest.

## Runtime surfaces

The game loads `district.webp`, a derivative of `district-source.webp` with
additional procedural wood cuts, bark, fabric, glass, print, signs and
oxidised finishes. Tiles 14 and 15 hold sixteen painted waterfront and
town legends. Tile 10 carries vessel names, registration and deck
equipment labels. Tile 19 holds eight nailed planks with salt wear. The
original sheet remains the bake input. The aligned
linear `relief.webp` stores luminance-derived height in red, roughness in
green and metalness in blue. Recreate both sheets offline with
`node src/wild/textures/bake-town.mjs` from the project root.

## Stone axe

`node src/wild/textures/bake-axe.mjs` bakes the separate close-up colour
and relief maps for the axe. It samples the valley's pine bark and lichen
rock source images and adds wood grain, mineral veins, hide and cord fibres.
The relief map stores height in red and roughness in green.
