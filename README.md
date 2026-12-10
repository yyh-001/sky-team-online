# Sky Team Online — 3D 双人联机客机降落

An interactive **Three.js 3D Airliner Flight Deck** web implementation of the cooperative two-player landing board game **Sky Team**, featuring real-time WebSocket online multiplayer, an intelligent Solo-vs-AI co-pilot, procedural GLSL sky/clouds & PBR cockpit materials, and a silent-cockpit aviation HUD.

---

## Highlights

- **Real-Time 3D Airliner Cockpit (`Three.js` + WebGL2)**
  - Sculpted interactive flight deck with 3D Attitude Indicator Sphere, sliding dual Engine Thrust Levers, animated Landing Gear toggles, guarded sequential Brake switches, 4 slotted Wing Flaps levers, steaming 3D Coffee mugs, Reroll pushbutton, and live PFD / ND / ECAM glass displays.
  - True 3D beveled clearcoat dice (`RoundedBoxGeometry`) with physics-style roll tumbles, selection lift, coffee `±1` adjustment preview, and smooth arc animations directly into console sockets.
  - Procedural GLSL sky dome with Mie solar aureole, domain-warped FBM self-shadowed cloud decks, PMREM sky IBL reflections, `AgXToneMapping`, subtle `UnrealBloomPass`, and seamless `1024×1024` PBR textures (`public/textures/`).
  - 3 smooth camera presets (`1` Panoramic Cockpit · `2` Overhead Console · `3` Forward Windshield) with `Esc` quick deselect.
- **Authentic Silent-Cockpit Multiplayer (`Express` + `ws`)**
  - Create a 4-character airport-style room code with a one-click `?room=XXXX` invite link, role swap, and seamless browser-reload seat recovery (`reconnectToken`).
  - **Strict Radio Silence**: Strategy chat & tactical quick macros work during pre-round **Strategy Phase**, then automatically lock on both UI and server (`静默驾驶舱阶段禁止通话！`) during **Placement / Reroll**.
  - **Server-Authoritative Hidden Dice**: Opponent unplaced dice values are masked to `0` over the WebSocket wire (`sanitizeStateForRole`) and rendered behind a smoked glass divider as frosted `?` dice.
- **Smart Solo vs AI Partner**
  - One-click solo practice against a rule-compliant AI Pilot or Co-Pilot that evaluates axis balancing, traffic clearing, approach pacing, switch sequencing, and final-round braking.
- **Zero-Asset Procedural Web Audio**
  - Synthesized Web Audio cues for dice rolls, switch clacks, radio clears, coffee brew/use, engine thrust, stall klaxons, touchdown fanfare, and crash alarms.

---

## 6 Curated Airport Scenarios

| Code | Airport | Difficulty | Active Modules |
| :--- | :--- | :---: | :--- |
| **YUL** | Montréal–Trudeau (蒙特利尔特鲁多国际机场) | ★☆☆☆☆ | Standard training approach |
| **LHR** | London Heathrow (伦敦希思罗国际机场) | ★★☆☆☆ | Heavy approach traffic |
| **HND** | Tokyo Haneda (东京羽田国际机场) | ★★☆☆☆ | Crosswind (`wind`) + Mt. Fuji skyline |
| **OSL** | Oslo Gardermoen (奥斯陆加勒穆恩机场) | ★★★☆☆ | Kerosene fuel gauge + per-round leak (`kerosene`) |
| **KEF** | Reykjavík Keflavík (雷克雅未克凯夫拉维克机场) | ★★★★☆ | Crosswind + Icy Runway (`iceBrakes`: effective brake `-1`) + Aurora |
| **PBH** | Paro International (不丹帕罗国际机场) | ★★★★★ | Heavy traffic + Crosswind + Kerosene + Himalayan valley ridges |

---

## Quick Start

### Prerequisites
- **Node.js 20+** (tested on Node.js 22)

### Install & Run (Production Mode)
```bash
npm install
npm run build
npm start
```
Then open **http://localhost:3001** in your browser (or open two tabs / share your LAN URL + `?room=XXXX` invite link to play 2-player online!).

### Development Mode (Hot Reload)
```bash
npm run dev
```
Runs the Express + WebSocket backend on port `3001` and the Vite dev server on port `5173` (with `/ws` and `/api` proxied to `localhost:3001`).

### Tests & Type Checking
```bash
npm run typecheck   # TypeScript strict check across shared/, server/, client/
npm test            # 27 Vitest unit + live WebSocket integration tests
```

---

## Controls & Camera Hotkeys

- **Click 3D Die** (or bottom-left die dock): Select a die and highlight all legal cockpit slots.
- **Hover 3D Slot**: Live floating HUD tooltip previewing axis delta, engine advance / final braking safety, or radio target clearance.
- **Click Legal 3D Slot**: Place the selected die (with optional Coffee `-1` / `+1` adjustment).
- **`1` / `2` / `3`**: Switch 3D camera presets (`1` 全景 Cockpit · `2` 仪表 Console · `3` 舷窗 Windshield).
- **`Esc`**: Deselect die / close active modal.

---

## Project Structure

```text
├── shared/              # Pure authoritative Sky Team rules engine, scenarios, AI & unit tests
├── server/              # Express HTTP + ws WebSocket multiplayer server & integration tests
├── client/src/
│   ├── three/           # Three.js 3D cockpit, GLSL sky/world, beveled dice & PBR texture pipeline
│   ├── components/      # Translucent aviation HUD, lobby dispatch, modals & viewport bridge
│   ├── hooks/           # WebSocket client hook with sessionStorage reconnect recovery
│   └── audio/           # Procedural Web Audio synthesizer
├── public/textures/     # 1024×1024 seamless PBR albedo maps (cockpit metal, leather, bulkhead, runway)
├── index.html
├── vite.config.ts
└── tsconfig.json
```

---

## Attribution & Disclaimer

This is an **unofficial, non-commercial fan project** created for learning and personal enjoyment.
All game rules, mechanics, and original design credit belong to the acclaimed board game ***Sky Team*** designed by **Luc Rémond** and published by **Le Scorpion Masqué**. Please support the official tabletop release!
