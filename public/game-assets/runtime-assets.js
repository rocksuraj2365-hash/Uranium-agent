// Max AI Game Studio — runtime procedural asset library.
// 100+ real low-poly Three.js mesh builders that work fully offline (no network, no files).
// Usage (in a game or UI):
//   import { createRuntimeAssets } from './assets/runtime-assets.js';
//   const RA = createRuntimeAssets(THREE);
//   const tree = RA.build('rt_pine_tree'); // THREE.Group, ready to add to a scene.
// No DOM APIs are used here so the module also runs in Node for tests.

export const RUNTIME_ASSET_VERSION = 2;

/** Catalog metadata for every runtime builder (also mirrored into src/game-assets.js). */
export const RUNTIME_ASSETS = [
  // ---- Nature (30) ----
  { id: 'rt_pine_tree', name: 'Stylized Pine Tree', category: 'nature', tags: ['tree', 'pine', 'forest', 'low-poly'], builder: 'pineTree', size: 5 },
  { id: 'rt_oak_tree', name: 'Stylized Oak Tree', category: 'nature', tags: ['tree', 'oak', 'forest', 'low-poly'], builder: 'oakTree', size: 5.5 },
  { id: 'rt_birch_tree', name: 'Birch Tree', category: 'nature', tags: ['tree', 'birch', 'forest'], builder: 'birchTree', size: 5 },
  { id: 'rt_palm_tree', name: 'Palm Tree', category: 'nature', tags: ['tree', 'palm', 'tropical', 'island'], builder: 'palmTree', size: 5.5 },
  { id: 'rt_dead_tree', name: 'Dead Tree', category: 'nature', tags: ['tree', 'dead', 'spooky'], builder: 'deadTree', size: 4.5 },
  { id: 'rt_snowy_pine', name: 'Snowy Pine', category: 'nature', tags: ['tree', 'snow', 'winter', 'pine'], builder: 'snowyPine', size: 5.2 },
  { id: 'rt_autumn_tree', name: 'Autumn Tree', category: 'nature', tags: ['tree', 'autumn', 'orange', 'forest'], builder: 'autumnTree', size: 5.2 },
  { id: 'rt_willow_tree', name: 'Willow Tree', category: 'nature', tags: ['tree', 'willow', 'swamp'], builder: 'willowTree', size: 5.6 },
  { id: 'rt_redwood_tree', name: 'Giant Redwood', category: 'nature', tags: ['tree', 'giant', 'redwood', 'forest'], builder: 'redwoodTree', size: 9 },
  { id: 'rt_bamboo_cluster', name: 'Bamboo Cluster', category: 'nature', tags: ['bamboo', 'plant', 'jungle'], builder: 'bambooCluster', size: 4.5 },
  { id: 'rt_cactus', name: 'Saguaro Cactus', category: 'nature', tags: ['cactus', 'desert', 'plant'], builder: 'cactus', size: 3.2 },
  { id: 'rt_bush', name: 'Leafy Bush', category: 'nature', tags: ['bush', 'shrub', 'foliage'], builder: 'bush', size: 1.4 },
  { id: 'rt_berry_bush', name: 'Berry Bush', category: 'nature', tags: ['bush', 'berries', 'food', 'survival'], builder: 'berryBush', size: 1.5 },
  { id: 'rt_fern', name: 'Fern Cluster', category: 'nature', tags: ['fern', 'plant', 'forest'], builder: 'fern', size: 0.9 },
  { id: 'rt_grass_tuft', name: 'Grass Tuft', category: 'nature', tags: ['grass', 'ground', 'foliage'], builder: 'grassTuft', size: 0.6 },
  { id: 'rt_flower_patch', name: 'Flower Patch', category: 'nature', tags: ['flowers', 'grass', 'meadow'], builder: 'flowerPatch', size: 0.7 },
  { id: 'rt_mushroom_cluster', name: 'Mushroom Cluster', category: 'nature', tags: ['mushroom', 'forest', 'forage'], builder: 'mushroomCluster', size: 0.7 },
  { id: 'rt_rock_small', name: 'Small Rock', category: 'nature', tags: ['rock', 'stone', 'prop'], builder: 'rockSmall', size: 0.8 },
  { id: 'rt_rock_medium', name: 'Medium Rock', category: 'nature', tags: ['rock', 'stone', 'boulder'], builder: 'rockMedium', size: 1.6 },
  { id: 'rt_rock_large', name: 'Large Boulder', category: 'nature', tags: ['rock', 'boulder', 'cliff'], builder: 'rockLarge', size: 3 },
  { id: 'rt_cliff_chunk', name: 'Cliff Chunk', category: 'nature', tags: ['cliff', 'rock', 'terrain'], builder: 'cliffChunk', size: 6 },
  { id: 'rt_boulder_mossy', name: 'Mossy Boulder', category: 'nature', tags: ['rock', 'moss', 'forest'], builder: 'boulderMossy', size: 2.2 },
  { id: 'rt_log', name: 'Fallen Log', category: 'nature', tags: ['log', 'wood', 'forest'], builder: 'log', size: 2.6 },
  { id: 'rt_stump', name: 'Tree Stump', category: 'nature', tags: ['stump', 'wood', 'forest'], builder: 'stump', size: 1 },
  { id: 'rt_driftwood', name: 'Driftwood', category: 'nature', tags: ['wood', 'beach', 'driftwood'], builder: 'driftwood', size: 2 },
  { id: 'rt_crystal_cluster', name: 'Crystal Cluster', category: 'nature', tags: ['crystal', 'magic', 'ore'], builder: 'crystalCluster', size: 1.8 },
  { id: 'rt_vine_pillar', name: 'Vine Pillar', category: 'nature', tags: ['vine', 'ruin', 'jungle'], builder: 'vinePillar', size: 4 },
  { id: 'rt_lily_pads', name: 'Lily Pads', category: 'nature', tags: ['lily', 'water', 'pond'], builder: 'lilyPads', size: 1.5 },
  { id: 'rt_reeds', name: 'Cattail Reeds', category: 'nature', tags: ['reeds', 'water', 'swamp'], builder: 'reeds', size: 1.6 },
  { id: 'rt_snow_rock', name: 'Snow-capped Rock', category: 'nature', tags: ['rock', 'snow', 'winter'], builder: 'snowRock', size: 1.8 },
  // ---- Props (26) ----
  { id: 'rt_crate_wood', name: 'Wooden Crate', category: 'props', tags: ['crate', 'wood', 'box'], builder: 'crateWood', size: 1.1 },
  { id: 'rt_crate_metal', name: 'Metal Crate', category: 'props', tags: ['crate', 'metal', 'military'], builder: 'crateMetal', size: 1.1 },
  { id: 'rt_crate_loot', name: 'Loot Crate', category: 'props', tags: ['crate', 'loot', 'battle-royale', 'pickup'], builder: 'crateLoot', size: 1.2 },
  { id: 'rt_barrel', name: 'Wooden Barrel', category: 'props', tags: ['barrel', 'wood', 'prop'], builder: 'barrel', size: 1.2 },
  { id: 'rt_barrel_explosive', name: 'Explosive Barrel', category: 'props', tags: ['barrel', 'explosive', 'red'], builder: 'barrelExplosive', size: 1.2 },
  { id: 'rt_campfire', name: 'Campfire', category: 'props', tags: ['campfire', 'fire', 'survival', 'light'], builder: 'campfire', size: 1.4 },
  { id: 'rt_tent', name: 'Survival Tent', category: 'props', tags: ['tent', 'camp', 'survival'], builder: 'tent', size: 2.6 },
  { id: 'rt_sleeping_bag', name: 'Sleeping Bag', category: 'props', tags: ['bed', 'camp', 'survival'], builder: 'sleepingBag', size: 1.8 },
  { id: 'rt_lantern_post', name: 'Lantern Post', category: 'props', tags: ['lantern', 'light', 'camp'], builder: 'lanternPost', size: 2.6 },
  { id: 'rt_torch', name: 'Wall Torch', category: 'props', tags: ['torch', 'fire', 'light'], builder: 'torch', size: 1.4 },
  { id: 'rt_streetlight', name: 'Street Light', category: 'props', tags: ['streetlight', 'lamp', 'urban'], builder: 'streetlight', size: 4.2 },
  { id: 'rt_signpost', name: 'Signpost', category: 'props', tags: ['sign', 'wood', 'road'], builder: 'signpost', size: 2.2 },
  { id: 'rt_bench', name: 'Park Bench', category: 'props', tags: ['bench', 'wood', 'park'], builder: 'bench', size: 1.6 },
  { id: 'rt_table', name: 'Wooden Table', category: 'props', tags: ['table', 'furniture', 'wood'], builder: 'table', size: 1.4 },
  { id: 'rt_chair', name: 'Wooden Chair', category: 'props', tags: ['chair', 'furniture', 'wood'], builder: 'chair', size: 1.3 },
  { id: 'rt_fence_segment', name: 'Fence Segment', category: 'props', tags: ['fence', 'wood', 'boundary'], builder: 'fenceSegment', size: 1.4 },
  { id: 'rt_fence_gate', name: 'Fence Gate', category: 'props', tags: ['gate', 'fence', 'wood'], builder: 'fenceGate', size: 1.8 },
  { id: 'rt_road_barrier', name: 'Road Barrier', category: 'props', tags: ['barrier', 'road', 'concrete'], builder: 'roadBarrier', size: 1.2 },
  { id: 'rt_traffic_cone', name: 'Traffic Cone', category: 'props', tags: ['cone', 'road', 'traffic'], builder: 'trafficCone', size: 0.8 },
  { id: 'rt_dumpster', name: 'Dumpster', category: 'props', tags: ['dumpster', 'urban', 'metal'], builder: 'dumpster', size: 1.8 },
  { id: 'rt_pallet', name: 'Wooden Pallet', category: 'props', tags: ['pallet', 'wood', 'industrial'], builder: 'pallet', size: 1 },
  { id: 'rt_ladder', name: 'Ladder', category: 'props', tags: ['ladder', 'wood', 'climb'], builder: 'ladder', size: 3 },
  { id: 'rt_well', name: 'Stone Well', category: 'props', tags: ['well', 'stone', 'water', 'village'], builder: 'well', size: 2.4 },
  { id: 'rt_camp_stool', name: 'Camp Stool', category: 'props', tags: ['stool', 'camp', 'wood'], builder: 'campStool', size: 0.8 },
  { id: 'rt_cooking_pot', name: 'Cooking Pot', category: 'props', tags: ['pot', 'camp', 'cooking'], builder: 'cookingPot', size: 0.8 },
  { id: 'rt_flag_pole', name: 'Flag Pole', category: 'props', tags: ['flag', 'pole', 'marker'], builder: 'flagPole', size: 4 },
  // ---- Buildings & structures (16) ----
  { id: 'rt_house_small', name: 'Small House', category: 'buildings', tags: ['house', 'building', 'village'], builder: 'houseSmall', size: 5 },
  { id: 'rt_house_two_story', name: 'Two-Story House', category: 'buildings', tags: ['house', 'building', 'town'], builder: 'houseTwoStory', size: 7.5 },
  { id: 'rt_cabin', name: 'Wooden Cabin', category: 'buildings', tags: ['cabin', 'wood', 'survival'], builder: 'cabin', size: 5 },
  { id: 'rt_tower_round', name: 'Round Tower', category: 'buildings', tags: ['tower', 'castle', 'stone'], builder: 'towerRound', size: 9 },
  { id: 'rt_tower_guard', name: 'Guard Tower', category: 'buildings', tags: ['tower', 'guard', 'outpost'], builder: 'towerGuard', size: 8 },
  { id: 'rt_wall_stone', name: 'Stone Wall', category: 'buildings', tags: ['wall', 'stone', 'fortress'], builder: 'wallStone', size: 3 },
  { id: 'rt_wall_brick', name: 'Brick Wall', category: 'buildings', tags: ['wall', 'brick', 'urban'], builder: 'wallBrick', size: 3 },
  { id: 'rt_wall_wood', name: 'Wooden Wall', category: 'buildings', tags: ['wall', 'wood', 'cabin'], builder: 'wallWood', size: 3 },
  { id: 'rt_gate_arch', name: 'Gate Arch', category: 'buildings', tags: ['gate', 'arch', 'castle'], builder: 'gateArch', size: 5 },
  { id: 'rt_bridge_wood', name: 'Wooden Bridge', category: 'buildings', tags: ['bridge', 'wood', 'river'], builder: 'bridgeWood', size: 7 },
  { id: 'rt_bridge_stone', name: 'Stone Bridge', category: 'buildings', tags: ['bridge', 'stone', 'river'], builder: 'bridgeStone', size: 8 },
  { id: 'rt_watchtower', name: 'Watchtower', category: 'buildings', tags: ['watchtower', 'wood', 'outpost'], builder: 'watchtower', size: 7 },
  { id: 'rt_bunker', name: 'Bunker', category: 'buildings', tags: ['bunker', 'military', 'concrete'], builder: 'bunker', size: 5 },
  { id: 'rt_ruin_pillar', name: 'Ruin Pillar', category: 'buildings', tags: ['ruin', 'pillar', 'ancient'], builder: 'ruinPillar', size: 4 },
  { id: 'rt_ruin_arch', name: 'Ruin Arch', category: 'buildings', tags: ['ruin', 'arch', 'ancient'], builder: 'ruinArch', size: 5 },
  { id: 'rt_warehouse', name: 'Warehouse', category: 'buildings', tags: ['warehouse', 'industrial', 'building'], builder: 'warehouse', size: 8 },
  // ---- Vehicles (10) ----
  { id: 'rt_car_sedan', name: 'Sedan Car', category: 'vehicles', tags: ['car', 'sedan', 'vehicle'], builder: 'carSedan', size: 4 },
  { id: 'rt_car_suv', name: 'SUV', category: 'vehicles', tags: ['car', 'suv', 'vehicle'], builder: 'carSuv', size: 4.4 },
  { id: 'rt_truck', name: 'Cargo Truck', category: 'vehicles', tags: ['truck', 'cargo', 'vehicle'], builder: 'truck', size: 6 },
  { id: 'rt_pickup_truck', name: 'Pickup Truck', category: 'vehicles', tags: ['pickup', 'truck', 'vehicle'], builder: 'pickupTruck', size: 4.8 },
  { id: 'rt_van', name: 'Van', category: 'vehicles', tags: ['van', 'vehicle', 'urban'], builder: 'van', size: 4.6 },
  { id: 'rt_buggy', name: 'Dune Buggy', category: 'vehicles', tags: ['buggy', 'offroad', 'vehicle'], builder: 'buggy', size: 3.6 },
  { id: 'rt_tank', name: 'Battle Tank', category: 'vehicles', tags: ['tank', 'military', 'vehicle'], builder: 'tank', size: 6 },
  { id: 'rt_boat_small', name: 'Small Boat', category: 'vehicles', tags: ['boat', 'water', 'vehicle'], builder: 'boatSmall', size: 3.6 },
  { id: 'rt_boat_sail', name: 'Sailboat', category: 'vehicles', tags: ['boat', 'sail', 'water'], builder: 'boatSail', size: 5.5 },
  { id: 'rt_motorcycle', name: 'Motorcycle', category: 'vehicles', tags: ['motorcycle', 'bike', 'vehicle'], builder: 'motorcycle', size: 2.4 },
  // ---- Weapons (12) ----
  { id: 'rt_rifle', name: 'Hunting Rifle', category: 'weapons', tags: ['rifle', 'gun', 'weapon'], builder: 'rifle', size: 1.3 },
  { id: 'rt_assault_rifle', name: 'Assault Rifle', category: 'weapons', tags: ['rifle', 'assault', 'weapon', 'battle-royale'], builder: 'assaultRifle', size: 1.2 },
  { id: 'rt_sniper_rifle', name: 'Sniper Rifle', category: 'weapons', tags: ['sniper', 'rifle', 'weapon'], builder: 'sniperRifle', size: 1.6 },
  { id: 'rt_shotgun', name: 'Shotgun', category: 'weapons', tags: ['shotgun', 'gun', 'weapon'], builder: 'shotgun', size: 1.2 },
  { id: 'rt_pistol', name: 'Pistol', category: 'weapons', tags: ['pistol', 'gun', 'weapon'], builder: 'pistol', size: 0.5 },
  { id: 'rt_smg', name: 'SMG', category: 'weapons', tags: ['smg', 'gun', 'weapon'], builder: 'smg', size: 0.8 },
  { id: 'rt_rocket_launcher', name: 'Rocket Launcher', category: 'weapons', tags: ['rocket', 'launcher', 'heavy'], builder: 'rocketLauncher', size: 1.6 },
  { id: 'rt_sword', name: 'Sword', category: 'weapons', tags: ['sword', 'melee', 'blade'], builder: 'sword', size: 1.4 },
  { id: 'rt_axe', name: 'Hatchet', category: 'weapons', tags: ['axe', 'tool', 'melee', 'survival'], builder: 'axe', size: 0.9 },
  { id: 'rt_pickaxe', name: 'Pickaxe', category: 'weapons', tags: ['pickaxe', 'tool', 'mining', 'survival'], builder: 'pickaxe', size: 1 },
  { id: 'rt_spear', name: 'Spear', category: 'weapons', tags: ['spear', 'melee', 'hunter'], builder: 'spear', size: 1.8 },
  { id: 'rt_bow', name: 'Bow', category: 'weapons', tags: ['bow', 'ranged', 'hunter'], builder: 'bow', size: 1.3 },
  // ---- Pickups (6) ----
  { id: 'rt_coin', name: 'Gold Coin', category: 'pickups', tags: ['coin', 'pickup', 'score'], builder: 'coin', size: 0.5 },
  { id: 'rt_gem', name: 'Gem', category: 'pickups', tags: ['gem', 'pickup', 'collectible'], builder: 'gem', size: 0.6 },
  { id: 'rt_star', name: 'Star', category: 'pickups', tags: ['star', 'pickup', 'score'], builder: 'star', size: 0.6 },
  { id: 'rt_health_pack', name: 'Health Pack', category: 'pickups', tags: ['health', 'medkit', 'pickup', 'battle-royale'], builder: 'healthPack', size: 0.7 },
  { id: 'rt_ammo_pickup', name: 'Ammo Box Pickup', category: 'pickups', tags: ['ammo', 'pickup', 'battle-royale'], builder: 'ammoPickup', size: 0.6 },
  { id: 'rt_armor_vest', name: 'Armor Vest', category: 'pickups', tags: ['armor', 'shield', 'pickup'], builder: 'armorVest', size: 0.7 },
  // ---- Characters (8) ----
  { id: 'rt_player_hero', name: 'Hero Character', category: 'characters', tags: ['character', 'hero', 'player'], builder: 'playerHero', size: 1.9 },
  { id: 'rt_player_soldier', name: 'Soldier Character', category: 'characters', tags: ['character', 'soldier', 'player'], builder: 'playerSoldier', size: 1.9 },
  { id: 'rt_enemy_zombie', name: 'Zombie', category: 'characters', tags: ['character', 'zombie', 'enemy', 'survival'], builder: 'enemyZombie', size: 1.9 },
  { id: 'rt_enemy_robot', name: 'Robot Enemy', category: 'characters', tags: ['character', 'robot', 'enemy'], builder: 'enemyRobot', size: 1.9 },
  { id: 'rt_enemy_skeleton', name: 'Skeleton Warrior', category: 'characters', tags: ['character', 'skeleton', 'enemy'], builder: 'enemySkeleton', size: 1.9 },
  { id: 'rt_npc_merchant', name: 'Merchant NPC', category: 'characters', tags: ['character', 'npc', 'merchant'], builder: 'npcMerchant', size: 1.8 },
  { id: 'rt_bot_soldier', name: 'Bot Soldier', category: 'characters', tags: ['character', 'bot', 'enemy', 'battle-royale'], builder: 'botSoldier', size: 1.9 },
  { id: 'rt_bot_scout', name: 'Bot Scout', category: 'characters', tags: ['character', 'bot', 'enemy', 'battle-royale'], builder: 'botScout', size: 1.7 },
  // ---- Environment & effects (8) ----
  { id: 'rt_terrain_chunk_hill', name: 'Terrain Chunk (Hill)', category: 'environments', tags: ['terrain', 'hill', 'environment'], builder: 'terrainChunkHill', size: 8 },
  { id: 'rt_terrain_chunk_flat', name: 'Terrain Chunk (Flat)', category: 'environments', tags: ['terrain', 'ground', 'environment'], builder: 'terrainChunkFlat', size: 8 },
  { id: 'rt_terrain_chunk_rocky', name: 'Terrain Chunk (Rocky)', category: 'environments', tags: ['terrain', 'rocky', 'environment'], builder: 'terrainChunkRocky', size: 8 },
  { id: 'rt_terrain_island', name: 'Floating Island', category: 'environments', tags: ['island', 'terrain', 'environment'], builder: 'terrainIsland', size: 7 },
  { id: 'rt_cloud_puff', name: 'Cloud Puff', category: 'environments', tags: ['cloud', 'sky', 'environment'], builder: 'cloudPuff', size: 4 },
  { id: 'rt_cloud_cluster', name: 'Cloud Cluster', category: 'environments', tags: ['cloud', 'sky', 'environment'], builder: 'cloudCluster', size: 9 },
  { id: 'rt_portal_ring', name: 'Portal Ring', category: 'environments', tags: ['portal', 'magic', 'goal'], builder: 'portalRing', size: 3 },
  { id: 'rt_water_plane', name: 'Water Plane', category: 'environments', tags: ['water', 'lake', 'environment'], builder: 'waterPlane', size: 6 },
];

export const RUNTIME_ASSET_IDS = RUNTIME_ASSETS.map((a) => a.id);
export const RUNTIME_ASSET_COUNT = RUNTIME_ASSETS.length;

export function createRuntimeAssets(THREE) {
  if (!THREE || !THREE.Mesh) throw new Error('createRuntimeAssets(THREE) requires the three.js module.');

  const M = (color, opts = {}) => new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.82,
    metalness: opts.metalness ?? 0.06,
    flatShading: opts.flatShading ?? true,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 0,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
    side: opts.side ?? THREE.FrontSide,
  });
  const add = (parent, geo, color, x = 0, y = 0, z = 0, opts = {}) => {
    const m = new THREE.Mesh(geo, opts.material || M(color, opts));
    m.position.set(x, y, z);
    if (opts.rot) m.rotation.set(opts.rot[0] || 0, opts.rot[1] || 0, opts.rot[2] || 0);
    if (opts.scale) {
      if (Array.isArray(opts.scale)) m.scale.set(opts.scale[0], opts.scale[1], opts.scale[2]);
      else m.scale.setScalar(opts.scale);
    }
    m.castShadow = opts.castShadow ?? true;
    m.receiveShadow = opts.receiveShadow ?? true;
    parent.add(m);
    return m;
  };
  const box = (p, w, h, d, c, x, y, z, o = {}) => add(p, new THREE.BoxGeometry(w, h, d), c, x, y, z, o);
  const cyl = (p, rt, rb, h, seg, c, x, y, z, o = {}) => add(p, new THREE.CylinderGeometry(rt, rb, h, seg || 8), c, x, y, z, o);
  const cone = (p, r, h, seg, c, x, y, z, o = {}) => add(p, new THREE.ConeGeometry(r, h, seg || 8), c, x, y, z, o);
  const sph = (p, r, c, x, y, z, o = {}) => add(p, new THREE.SphereGeometry(r, o.seg || 10, o.seg ? Math.max(6, o.seg - 2) : 8), c, x, y, z, o);
  const ico = (p, r, c, x, y, z, o = {}) => add(p, new THREE.IcosahedronGeometry(r, o.detail || 0), c, x, y, z, o);
  const tor = (p, r, t, c, x, y, z, o = {}) => add(p, new THREE.TorusGeometry(r, t, 8, 20), c, x, y, z, o);
  const group = () => new THREE.Group();

  const B = {
    // ---------------- Nature ----------------
    pineTree() {
      const g = group();
      cyl(g, 0.2, 0.32, 1.6, 7, 0x6b4a2f, 0, 0.8, 0);
      cone(g, 1.5, 2.2, 8, 0x2f6b3a, 0, 2.2, 0);
      cone(g, 1.15, 1.9, 8, 0x3a7d44, 0, 3.3, 0);
      cone(g, 0.8, 1.6, 8, 0x4a9450, 0, 4.35, 0);
      return g;
    },
    oakTree() {
      const g = group();
      cyl(g, 0.28, 0.42, 2.2, 7, 0x70492c, 0, 1.1, 0);
      box(g, 0.22, 1.4, 0.22, 0x70492c, 0.55, 2.0, 0.1, { rot: [0, 0, -0.6] });
      box(g, 0.2, 1.2, 0.2, 0x70492c, -0.5, 2.1, -0.15, { rot: [0, 0, 0.55] });
      ico(g, 1.45, 0x3d7a3b, 0, 3.4, 0);
      ico(g, 1.05, 0x4b8f45, 0.95, 3.0, 0.35);
      ico(g, 0.95, 0x356c35, -0.85, 3.15, -0.3);
      ico(g, 0.8, 0x5aa34f, 0.1, 4.35, -0.2);
      return g;
    },
    birchTree() {
      const g = group();
      cyl(g, 0.16, 0.22, 3.2, 7, 0xe8e4d8, 0, 1.6, 0);
      for (let i = 0; i < 4; i++) box(g, 0.3, 0.07, 0.05, 0x2f2f2f, 0, 0.5 + i * 0.7, 0.2);
      ico(g, 1.05, 0x7cb342, 0, 3.7, 0);
      ico(g, 0.8, 0x8bc34a, 0.55, 3.35, 0.25);
      ico(g, 0.7, 0x689f38, -0.5, 3.5, -0.2);
      return g;
    },
    palmTree() {
      const g = group();
      for (let i = 0; i < 5; i++) {
        cyl(g, 0.16 - i * 0.012, 0.2 - i * 0.012, 0.95, 7, i % 2 ? 0x9a7b4f : 0x8a6a42, Math.sin(i * 0.5) * 0.16, 0.45 + i * 0.85, 0, { rot: [0, 0, Math.sin(i * 0.5) * 0.08] });
      }
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        const leaf = box(g, 0.32, 0.06, 2.1, i % 2 ? 0x3f8f3f : 0x4fa84f, Math.cos(a) * 1.0, 4.55, Math.sin(a) * 1.0, { rot: [0.25, -a + Math.PI / 2, 0] });
        leaf.position.y -= 0.18;
      }
      sph(g, 0.22, 0x6b4a2f, 0, 4.45, 0);
      return g;
    },
    deadTree() {
      const g = group();
      cyl(g, 0.18, 0.36, 2.4, 7, 0x5a4636, 0, 1.2, 0);
      box(g, 0.16, 1.5, 0.16, 0x5a4636, 0.55, 2.7, 0, { rot: [0, 0, -0.7] });
      box(g, 0.14, 1.2, 0.14, 0x5a4636, -0.45, 2.5, 0.1, { rot: [0, 0, 0.65] });
      box(g, 0.1, 0.9, 0.1, 0x5a4636, 0.95, 3.2, 0.05, { rot: [0.2, 0, -1.1] });
      box(g, 0.1, 0.8, 0.1, 0x5a4636, -0.8, 3.05, -0.1, { rot: [-0.2, 0, 0.9] });
      return g;
    },
    snowyPine() {
      const g = B.pineTree();
      cone(g, 1.2, 0.7, 8, 0xf2f7fb, 0, 3.05, 0);
      cone(g, 0.85, 0.6, 8, 0xffffff, 0, 4.2, 0);
      cone(g, 0.55, 0.5, 8, 0xf2f7fb, 0, 4.95, 0);
      return g;
    },
    autumnTree() {
      const g = B.oakTree();
      g.traverse((o) => {
        if (o.isMesh && o.material && o.material.color) {
          const h = o.material.color.getHex();
          if (h === 0x3d7a3b || h === 0x4b8f45 || h === 0x356c35 || h === 0x5aa34f) o.material.color.setHex([0xd9772b, 0xe89b32, 0xc95a24, 0xf0b545][Math.floor(Math.random() * 4)]);
        }
      });
      return g;
    },
    willowTree() {
      const g = group();
      cyl(g, 0.32, 0.48, 2.4, 8, 0x5f4a33, 0, 1.2, 0);
      ico(g, 1.5, 0x4f8f4f, 0, 3.6, 0, { scale: [1.15, 0.85, 1.15] });
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        box(g, 0.16, 1.5, 0.16, 0x5aa35a, Math.cos(a) * 1.25, 2.65, Math.sin(a) * 1.25, { rot: [0, 0, 0] });
      }
      return g;
    },
    redwoodTree() {
      const g = group();
      cyl(g, 0.55, 0.95, 6.5, 9, 0x7a3f2a, 0, 3.25, 0);
      for (let i = 0; i < 4; i++) cone(g, 2.3 - i * 0.35, 2.4, 9, i % 2 ? 0x2b5e38 : 0x357244, 0, 5.6 + i * 1.25, 0);
      return g;
    },
    bambooCluster() {
      const g = group();
      for (let i = 0; i < 7; i++) {
        const x = (i - 3) * 0.22 + Math.sin(i * 2.1) * 0.12;
        const z = Math.cos(i * 1.7) * 0.25;
        const h = 3.2 + (i % 3) * 0.55;
        cyl(g, 0.07, 0.09, h, 6, i % 2 ? 0x6c9a3c : 0x7fae48, x, h / 2, z);
        for (let j = 0; j < 3; j++) box(g, 0.5, 0.04, 0.14, 0x8cc152, x + 0.22, h * 0.55 + j * 0.45, z, { rot: [0, i + j, 0.4] });
      }
      return g;
    },
    cactus() {
      const g = group();
      cyl(g, 0.32, 0.38, 2.6, 8, 0x3f8f4a, 0, 1.3, 0);
      sph(g, 0.32, 0x3f8f4a, 0, 2.6, 0);
      const arm = (x, y, side) => {
        cyl(g, 0.16, 0.18, 0.8, 7, 0x3f8f4a, x, y, 0, { rot: [0, 0, side * 1.0] });
        cyl(g, 0.15, 0.16, 1.0, 7, 0x3f8f4a, x + side * 0.48, y + 0.62, 0);
        sph(g, 0.15, 0x3f8f4a, x + side * 0.48, y + 1.12, 0);
      };
      arm(-0.36, 1.55, -1);
      arm(0.36, 1.9, 1);
      return g;
    },
    bush() {
      const g = group();
      ico(g, 0.7, 0x3e7d3e, 0, 0.5, 0);
      ico(g, 0.5, 0x4c9147, 0.5, 0.42, 0.15);
      ico(g, 0.48, 0x356d36, -0.48, 0.4, -0.1);
      return g;
    },
    berryBush() {
      const g = B.bush();
      const berryMat = M(0xd9364a, { roughness: 0.4, emissive: 0x4a0b12, emissiveIntensity: 0.2 });
      for (let i = 0; i < 8; i++) sph(g, 0.075, 0, 0.5 + Math.cos(i * 1.7) * 0.42, 0.55 + (i % 3) * 0.18, 0.45 + Math.sin(i * 2.3) * 0.35, { material: berryMat, castShadow: false });
      return g;
    },
    fern() {
      const g = group();
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        box(g, 0.12, 0.05, 0.9, i % 2 ? 0x3f8f4a : 0x4fa356, Math.cos(a) * 0.38, 0.35, Math.sin(a) * 0.38, { rot: [0.55, -a + Math.PI / 2, 0] });
      }
      return g;
    },
    grassTuft() {
      const g = group();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        cone(g, 0.07, 0.55 + (i % 2) * 0.2, 5, i % 2 ? 0x4f9a4a : 0x62b356, Math.cos(a) * 0.16, 0.3, Math.sin(a) * 0.16, { rot: [Math.sin(a) * 0.22, 0, -Math.cos(a) * 0.22], castShadow: false });
      }
      return g;
    },
    flowerPatch() {
      const g = group();
      const cols = [0xff6b8a, 0xffd166, 0xc084fc, 0xffffff, 0xff8c42];
      for (let i = 0; i < 9; i++) {
        const x = Math.cos(i * 2.4) * (0.2 + (i % 3) * 0.18);
        const z = Math.sin(i * 2.4) * (0.2 + (i % 3) * 0.18);
        cyl(g, 0.025, 0.03, 0.38, 5, 0x4c8f45, x, 0.19, z, { castShadow: false });
        sph(g, 0.11, cols[i % cols.length], x, 0.42, z, { seg: 6, castShadow: false });
        sph(g, 0.045, 0xffe066, x, 0.44, z, { seg: 5, castShadow: false });
      }
      return g;
    },
    mushroomCluster() {
      const g = group();
      for (let i = 0; i < 4; i++) {
        const x = (i - 1.5) * 0.3;
        const z = Math.sin(i * 1.9) * 0.18;
        const s = 0.7 + (i % 2) * 0.35;
        cyl(g, 0.07 * s, 0.09 * s, 0.32 * s, 6, 0xf0e6d2, x, 0.16 * s, z);
        cone(g, 0.24 * s, 0.24 * s, 8, i % 2 ? 0xd94a4a : 0xc23b3b, x, 0.4 * s, z);
        sph(g, 0.05 * s, 0xffffff, x + 0.09 * s, 0.48 * s, z, { seg: 5, castShadow: false });
      }
      return g;
    },
    rockSmall() {
      const g = group();
      ico(g, 0.5, 0x7d7f82, 0, 0.32, 0, { scale: [1.2, 0.75, 1], detail: 0 });
      ico(g, 0.28, 0x6b6d70, 0.42, 0.2, 0.2);
      return g;
    },
    rockMedium() {
      const g = group();
      ico(g, 0.9, 0x777a7e, 0, 0.55, 0, { scale: [1.25, 0.85, 1.05] });
      ico(g, 0.55, 0x63666a, 0.75, 0.35, 0.3, { scale: [1, 0.75, 0.9] });
      ico(g, 0.4, 0x8a8d91, -0.62, 0.25, -0.3);
      return g;
    },
    rockLarge() {
      const g = group();
      ico(g, 1.7, 0x6f7377, 0, 1.0, 0, { scale: [1.25, 0.95, 1.1] });
      ico(g, 1.05, 0x5d6165, 1.35, 0.7, 0.45);
      ico(g, 0.85, 0x80858a, -1.15, 0.55, -0.5);
      ico(g, 0.6, 0x666a6e, 0.3, 2.05, -0.35);
      return g;
    },
    cliffChunk() {
      const g = group();
      ico(g, 3.0, 0x6b6862, 0, 2.2, 0, { scale: [1.2, 1.35, 1.0], detail: 1 });
      ico(g, 2.1, 0x7b776f, 2.2, 1.2, 0.6, { scale: [1, 0.9, 1.1] });
      ico(g, 1.6, 0x5c5954, -2.1, 0.9, -0.4);
      return g;
    },
    boulderMossy() {
      const g = B.rockMedium();
      ico(g, 0.8, 0x4f8a45, 0, 1.05, 0, { scale: [1.15, 0.35, 0.95] });
      ico(g, 0.42, 0x5fa052, 0.6, 1.05, 0.3, { scale: [1, 0.4, 1] });
      return g;
    },
    log() {
      const g = group();
      const trunk = cyl(g, 0.3, 0.34, 2.6, 8, 0x6b4a2f, 0, 0.34, 0, { rot: [0, 0, Math.PI / 2] });
      trunk.rotation.z = Math.PI / 2;
      cyl(g, 0.24, 0.24, 0.06, 8, 0xc9a06a, 1.33, 0.34, 0, { rot: [0, 0, Math.PI / 2] });
      cyl(g, 0.24, 0.24, 0.06, 8, 0xc9a06a, -1.33, 0.34, 0, { rot: [0, 0, Math.PI / 2] });
      box(g, 0.14, 0.5, 0.14, 0x6b4a2f, 0.4, 0.68, 0.05, { rot: [0, 0, -0.6] });
      return g;
    },
    stump() {
      const g = group();
      cyl(g, 0.42, 0.55, 0.75, 9, 0x6b4a2f, 0, 0.38, 0);
      cyl(g, 0.36, 0.36, 0.05, 9, 0xc9a06a, 0, 0.77, 0);
      cyl(g, 0.12, 0.15, 0.4, 6, 0x6b4a2f, 0.55, 0.2, 0.1, { rot: [0, 0, -1.2] });
      return g;
    },
    driftwood() {
      const g = group();
      cyl(g, 0.12, 0.16, 1.8, 7, 0x9a8f7a, 0, 0.2, 0, { rot: [0, 0.3, Math.PI / 2] });
      cyl(g, 0.08, 0.1, 0.9, 6, 0x8a7f6a, 0.4, 0.42, 0.15, { rot: [0.4, 0, 0.9] });
      return g;
    },
    crystalCluster() {
      const g = group();
      const c = M(0x58d6ff, { roughness: 0.2, metalness: 0.3, emissive: 0x1e90ff, emissiveIntensity: 0.55 });
      const octa = (r, h, x, z, tilt) => {
        const m = new THREE.Mesh(new THREE.OctahedronGeometry(r, 0), c);
        m.position.set(x, h, z);
        m.scale.y = 2.2;
        m.rotation.z = tilt;
        m.castShadow = true;
        g.add(m);
      };
      octa(0.34, 0.8, 0, 0, 0);
      octa(0.24, 0.55, 0.35, 0.1, -0.35);
      octa(0.2, 0.45, -0.32, 0.18, 0.4);
      octa(0.16, 0.35, 0.1, -0.3, 0.15);
      ico(g, 0.45, 0x5c5f63, 0, 0.12, 0, { scale: [1.3, 0.45, 1.1] });
      return g;
    },
    vinePillar() {
      const g = group();
      cyl(g, 0.5, 0.62, 3.4, 8, 0x9a978c, 0, 1.7, 0);
      box(g, 1.4, 0.28, 1.4, 0xa8a499, 0, 0.14, 0);
      box(g, 1.3, 0.28, 1.3, 0x8f8b80, 0, 3.4, 0);
      for (let i = 0; i < 7; i++) {
        const a = i * 1.9;
        ico(g, 0.22, i % 2 ? 0x4c8f45 : 0x3d7a3b, Math.cos(a) * 0.55, 0.5 + i * 0.42, Math.sin(a) * 0.55);
      }
      return g;
    },
    lilyPads() {
      const g = group();
      for (let i = 0; i < 5; i++) {
        const x = Math.cos(i * 1.8) * (0.35 + (i % 2) * 0.3);
        const z = Math.sin(i * 1.8) * (0.35 + (i % 2) * 0.3);
        cyl(g, 0.32, 0.32, 0.04, 12, i % 2 ? 0x3f8f4a : 0x4fa356, x, 0.03, z, { rot: [0, i, 0] });
        if (i === 0) sph(g, 0.12, 0xff8fb5, x, 0.1, z, { seg: 6 });
      }
      return g;
    },
    reeds() {
      const g = group();
      for (let i = 0; i < 8; i++) {
        const x = (i - 3.5) * 0.16;
        const z = Math.sin(i * 1.3) * 0.2;
        const h = 1.1 + (i % 3) * 0.35;
        cyl(g, 0.035, 0.05, h, 5, 0x5f8f4a, x, h / 2, z, { castShadow: false });
        cyl(g, 0.075, 0.075, 0.28, 6, 0x6b4a2f, x, h * 0.82, z, { castShadow: false });
      }
      return g;
    },
    snowRock() {
      const g = B.rockMedium();
      ico(g, 0.85, 0xf4f8fb, 0, 0.95, 0, { scale: [1.1, 0.35, 0.95] });
      return g;
    },
    // ---------------- Props ----------------
    crateWood() {
      const g = group();
      box(g, 1, 1, 1, 0x9a6b3f, 0, 0.5, 0);
      for (const x of [-0.51, 0.51]) for (const z of [-0.51, 0.51]) box(g, 0.12, 1.05, 0.12, 0x6b4a2f, x, 0.52, z);
      box(g, 1.06, 0.1, 0.1, 0x6b4a2f, 0, 0.92, 0.51);
      box(g, 1.06, 0.1, 0.1, 0x6b4a2f, 0, 0.08, 0.51);
      box(g, 1.06, 0.1, 0.1, 0x6b4a2f, 0, 0.92, -0.51);
      return g;
    },
    crateMetal() {
      const g = group();
      box(g, 1, 1, 1, 0x4b5563, 0, 0.5, 0, { metalness: 0.55, roughness: 0.4 });
      for (const x of [-0.48, 0.48]) for (const z of [-0.48, 0.48]) box(g, 0.1, 1.04, 0.1, 0x8b95a3, x, 0.52, z, { metalness: 0.7, roughness: 0.3 });
      box(g, 0.5, 0.12, 0.06, 0x2b3440, 0, 0.55, 0.52);
      return g;
    },
    crateLoot() {
      const g = group();
      box(g, 1.1, 0.75, 0.8, 0x2f4f6f, 0, 0.38, 0, { metalness: 0.4, roughness: 0.45 });
      box(g, 1.14, 0.14, 0.84, 0x3f6f9f, 0, 0.78, 0, { metalness: 0.5, roughness: 0.35 });
      box(g, 0.16, 0.78, 0.86, 0xffd166, 0, 0.4, 0, { emissive: 0xffb703, emissiveIntensity: 0.5, metalness: 0.6 });
      box(g, 0.3, 0.22, 0.05, 0xffe28a, 0, 0.42, 0.42, { emissive: 0xffd166, emissiveIntensity: 0.8 });
      return g;
    },
    barrel() {
      const g = group();
      cyl(g, 0.42, 0.42, 1.1, 12, 0x8a5a34, 0, 0.55, 0);
      for (const y of [0.18, 0.55, 0.92]) tor(g, 0.43, 0.045, 0x4a4a4a, 0, y, 0, { rot: [Math.PI / 2, 0, 0], metalness: 0.6, roughness: 0.4 });
      return g;
    },
    barrelExplosive() {
      const g = group();
      cyl(g, 0.42, 0.42, 1.1, 12, 0xb8322a, 0, 0.55, 0);
      for (const y of [0.2, 0.9]) tor(g, 0.43, 0.045, 0x2b2b2b, 0, y, 0, { rot: [Math.PI / 2, 0, 0], metalness: 0.5 });
      box(g, 0.34, 0.34, 0.04, 0xffd166, 0, 0.55, 0.43, { emissive: 0xffb703, emissiveIntensity: 0.4 });
      return g;
    },
    campfire() {
      const g = group();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        ico(g, 0.22, 0x6b6d70, Math.cos(a) * 0.55, 0.16, Math.sin(a) * 0.55);
      }
      cyl(g, 0.08, 0.1, 0.9, 6, 0x5a3d26, 0.18, 0.26, 0, { rot: [0, 0, 1.15] });
      cyl(g, 0.08, 0.1, 0.9, 6, 0x5a3d26, -0.18, 0.26, 0.05, { rot: [0.2, 0, -1.15] });
      cone(g, 0.32, 0.8, 7, 0xff8c1a, 0, 0.62, 0, { emissive: 0xff6b00, emissiveIntensity: 1.1, material: M(0xff8c1a, { emissive: 0xff6b00, emissiveIntensity: 1.2, transparent: true, opacity: 0.92 }) });
      cone(g, 0.18, 0.55, 7, 0xffe066, 0, 0.58, 0, { material: M(0xffe066, { emissive: 0xffd000, emissiveIntensity: 1.4, transparent: true, opacity: 0.95 }) });
      const light = new THREE.PointLight(0xff9a3c, 18, 16, 2);
      light.position.set(0, 1.0, 0);
      g.add(light);
      g.userData.light = light;
      return g;
    },
    tent() {
      const g = group();
      const a = box(g, 2.4, 1.7, 2.0, 0xd9b382, 0, 0.85, 0);
      a.geometry = new THREE.CylinderGeometry(1.2, 1.2, 2.0, 3, 1, false);
      a.rotation.x = Math.PI / 2;
      a.rotation.z = 0;
      a.position.y = 0.6;
      box(g, 0.12, 0.12, 2.3, 0x5a3d26, 0, 1.75, 0, { rot: [0, 0, 0] });
      box(g, 0.7, 1.2, 0.04, 0x3a2a1a, 0, 0.55, 1.01, { rot: [0.1, 0, 0] });
      return g;
    },
    sleepingBag() {
      const g = group();
      box(g, 0.9, 0.14, 1.9, 0x3f6f9f, 0, 0.09, 0);
      box(g, 0.86, 0.18, 0.5, 0xe8e4d8, 0, 0.18, -0.65);
      box(g, 0.94, 0.05, 1.92, 0x2f557a, 0, 0.02, 0);
      return g;
    },
    lanternPost() {
      const g = group();
      cyl(g, 0.09, 0.13, 2.4, 7, 0x4a3524, 0, 1.2, 0);
      box(g, 0.7, 0.1, 0.1, 0x4a3524, 0.3, 2.35, 0);
      box(g, 0.26, 0.34, 0.26, 0xffd166, 0.62, 2.05, 0, { emissive: 0xffb703, emissiveIntensity: 0.9, transparent: true, opacity: 0.9 });
      box(g, 0.32, 0.06, 0.32, 0x2b2b2b, 0.62, 2.25, 0);
      const light = new THREE.PointLight(0xffc46b, 10, 12, 2);
      light.position.set(0.62, 2.0, 0);
      g.add(light);
      g.userData.light = light;
      return g;
    },
    torch() {
      const g = group();
      cyl(g, 0.06, 0.08, 1.0, 6, 0x5a3d26, 0, 0.5, 0);
      cone(g, 0.2, 0.45, 7, 0xff8c1a, 0, 1.18, 0, { material: M(0xff8c1a, { emissive: 0xff6b00, emissiveIntensity: 1.2 }) });
      const light = new THREE.PointLight(0xffa64d, 8, 9, 2);
      light.position.set(0, 1.2, 0);
      g.add(light);
      return g;
    },
    streetlight() {
      const g = group();
      cyl(g, 0.12, 0.18, 3.8, 8, 0x3b4149, 0, 1.9, 0, { metalness: 0.6, roughness: 0.4 });
      box(g, 1.1, 0.12, 0.12, 0x3b4149, 0.45, 3.78, 0, { metalness: 0.6, roughness: 0.4 });
      box(g, 0.6, 0.14, 0.32, 0x2b3037, 0.95, 3.68, 0);
      box(g, 0.46, 0.08, 0.24, 0xfff1b8, 0.95, 3.59, 0, { emissive: 0xffe28a, emissiveIntensity: 1.2 });
      const light = new THREE.PointLight(0xffe0a0, 16, 18, 2);
      light.position.set(0.95, 3.4, 0);
      g.add(light);
      g.userData.light = light;
      return g;
    },
    signpost() {
      const g = group();
      cyl(g, 0.08, 0.1, 2.0, 6, 0x6b4a2f, 0, 1.0, 0);
      box(g, 1.1, 0.34, 0.08, 0xb08a5a, 0.3, 1.65, 0, { rot: [0, 0, -0.06] });
      box(g, 0.85, 0.26, 0.08, 0x9a7748, -0.2, 1.2, 0, { rot: [0, 0, 0.08] });
      return g;
    },
    bench() {
      const g = group();
      box(g, 1.6, 0.1, 0.5, 0x9a6b3f, 0, 0.48, 0);
      box(g, 1.6, 0.5, 0.08, 0x8a5d35, 0, 0.78, -0.24, { rot: [-0.12, 0, 0] });
      for (const x of [-0.65, 0.65]) {
        box(g, 0.1, 0.48, 0.44, 0x3b3b3b, x, 0.24, 0, { metalness: 0.5 });
      }
      return g;
    },
    table() {
      const g = group();
      box(g, 1.4, 0.1, 0.85, 0x9a6b3f, 0, 0.82, 0);
      for (const x of [-0.58, 0.58]) for (const z of [-0.32, 0.32]) box(g, 0.1, 0.8, 0.1, 0x6b4a2f, x, 0.4, z);
      return g;
    },
    chair() {
      const g = group();
      box(g, 0.55, 0.08, 0.55, 0x9a6b3f, 0, 0.5, 0);
      box(g, 0.55, 0.6, 0.08, 0x8a5d35, 0, 0.82, -0.24);
      for (const x of [-0.22, 0.22]) for (const z of [-0.22, 0.22]) box(g, 0.07, 0.5, 0.07, 0x6b4a2f, x, 0.25, z);
      return g;
    },
    fenceSegment() {
      const g = group();
      for (const x of [-0.85, 0.85]) box(g, 0.14, 1.3, 0.14, 0x6b4a2f, x, 0.65, 0);
      box(g, 1.9, 0.12, 0.08, 0x9a6b3f, 0, 0.95, 0);
      box(g, 1.9, 0.12, 0.08, 0x9a6b3f, 0, 0.5, 0);
      for (let i = 0; i < 4; i++) box(g, 0.12, 1.0, 0.06, 0xb08a5a, -0.6 + i * 0.4, 0.68, 0.03);
      return g;
    },
    fenceGate() {
      const g = group();
      for (const x of [-0.9, 0.9]) box(g, 0.18, 1.7, 0.18, 0x5a3d26, x, 0.85, 0);
      box(g, 1.9, 0.14, 0.14, 0x6b4a2f, 0, 1.55, 0);
      for (let i = 0; i < 5; i++) box(g, 0.12, 1.2, 0.08, 0x9a6b3f, -0.62 + i * 0.31, 0.85, 0);
      box(g, 1.5, 0.12, 0.1, 0x8a5d35, 0, 1.05, 0.03, { rot: [0, 0, 0.16] });
      return g;
    },
    roadBarrier() {
      const g = group();
      box(g, 1.8, 0.75, 0.5, 0xb9b6ae, 0, 0.38, 0);
      box(g, 1.84, 0.16, 0.54, 0xd94a3a, 0, 0.72, 0);
      for (let i = 0; i < 3; i++) box(g, 0.2, 0.2, 0.55, 0xffffff, -0.6 + i * 0.6, 0.72, 0);
      return g;
    },
    trafficCone() {
      const g = group();
      box(g, 0.46, 0.06, 0.46, 0x2b2b2b, 0, 0.03, 0);
      cone(g, 0.22, 0.72, 8, 0xff6b1a, 0, 0.42, 0);
      cyl(g, 0.15, 0.17, 0.12, 8, 0xffffff, 0, 0.44, 0);
      return g;
    },
    dumpster() {
      const g = group();
      box(g, 1.9, 1.1, 1.1, 0x2f6f4f, 0, 0.62, 0, { metalness: 0.35, roughness: 0.55 });
      box(g, 1.96, 0.12, 1.16, 0x245a40, 0, 1.22, 0, { rot: [0.06, 0, 0] });
      for (const x of [-0.75, 0.75]) for (const z of [-0.42, 0.42]) cyl(g, 0.1, 0.1, 0.1, 8, 0x1c1c1c, x, 0.08, z, { rot: [0, 0, Math.PI / 2] });
      return g;
    },
    pallet() {
      const g = group();
      for (let i = 0; i < 5; i++) box(g, 1.2, 0.05, 0.14, 0xb08a5a, 0, 0.16, -0.42 + i * 0.21);
      for (const z of [-0.42, 0, 0.42]) box(g, 1.2, 0.1, 0.12, 0x8a6a42, 0, 0.08, z);
      return g;
    },
    ladder() {
      const g = group();
      for (const x of [-0.28, 0.28]) box(g, 0.09, 2.8, 0.09, 0x9a6b3f, x, 1.4, 0);
      for (let i = 0; i < 7; i++) box(g, 0.62, 0.07, 0.07, 0xb08a5a, 0, 0.25 + i * 0.4, 0);
      return g;
    },
    well() {
      const g = group();
      cyl(g, 0.85, 0.95, 0.9, 12, 0x8a8d91, 0, 0.45, 0);
      cyl(g, 0.68, 0.68, 0.92, 12, 0x1e3a5f, 0, 0.47, 0);
      for (const x of [-0.75, 0.75]) box(g, 0.14, 2.2, 0.14, 0x6b4a2f, x, 1.4, 0);
      box(g, 1.7, 0.14, 0.14, 0x6b4a2f, 0, 2.45, 0);
      cone(g, 1.25, 0.75, 4, 0x8a3f2f, 0, 2.9, 0, { rot: [0, Math.PI / 4, 0] });
      return g;
    },
    campStool() {
      const g = group();
      cyl(g, 0.26, 0.26, 0.08, 10, 0x9a6b3f, 0, 0.5, 0);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        box(g, 0.07, 0.55, 0.07, 0x6b4a2f, Math.cos(a) * 0.18, 0.25, Math.sin(a) * 0.18, { rot: [Math.sin(a) * 0.25, 0, -Math.cos(a) * 0.25] });
      }
      return g;
    },
    cookingPot() {
      const g = group();
      cyl(g, 0.32, 0.26, 0.36, 12, 0x2b2f36, 0, 0.3, 0, { metalness: 0.6, roughness: 0.35 });
      cyl(g, 0.34, 0.34, 0.05, 12, 0x3a3f48, 0, 0.5, 0, { metalness: 0.6 });
      box(g, 0.9, 0.05, 0.05, 0x2b2f36, 0, 0.56, 0, { metalness: 0.6 });
      for (let i = 0; i < 3; i++) ico(g, 0.1, 0x6b6d70, Math.cos(i * 2.1) * 0.4, 0.06, Math.sin(i * 2.1) * 0.4);
      return g;
    },
    flagPole() {
      const g = group();
      cyl(g, 0.06, 0.09, 3.8, 7, 0x8a8d91, 0, 1.9, 0, { metalness: 0.5 });
      box(g, 1.3, 0.8, 0.05, 0xe63946, 0.68, 3.25, 0);
      box(g, 0.4, 0.8, 0.06, 0xffd166, 0.24, 3.25, 0);
      return g;
    },
    // ---------------- Buildings ----------------
    houseSmall() {
      const g = group();
      box(g, 4.2, 2.6, 3.6, 0xe8dcc8, 0, 1.3, 0);
      cone(g, 3.3, 1.8, 4, 0x8a3f2f, 0, 3.5, 0, { rot: [0, Math.PI / 4, 0] });
      box(g, 0.9, 1.7, 0.12, 0x5a3d26, 0, 0.85, 1.82);
      box(g, 0.9, 0.9, 0.1, 0x8ecae6, -1.2, 1.6, 1.82, { emissive: 0xffe28a, emissiveIntensity: 0.25 });
      box(g, 0.9, 0.9, 0.1, 0x8ecae6, 1.2, 1.6, 1.82, { emissive: 0xffe28a, emissiveIntensity: 0.25 });
      box(g, 0.55, 1.4, 0.55, 0x8a8d91, 1.3, 3.9, -0.7);
      return g;
    },
    houseTwoStory() {
      const g = group();
      box(g, 4.4, 5.2, 4.0, 0xd9cbb4, 0, 2.6, 0);
      box(g, 4.8, 0.3, 4.4, 0x8a7a64, 0, 5.3, 0);
      box(g, 4.8, 0.22, 4.4, 0x8a7a64, 0, 2.7, 0);
      cone(g, 3.6, 1.9, 4, 0x6b3a2f, 0, 6.35, 0, { rot: [0, Math.PI / 4, 0] });
      box(g, 1.0, 2.0, 0.12, 0x5a3d26, 0, 1.0, 2.02);
      for (const y of [1.5, 4.0]) for (const x of [-1.3, 1.3]) box(g, 0.85, 0.95, 0.1, 0x8ecae6, x, y, 2.02, { emissive: 0xffe28a, emissiveIntensity: 0.22 });
      box(g, 0.6, 1.5, 0.6, 0x8a8d91, -1.4, 6.0, -0.8);
      return g;
    },
    cabin() {
      const g = group();
      box(g, 4.0, 2.4, 3.4, 0x8a5d35, 0, 1.2, 0);
      for (let i = 0; i < 6; i++) box(g, 4.06, 0.06, 3.46, 0x6b4a2f, 0, 0.3 + i * 0.4, 0);
      cone(g, 3.0, 1.6, 4, 0x3f5f3a, 0, 3.2, 0, { rot: [0, Math.PI / 4, 0] });
      box(g, 0.9, 1.7, 0.12, 0x4a3524, 0, 0.85, 1.72);
      box(g, 0.8, 0.8, 0.1, 0xffe28a, -1.2, 1.5, 1.72, { emissive: 0xffd166, emissiveIntensity: 0.55 });
      box(g, 0.5, 1.6, 0.5, 0x777a7e, 1.3, 3.6, -0.6);
      return g;
    },
    towerRound() {
      const g = group();
      cyl(g, 1.7, 2.0, 6.5, 12, 0x9a978c, 0, 3.25, 0);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        box(g, 0.55, 0.7, 0.45, 0xa8a499, Math.cos(a) * 1.78, 6.85, Math.sin(a) * 1.78, { rot: [0, -a + Math.PI / 2, 0] });
      }
      cone(g, 2.1, 2.0, 12, 0x6b3a2f, 0, 8.1, 0);
      box(g, 0.9, 1.8, 0.2, 0x3a2a1a, 0, 1.0, 1.95);
      for (const y of [3.2, 5.0]) box(g, 0.35, 0.7, 0.2, 0x2b2f36, 0, y, 1.95);
      return g;
    },
    towerGuard() {
      const g = group();
      for (const x of [-1.1, 1.1]) for (const z of [-1.1, 1.1]) box(g, 0.24, 4.6, 0.24, 0x6b4a2f, x, 2.3, z);
      box(g, 3.0, 0.28, 3.0, 0x8a5d35, 0, 4.7, 0);
      for (const x of [-1.35, 0, 1.35]) {
        box(g, 0.14, 0.9, 0.14, 0x6b4a2f, x, 5.25, 1.35);
        box(g, 0.14, 0.9, 0.14, 0x6b4a2f, x, 5.25, -1.35);
      }
      for (const z of [-1.35, 0, 1.35]) {
        box(g, 0.14, 0.9, 0.14, 0x6b4a2f, 1.35, 5.25, z);
        box(g, 0.14, 0.9, 0.14, 0x6b4a2f, -1.35, 5.25, z);
      }
      cone(g, 2.4, 1.5, 4, 0x7a4a2f, 0, 6.6, 0, { rot: [0, Math.PI / 4, 0] });
      for (const x of [-1.1, 1.1]) box(g, 0.12, 1.9, 0.12, 0x6b4a2f, x, 2.0, 1.12, { rot: [0.35, 0, 0] });
      return g;
    },
    wallStone() {
      const g = group();
      box(g, 4.0, 1.8, 0.7, 0x8f8b80, 0, 0.9, 0);
      for (let i = 0; i < 4; i++) box(g, 0.6, 0.45, 0.72, 0x9a978c, -1.5 + i * 1.0, 2.0, 0);
      for (let i = 0; i < 5; i++) box(g, 0.7, 0.08, 0.74, 0x777469, -1.6 + i * 0.8, 0.45, 0);
      return g;
    },
    wallBrick() {
      const g = group();
      box(g, 4.0, 2.4, 0.5, 0x9c4a35, 0, 1.2, 0);
      for (let r = 0; r < 6; r++) {
        for (let i = 0; i < 6; i++) {
          box(g, 0.6, 0.34, 0.54, (r + i) % 2 ? 0xb35942 : 0x8f3f2c, -1.65 + i * 0.66 + (r % 2) * 0.3, 0.22 + r * 0.38, 0);
        }
      }
      box(g, 4.2, 0.16, 0.66, 0x777469, 0, 2.5, 0);
      return g;
    },
    wallWood() {
      const g = group();
      for (let i = 0; i < 6; i++) box(g, 0.56, 2.3, 0.26, i % 2 ? 0x9a6b3f : 0x8a5d35, -1.6 + i * 0.64, 1.15, 0);
      box(g, 4.0, 0.18, 0.32, 0x6b4a2f, 0, 2.35, 0);
      box(g, 4.0, 0.18, 0.32, 0x6b4a2f, 0, 0.12, 0);
      return g;
    },
    gateArch() {
      const g = group();
      for (const x of [-1.6, 1.6]) {
        box(g, 0.9, 4.0, 0.9, 0x8f8b80, x, 2.0, 0);
        box(g, 1.1, 0.3, 1.1, 0x9a978c, x, 4.1, 0);
      }
      box(g, 4.2, 0.8, 1.0, 0x9a978c, 0, 4.4, 0);
      box(g, 2.4, 0.35, 1.05, 0x777469, 0, 4.05, 0);
      return g;
    },
    bridgeWood() {
      const g = group();
      box(g, 6.4, 0.22, 2.0, 0x9a6b3f, 0, 0.3, 0);
      for (let i = 0; i < 12; i++) box(g, 0.08, 0.02, 2.0, 0x6b4a2f, -2.8 + i * 0.5, 0.42, 0);
      for (const z of [-0.95, 0.95]) {
        for (let i = 0; i < 5; i++) box(g, 0.14, 1.0, 0.14, 0x6b4a2f, -2.8 + i * 1.4, 0.85, z);
        box(g, 6.0, 0.12, 0.12, 0x8a5d35, 0, 1.3, z);
      }
      return g;
    },
    bridgeStone() {
      const g = group();
      box(g, 7.0, 0.4, 2.4, 0x9a978c, 0, 0.3, 0);
      for (const z of [-1.1, 1.1]) {
        box(g, 7.0, 0.65, 0.3, 0x8f8b80, 0, 0.82, z);
        for (let i = 0; i < 5; i++) box(g, 0.45, 0.4, 0.45, 0xa8a499, -2.8 + i * 1.4, 1.2, z);
      }
      for (const x of [-2.3, 2.3]) box(g, 0.9, 1.8, 2.2, 0x777469, x, -0.5, 0);
      return g;
    },
    watchtower() {
      const g = group();
      for (const x of [-0.85, 0.85]) for (const z of [-0.85, 0.85]) box(g, 0.22, 4.8, 0.22, 0x6b4a2f, x, 2.4, z, { rot: [z * 0.04, 0, -x * 0.04] });
      box(g, 2.2, 0.25, 2.2, 0x8a5d35, 0, 4.9, 0);
      box(g, 2.1, 0.85, 0.12, 0x9a6b3f, 0, 5.5, 1.0);
      box(g, 2.1, 0.85, 0.12, 0x9a6b3f, 0, 5.5, -1.0);
      box(g, 0.12, 0.85, 2.1, 0x9a6b3f, 1.0, 5.5, 0);
      box(g, 0.12, 0.85, 2.1, 0x9a6b3f, -1.0, 5.5, 0);
      cone(g, 1.9, 1.2, 4, 0x7a4a2f, 0, 6.85, 0, { rot: [0, Math.PI / 4, 0] });
      return g;
    },
    bunker() {
      const g = group();
      box(g, 4.4, 1.8, 3.2, 0x6f7377, 0, 0.9, 0);
      box(g, 3.4, 0.5, 2.4, 0x5d6165, 0, 1.95, 0);
      box(g, 1.6, 0.42, 0.18, 0x23272c, 0, 1.25, 1.62);
      box(g, 1.0, 1.4, 0.14, 0x3a3f45, -1.4, 0.7, 1.62);
      box(g, 0.3, 1.0, 0.3, 0x4a4f55, 1.6, 2.4, -0.6);
      return g;
    },
    ruinPillar() {
      const g = group();
      box(g, 1.1, 0.3, 1.1, 0x9a978c, 0, 0.15, 0);
      cyl(g, 0.38, 0.44, 2.8, 9, 0xa8a499, 0, 1.7, 0);
      box(g, 0.95, 0.26, 0.95, 0x8f8b80, 0, 3.2, 0);
      box(g, 0.7, 0.5, 0.7, 0x8f8b80, 0.12, 3.55, 0.05, { rot: [0.1, 0.4, 0.08] });
      for (let i = 0; i < 3; i++) ico(g, 0.2, 0x9a978c, Math.cos(i * 2.1) * 0.7, 0.15, Math.sin(i * 2.1) * 0.7);
      return g;
    },
    ruinArch() {
      const g = group();
      for (const x of [-1.5, 1.5]) {
        box(g, 0.8, 3.0, 0.8, 0xa8a499, x, 1.5, 0);
        box(g, 1.0, 0.25, 1.0, 0x9a978c, x, 3.1, 0);
      }
      box(g, 2.6, 0.7, 0.85, 0x9a978c, 0, 3.45, 0);
      box(g, 1.0, 0.5, 0.85, 0x8f8b80, 1.5, 3.8, 0, { rot: [0, 0, 0.15] });
      for (let i = 0; i < 4; i++) ico(g, 0.22, 0xa8a499, -2.1 + i * 1.4, 0.12, 0.9);
      return g;
    },
    warehouse() {
      const g = group();
      box(g, 7.0, 4.0, 5.0, 0x7f8a94, 0, 2.0, 0, { metalness: 0.25, roughness: 0.6 });
      box(g, 7.2, 0.3, 5.2, 0x5f6a74, 0, 4.1, 0);
      for (let i = 0; i < 4; i++) box(g, 0.08, 4.0, 5.04, 0x6b7680, -2.4 + i * 1.6, 2.0, 0);
      box(g, 2.4, 2.8, 0.16, 0x3a424a, 0, 1.4, 2.55);
      box(g, 2.5, 0.12, 0.2, 0xd9b23a, 0, 2.85, 2.56);
      box(g, 0.9, 0.7, 0.12, 0xffe28a, 2.4, 2.8, 2.55, { emissive: 0xffd166, emissiveIntensity: 0.4 });
      return g;
    },
    // ---------------- Vehicles ----------------
    carSedan() {
      const g = group();
      box(g, 1.9, 0.55, 4.0, 0xc0392b, 0, 0.62, 0);
      box(g, 1.7, 0.55, 2.0, 0xb33225, 0, 1.05, -0.15);
      box(g, 1.62, 0.42, 1.9, 0x8ecae6, 0, 1.08, -0.15, { transparent: true, opacity: 0.65, roughness: 0.15 });
      for (const x of [-0.92, 0.92]) for (const z of [-1.25, 1.25]) {
        const w = cyl(g, 0.34, 0.34, 0.24, 12, 0x1c1c1c, x, 0.34, z, { rot: [0, 0, Math.PI / 2] });
        w.material.roughness = 0.9;
      }
      for (const z of [-1.42, 1.42]) box(g, 1.7, 0.16, 0.1, 0xfff1b8, 0, 0.72, z, { emissive: 0xffe28a, emissiveIntensity: 0.4 });
      return g;
    },
    carSuv() {
      const g = group();
      box(g, 2.0, 0.7, 4.4, 0x2f4f6f, 0, 0.72, 0);
      box(g, 1.88, 0.78, 2.6, 0x28455f, 0, 1.4, -0.2);
      box(g, 1.8, 0.55, 2.5, 0x8ecae6, 0, 1.42, -0.2, { transparent: true, opacity: 0.6, roughness: 0.15 });
      box(g, 1.9, 0.1, 2.6, 0x1c1c1c, 0, 1.83, -0.2);
      for (const x of [-0.98, 0.98]) for (const z of [-1.4, 1.4]) cyl(g, 0.4, 0.4, 0.28, 12, 0x1c1c1c, x, 0.4, z, { rot: [0, 0, Math.PI / 2] });
      return g;
    },
    truck() {
      const g = group();
      box(g, 2.2, 1.6, 2.0, 0x3a4f63, 0, 1.35, 2.2);
      box(g, 2.0, 0.7, 1.9, 0x8ecae6, 0, 1.75, 2.25, { transparent: true, opacity: 0.55, roughness: 0.15 });
      box(g, 2.4, 2.4, 4.0, 0xd9d4c8, 0, 1.9, -0.9);
      box(g, 2.5, 0.14, 4.1, 0x777469, 0, 3.15, -0.9);
      for (const x of [-1.12, 1.12]) for (const z of [-2.1, 0.2, 2.1]) cyl(g, 0.46, 0.46, 0.3, 12, 0x1c1c1c, x, 0.46, z, { rot: [0, 0, Math.PI / 2] });
      return g;
    },
    pickupTruck() {
      const g = group();
      box(g, 2.0, 0.62, 4.6, 0x8a6a42, 0, 0.68, 0);
      box(g, 1.86, 0.7, 1.7, 0x7a5d38, 0, 1.28, 0.65);
      box(g, 1.76, 0.5, 1.6, 0x8ecae6, 0, 1.3, 0.65, { transparent: true, opacity: 0.6, roughness: 0.15 });
      box(g, 1.9, 0.5, 1.9, 0x6b4f2f, 0, 1.0, -1.3);
      box(g, 1.9, 0.45, 0.1, 0x7a5d38, 0, 1.22, -2.24);
      for (const x of [-0.95, 0.95]) for (const z of [-1.5, 1.45]) cyl(g, 0.38, 0.38, 0.26, 12, 0x1c1c1c, x, 0.38, z, { rot: [0, 0, Math.PI / 2] });
      return g;
    },
    van() {
      const g = group();
      box(g, 2.0, 1.9, 4.6, 0xe8e4d8, 0, 1.25, 0);
      box(g, 1.9, 0.7, 0.1, 0x8ecae6, 0, 1.65, 2.31, { transparent: true, opacity: 0.6, roughness: 0.15 });
      for (const x of [-1.0, 1.0]) box(g, 0.04, 0.55, 1.3, 0x8ecae6, x, 1.65, 1.4, { transparent: true, opacity: 0.6 });
      box(g, 2.04, 0.25, 4.62, 0x2f4f6f, 0, 0.7, 0);
      for (const x of [-0.96, 0.96]) for (const z of [-1.4, 1.5]) cyl(g, 0.4, 0.4, 0.26, 12, 0x1c1c1c, x, 0.4, z, { rot: [0, 0, Math.PI / 2] });
      return g;
    },
    buggy() {
      const g = group();
      box(g, 1.5, 0.4, 2.6, 0xf4a261, 0, 0.62, 0);
      box(g, 1.3, 0.5, 0.8, 0xe76f51, 0, 1.0, 0.35);
      for (const x of [-0.8, 0.8]) for (const z of [-1.05, 1.05]) cyl(g, 0.42, 0.42, 0.3, 12, 0x222222, x, 0.42, z, { rot: [0, 0, Math.PI / 2] });
      for (const x of [-0.72, 0.72]) for (const z of [-0.5, 0.7]) cyl(g, 0.05, 0.05, 1.0, 6, 0x333333, x, 1.0, z);
      box(g, 1.5, 0.08, 0.08, 0x333333, 0, 1.5, -0.5);
      box(g, 1.5, 0.08, 0.08, 0x333333, 0, 1.5, 0.7);
      return g;
    },
    tank() {
      const g = group();
      box(g, 2.6, 0.9, 4.6, 0x4b5d3a, 0, 0.75, 0);
      box(g, 3.0, 0.6, 4.8, 0x3f4f31, 0, 0.35, 0);
      box(g, 1.8, 0.65, 2.2, 0x556b42, 0, 1.5, -0.1);
      cyl(g, 0.16, 0.2, 3.2, 10, 0x3f4f31, 0, 1.55, -2.4, { rot: [Math.PI / 2, 0, 0] });
      box(g, 0.5, 0.5, 0.5, 0x2f3a26, 0, 1.95, -0.3);
      for (let i = 0; i < 6; i++) cyl(g, 0.55, 0.55, 0.28, 12, 0x2a2a2a, i % 2 ? 1.4 : -1.4, 0.55, -1.8 + Math.floor(i / 2) * 1.8, { rot: [0, 0, Math.PI / 2] });
      return g;
    },
    boatSmall() {
      const g = group();
      const hull = box(g, 1.8, 0.55, 3.4, 0x8a5d35, 0, 0.28, 0);
      hull.scale.z = 1;
      cone(g, 0.95, 1.3, 4, 0x7a4f2c, 0, 0.28, 1.9, { rot: [Math.PI / 2, Math.PI / 4, 0] });
      box(g, 1.5, 0.08, 0.4, 0x9a6b3f, 0, 0.55, -0.7);
      box(g, 1.5, 0.08, 0.4, 0x9a6b3f, 0, 0.55, 0.5);
      for (const x of [-0.5, 0.5]) {
        cyl(g, 0.04, 0.04, 2.0, 5, 0x6b4a2f, x, 0.7, 0.2, { rot: [0.9, 0, 0] });
      }
      return g;
    },
    boatSail() {
      const g = group();
      box(g, 2.2, 0.7, 4.6, 0x7a4f2c, 0, 0.38, 0);
      cone(g, 1.1, 1.6, 4, 0x6b4426, 0, 0.38, 2.6, { rot: [Math.PI / 2, Math.PI / 4, 0] });
      box(g, 1.8, 0.1, 0.6, 0x9a6b3f, 0, 0.75, -1.2);
      cyl(g, 0.08, 0.11, 4.2, 7, 0x5a3d26, 0, 2.6, 0);
      box(g, 0.08, 3.0, 2.2, 0xf5f0e1, 0, 2.9, -0.9);
      box(g, 0.08, 2.2, 1.4, 0xe8e0cc, 0, 2.6, 0.9);
      return g;
    },
    motorcycle() {
      const g = group();
      for (const z of [-0.75, 0.75]) cyl(g, 0.34, 0.34, 0.16, 12, 0x1c1c1c, 0, 0.34, z, { rot: [0, 0, Math.PI / 2] });
      box(g, 0.3, 0.3, 1.3, 0xd9364a, 0, 0.68, 0);
      box(g, 0.34, 0.18, 0.55, 0x2b2b2b, 0, 0.88, -0.2);
      box(g, 0.34, 0.14, 0.45, 0x333333, 0, 0.88, 0.45);
      cyl(g, 0.04, 0.04, 0.8, 6, 0x8a8d91, 0, 0.95, 0.6, { rot: [0.35, 0, 0] });
      box(g, 0.66, 0.06, 0.06, 0x2b2b2b, 0, 1.12, 0.72);
      return g;
    },
    // ---------------- Weapons ----------------
    rifle() {
      const g = group();
      box(g, 0.12, 0.14, 1.2, 0x4a3524, 0, 0, 0);
      cyl(g, 0.035, 0.035, 0.8, 8, 0x2b2f36, 0, 0.06, -0.9, { rot: [Math.PI / 2, 0, 0], metalness: 0.7 });
      box(g, 0.1, 0.26, 0.16, 0x4a3524, 0, -0.16, 0.25);
      box(g, 0.06, 0.14, 0.3, 0x2b2f36, 0, 0.12, -0.15, { metalness: 0.6 });
      return g;
    },
    assaultRifle() {
      const g = group();
      box(g, 0.11, 0.16, 1.05, 0x2b2f36, 0, 0, 0, { metalness: 0.65, roughness: 0.35 });
      box(g, 0.09, 0.12, 0.5, 0x1f2329, 0, 0.03, -0.72, { metalness: 0.65 });
      cyl(g, 0.03, 0.03, 0.55, 8, 0x3a3f48, 0, 0.03, -1.2, { rot: [Math.PI / 2, 0, 0], metalness: 0.8 });
      box(g, 0.09, 0.3, 0.18, 0x1f2329, 0, -0.2, -0.1, { metalness: 0.5 });
      box(g, 0.1, 0.2, 0.34, 0x4a3524, 0, -0.05, 0.62);
      box(g, 0.07, 0.12, 0.22, 0x2b2f36, 0, 0.16, -0.2);
      box(g, 0.04, 0.05, 0.05, 0xffd166, 0, 0.23, -0.25, { emissive: 0xffb703, emissiveIntensity: 0.4 });
      return g;
    },
    sniperRifle() {
      const g = group();
      box(g, 0.1, 0.13, 1.5, 0x3a4a2f, 0, 0, 0);
      cyl(g, 0.03, 0.03, 1.1, 8, 0x1f2329, 0, 0.04, -1.25, { rot: [Math.PI / 2, 0, 0], metalness: 0.8 });
      cyl(g, 0.07, 0.07, 0.55, 10, 0x1f2329, 0, 0.22, -0.1, { rot: [Math.PI / 2, 0, 0], metalness: 0.7 });
      box(g, 0.12, 0.28, 0.42, 0x4a3524, 0, -0.02, 0.85);
      box(g, 0.08, 0.2, 0.16, 0x2b2f36, 0, -0.18, 0.15);
      for (const x of [-0.05, 0.05]) box(g, 0.03, 0.12, 0.03, 0x2b2f36, x, 0.16, -0.28);
      return g;
    },
    shotgun() {
      const g = group();
      box(g, 0.12, 0.15, 1.0, 0x6b4a2f, 0, 0, 0.1);
      cyl(g, 0.04, 0.04, 1.0, 8, 0x2b2f36, 0, 0.05, -0.75, { rot: [Math.PI / 2, 0, 0], metalness: 0.75 });
      cyl(g, 0.035, 0.035, 0.85, 8, 0x2b2f36, 0, -0.03, -0.7, { rot: [Math.PI / 2, 0, 0], metalness: 0.75 });
      box(g, 0.1, 0.26, 0.45, 0x4a3524, 0, -0.05, 0.75);
      box(g, 0.14, 0.1, 0.3, 0x2b2f36, 0, -0.02, -0.55, { metalness: 0.5 });
      return g;
    },
    pistol() {
      const g = group();
      box(g, 0.1, 0.16, 0.55, 0x2b2f36, 0, 0.12, -0.1, { metalness: 0.65 });
      box(g, 0.09, 0.3, 0.16, 0x1f2329, 0, -0.08, 0.08, { rot: [0.22, 0, 0] });
      box(g, 0.05, 0.08, 0.12, 0x3a3f48, 0, 0.02, 0.06);
      return g;
    },
    smg() {
      const g = group();
      box(g, 0.12, 0.16, 0.75, 0x2b2f36, 0, 0, 0, { metalness: 0.6 });
      cyl(g, 0.035, 0.035, 0.35, 8, 0x1f2329, 0, 0.04, -0.55, { rot: [Math.PI / 2, 0, 0] });
      box(g, 0.09, 0.38, 0.16, 0x1f2329, 0, -0.26, -0.08);
      box(g, 0.08, 0.2, 0.2, 0x2b2f36, 0, -0.12, 0.36);
      box(g, 0.05, 0.1, 0.3, 0x1f2329, 0, 0.12, 0.1);
      return g;
    },
    rocketLauncher() {
      const g = group();
      cyl(g, 0.14, 0.16, 1.7, 10, 0x4b5d3a, 0, 0, 0, { rot: [Math.PI / 2, 0, 0] });
      cyl(g, 0.19, 0.19, 0.16, 10, 0x3a4a2f, 0, 0, -0.85, { rot: [Math.PI / 2, 0, 0] });
      cyl(g, 0.1, 0.1, 0.5, 8, 0xff6b1a, 0, 0, -0.98, { rot: [Math.PI / 2, 0, 0], emissive: 0xff4500, emissiveIntensity: 0.3 });
      box(g, 0.1, 0.28, 0.16, 0x2b2f36, 0, -0.24, 0.1);
      box(g, 0.1, 0.22, 0.3, 0x2b2f36, 0, -0.08, 0.62);
      box(g, 0.06, 0.1, 0.2, 0x2b2f36, 0, 0.2, -0.2);
      return g;
    },
    sword() {
      const g = group();
      box(g, 0.08, 1.0, 0.04, 0xd9dde2, 0, 0.65, 0, { metalness: 0.85, roughness: 0.2 });
      box(g, 0.36, 0.08, 0.09, 0xffd166, 0, 0.12, 0, { metalness: 0.6 });
      cyl(g, 0.04, 0.05, 0.36, 7, 0x4a3524, 0, -0.12, 0);
      sph(g, 0.07, 0xffd166, 0, -0.32, 0, { metalness: 0.6 });
      cone(g, 0.06, 0.2, 4, 0xe8ecf0, 0, 1.25, 0, { metalness: 0.85 });
      return g;
    },
    axe() {
      const g = group();
      cyl(g, 0.045, 0.055, 0.9, 7, 0x8a5d35, 0, 0.45, 0);
      box(g, 0.08, 0.36, 0.3, 0xc0c4c8, 0.14, 0.78, 0, { metalness: 0.8, roughness: 0.3 });
      box(g, 0.03, 0.3, 0.22, 0x8f949a, 0.24, 0.78, 0, { metalness: 0.85, roughness: 0.25 });
      return g;
    },
    pickaxe() {
      const g = group();
      cyl(g, 0.045, 0.055, 0.95, 7, 0x8a5d35, 0, 0.47, 0);
      const head = box(g, 0.12, 0.12, 0.85, 0x9aa0a6, 0, 0.9, 0, { metalness: 0.8, roughness: 0.3 });
      head.rotation.y = Math.PI / 2;
      cone(g, 0.1, 0.3, 4, 0x7f858a, 0, 0.9, 0.48, { rot: [Math.PI / 2, 0, 0], metalness: 0.8 });
      cone(g, 0.1, 0.3, 4, 0x7f858a, 0, 0.9, -0.48, { rot: [-Math.PI / 2, 0, 0], metalness: 0.8 });
      return g;
    },
    spear() {
      const g = group();
      cyl(g, 0.035, 0.045, 1.9, 6, 0x8a5d35, 0, 0.95, 0);
      cone(g, 0.1, 0.42, 5, 0xc0c4c8, 0, 2.1, 0, { metalness: 0.8, roughness: 0.25 });
      cyl(g, 0.05, 0.05, 0.12, 6, 0xd9b23a, 0, 1.88, 0);
      return g;
    },
    bow() {
      const g = group();
      const limb = new THREE.TorusGeometry(0.7, 0.045, 6, 16, Math.PI);
      const m = new THREE.Mesh(limb, M(0x8a5d35));
      m.rotation.z = Math.PI / 2;
      m.position.y = 0.7;
      m.castShadow = true;
      g.add(m);
      box(g, 0.02, 1.4, 0.02, 0xe8e4d8, -0.0, 0.7, 0);
      cyl(g, 0.025, 0.025, 1.2, 5, 0x6b4a2f, 0, 0.7, 0.02);
      return g;
    },
    // ---------------- Pickups ----------------
    coin() {
      const g = group();
      cyl(g, 0.28, 0.28, 0.07, 16, 0xffd166, 0, 0.3, 0, { rot: [Math.PI / 2, 0, 0], metalness: 0.8, roughness: 0.25, emissive: 0xffb703, emissiveIntensity: 0.3 });
      tor(g, 0.2, 0.03, 0xffe28a, 0, 0.3, 0.05, { metalness: 0.8, roughness: 0.2 });
      return g;
    },
    gem() {
      const g = group();
      const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 0), M(0x58d6ff, { roughness: 0.15, metalness: 0.25, emissive: 0x1e90ff, emissiveIntensity: 0.6 }));
      m.position.y = 0.45;
      m.scale.y = 1.35;
      m.castShadow = true;
      g.add(m);
      return g;
    },
    star() {
      const g = group();
      const shape = new THREE.Shape();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? 0.18 : 0.4;
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
        if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: false });
      add(g, geo, 0xffd166, 0, 0.5, -0.06, { emissive: 0xffb703, emissiveIntensity: 0.45, metalness: 0.5 });
      return g;
    },
    healthPack() {
      const g = group();
      box(g, 0.6, 0.42, 0.4, 0xf4f4f4, 0, 0.25, 0);
      box(g, 0.34, 0.1, 0.42, 0xe63946, 0, 0.25, 0.01);
      box(g, 0.1, 0.34, 0.42, 0xe63946, 0, 0.25, 0.01);
      box(g, 0.64, 0.08, 0.44, 0x2b2f36, 0, 0.48, 0);
      return g;
    },
    ammoPickup() {
      const g = group();
      box(g, 0.62, 0.36, 0.42, 0x4b5d3a, 0, 0.2, 0, { metalness: 0.35 });
      box(g, 0.66, 0.08, 0.46, 0x3a4a2f, 0, 0.42, 0, { metalness: 0.4 });
      for (let i = 0; i < 4; i++) cyl(g, 0.04, 0.04, 0.2, 6, 0xffd166, -0.2 + i * 0.13, 0.5, 0, { metalness: 0.7 });
      return g;
    },
    armorVest() {
      const g = group();
      box(g, 0.62, 0.7, 0.28, 0x2f4f6f, 0, 0.75, 0);
      box(g, 0.72, 0.2, 0.34, 0x28455f, 0, 1.02, 0);
      for (const x of [-0.38, 0.38]) box(g, 0.16, 0.35, 0.3, 0x28455f, x, 1.05, 0, { rot: [0, 0, x > 0 ? -0.15 : 0.15] });
      box(g, 0.34, 0.22, 0.32, 0x58a6ff, 0, 0.78, 0.02, { emissive: 0x58a6ff, emissiveIntensity: 0.35, metalness: 0.4 });
      return g;
    },
    // ---------------- Characters ----------------
    playerHero() {
      const g = group();
      cyl(g, 0.2, 0.24, 0.72, 8, 0x2f4f6f, -0.2, 0.38, 0);
      cyl(g, 0.2, 0.24, 0.72, 8, 0x2f4f6f, 0.2, 0.38, 0);
      box(g, 0.62, 0.62, 0.38, 0x3f6f9f, 0, 1.0, 0);
      box(g, 0.22, 0.6, 0.24, 0x3f6f9f, -0.44, 1.0, 0, { rot: [0, 0, -0.12] });
      box(g, 0.22, 0.6, 0.24, 0x3f6f9f, 0.44, 1.0, 0, { rot: [0, 0, 0.12] });
      sph(g, 0.27, 0xf1c27d, 0, 1.56, 0);
      box(g, 0.5, 0.16, 0.5, 0x8a3f2f, 0, 1.78, 0);
      box(g, 0.42, 0.1, 0.08, 0x101820, 0, 1.58, 0.24);
      box(g, 0.2, 0.5, 0.2, 0x3f6f9f, -0.44, 0.75, 0.25, { rot: [0.6, 0, 0] });
      return g;
    },
    playerSoldier() {
      const g = group();
      cyl(g, 0.21, 0.25, 0.74, 8, 0x4b5d3a, -0.2, 0.39, 0);
      cyl(g, 0.21, 0.25, 0.74, 8, 0x4b5d3a, 0.2, 0.39, 0);
      box(g, 0.66, 0.66, 0.4, 0x556b42, 0, 1.02, 0);
      box(g, 0.72, 0.2, 0.44, 0x3f4f31, 0, 1.3, 0);
      box(g, 0.24, 0.62, 0.26, 0x556b42, -0.46, 1.02, 0, { rot: [0, 0, -0.12] });
      box(g, 0.24, 0.62, 0.26, 0x556b42, 0.46, 1.02, 0, { rot: [0, 0, 0.12] });
      sph(g, 0.28, 0x4b5d3a, 0, 1.62, 0);
      box(g, 0.5, 0.16, 0.24, 0x1f2329, 0, 1.66, 0.2);
      box(g, 0.6, 0.26, 0.36, 0x3f4f31, 0, 1.1, -0.32);
      return g;
    },
    enemyZombie() {
      const g = group();
      cyl(g, 0.18, 0.22, 0.7, 7, 0x4a4a4a, -0.2, 0.37, 0);
      cyl(g, 0.18, 0.22, 0.7, 7, 0x4a4a4a, 0.2, 0.37, 0);
      box(g, 0.6, 0.64, 0.36, 0x6b7a4f, 0, 1.0, 0, { rot: [0.12, 0, 0] });
      box(g, 0.22, 0.68, 0.22, 0x6b7a4f, -0.42, 1.05, 0.24, { rot: [1.15, 0, 0] });
      box(g, 0.22, 0.68, 0.22, 0x6b7a4f, 0.42, 1.05, 0.24, { rot: [1.15, 0, 0] });
      sph(g, 0.27, 0x7a9a5f, 0, 1.56, 0.06);
      sph(g, 0.06, 0xff3b30, -0.1, 1.6, 0.3, { emissive: 0xff3b30, emissiveIntensity: 1, seg: 6 });
      sph(g, 0.06, 0xff3b30, 0.1, 1.6, 0.3, { emissive: 0xff3b30, emissiveIntensity: 1, seg: 6 });
      return g;
    },
    enemyRobot() {
      const g = group();
      box(g, 0.3, 0.7, 0.3, 0x5a6570, -0.22, 0.38, 0, { metalness: 0.6 });
      box(g, 0.3, 0.7, 0.3, 0x5a6570, 0.22, 0.38, 0, { metalness: 0.6 });
      box(g, 0.8, 0.7, 0.5, 0x7f8a94, 0, 1.05, 0, { metalness: 0.6, roughness: 0.35 });
      box(g, 0.24, 0.7, 0.26, 0x5a6570, -0.54, 1.05, 0, { metalness: 0.6 });
      box(g, 0.24, 0.7, 0.26, 0x5a6570, 0.54, 1.05, 0, { metalness: 0.6 });
      box(g, 0.55, 0.45, 0.5, 0x4b5563, 0, 1.72, 0, { metalness: 0.6 });
      box(g, 0.4, 0.12, 0.06, 0xff3b30, 0, 1.74, 0.26, { emissive: 0xff3b30, emissiveIntensity: 1.2 });
      cyl(g, 0.04, 0.04, 0.4, 6, 0x8a8d91, 0, 2.1, 0);
      sph(g, 0.07, 0xff3b30, 0, 2.32, 0, { emissive: 0xff3b30, emissiveIntensity: 1.2 });
      return g;
    },
    enemySkeleton() {
      const g = group();
      for (const x of [-0.16, 0.16]) cyl(g, 0.07, 0.08, 0.72, 6, 0xe8e2d0, x, 0.38, 0);
      box(g, 0.5, 0.08, 0.22, 0xe8e2d0, 0, 1.22, 0);
      for (let i = 0; i < 3; i++) box(g, 0.08, 0.28, 0.16, 0xe8e2d0, -0.14 + i * 0.14, 1.0, 0);
      box(g, 0.12, 0.55, 0.12, 0xe8e2d0, -0.36, 1.02, 0, { rot: [0, 0, -0.25] });
      box(g, 0.12, 0.55, 0.12, 0xe8e2d0, 0.36, 1.02, 0, { rot: [0, 0, 0.25] });
      sph(g, 0.26, 0xf0ead8, 0, 1.62, 0);
      box(g, 0.08, 0.08, 0.06, 0x101010, -0.09, 1.65, 0.23);
      box(g, 0.08, 0.08, 0.06, 0x101010, 0.09, 1.65, 0.23);
      box(g, 0.08, 0.06, 0.04, 0xffd166, 0.42, 1.3, 0.25, { rot: [0.3, 0, -0.4], metalness: 0.8 });
      return g;
    },
    npcMerchant() {
      const g = group();
      cyl(g, 0.3, 0.44, 1.1, 8, 0x6b3a5f, 0, 0.55, 0);
      box(g, 0.7, 0.6, 0.42, 0x8a4a7f, 0, 1.25, 0);
      box(g, 0.22, 0.6, 0.24, 0x8a4a7f, -0.48, 1.25, 0, { rot: [0, 0, -0.15] });
      box(g, 0.22, 0.6, 0.24, 0x8a4a7f, 0.48, 1.25, 0, { rot: [0, 0, 0.15] });
      sph(g, 0.28, 0xe8b98a, 0, 1.78, 0);
      cone(g, 0.38, 0.55, 7, 0x3f2a4f, 0, 2.18, 0);
      box(g, 0.8, 0.5, 0.5, 0x8a5d35, 0.62, 0.75, 0.3);
      sph(g, 0.12, 0xffd166, 0.62, 1.08, 0.3, { metalness: 0.8 });
      return g;
    },
    botSoldier() {
      const g = group();
      const body = B.playerSoldier();
      body.traverse((o) => { if (o.isMesh && o.material && o.material.color) { const h = o.material.color.getHex(); if (h === 0x556b42) o.material.color.setHex(0x8a3f3f); else if (h === 0x4b5d3a) o.material.color.setHex(0x7a3535); else if (h === 0x3f4f31) o.material.color.setHex(0x6b2f2f); } });
      return body;
    },
    botScout() {
      const g = group();
      cyl(g, 0.17, 0.2, 0.62, 7, 0x4a3f6b, -0.17, 0.33, 0);
      cyl(g, 0.17, 0.2, 0.62, 7, 0x4a3f6b, 0.17, 0.33, 0);
      box(g, 0.52, 0.56, 0.34, 0x5d4f8a, 0, 0.9, 0);
      box(g, 0.2, 0.55, 0.22, 0x5d4f8a, -0.38, 0.9, 0, { rot: [0, 0, -0.15] });
      box(g, 0.2, 0.55, 0.22, 0x5d4f8a, 0.38, 0.9, 0, { rot: [0, 0, 0.15] });
      sph(g, 0.23, 0x4a3f6b, 0, 1.38, 0);
      box(g, 0.36, 0.12, 0.14, 0xffd166, 0, 1.4, 0.18, { emissive: 0xffb703, emissiveIntensity: 0.8 });
      box(g, 0.06, 0.08, 0.8, 0x2b2f36, 0.36, 0.95, 0.38, { metalness: 0.7 });
      return g;
    },
    // ---------------- Environment & effects ----------------
    terrainChunkHill() {
      const g = group();
      const geo = new THREE.CylinderGeometry(4, 4, 0.5, 12, 1);
      const base = new THREE.Mesh(geo, M(0x4f8a4a));
      base.position.y = -0.25;
      base.receiveShadow = true;
      g.add(base);
      const hill = new THREE.Mesh(new THREE.SphereGeometry(3.4, 12, 7, 0, Math.PI * 2, 0, Math.PI / 2), M(0x4f8a4a));
      hill.position.y = -0.1;
      hill.scale.y = 0.45;
      hill.receiveShadow = true;
      hill.castShadow = true;
      g.add(hill);
      ico(g, 0.8, 0x777a7e, 2.0, 0.9, 0.6);
      return g;
    },
    terrainChunkFlat() {
      const g = group();
      const geo = new THREE.CylinderGeometry(4, 4, 0.5, 12, 1);
      const base = new THREE.Mesh(geo, M(0x5a9a50));
      base.position.y = -0.25;
      base.receiveShadow = true;
      base.castShadow = true;
      g.add(base);
      for (let i = 0; i < 5; i++) ico(g, 0.18, 0x4f8a45, Math.cos(i * 1.7) * 2.6, 0.08, Math.sin(i * 1.7) * 2.6, { scale: [1, 0.5, 1] });
      return g;
    },
    terrainChunkRocky() {
      const g = group();
      const base = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 0.5, 10, 1), M(0x7a756c));
      base.position.y = -0.25;
      base.receiveShadow = true;
      base.castShadow = true;
      g.add(base);
      ico(g, 1.6, 0x8a857c, 0.8, 0.5, 0.6, { scale: [1.2, 0.8, 1] });
      ico(g, 1.1, 0x6f6a62, -1.4, 0.35, -0.5);
      ico(g, 0.7, 0x9a958c, 2.0, 0.2, -1.4);
      return g;
    },
    terrainIsland() {
      const g = group();
      const top = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 2.4, 1.1, 9), M(0x4f8a4a));
      top.position.y = -0.55;
      top.castShadow = true;
      top.receiveShadow = true;
      g.add(top);
      const rock = new THREE.Mesh(new THREE.ConeGeometry(2.4, 3.2, 9), M(0x5c5954));
      rock.position.y = -2.6;
      rock.rotation.y = 0.4;
      rock.castShadow = true;
      g.add(rock);
      cyl(g, 0.16, 0.24, 1.4, 7, 0x6b4a2f, -1.2, 1.0, 0.5);
      cone(g, 0.9, 1.8, 7, 0x3a7d44, -1.2, 2.3, 0.5);
      ico(g, 0.5, 0x777a7e, 1.5, 0.3, -0.6);
      return g;
    },
    cloudPuff() {
      const g = group();
      const mat = M(0xffffff, { roughness: 1, transparent: true, opacity: 0.92, flatShading: true });
      const puffs = [[0, 0, 0, 1.2], [1.1, 0.2, 0.2, 0.85], [-1.0, 0.1, -0.1, 0.9], [0.3, 0.5, -0.3, 0.8], [-0.4, 0.3, 0.6, 0.7]];
      for (const [x, y, z, r] of puffs) sph(g, r, 0, x, y, z, { material: mat, castShadow: false, receiveShadow: false, seg: 8 });
      return g;
    },
    cloudCluster() {
      const g = group();
      for (let i = 0; i < 3; i++) {
        const c = B.cloudPuff();
        c.position.set((i - 1) * 3.2, (i % 2) * 0.5, Math.sin(i * 2) * 1.2);
        c.scale.setScalar(0.8 + (i % 2) * 0.4);
        g.add(c);
      }
      return g;
    },
    portalRing() {
      const g = group();
      tor(g, 1.4, 0.18, 0x9d7bff, 0, 1.7, 0, { emissive: 0x7b5cff, emissiveIntensity: 0.9, metalness: 0.4, roughness: 0.25 });
      tor(g, 1.1, 0.08, 0x58d6ff, 0, 1.7, 0, { emissive: 0x58d6ff, emissiveIntensity: 1.0, metalness: 0.3, roughness: 0.2 });
      const disc = new THREE.Mesh(new THREE.CircleGeometry(1.25, 24), new THREE.MeshBasicMaterial({ color: 0x7b5cff, transparent: true, opacity: 0.35, side: THREE.DoubleSide }));
      disc.position.set(0, 1.7, 0);
      g.add(disc);
      g.userData.ring = g.children[0];
      return g;
    },
    waterPlane() {
      const g = group();
      const geo = new THREE.PlaneGeometry(6, 6, 8, 8);
      const m = new THREE.Mesh(geo, M(0x2f8fbf, { roughness: 0.18, metalness: 0.15, transparent: true, opacity: 0.82, flatShading: true }));
      m.rotation.x = -Math.PI / 2;
      m.receiveShadow = true;
      g.add(m);
      return g;
    },
  };

  const byId = new Map(RUNTIME_ASSETS.map((a) => [a.id, a]));
  const byBuilder = new Map(RUNTIME_ASSETS.map((a) => [a.builder, a]));

  function build(name, opts = {}) {
    const entry = byId.get(name) || byBuilder.get(name) || RUNTIME_ASSETS.find((a) => a.id === `rt_${name}`);
    if (!entry) throw new Error(`Unknown runtime asset: ${name}`);
    const fn = B[entry.builder];
    if (!fn) throw new Error(`Runtime builder missing: ${entry.builder}`);
    const obj = fn(opts);
    obj.userData.assetId = entry.id;
    obj.userData.category = entry.category;
    obj.name = entry.name;
    const scale = opts.scale ?? 1;
    if (scale !== 1) obj.scale.multiplyScalar(scale);
    if (opts.rotationY) obj.rotation.y = opts.rotationY;
    return obj;
  }

  return {
    version: RUNTIME_ASSET_VERSION,
    assets: RUNTIME_ASSETS,
    names: RUNTIME_ASSET_IDS,
    count: RUNTIME_ASSETS.length,
    has: (name) => byId.has(name) || byBuilder.has(name),
    get: (name) => byId.get(name) || byBuilder.get(name) || null,
    build,
    create: build,
    builders: B,
    // Shared helpers so games can extend the same stylized look.
    materials: { standard: M },
  };
}

export default createRuntimeAssets;
