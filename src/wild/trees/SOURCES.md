# Vegetation sources

The forest uses [Poly Haven assets released under CC0](https://polyhaven.com/license). The shipped game embeds the two bark maps and the two derived WebP atlases. The other JPEGs are local source files for reproducing the vegetation.

| Asset | Artists | Use |
| --- | --- | --- |
| [Pine Bark](https://polyhaven.com/a/pine_bark) | Dimitrios Savva | 1K diffuse and OpenGL normal maps on trunks, roots and broken branches |
| [Fir Tree 01](https://polyhaven.com/a/fir_tree_01) | Rob Tuytel and Rico Cilliers | 1K twig color and alpha masks for evergreen sprays |
| [Tree Small 02](https://polyhaven.com/a/tree_small_02) | Rico Cilliers | 1K leaf color and alpha masks for pale-barked trees and shrubs |
| [Fern 02](https://polyhaven.com/a/fern_02) | Rob Tuytel and Rico Cilliers | 1K diffuse and alpha maps on curved fronds |
| [Grass Medium 01](https://polyhaven.com/a/grass_medium_01) | Rob Tuytel and Rico Cilliers | 1K diffuse and alpha maps in ground cover |

All tree shapes, branch layouts, ground meshes, placement and animation are generated in this project. From the repository root, run `node src/wild/forest-atlas.mjs` to bake the leaf, sprig and ground cover atlas. Then run `node src/wild/forest-render.mjs` to render distant tree projections from the five close-up meshes. Both steps require Chrome.

Run `node src/wild/forest-check.mjs` to inspect the forest in isolation with terrain, shadows and sky. Captures go to `qa/forest-*.jpg`. These views omit the player, objects, aircraft and final lens effects.
