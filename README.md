# Blackpine Valley v1.0

[Play the standalone game](Blackpine.html) · [Survival HUD](qa/blackpine-instruments.jpg) · [Gameplay with sound](qa/field.webm) · [Field laptop](qa/laptop-home.jpg) · [Survivors](qa/survivor-bodies.jpg) · [Knife stance](qa/knife-play-ground.jpg) · [Morning](qa/weather-morning.jpg) · [Rain](qa/weather-city.jpg) · [Sunset](qa/weather-sunset.jpg) · [Night](qa/weather-night.jpg)

The resistance is down to one drop. There is no extraction. Stay alive, keep moving for supplies, and make a shelter you can defend. Play alone or with up to three friends. This is a Three.js and WebGL 2 game. Open **Blackpine.html** in a desktop browser with hardware acceleration and choose a drop on the field laptop. The video cuts between staged gameplay scenes and speeds up the weather and sunset.

[Valley Mode](#valley-mode) · [First drop](#first-drop) · [Weapons](#weapons-and-ammunition) · [Landmarks](#seven-landmarks) · [Projects](#valley-projects) · [Stay alive](#stay-alive) · [Crafting](#homestead-and-crafting) · [Building](#building-in-blackpine) · [Vehicles](#vehicles-and-hauling) · [Controls](#controls)

## With friends

The menus live on a laptop in your hands. Choose **Host a squad** and read out the six-character code, or choose **Join a squad** and type the code you were given. When everyone is ready, the host starts the drop. Under **Operator** you pick your name and a male or female survivor.

- Up to four players share the same infected, supplies, doors, cars, storage and weather. Hordes grow with the squad. Everyone needs the same version of the game.
- The helicopter has a place for each of you. Every car seats four. **E** gets in and **R** moves to the next free seat. Passengers cannot shoot from the car.
- When you go down, a teammate has 45 seconds to help you up. Walk close, press **E** and stay there for 4 seconds. If nobody comes, you watch over a teammate's shoulder and return by parachute after 40 seconds. The run ends when nobody is left standing.
- Teammates show on the compass, on the map and in the list at the top right. Opening the laptop does not stop the valley for a squad.
- The host runs the valley and keeps a squad checkpoint separate from their solo save. After the host lands, the game saves periodically, on pause and on exit while the host is alive. Host another lobby in the same browser at the same address and choose **Resume squad** to continue. Returning teammates should use the same unique operator name and appearance so their kits can be matched. A new operator joins by helicopter.

The computers talk to each other directly. A free public service of [PeerJS](https://peerjs.com) only introduces them, so a code needs an internet connection. As with most peer-to-peer games, the other players' computers can see your IP address. Two players who are both behind strict firewalls may not reach each other. To use a matchmaking server of your own, add `?signal=host:port/path` to the address on every computer, or build with `VITE_SIGNAL`.

## Valley Mode

Choose **Valley Mode** on the field laptop before a new drop. In a squad the host chooses. A saved run keeps its original rules.

- **Survival (default).** Stay alive as many days as you can. You land with only a knife. The caches hold supplies for a bow and a camp. Shelves and containers stay empty once cleared. Firearms are scarce and each takes its own caliber. Keep dry, get warm, rest and preserve food before it spoils. Infected follow noise and light. Listen for radio warnings of migrating hordes as you put the mill, pumps, relays, bunker and skiff back in service.
- **Classic Waves.** Both landing caches have a pistol, ammunition and a dressing. All guns can draw from one shared ammo reserve. The first horde comes about 60 seconds after landing. Later waves grow and come closer together. Loose supplies can restock after about five minutes if everyone is more than 65 m away and the site is more than 32 m from your base.

## First drop

Press **Space** to jump from the helicopter. Hold **Shift** to dive. Press **Space** again to open the parachute. If you opened too high, tap **Space** to release it and press it again lower down. The warning takes priority over the map. The canopy needs time to inflate, and deployment is always manual.

You start with an M9 field knife. Open the map with **M** and look for two red crosses in the central clearing. In Survival the north cache holds marine rope, cloth rags and a dressing. The south cache holds feathers, road flares and water. Neither has a gun. Look at a supply and press **E** to take it.

Pick up forked sticks and pale-veined rocks with **E**. In Survival the first stick adds the bow and arrows to your crafting guide. Press **K**, choose a tab and click a drawing. Press **Enter** to make it.

| First tools | Tab | What to gather |
| --- | --- | --- |
| Stone axe | Tools & Timber | 2 sticks and 1 rock |
| Hunting bow | Hunting & Gear | 2 sticks and either 1 rope or 2 lengths of plant twine |
| 4 field arrows | Hunting & Gear | 1 stick and 1 feather, with 1 rock or 1 bone for points |

If someone took the rope, gather plant fiber with the sticks. Three fibers make one length of twine under **Camp & Fire**. With the knife out, press **4** to take up the bow. Hold the left mouse button to draw and release to shoot. Look where the arrow landed. You can often pick it up again.

Each new flight shuffles supplies across the same valley. Continuing a saved run keeps your finds and what you left behind.

## Weapons and ammunition

In Survival, look for a firearm in the armory cage at Checkpoint Baker or behind the blast door at Site 07-East. Chained shipping containers, buried caches and supply drops can also hold one. Look for matching rounds beside it.

Carry two different long guns plus a pistol and your knife. The first two long guns you take fill the primary and secondary slots. Once both are full, equip the gun you want to exchange before picking up another. If you have the pistol or knife out, the secondary gets exchanged. The prompt names the gun you will leave behind. Its loaded rounds stay with it.

Press **I** to check the magazine, **Tab** to check your gear and **R** to reload. Taking a duplicate gun salvages the rounds in its magazine. In Survival only the caliber listed below fits. In Classic, a gun uses matching rounds first, then the shared reserve.

| Firearm | Survival caliber | Magazine | Rounds per batch |
| --- | --- | ---: | ---: |
| AK-47 | 7.62×39mm | 30 | 6 |
| M4A1 | 5.56×45mm | 30 | 6 |
| MP5A3 | 9×19mm | 25 | 8 |
| M590 Mag-Fed | 12 Gauge | 6 | 4 |
| M700 Scout | .308 Win | 5 | 4 |
| USP .45 | .45 ACP | 12 | 6 |

### Workbench gunsmithing and hand-loading

Stand at a workbench and open **K** → **Arms & Ammo**. You can make rifle powder, hand-load all six calibers and restore all six firearms from salvaged firearm parts and other supplies. A restored gun goes straight into a weapon slot with an empty magazine.

At the bench, open **Tab** and right-click a carried gun to **Strip for parts**. You lose the gun and recover firearm parts, scrap steel and any loaded rounds. For ammunition you cannot use, right-click the stack and choose **Break down**. Four rounds of one caliber yield two brass cases and one measure of rifle powder. Two or three rounds yield one case.

## Reading the instruments

The compass follows your view. The brass pointer marks your bearing in degrees clockwise from map north. In a vehicle, looking to the side moves the compass with your gaze.

After landing, the bottom left shows health (cross), water (drop) and food (drumstick) out of 100. An exclamation mark appears at 25 or below. Use **5** for first aid, **6** to eat and **7** to drink. In Survival, watch for cold, wetness, sickness and exhaustion above the gauges. Press **Tab** to check your condition and gear.

Blood spots build up around the edges of your view as health falls and fade as you heal. Blood sprays from the wound and leaves spots where the drops land. A running infected can buckle at the knees and pitch forward. Others fall back onto a hip and shoulder. The direction depends on where the shot hits, the infected’s momentum and the space around them.

[Watch two fights in the Pine Ridge woods and on Mill Road](qa/combat-effects.mp4) or [see the knee collapse at 19 HP](qa/combat-impact.jpg).

Press **H** to hide interaction prompts while keeping the instruments visible. To turn the overlay off, press **P**, open **Settings** and switch off the compass and survival meters. The [field video](qa/field.webm) shows the view with the overlay hidden.

## Carrying gear

Press **Tab** to bring your chest rig and backpack up in front of you. The world keeps going and you can still walk slowly. Every pocket shows the actual item and how many you have.

- **Left click** an item to pick it up, then click another pocket to put it down, swap or stack it. You can also drag. Letting go outside the pack drops it.
- **Right click** an item to use, eat, drink, equip, split or drop it. While holding a stack, right click puts down one.
- Click **SORT** to stack and tidy everything.
- The daypack adds 10 places, the assault pack 15 and the expedition ruck 25. Look for them at caches, cabin porches, camps and in town.
- In a claimed building the storage opens beside your gear. **Shift + click** moves items across.

## Light and weather

A new flight begins at 08:15. Each full day lasts 18 minutes of play. Press **Tab** to read the local time. Your light on foot and vehicle headlights come on automatically around dusk. Press **L** to override the lights or return to automatic. With a headlamp on, **L** cycles through white, red and off. If you're carrying a lit torch, **L** puts it out first.

Clouds build before showers. Watch for the changing light, raindrops slanting in the wind, and roads that stay wet while the sky clears. Listen for the change in rain when you step indoors or get into a vehicle. Heavy rain can bring lightning, and the thunder follows about three seconds later for every kilometre. Loading a run restores the time and the passing weather.

## Exploring the valley

The paper map (**M**) covers Port Blackpine, Mill Creek, Cedar Bend, Pine Ridge and three outposts. A quarantine fence and offshore buoys mark the limits of travel. Each grid square is 100 m across.

### Seven landmarks

Six sites are printed on the survey. The seventh, Chalk-2, has a distress beacon.

| Grid | Landmark | Where to look |
| --- | --- | --- |
| E6 | Tidewater Fuel & Service | The Crossroads garage has a fuel can on the shelf. |
| I3 | Pine Ridge Fire Lookout | Read the lookout log upstairs. The woodbox outside is drifted in. |
| J5 | Site 07-East Relay Bunker | The vault holds an armory cage and winter clothing. |
| G2 | Blackpine Drift Mine No. 2 | Check the entry toolbox for powder and crate for firearm parts, then take the east cross-cut into the pitch-black Level 2 galleries (Bring a headlamp, torch or flares — and bolt cutters for the North Magazine). |
| F1 | North Headland Boathouse | Look for the tide card in the drawer and tackle in the bait locker. |
| F8 | Checkpoint Baker | Bring bolt cutters for the armory cage. |
| C7 | Chalk-2 Crash Site | Follow the beacon to the wreckage north of Ranger Cabin 29. |

**Mill Creek** runs from the eastern hills to North Sound. Look for four natural springs in the central woods (**D5**), on Cedar hillside (**F6**), in the south woods (**D7**) and on the north ridge (**H3**). Bring a bottle or canteen and press **E** at the water's edge. Treat water from the creek and springs before drinking.

**Search a room.** There are 348 searchable containers, including drawers, fridges, toolboxes, wreck trunks and deep-mine caches. Press **E** to search, then **E** to take the next item or **Shift + E** to take what fits. Carry bolt cutters for padlocks and chains, and a field shovel to clear snowdrifts or dig up buried caches. Check the shores for flotsam after storms. About once a game week, a supply pod drops in the woods. Its beacon gives a grid square over the radio.

**Keep the papers.** Search drawers, lockers and the deep Drift Mine galleries for 17 field notes (14 across the valley plus 3 underground). Some teach recipes or reveal buried caches. Press **N** to open the newest page and turn the wheel to read the others. Press **E** or **Enter** to copy the locations onto your map.

**Scout ahead.** Look for field binoculars at Pier 7. In **Tab**, right-click them and choose **Peer through**. Press **T** to switch between regular glass and the FLIR thermal heat map. Look for game, infected, teammates and running engines. Centre a landmark, outpost, supply pod, deer herd or migration in the glass. Left-click to mark it on the map. Right-click to lower the glass.

### Valley projects

Each of the five projects takes supplies in stages. Face the equipment and press **E** to contribute what you have. Come back with the rest or let a squadmate finish the job.

| Project | What it takes | What it does |
| --- | --- | --- |
| Cedar Bend Mill (F6) | 2 spare parts and 20 L of fuel | Cuts four planks per log. Stop the saw when the bed is empty to save fuel. |
| Crossroads fuel pumps (E6) | 1 spare part and 2 batteries | Fill a parked car or fuel can from the station's 120 L tank. |
| Outpost radio relays (E4, C7, H6) | 2 batteries and 1 wire coil per mast | Pick up storm and migration warnings. One mast gives a bearing on Chalk-2, two give a rough fix and three narrow it down. |
| Site 07-East bunker (J5) | 3 batteries and 1 spare part, or cut the chain with bolt cutters | Opens the vault and extends storm warnings across the valley. |
| Pier 7 skiff (B6) | 1 spare part and 20 L of fuel | Sail between Pier 7, Port Wharf and North Headland. Each crossing burns fuel. |

### Pine Ridge

Open the paper map with **M**. From Mill Creek, head south to the coastal highway and turn east. Follow the climb past the Pine Ridge sign to the main intersection in **I5**. The north loop passes five cabins. The gravel road south of town leads to three more. The town has twelve buildings you can claim, including a general store, a diner and a clinic.

Rain turns to drifting snow as you climb. The [snowline](qa/ridge-snowline.jpg) follows the wooded ridges, leaving pockets of grass in the valleys. On the [road into town](qa/ridge-thaw.jpg), watch for snow on the shoulders and allow more braking distance. Footsteps crunch in deep snow and scrape on packed streets. Watch for fresh tracks in the powder. Vehicles throw up snow and the wind dies down indoors.

[In-game preview with sound](qa/ridge.webm) · [Town centre](qa/ridge-town.jpg) · [Cabins](qa/ridge-cabin.jpg) · [Paper map](qa/ridge-survey.jpg) · [Snow audio from the game mixer](qa/ridge-audio.wav)

## Stay alive

**Get dry before the climb.** In Survival, rain and swimming soak your clothes. Wet gear loses warmth. On Pine Ridge, shivering spoils your aim and prolonged hypothermia costs health. Right-click outerwear in **Tab** and choose **Wear**. The **Oilskin raincoat** sheds the most rain, the **Hide cloak** holds warmth when dry and the **Alpine parka** gives the best protection from cold. Get under cover, dry off by a fire and eat a hot meal.

**Rest.** Fatigue slows stamina recovery and makes your aim wander. Press **E** at a bed in a claimed cabin, an outpost cot, a bunk or a lean-to. Get warm first and check for infected nearby. On a solo run you can sleep through the night until 06:30. In a squad you rest without advancing anyone else's clock.

### Infected

In Survival the infected move more slowly by day and see and hear less. At night they move faster and spot you farther off. A headlamp, torch, campfire or pair of headlights can give you away. Use the red setting on a headlamp. Close the shutters before lighting a stove.

Survival packs also hunt more intelligently and include three specialized variants alongside standard infected:
- **Stalkers** prowl forest cover and the pitch-black Drift Mine tunnels, flanking around your sightline, ducking when caught in a beam and ambushing when you turn away.
- **Brutes** are towering heavy-set juggernauts that shrug off light flinches, bull-rush straight through torchlight and fire, knock players back and smash doors or barricades 2.5× faster.
- **Howlers** patrol roads and town edges; when they spot you they rear back and shriek, rallying infected up to 80 m away.

Pursuing packs fan out along flanking arcs, hesitate briefly around fire and flares (except Brutes), and search your last-known position with look sweeps if you break line of sight.

Infected investigate the source of a sound. The base hearing radius is **10 m** for a bow, **52 m** for a pistol and **82 m** for a long gun. Engine noise carries **26 m** for a moving Kestrel, **38 m** for a jeep and **52 m** for a Fjord. A chainsaw carries **105 m** and the mill **155 m**. Rain masks quieter sounds. Thunder can cover a shot.

Cleared ground stays quieter for a time. Every few days a horde can move along the roads. Right-click a field radio in **Tab** and choose **Toggle radio** for advance warning. Check **M** for the route. A working relay at the nearest outpost can also warn you. Shut down the generator and go dark, or draw the front of the column away with a flare or horn. A passing horde can turn on a noisy base even while you're away.

### Base and storage

- Press **B** indoors to claim a base. Choose from 51 urban ground floors, 37 cabins, the Crossroads garage and the North Headland Boathouse. Upper floors in town are scenery. To move, press **B** twice in another building. Your old stash stays where you left it.
- Scavenge planks or split logs in **K**. Close a door, face it and press **G** for each reinforcement. Three planks fit on each door. Press **E** to remove a plank. Infected can breach doors.
- Press **Tab** inside a claimed building for storage. While it is open, **1 / 2 / 3** exchange the primary, secondary or pistol with storage. **5 / 6 / 7 / 8** put away a dressing, canned ration, water or plank. **R** puts away loose rounds of every caliber in Survival or shared ammo in Classic. Add **Shift** to withdraw supplies or ammo.
- One living solo run is saved locally after landing, periodically, on pause and on page exit when browser storage is available. Use the same browser and address to continue. A restored vehicle starts at rest. Dying or choosing **Restart flight** ends the saved run. Your longest survival time stays in this browser.

## Hunting

[Watch the in-game hunting clip with sound](qa/hunting.mp4)

Look for white-tailed deer and cottontail rabbits in clearings. Rabbits rest between short hops. They bolt when they see you, sense you close by or hear footsteps, moving vehicles or gunfire. They settle down once the danger passes.

Crouch and approach a rabbit from behind. At close range, look down at it and slash with the knife or swing the axe. One hit kills it. Gunshots can scatter nearby animals. A wounded deer leaves a short trail of blood.

When an animal has fallen, stand close and look at the body. Hold **E** to draw the field knife and skin it. Keep holding until the progress reaches 100%. Releasing the key, looking away or moving interrupts the cut. You can return and start again. In a squad the first player to finish gets the meat.

Each deer yields three portions of venison. A rabbit yields one portion of meat. In Survival, leave room for a deer hide and a bone as well. Lash two hides together with one rope or two lengths of twine for a cloak. Bone can replace stone in arrowheads or wire in a fishhook. Cast from the bank of Mill Creek or the end of the pier.

Raw meat, fish and untreated water can make you sick in Survival. **6** picks a safe meal and **7** picks safe water. Right-click in **Tab** to choose a particular portion. A dressing or resin poultice settles a fever. In Classic, **6** reaches for rabbit first, then venison, then canned rations.

## Homestead and crafting

Press **K** for the [recipe grid](qa/build-craft-grid.jpg). The guide starts with drawings for a stone axe and timber planks. Collect materials and read field notes to learn all **34 recipes across six tabs**. Click a tab to open it. The wheel and the left and right arrow keys cycle through the recipes you know.

| Tab | Recipes | Field work |
| --- | ---: | --- |
| Tools & Timber | 3 | Make an axe, split a log or put together a repair patch. |
| Camp & Fire | 2 | Twist plant twine or wrap a resin torch. |
| Cooking & Water | 9 | Treat water, melt snow, cook a meal or preserve a catch. |
| Hunting & Gear | 4 | Make a bow, arrows, a snare or a fishing rod. |
| Arms & Ammo | 13 | Make rifle powder, hand-load rounds or restore a firearm at a workbench. |
| Warmth & Aid | 3 | Make a hide cloak, cloth bandage or resin poultice. |

Press **V** for 22 building pieces and 11 stations. Choose the **Homestead** tab for the stations. Place a plan, supply the materials and press **E** to use the finished station.

| Station | Use |
| --- | --- |
| Campfire | Light it with a stick or plank. Dry off and cook beside it. |
| Tarp lean-to | Get out of the rain and rest. |
| Camp bunk | Rest during the day or sleep through the night alone. |
| Drying rack | Hang up to three strips. Roof the rack before rain spoils the meat. |
| Smokehouse | Feed it charcoal or timber and smoke up to four portions at once. |
| Water cistern | Leave it open to the sky. Drink or fill bottles and a canteen. |
| Garden bed | Sow a seed packet. Rain speeds the growth of food and herbs. |
| Workbench | Make spare parts, work on firearms and load ammunition. |
| Generator | Fill the tank and start it to power floodlights within 24 m. |
| Floodlight | Light an approach with a battery or nearby generator. |
| Tin-can alarm | Stretch the wire across a path. Reset it after an infected trips it. |

**Water.** Choose **Cooking & Water** in **K**. Boil creek or spring water in a cooking pot over a fire or lit stove. The same pot melts snow on the ridge. Away from a fire, purify water with charcoal and cloth or a water tablet.

**Food.** Roast rabbit or venison, grill trout or put venison, herbs and clean water in the pot for stew. In Survival, raw meat and fish spoil in just over a game day. Cooked portions keep a little longer. For a long trip, dry meat into jerky or pack fish in sea salt. Jerky keeps for eight days and salted fish for seven. Both leave you thirsty. Deep snow slows spoilage.

## Building in Blackpine

**Make an axe.** Press **K** and select **Stone axe** under **Tools & Timber** to see the [full-page recipe](qa/build-craft.jpg) and check [what you're missing](qa/build-craft-missing.jpg). In **Tab**, right-click a stick or rock and choose **View axe recipe** to go straight to that page.

Click **Craft & equip** or press **Enter**. The axe takes [two seconds to make](qa/build-craft-work.jpg). Press **K** or right-click during crafting to cancel and keep your materials. **All recipes** returns to the grid. If you already own an axe, equip it from the recipe or right-click it in **Tab** and choose **Equip axe**.

**Cut timber.** Three left-click swings with the stone axe fell a standing tree. The first swing leaves a [splintered cut](qa/build-notch.jpg). A second strike in the same spot [widens the notch](qa/build-notch-two.jpg). Press **4** for the knife. Knife strikes never cut timber. A chainsaw fells a tree in one cut and needs fuel.

**Haul logs.** Use **E** to shoulder up to two logs, **Shift + E** to pack a whole log, **T** to toss one or **Shift + T** to put one down. At the rear of a parked vehicle, **E** loads one log at a time. With your hands clear, **E** opens the [cargo locker](qa/build-craft-cargo.jpg). Right-click a log and choose **Take** to put it in your pack or **Lift to shoulder** to carry it, even with a full pack. Each log occupies one slot. Jeeps hold 10 slots, Kestrel wagons 15 and Fjord pickups 25.

**Split logs.** Swing an equipped axe directly at a felled pine log on the ground to split it on the spot into **two planks** (two swings with a stone axe, one with a hatchet or felling axe). You can also press **K** with a log on your shoulder or in your pack, select [Timber planks](qa/build-craft-planks.jpg) and choose **Split log** (a modern felling axe yields **three planks** in the guide). A chainsaw cannot split logs in the guide. Planks stack in fours.

**Gather other materials.** Use **E** at a civilian wreck to salvage metal until it is stripped. Check garages and workbenches for hardware. Metal stacks to four and hardware to twenty.

**Choose a drawing.** Press **V** on foot to unfold the [building plans](qa/build-plans.jpg). You can [switch directly between the map and plans](qa/paper-motion.webm) with **M** and **V**. Press the same key again to put the sheet away, even halfway through opening it.

Choose a tab and hover over a drawing to check its dimensions, durability and supply list. Pick a material on the right or press **Y**. Green checks mean your pack holds enough finished materials. You can plan ahead when short. Click a drawing to start placement, or scroll and press **Enter**.

**Place a plan.** Aim at open ground or an existing structure. **R** rotates, the wheel changes the piece, and **V** reopens the sheet. A white outline marks a valid spot. A red outline explains what's blocking it. Left-click to leave a pending plan. Hold **Shift** while clicking to keep placing the same piece. Right-click cancels a preview.

**Build together.** Browsing and placement are free. Aim at the blue plan to check deliveries and remaining costs. Walk up with a pine log on your shoulder and press **E** to snap it straight into the frame (+2 wood progress) and watch solid timber courses stack up, or tap/hold **E** to feed planks and hardware from your pack. Swing an equipped axe three times at a built rough-timber wall to carve a framed window opening right into it and reclaim a plank. You can leave, gather supplies and come back. Squad members can contribute to the same plan. Finish supporting pieces first.

**Lay out the site.** Each cell spans 3 m. **[** and **]** adjust elevation in 0.7 m steps. Two steps make a half wall and four make a story. Foundations extend up to 3.5 m down to the ground. Aim near the top of a wall to snap an upper floor or roof to it. Align neighboring gable ridges to form one roof. Leave a clear cell over stairs. Build a ladder facing the climber, then rotate the floor hatch to the opposite compass direction above it. Walk into the rail or press **E** to mount. Use **W / S** to climb, **E** to lift the hatch, **Shift + E** over an open hatch to descend, or **Space** to jump free.

**Finish and defend.** In build mode aim at a finished piece. **U** upgrades rough timber to framed timber with hardware, then to corrugated steel with hardware. **J** repairs with one plank or scrap metal. Press **X** twice to remove a piece. It refunds the full cost within 60 seconds and about half later. Unsupported sections collapse and leave roughly a third of their materials. Infected can break doors, sections of wall and the supports under a watchtower. Spiked palisades wear down as they hurt attackers.

**Settle in.** Use **E** on doors, gates, shutters, hatches, storage and rain barrels. Place collectors outdoors and braziers by entrances. Enclose a room under a roof, fit a footlocker or rally bench and press **B** to claim the house. Check **M** for its outline.

## Vehicles and hauling

There are four military jeeps, four Fjord pickups and three Kestrel wagons. In Survival the jeep by the north cache and a wagon in Mill Creek are in running order. The others are short of fuel, have a flat battery or need repairs. Classic starts every car in good order with a full tank.

**Service a car.** Stand beside it and check the **Shift + E** prompt. It offers the most urgent job you have supplies for. Refuel from a can, charge a flat battery with a spare battery or repair damage with spare parts, scrap steel or duct tape. Starting draws on the battery. The engine charges it as you drive. Keep an eye on the headlights when idling.

**Siphon a wreck.** There are 31 civilian wrecks. Nine are burning. Bring a fuel can or empty bottle and press **Shift + E** at the wreck to draw off the remaining fuel. A can holds 20 L and a bottle holds 1 L.

**Increase cargo space.** At a Kestrel, carry three pieces of scrap steel and six units of hardware. Press **Shift + E** when **Fit roof rack** appears to add five slots. For timber, back a Fjord up to a trailer at the Cedar Bend Scale House or Crossroads garage. Get out and press **E** at the coupling to hitch or unhitch. Each trailer holds 20 logs.

**On the road.** Hold **S** to brake, then reverse. Transmission and range changes are automatic. Look down to read the dashboard. Only the driver can sound the horn with **F**. It carries 95 m and draws infected to the car.

Driving through the forest brushes leaves and low branches against the vehicle. Twigs snap, wood scrapes against the side and trunk collisions produce a heavier crack. A lethal hit on an infected adds a final vocal sound to the impact.

The paved approach west of Cedar Bend curves north toward the highway. The logging track leaves the south side of the settlement. The paper map, terrain, tires and footsteps use the same routes. Heavy braking on asphalt can lock the wheels, while gravel produces a shorter scrape. Listen for approaching footsteps and a breath before an infected grabs. A door or wall between you and the infected muffles its voice. Gunfire echoes off the hills outdoors and off the walls inside, and birds fall silent for a while after a shot.

[Listen to the game mix](qa/footsteps-and-gunfire.wav). The first 15 seconds alternate walking and sprinting on asphalt, concrete and wood. The AK, Scout, USP, carbine, MP5 and shotgun follow. The last two shots are the Scout indoors and a teammate firing it from 115 metres away. The [recording credits](src/wild/audio/SOURCES.md) cover the footfalls, gunfire and mechanical sounds.

## Controls

These are the defaults. Press **P** and open **Controls** to change bindings. Either **Shift** key works.

### Movement and flight

| Input | Action |
| --- | --- |
| Mouse | Look around, including from a vehicle |
| W / S | Move forward / back, steer in flight or climb up / down a ladder |
| A / D | Move or steer left / right |
| Space | Jump from the helicopter, open the parachute or release it. On foot, jump or leave a ladder |
| Shift | Dive in freefall, sprint on land or swim faster |
| C or Left Ctrl | Crouch |
| Q / E | Lean left / right. Hold E to lean when there is nothing to use |
| E | Open doors, take supplies, search, operate a station or help a downed teammate. Hold to skin game |
| Shift + E | Take all from an open container, pack a log, descend through an open hatch or use the second action shown |

### Weapons and binoculars

| Input | Action |
| --- | --- |
| 1 / 2 / 3 | Select primary, secondary or pistol |
| 4 | Draw the knife. With the knife out, switch to a carried bow. Press again to return to the knife |
| Wheel down / up | Next / previous weapon |
| Left mouse | Fire, light 3-hit melee combo, or chop timber/ground logs/windows. Hold with knife or axe for a charged heavy cleave; hold with a bow to draw and release to shoot |
| Right mouse | Aim a firearm, cancel a bow draw, or hold with knife/axe to guard and timed-parry incoming blows (`RMB + LMB` block-shoves) |
| R / I | Reload / check magazine |
| F | Inspect on foot. Hold for a firearm, tap for the knife or axe |
| T | Switch binoculars between regular glass and thermal mode |
| Left / right mouse in binoculars | Mark on the field map / lower binoculars |

### Gear, papers and lights

| Input | Action |
| --- | --- |
| Tab | Open or close gear and nearby storage. Hold for a quick look |
| 5 / 6 / 7 | Use first aid, eat or drink |
| 1 / 2 / 3 in storage | Exchange the primary, secondary or pistol with its rack slot |
| 5 / 6 / 7 / 8 in storage | Store a dressing, canned ration, water or plank. Add Shift to withdraw |
| R / Shift + R in storage | Store / withdraw reserve ammunition |
| Shift + click | Move an item between gear and storage |
| K | Open or close crafting. Scroll to browse and press Enter to select or make a recipe |
| N | Open field notes at the newest page or put them away. Turn pages with the wheel or left and right arrows |
| E or Enter in field notes | Copy the page's locations to the map |
| M | Open or close the field map in flight, on foot or when parked |
| L | Cycle light or headlights between on, off and automatic. Cycle a worn headlamp or douse a lit torch |
| H | Show or hide prompts |
| P or Esc | Open the laptop and pause solo play. Esc closes field notes first |

### Building and logs

| Input | Action |
| --- | --- |
| B / G | Claim a base indoors / reinforce a closed door |
| V | Open or close building plans |
| Wheel / Enter | Browse pieces / preview the selected drawing |
| Y / R | Preview the next material tier / rotate the piece |
| [ / ] | Lower / raise the preview one step |
| Left mouse / Shift + left mouse | Place a plan / keep placing the same piece |
| Right mouse | Cancel placement |
| E | Snap a carried log (+2 wood) or add an item to a plan (hold to keep building). Lift a log or load it at the back of a vehicle |
| U / J | Upgrade / repair the piece in view |
| X twice | Keep aiming at the same piece to remove it |
| T / Shift + T | Toss a log / set it at your feet |

### Driving

| Input | Action |
| --- | --- |
| E | Enter a vehicle or brake and get out. On foot at a trailer coupling, hitch or unhitch |
| Shift + E | Service a parked car, fit a roof rack or siphon a wreck |
| W / S | Accelerate / brake, then reverse |
| A / D | Steer left / right |
| Space | Handbrake |
| F | Sound the horn from the driver's seat |
| R | Move to the next free seat in a squad |

## Running and checking the project

```sh
npm ci
npm run dev
npm test
npm run build
npm run verify
npm run coop
npm run building
node scripts/ladder-grip.mjs
npm run wildlife
npm run scenes
npm run ridge
npm run snow
npm run foley
npm run survival
npm run roads
npm run audio
npm run arms
npm run weather
npm run field
npm run reel
npm run reel -- --chase
```

The build produces **dist/** and a self-contained **Blackpine.html** with locally bundled assets. `npm run coop` plays four games side by side in one browser. With `NET=real` they meet over the internet. Add `?net=local` to the address to try a squad in several tabs yourself. The verification scripts require desktop Chrome. The simulation integrates movement at 240 Hz. Rendering depends on the GPU, browser and display. Settings include Performance, High (2x anti-aliasing) and Ultra (4x), resolution scaling, a 240 FPS target and uncapped mode.

`npm run wildlife` stages both hunts in Chrome and checks weapon hits, skinning, food and saves. Set `SHOTS` to change the screenshot directory. The packed animal meshes ship with the project. `node scripts/bake-wildlife.mjs` rebuilds them from the original wildlife study using Python with NumPy, SciPy and scikit-image.

`npm run building` runs a scripted Playwright scenario at a free localhost port and writes the building photos to `qa/build-*.jpg`. It checks the knife, gathering, crafting, the axe strike in both views, log hauling and construction. It uses fixed camera positions, quiets infected and replenishes materials between pieces.

`node scripts/ladder-grip.mjs` checks climbing, pausing, reversing, free look and stepping through a hatch. The [construction report](qa/building-report.md) includes first-person and squad photos.

[Simulation](src/wild/simulation.js) · [Recipes](src/wild/survival-catalog.js) · [Construction](src/wild/building.js) · [Squad](src/wild/coop.js) · [Network](src/wild/net/session.js) · [Laptop](src/wild/laptop-view.js) · [World](src/wild/world.js) · [Survey and projects](src/wild/world-content.js) · [Vehicles](src/wild/fleet.js) · [Population](src/wild/infected-horde.js) · [Infected senses and migrations](src/wild/ecology.js) · [Local save](src/wild/run-save.js) · [Controls](src/wild/bindings.js) · [Game loop](src/wild/main.js)

## Credits

Pine Ridge uses [Snow 02 by Rob Tuytel](https://polyhaven.com/a/snow_02) and [field recordings of snow, tires and winter wind](src/wild/audio/snow/SOURCES.md).

The game plays local recordings for [infected and footsteps](src/wild/audio/infected/SOURCES.md), [vehicle sounds](src/wild/audio/braking/SOURCES.md), [forest contact and rain](src/wild/audio/brush/SOURCES.md) and [ambient sound and interactions](src/wild/audio/field/SOURCES.md). The credits in the game and offline build include the original recording links and licenses.

The [audio credits and edits](src/wild/audio/SOURCES.md) include [AK47_RELOAD_96kHz-24bit.wav](https://freesound.org/people/ermfilm/sounds/162535/) by ermfilm, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The sample was downmixed, cut, filtered, pitch adjusted and layered for Blackpine. The [pistol reload recording](https://freesound.org/people/baconandbeans/sounds/609668/) by baconandbeans is CC0. Its pistol model is unspecified.

The camera takes inspiration from [Bodycam](https://store.steampowered.com/app/2406770/Bodycam/). Aircraft, instruments, vehicles, weapons, settlements, animation and terrain layout were built for this project. Reference photographs include [AK Type 3](https://commons.wikimedia.org/wiki/File:AK_3_model.jpg), [AK rear sight](https://commons.wikimedia.org/wiki/File:AK47-rear-sight.jpg), [AK range](https://www.dvidshub.net/image/4803628/ak-range), [Romanian Army Academy](https://www.armyacademy.ro/ev_2024_10_30.php), [USP .45](https://www.shootingillustrated.com/content/hk-usp-45-review/) [M-Tac gloves](https://m-tac.us/products/m-tac-gloves-skeleton-nomex), [a field grip](https://yagai.life/article/678) and [close-ups of the knife in hand](https://www.nothingbutknives.com/fallkniven-f1-review/).

The photographic assets come from [Poly Haven under CC0](https://polyhaven.com/license). Andreas Mischok made [Gamrig](https://polyhaven.com/a/gamrig). Rob Tuytel made [Forest Ground 01](https://polyhaven.com/a/forrest_ground_01), [Forest Ground 03](https://polyhaven.com/a/forrest_ground_03) and [Aerial Grass Rock](https://polyhaven.com/a/aerial_grass_rock). Amal Kumar made [Gravel Road](https://polyhaven.com/a/gravel_road). Rico Cilliers made [Lichen Rock](https://polyhaven.com/a/lichen_rock). See [vegetation sources](src/wild/trees/SOURCES.md) for the foliage and bark credits. The [settlement atlas](src/wild/urban/SOURCES.md) adds CC0 architectural materials and custom signs, doors and windows.

