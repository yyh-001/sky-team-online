# Sky Team Online — 3D 双人联机客机降落

**Live Play (GitHub Pages · Serverless WebRTC P2P & Solo AI):**
👉 **[https://yyh-001.github.io/sky-team-online/](https://yyh-001.github.io/sky-team-online/)**

An interactive **Three.js 3D Airliner Flight Deck** web implementation of the cooperative two-player landing board game **Sky Team**, featuring serverless **WebRTC P2P** & local **WebSocket** online multiplayer, a smart **Solo vs AI** co-pilot, an interactive **6-Station 3D Flight School Tutorial**, seated 3D crew with IK control-operating hands, a 3rd-person chase commercial airliner view, and procedural aviation Foley + ambient soundscape.

---

## Highlights

- **Photorealistic Multi-Tier 3D Airliner Cockpit (`Three.js` + WebGL2)**
  - Strictly non-overlapping Airbus/Boeing 3-tier architecture: overhanging MCP/FCU glareshield with Master Warn/Caution annunciators, 5 recessed MIP glass displays (`CHRONO/QNH`, `PFD`, `ND Radar`, `ECAM`, `HYD/ELEC`), and a coplanar 3-wing lower console flanked by Airbus sidesticks.
  - Seated 67-bone skeletally-rigged 3D Captain & First Officer (`public/models/crew.glb`) in airline uniforms with Bose-style aviation headsets, gold-striped epaulettes, matte-leather flight gloves, and continuous quaternion bone-rotation IK hands that physically grip the sidesticks, pick dice, and operate throttles, switches, flaps, radios, and coffee mugs.
  - True 3D beveled clearcoat dice (`RoundedBoxGeometry`) with roll tumbles, selection lift, coffee `±1` preview, and smooth parabolic placement arcs directly into recessed anodized sockets.
  - Six seamless `1024×1024` PBR albedo PNGs + five photographic `2048×1024` / `1024×1024` exterior & riveted-aircraft-skin JPEGs (`public/textures/`) with `16×` anisotropic filtering, HiDPI crispness across all quality tiers, `AgXToneMapping`, photographic PMREM sky IBL reflections, exponential `FogExp2` aerial haze, and a 3D Airport Complex (multi-tier ATC tower with spinning rooftop radar, lit hangars, feathered apron, lit skyscraper skyline, PAPI & runway rabbit strobes).
  - Adaptive quality presets (**`流畅` / `标准` / `极致`**) with GPU auto-detection delivering locked **60–90 FPS** even on integrated GPUs.
- **3rd-Person Commercial Airliner Chase View (`机外`, Hotkey `4`)**
  - Switch seamlessly to an exterior Twin-Jet Airliner chase camera with drag-orbit & zoom, spinning turbofans, banking wings, nav/strobe beacons, and **live animated landing gear, trailing-edge flaps, and speedbrake spoilers** synced directly to cockpit switches!
- **Interactive 3D Flight School Tutorial (`新手带飞教学`)**
  - **6-Station Cockpit Instrument Tour (`1/6 → 6/6`)** with 3D emerald zone beacons introducing every flight instrument before your first roll (including a 1-click jump to the exterior jet to inspect gear & flaps!).
  - Live step-by-step move recommendations with pulsing 3D emerald die/slot spotlights, AI Co-Pilot move narration, and an always-available **6-Item Safe Landing Checklist (`安全降落清单`)**.
- **Serverless WebRTC P2P + Local WebSocket Multiplayer**
  - **GitHub Pages / Static Hosting (`P2P WEBRTC`)**: Automatically uses `PeerJS` WebRTC DataChannels for 2-player online co-op with `?room=XXXX` invite links, and runs Solo vs AI 100% locally in-browser with zero backend needed.
  - **Local Node Server (`ATC WS`)**: Automatically detects `/api/health` and connects over native WebSocket (`/ws`) when running locally or on LAN.
  - **Authentic Silent Cockpit**: Strategy chat & tactical quick macros lock automatically during placement/reroll (`RADIO SILENCE`); opponent unplaced dice are strictly masked (`value: 0` over the wire, frosted `?` in 3D).
- **Procedural Aviation Foley & Ambient Soundscape (`Web Audio`)**
  - Zero external audio assets: continuous cabin/external-jet ambient bed (`DynamicsCompressorNode` mastered) plus authentic control-specific Foley for hydraulic landing gear clunks, notched flap servos, pressurized brake locks, N1 turbine spool-up, VHF PTT squelch, GPWS bank/crash klaxons, and runway touchdown chirp + cabin chimes.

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
npm test             # 34 Vitest unit, WebSocket & WebRTC P2P integration tests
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
│   ├── three/           # Three.js 3D cockpit, crew IK, 3rd-person jet, GLSL world & PBR textures
│   ├── net/             # Browser-local authoritative host engine & PeerJS WebRTC P2P transport
│   ├── components/      # Aviation HUD, 6-station tutorial coach, lobby dispatch & modals
│   ├── hooks/           # Unified WS / WebRTC P2P transport hook with reconnect recovery
│   └── audio/           # Procedural Web Audio ambient engine & aviation Foley synthesizer
├── public/models/       # 67-bone skeletally-rigged humanoid crew GLB (`crew.glb`)
├── public/textures/     # 6 × 1024×1024 PBR PNGs + 5 × photographic sky/satellite/aircraft JPEGs
├── .github/workflows/   # Automated GitHub Pages CI/CD workflow
└── vite.config.ts
```

---

## Attribution & Disclaimer

This is an **unofficial, non-commercial fan project** created for learning and personal enjoyment.
- All game rules, mechanics, and original design credit belong to the acclaimed board game ***Sky Team*** designed by **Luc Rémond** and published by **Le Scorpion Masqué**. Please support the official tabletop release!
- 3D skeletal crew base model (`public/models/crew.glb`) uses the `readyplayer.me.glb` sample humanoid avatar from [`mrdoob/three.js`](https://github.com/mrdoob/three.js) (MIT License; original Ready Player Me sample asset).
