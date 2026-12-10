# Sky Team Online — 3D 双人联机客机降落

**Live Play (GitHub Pages · Serverless WebRTC P2P & Solo AI):**
👉 **[https://yyh-001.github.io/sky-team-online/](https://yyh-001.github.io/sky-team-online/)**

An interactive **Three.js 3D Airliner Flight Deck & Expansive ICAO Regional Airport World** web implementation of the cooperative two-player landing board game **Sky Team**, featuring serverless **WebRTC P2P** & local **WebSocket** online multiplayer, a smart **Solo vs AI** co-pilot, **10 watertight Sculta CAD & rigged `.glb` 3D models**, **5 synced dynamic weathers**, **10 pre-synthesized VHF aviation radio voice clips**, a living multi-aircraft & ground-vehicle airport ecosystem, and an interactive **6-Station 3D Flight School Tutorial**.

---

## Highlights

- **Photorealistic Multi-Tier 3D Airliner Cockpit (`Three.js` + WebGL2)**
  - Strictly non-overlapping Airbus/Boeing 3-tier architecture: overhanging MCP/FCU glareshield with Master Warn/Caution annunciators, 5 recessed MIP glass displays (`CHRONO/QNH`, `PFD`, `ND Radar`, `ECAM`, `HYD/ELEC`), and a coplanar 3-wing lower console flanked by Airbus sidesticks.
  - Seated 67-bone skeletally-rigged 3D Captain & First Officer (`public/models/crew.glb`) in airline uniforms with Bose-style aviation headsets, gold-striped epaulettes, matte-leather flight gloves, and continuous quaternion bone-rotation IK hands that physically grip the sidesticks, pick dice, and operate throttles, switches, flaps, radios, and coffee mugs.
  - True 3D beveled clearcoat dice (`RoundedBoxGeometry`) with roll tumbles, selection lift, coffee `±1` preview, and smooth parabolic placement arcs directly into recessed anodized sockets.
  - Six seamless `1024×1024` PBR albedo PNGs + five photographic `2048×1024` / `1024×1024` cloud/aurora sky & riveted-aircraft-skin JPEGs (`public/textures/`) with `16×` anisotropic filtering, HiDPI crispness across all quality tiers, `AgXToneMapping`, photographic PMREM sky IBL reflections, and exponential `FogExp2` horizon fade.
  - Adaptive quality presets (**`流畅` / `标准` / `极致`**) with GPU auto-detection delivering smooth **50–90 FPS** even on integrated GPUs.
- **Flagship Unconfined Tokyo Haneda (`HND`) & 6 Real-World ICAO Multi-Runway Worlds**
  - **9 Watertight Sculta CAD `.glb` Models (`public/models/`)**: Airbus A320-class airliner hull (`airliner-hull.glb`), sweeping wave-roof glass-curtain terminal (`terminal-modern.glb`), Himalayan Dzong pagoda terminal (`terminal-bhutan.glb`), hollowed 8-bay panoramic ATC tower (`atc-tower.glb`), open vaulted maintenance hangars (`hangar-bay.glb`), 4-legged Eiffel-lattice Tokyo Tower (`landmark-tokyo.glb`), Tokyo Bay Rainbow Suspension Bridge (`landmark-bridge.glb`), fluted Gothic Big Ben (`landmark-bigben.glb`), and cantilevered spoked-capsule London Eye (`landmark-londoneye.glb`).
  - **Flagship `HND` Tokyo Haneda**: Reclaimed bay peninsula with authentic ICAO `34R` markings, over-water ALSF-2 approach pier & concrete-piling angled D-Runway `05`, animated Tokyo Bay ocean shader & tetrapod seawall, illuminated Rainbow Bridge with gliding expressway cars & lower-deck Yurikamome train, Tokyo Tower & skyline, volcanic-ribbed Mt. Fuji, harbor ferries, and branching Sakura cherry-blossom park.
  - **Living Multi-Aircraft & Ground Activity**: Cloned airline-livery jets docked at gates (`G1–G4`), a live taxiing jet rolling along green-lit `TWY A`, a live departing & climbing jet on each hub's secondary runway, moving airport limousine / London double-decker buses & taxis, patrolling Follow-Me van, baggage tug train, waving luminous-wand ground marshallers, and walking crew.
  - **5 Synced Dynamic Weathers (`☀️ 晴夜` · `🌧 细雨` · `⛈ 雷暴` · `❄️ 飞雪` · `🌫 浓雾`)**: Rolled per flight & synced across online WS/P2P players (plus 1-click Lobby weather cycler), driving stars/moon, drifting 3D glideslope clouds, double-flash storm lightning + thunder, snowflakes, and ILS low-visibility fog.
- **3rd-Person Commercial Airliner Approach & Chase View (`机外`, Hotkey `4`)**
  - True 3D `6000ft → 0ft` approach glideslope with chasing dotted ILS path, drag-orbit & zoom, spinning 10-blade turbofans inside hollow CAD nacelles, Pilot-Blue / Co-Pilot-Amber Sharklets, and **live animated landing gear, trailing-edge flaps, and speedbrake spoilers** synced directly to cockpit switches!
- **Interactive 3D Flight School Tutorial (`新手带飞教学`)**
  - **6-Station Cockpit Instrument Tour (`1/6 → 6/6`)** with 3D emerald zone beacons introducing every flight instrument before your first roll (including a 1-click jump to the exterior jet to inspect gear & flaps!).
  - Live step-by-step move recommendations with pulsing 3D emerald die/slot spotlights, AI Co-Pilot move narration, and an always-available **6-Item Safe Landing Checklist (`安全降落清单`)**.
- **Serverless WebRTC P2P + Local WebSocket Multiplayer**
  - **GitHub Pages / Static Hosting (`P2P WEBRTC`)**: Automatically uses `PeerJS` WebRTC DataChannels for 2-player online co-op with `?room=XXXX` invite links, and runs Solo vs AI 100% locally in-browser with zero backend needed.
  - **Local Node Server (`ATC WS`)**: Automatically detects `/api/health` and connects over native WebSocket (`/ws`) when running locally or on LAN.
  - **Authentic Silent Cockpit**: Strategy chat & tactical quick macros lock automatically during placement/reroll (`RADIO SILENCE`); opponent unplaced dice are strictly masked (`value: 0` over the wire, frosted `?` in 3D).
- **Pre-Synthesized Aviation VHF Radio Voices & Procedural Foley (`Web Audio`)**
  - **10 Authentic VHF-Filtered Mandarin Aviation Voice Clips (`public/audio/radio/*.mp3`)**: Neural Captain, Co-Pilot, and ATC Tower voices processed through aviation VHF AM bandpass (`340–3100 Hz`), soft-clip compression, keyed VHF static bed, and PTT squelch open/close — wired to tactical strategy callouts (with Solo AI Co-Pilot auto-replies), approach clearance, radio silence, traffic clearance, GPWS bank-angle warning, and touchdown welcome, with automatic ambience ducking.
  - Continuous weather-aware cockpit/external ambient bed (`clear` / `rain` / `storm` + distant rolling thunder / `snow` / `fog`) mastered via `DynamicsCompressorNode`, plus authentic control-specific Foley for hydraulic landing gear clunks, notched flap servos, pressurized brake locks, N1 turbine spool-up, VHF PTT squelch, GPWS klaxons, and runway touchdown chirp + cabin chimes.

---

## 6 Curated Airport Scenarios

| Code | Airport | Difficulty | Active Modules |
| :--- | :--- | :---: | :--- |
| **YUL** | Montréal–Trudeau (蒙特利尔特鲁多国际机场) | ★☆☆☆☆ | Standard training approach + Montreal skyline |
| **LHR** | London Heathrow (伦敦希思罗国际机场) | ★★☆☆☆ | Heavy approach traffic + Thames skyline |
| **HND** | Tokyo Haneda (东京羽田国际机场) | ★★☆☆☆ | Crosswind (`wind`) + Tokyo Bay & Mt. Fuji |
| **OSL** | Oslo Gardermoen (奥斯陆加勒穆恩机场) | ★★★☆☆ | Kerosene fuel gauge + per-round leak (`kerosene`) + Nordic fjords |
| **KEF** | Reykjavík Keflavík (雷克雅未克凯夫拉维克机场) | ★★★★☆ | Crosswind + Icy Runway (`iceBrakes`: effective brake `-1`) + Aurora |
| **PBH** | Paro International (不丹帕罗国际机场) | ★★★★★ | Heavy traffic + Crosswind + Kerosene + Himalayan valley ridges |

---

## Quick Start

### Play Online Instantly
Open **[https://yyh-001.github.io/sky-team-online/](https://yyh-001.github.io/sky-team-online/)** in Chrome / Edge (no install needed).

### Run Locally (Node.js 20+)
```bash
npm install
npm run build
npm start
```
Then open **http://localhost:3001** (or share your LAN IP + `?room=XXXX` invite link).

### Other Scripts
```bash
npm run dev          # Hot-reload backend (port 3001) + Vite frontend (port 5173)
npm run build:pages  # Static GitHub Pages build (/sky-team-online/, P2P mode)
npm run typecheck    # Strict TypeScript check across shared/, server/, client/
npm test             # 35 Vitest unit, weather sync, WebSocket & WebRTC P2P integration tests
```

---

## Controls & Camera Hotkeys

- **Click 3D Die** (or bottom-left die dock): Select a die and highlight all legal cockpit slots.
- **Hover 3D Slot**: Live floating HUD tooltip previewing axis delta, engine advance / final braking safety, or radio target clearance.
- **Click Legal 3D Slot**: Place the selected die (with optional Coffee `-1` / `+1` adjustment) and watch the pilot hand operate the control!
- **`1` / `2` / `3` / `4`**: Switch 3D camera presets (`1` 全景 Cockpit · `2` 仪表 Console · `3` 舷窗 Windshield · `4` 机外 3rd-Person Airliner with drag-orbit & wheel zoom).
- **`Esc`**: Deselect die / close active modal.

---

## Project Structure

```text
├── shared/              # Pure authoritative Sky Team rules engine, scenarios, AI, tutorial & tests
├── server/              # Express HTTP + ws WebSocket multiplayer server, WS & P2P tests
├── client/src/
│   ├── three/           # Three.js 3D cockpit, crew IK, 3rd-person jet, ICAO airfields, regional worlds & live traffic
│   ├── net/             # Browser-local authoritative host engine & PeerJS WebRTC P2P transport
│   ├── components/      # Aviation HUD, weather badge, 6-station tutorial coach, lobby dispatch & modals
│   ├── hooks/           # Unified WS / WebRTC P2P transport hook with reconnect recovery & VHF voice triggers
│   └── audio/           # Web Audio ambient/thunder engine, VHF radio voice player & aviation Foley synthesizer
├── public/audio/radio/  # 10 pre-synthesized VHF-filtered Mandarin Pilot, Co-Pilot & ATC voice MP3s
├── public/models/       # 67-bone crew GLB + 9 watertight Sculta CAD airliner, terminal & landmark GLBs
├── public/textures/     # 6 × 1024×1024 PBR PNGs + 5 × photographic sky/satellite/aircraft JPEGs
├── .github/workflows/   # Automated GitHub Pages CI/CD workflow
└── vite.config.ts
```

---

## Attribution & Disclaimer

This is an **unofficial, non-commercial fan project** created for learning and personal enjoyment.
- All game rules, mechanics, and original design credit belong to the acclaimed board game ***Sky Team*** designed by **Luc Rémond** and published by **Le Scorpion Masqué**. Please support the official tabletop release!
- 3D skeletal crew base model (`public/models/crew.glb`) uses the `readyplayer.me.glb` sample humanoid avatar from [`mrdoob/three.js`](https://github.com/mrdoob/three.js) (MIT License; original Ready Player Me sample asset).
