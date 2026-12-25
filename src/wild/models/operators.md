# Blackpine survivor heads

The two heads in operators.json adapt the [MakeHuman community HM08 base mesh and macro targets](https://github.com/makehumancommunity/makehuman/tree/a8bc2d54ff0ac92e78ff71431b1023eda42bf482/makehuman/data) under [CC0](https://static.makehumancommunity.org/about/license.html). The bake blends the targets, changes facial landmarks, fits the neck, subdivides the surface and packs normals, ambient shading, UV coordinates, eyelid curves and two mesh resolutions.

The shared operators.webp atlas contains just the facial portions of two CC0 skins from the [MakeHuman community asset packs](https://static.makehumancommunity.org/assets/assetpacks/).

* onlytheghosts, Young Eurasian Female, from [Skins 01](https://static.makehumancommunity.org/assets/assetpacks/skins01.html)
* Toigo, Light Skin Male Bronze, from [Skins 02](https://static.makehumancommunity.org/assets/assetpacks/skins02.html)

## Rebuilding the baked assets

The game uses the included assets offline. To rebake, download the [CC0 Skins 01 archive](https://files.makehumancommunity.org/asset_packs/skins01/skins01_cc0.zip) and [CC0 Skins 02 archive](https://files.makehumancommunity.org/asset_packs/skins02/skins02_cc0.zip). Extract these paths under the system temporary directory in `pineOperators/`, preserving the directories.

- `skins/onlytheghosts_young_eurasian_female/young_eurasian_female_diffuse.png`
- `skins/toigo_light_skin_male_bronze/young_lightskinned_male_diffuse_Bronze.png`

Run `node scripts/bake-operators.mjs` at the project root with the project's dependencies and Chrome installed. The script fetches the pinned base and morph files into the same cache on first use.
