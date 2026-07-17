# The Hyperspace Protocol

**An open spatial layer for the existing web — Working Draft 01**

| | |
|---|---|
| **Version** | 0.1 (WD-01) |
| **Date** | 17 July 2026 |
| **Status** | Unofficial working draft. Not a standard. Written to be contributed to an open venue (W3C Immersive Web CG, Metaverse Standards Forum 3D Web Interoperability WG, and/or OMI). |
| **License** | This specification text is dedicated to the public domain under **CC0 1.0**. The reference implementation (`hyperspace.js`) is **MIT**. No trademarks, no tokens, no registry, no rent. |
| **This document** | `SPEC.md` — the normative-ish draft. See `world.schema.json` for the machine-readable schema and `/examples` for manifests. |

> **One-line pitch:** Hypertext gave every document an address. Hyperspace gives every address a *place*. It is not a new internet — it is one JSON file that any website can add, plus rules for how browsers turn the web we already have into connected, walkable, linkable 3D worlds.

---

## 0. Abstract

Hyperspace is a discovery-and-description layer that lets any URL declare a spatial ("world") representation of itself, in one static JSON file, with no server changes, no plugins, no accounts, and no fees. User agents — ordinary browsers, VR/AR browsers, game engines, crawlers — can then:

1. **Discover** that a page has a world (`<link rel="world">`, a `Link:` header, or `/.well-known/world.json`),
2. **Render** that world from open formats (glTF scenes, VRM avatars) or *generate* one automatically from the page's own HTML when no 3D assets exist,
3. **Traverse** between worlds through portals, which are nothing more than hyperlinks with a position, and
4. **Meet** other visitors there, optionally, through pluggable presence providers — with pseudonymity as the default.

The design is extracted from thirty years of evidence about why VRML, Second Life, the 2021 metaverse wave, and every centralized interop layer failed — and why robots.txt, favicons, Open Graph tags, sitemaps, responsive design, and Let's Encrypt succeeded. The short version: **the metaverse will not be a place you go. It will be a layer the web already has.**

---

## 1. Design principles

Each principle is tagged with the historical evidence that motivates it (see §14 and the whitepaper for sources).

1. **The URL is the address of everything.** A world is a resource at a URL. A portal is a link. Back buttons, bookmarks, search results, and QR codes all work on worlds because worlds are just web resources. *(Anti-pattern: app-store worlds — AltspaceVR, Horizon — which were destinations, not documents, and died undiscoverable.)*
2. **Value at N = 1.** A single publisher must benefit on day one, even if nobody else ever adopts. Adding `world.json` immediately gives that one site a shareable 3D presence rendered by a free embed. *(robots.txt, Open Graph.)*
3. **One static file, no server changes.** Adoption is copy-paste. Anything that requires new infrastructure stalls. *(favicon, sitemap.xml vs. VRML's parallel content universe.)*
4. **Progressive enhancement, never replacement.** Flat pages remain first-class citizens; they appear inside worlds as panels, and worlds appear inside flat browsers as embeddable scenes and cards. Nobody is forced through a headset — mid-2026 reality is ~tens of millions of headsets vs. ~5 billion phones. *(Responsive design; HTTPS-in-place.)*
5. **Declarative before programmable.** Version 0.1 worlds are data, not code: safe to fetch, cheap to render, possible to index, impossible to weaponize. Behavior/scripting arrives later as sandboxed, capability-scoped extensions (see §15), the way CSS preceded the app-platform web. *(VRML lesson: the authoring population for 3D code did not exist; the population for copy-paste JSON is every web dev alive.)*
6. **The boundary card: every world must project to 2D.** Every world exposes a "card" (name, description, image, optional 3D thumbnail) — its complete low-resolution description on its own boundary — so search engines, chat apps, and 2D browsers can see into the metaverse without rendering it. Indexability is what makes a dominant consumer (search) able to manufacture the adoption incentive. *(Open Graph / schema.org / Mobilegeddon.)*
7. **No global map.** There is deliberately no master coordinate system, no land, and no scarcity. The metaverse is an *atlas* of overlapping local charts stitched by portals, not a single continent to be subdivided and sold. Address space expands like the universe: without limit and without landlords. *(Decentraland/Sandbox land collapse, −89 % to −95 % from peak.)*
8. **Instancing is many-worlds.** A world URL names a *world*, not a *room*. Runtimes may spawn unlimited concurrent branches of it; travelers sharing an entanglement token collapse into the same branch. Capacity is a policy, not a promise.
9. **Presence is pluggable, identity is pseudonymous by default.** Realtime "who else is here" is an optional layer with swappable providers; no central avatar or identity service may be load-bearing. *(Ready Player Me: acquired and shut down Jan 2026, stranding ~8,000 apps. Centralized interop infrastructure is a single point of failure.)*
10. **Tiny frozen core, open extension surface.** The core manifest vocabulary freezes at 1.0; everything else is namespaced extensions. Unknown members MUST be ignored. *(RSS died of fork politics; robots.txt survived 28 years as one page of text.)*

---

## 2. Terminology

- **World** — a spatial representation of a web resource, described by a **world manifest** (`world.json`).
- **Portal** — a traversable link from a position in one world to another URL (world or flat page).
- **Card** — the 2D boundary projection of a world: name, description, image, optional preview model.
- **Branch** — one concurrent runtime instance of a world. Branches of the same world share content but not state or occupants.
- **Entanglement token** — an opaque shared secret that resolves two or more travelers into the same branch.
- **Traveler** — a user embodied in a world through a user agent.
- **Spatial user agent (SUA)** — any client that can do something meaningful with a manifest: a crawler, a phone browser, a desktop 3D view, a VR browser, a native engine. Conformance ladder in §13.
- **Flatland mode** — presenting a world (or a flat page) without immersion: cards, embedded canvases, panels. Named after E. A. Abbott's *Flatland*; every world must survive the trip down a dimension.
- **Generator** — a named, deterministic procedure that builds a world from parameters and/or from the source page's HTML, for the ~100 % of the web that has no 3D assets.
- **Causal patch** — the region of a world an agent actually observes at full fidelity; everything else may be degraded or unloaded (interest management).
- **The Atlas** — any index of cards + portal topology. Anyone can crawl one; nobody owns it. (Like "search engines," a category, not a service.)

Uppercase key words (MUST, SHOULD, MAY) read per RFC 2119 in normative sections.

---

## 3. Discovery

A resource declares its world in any of three ways (an SUA MUST check in this order; first hit wins):

**3.1 HTML link element** (page-scoped — a specific page's own world):

```html
<link rel="world" href="/world.json">
```

**3.2 HTTP Link header** (for non-HTML resources — images, PDFs, APIs):

```
Link: </world.json>; rel="world"
```

**3.3 Well-known URI** (origin-scoped default — the site's "building"):

```
https://example.com/.well-known/world.json
```

**Semantics.** The element/header form gives *this page* a world (a blog post can be its own reading room). The well-known form gives *the whole origin* a default world (the site's plaza). URL structure thereby maps onto spatial structure with zero configuration: **origin = building, page = room.**

**3.4 Media type.** World manifests SHOULD be served as `application/world+json` (registration to be pursued; `application/json` MUST also be accepted). SUAs MUST sniff the required `"hyperspace"` member rather than trusting content-type alone.

**3.5 Fallback synthesis.** If no manifest exists anywhere, an SUA MAY synthesize a card and a generated world from existing metadata (`og:title` → `name`, `og:description` → `description`, `og:image` → `card.image`, page HTML → `hyperspace:reading-room` content). The whole existing web is therefore *already* a valid, if plain, metaverse the moment a browser chooses to render it as one. Publishers add `world.json` to make theirs *good*, exactly as they once added Open Graph tags to make link previews good.

**3.6 Relationship to Open Graph.** Cards intentionally overlap OG. A publisher who has OG tags and adds a two-line manifest is fully conformant.

---

## 4. The world manifest (`world.json`)

The complete machine-readable schema is `world.schema.json` (JSON Schema 2020-12). A **minimal valid manifest is two members**:

```json
{ "hyperspace": "0.1", "name": "David's Studio" }
```

An SUA renders that as a generated plaza carrying the site's card. Everything else is optional. A fuller example:

```json
{
  "hyperspace": "0.1",
  "name": "The Observatory",
  "description": "A quiet dome for looking at the local star system.",
  "language": "en",
  "card": { "image": "/card.png", "model": "/card.glb", "color": "#0b1a2b" },
  "scene": { "src": "/world.glb", "scale": 1.0 },
  "generator": { "name": "hyperspace:plaza", "seed": 7, "params": { "theme": "night" } },
  "environment": {
    "sky": { "type": "gradient", "colors": ["#02030a", "#0b1a2b", "#274060"] },
    "fog": { "color": "#0b1a2b", "near": 20, "far": 90 },
    "light": { "preset": "night" },
    "gravity": -9.81
  },
  "spawn": [ { "id": "default", "position": [0, 0, 6], "yaw": 0 } ],
  "portals": [
    { "id": "to-gallery", "href": "https://example.com/gallery",
      "title": "The Gallery", "position": [-8, 0, -4], "yaw": 90,
      "size": [1.6, 2.4], "shape": "ring" }
  ],
  "panels": [
    { "id": "guestbook", "src": "/guestbook", "title": "Guestbook",
      "position": [4, 1.5, -6], "yaw": -30, "size": [1.2, 0.9] }
  ],
  "entities": [
    { "id": "plinth", "primitive": "cylinder", "position": [0, 0.5, -3],
      "scale": [0.4, 1.0, 0.4], "material": { "color": "#888" },
      "alt": "A stone plinth holding the visitor ledger." }
  ],
  "audio": { "ambient": "/wind.ogg", "gain": 0.4 },
  "branches": { "policy": "open", "capacity": 24 },
  "presence": { "providers": [ { "type": "webrtc-mesh", "signal": "wss://relay.example.com" } ] },
  "comfort": { "motion": "calm", "flashing": false },
  "links": { "flat": "/" },
  "author": { "name": "David", "url": "https://example.com" },
  "license": "CC-BY-4.0",
  "updated": "2026-07-17"
}
```

**4.1 Member reference (core vocabulary, frozen at 1.0):**

| Member | Type | Req. | Meaning |
|---|---|---|---|
| `hyperspace` | string | **yes** | Spec version this manifest targets ("0.1"). |
| `name` | string | **yes** | Human name of the world. |
| `description` | string | no | One or two sentences; used on the card. |
| `language` | string | no | BCP-47. `name`/`description` MAY instead be `{ "en": …, "ja": … }` maps. |
| `card` | object | no | `image` (URL, ≤ ~100 KB advised), `model` (glTF-binary thumbnail), `color` (CSS hex, used while loading). Falls back to OG tags. |
| `scene` | object | no | `src`: a **glTF 2.0** (.glb/.gltf) URL — the authored world. `scale` optional. Compression: Draco / meshopt / KTX2 per Khronos ratified extensions. Gaussian-splat scenes arrive via `KHR_gaussian_splatting` when ratified. |
| `generator` | object | no | `name` (registered generator id), `seed` (int, default 0), `params` (generator-defined), `content` (inline content override). If both `scene` and `generator` are present, `scene` wins and `generator` is the low-bandwidth fallback. If neither is present, SUAs use `hyperspace:plaza`. |
| `environment` | object | no | `sky` (gradient / equirect `src` / `color`), `fog`, `light` (preset `day·dusk·night·studio` or explicit lights), `gravity` (m/s², default −9.81). |
| `spawn` | array | no | Entry points: `{id, position:[x,y,z], yaw}`. Default: `[0,0,0]` facing −Z. |
| `portals` | array | no | See §6. |
| `panels` | array | no | Flat web content placed in the world. See §7. |
| `entities` | array | no | Lightweight declarative props: `primitive` (`box·sphere·cylinder·cone·torus·plane·text`), transform, `material`, `text`, and `alt` (accessibility, §11). For anything serious, use `scene`. |
| `audio` | object | no | `ambient` URL + `gain`. SUAs MUST respect autoplay policies and expose a mute. |
| `branches` | object | no | See §8. |
| `presence` | object | no | See §9. |
| `comfort` | object | no | `motion`: `calm·moderate·intense`; `flashing`: bool. SUAs SHOULD surface this before entry (motion-sickness & photosensitivity safety). |
| `links` | object | no | Related resources: `flat` (the 2D counterpart URL), `source`, etc. |
| `author`, `license`, `updated` | — | no | Attribution, content license, ISO date. |

**4.2 Extensibility.** Unknown members MUST be ignored. Experimental members use the `x-` prefix (`"x-myengine-lightmaps": …`). Multi-party extensions register a prefix (`omi-`, `khr-`) — the intent is that Hyperspace carries, not replaces, Khronos/OMI vocabularies.

**4.3 Units and axes.** Meters, right-handed, **+Y up, −Z forward** (glTF convention). `yaw` is degrees of rotation about +Y where 0 faces −Z. One manifest unit = one real meter; human eye height ≈ 1.6 m is the design anchor.

---

## 5. Scenes, assets, and generators

**5.1 Authored scenes** are glTF 2.0. This is a hard, deliberate choice: glTF is the ISO-standard, royalty-free delivery format with universal engine support; OpenUSD remains the *authoring/interchange* format upstream (per AOUSD's own positioning, Core Spec 1.0, Dec 2025). Pipelines: author in USD/Blender/whatever → deliver glTF.

**5.2 glTF node conventions.** Inside `scene.src`, SUAs MUST honor these node-level markers so worlds can be authored entirely in 3D tools:

- Node extras `{"hyperspace": {"portal": {"href": …, "title": …}}}` — the node's transform is the portal's frame. (Interop note: SUAs SHOULD also honor the archived `OMI_link` extension, its spiritual ancestor.)
- Node extras `{"hyperspace": {"spawn": "id"}}` (compat: `OMI_spawn_point`).
- Node extras `{"hyperspace": {"panel": {"src": …}}}`.
- Future behavior arrives via `KHR_interactivity` when ratified, not via a Hyperspace invention.

**5.3 Generators** exist because approximately the entire web has no 3D assets and never will — VRML proved you cannot staff the metaverse with 3D artists. A generator is a **named, deterministic, side-effect-free** procedure: `(seed, params, content) → scene`. Determinism matters: the same inputs MUST produce the same world on every conformant SUA (a world is a *place*; places hold still).

Registered core generators (v0.1):

| Name | Input | Output |
|---|---|---|
| `hyperspace:plaza` | card + `params.theme` | An open court: name totem, description plinths, portal archways arranged radially. The default world of every origin. |
| `hyperspace:reading-room` | the page's own HTML (or `content`) | A room built from the document outline: title frieze, sections as wall panels in reading order, figures framed, links as labeled doors. **This is the answer to "show me any website in 3D, intuitively":** semantic HTML *is* the floor plan. |
| `hyperspace:gallery` | images/collections | A hall that hangs the page's media. |

Generator `content` (when an SUA cannot or may not fetch/parse the page) mirrors a parsed document: `{title, sections:[{heading, paragraphs:[…], images:[…]}], links:[{href,title}]}`.

Anyone may define generators (`x-` names); three good defaults ship in `hyperspace.js`.

---

## 6. Portals and traversal

A portal is a hyperlink with a pose.

```json
{ "id": "west", "href": "https://other.site/", "title": "The Other Site",
  "position": [-8, 0, 0], "yaw": 90, "size": [1.6, 2.4],
  "shape": "ring", "branch": null }
```

**6.1 Semantics.** Traversing a portal is *navigation*, identical in dignity to clicking a link: it ends presentation of the current world and begins presentation of the target URL within the same spatial session. It MUST create a history entry; "back" MUST return the traveler to the origin portal's mouth. If the target has a world, the SUA presents it (spawning at `#pos`/`spawn` if given, else default spawn). If the target is flat-only, the SUA presents it in flatland mode (panel/kiosk or reading-room synthesis — user preference).

**6.2 Trust.** Before and during traversal the SUA MUST display the destination **origin** (the spatial equivalent of the status-bar URL). Worlds MUST NOT be able to move, rotate, blind, or teleport the traveler without a traversal gesture — the camera belongs to the user, full stop. (This kills the spatial phishing / forced-redirect class of attack at the spec level.)

**6.3 Addressing into worlds — URL fragments.** (Lineage: the XR Fragments draft, 2023.)

```
https://example.com/#pos=4,0,-2&yaw=90        position + heading
https://example.com/#spawn=stage              named spawn point
https://example.com/#branch=q1x…               branch/entanglement token (§8)
```

Fragments are client-side by nature: deep-linking into a place never hits the server, caches cleanly, and works in a plain `<a>` tag today.

**6.4 Preloading.** SUAs MAY prefetch the destination's *card* (a few KB) when a traveler approaches a portal — showing destination name/image at the mouth — but SHOULD NOT prefetch full scenes without a data-saver check.

---

## 7. Flatland interop (the 2D ⇄ 3D contract)

**7.1 Flat pages inside worlds.** `panels[]` place web pages in a world. Security reality (unchanged since ~2010, and correct): arbitrary cross-origin pages **cannot be rendered to WebGL textures** by page JavaScript — that would let sites screenshot your logged-in banking page. Therefore:

- **Native/extension SUAs** (a VR browser) render panels as *browser-owned surfaces* composited into the scene — exactly how Quest Browser and visionOS Safari already float 2D windows in space. Panels are then fully interactive, secure, and cookie-isolated.
- **Page-level SUAs** (`hyperspace.js` running inside a normal tab) render same-origin/consenting panels live (CSS3D iframe layering in flat mode), and cross-origin panels as their cards with an "open" affordance. In immersive (WebXR) sessions, where DOM cannot composite, panels degrade to cards.

This split is the honest core of the design: **a webpage polyfill can do 90 % of Hyperspace today; the last 10 % (arbitrary live pages as in-world objects) is precisely the browser's job**, and this spec is the request to browser vendors, sized small enough to grant.

**7.2 Worlds inside flat pages.** The reverse direction is fully solvable today: `hyperspace.js` renders any world in a `<canvas>` in any 2026 browser (WebGL2/WebGPU), with touch/mouse/keyboard locomotion, at L2 conformance. Search results and chat apps use the card. Nobody needs a headset to be *in* the metaverse; a headset just makes it *around* you.

**7.3 Spatial hints for legacy pages (informative).** SUAs synthesizing worlds from raw HTML SHOULD map: `<h1>` → title frieze; `<nav>` → doorway row; `<article>/<section>` → wall panels in reading order; `<figure>/<img>` → framed pieces; `<a>` (external) → small doors. Semantic HTML has been a floor plan all along; reward the sites that wrote it.

---

## 8. Branches (many-worlds instancing)

A world URL names content, not a room. SUAs/hosts MAY run any number of concurrent **branches**.

```json
"branches": { "policy": "party", "capacity": 24 }
```

- `policy: "open"` — travelers MAY be co-located with strangers (up to `capacity`, then new branches).
- `policy: "party"` — co-location ONLY among holders of the same entanglement token.
- `policy: "solo"` — every traveler gets a private branch (default when `presence` is absent).

**Entanglement.** A token is an opaque string (≥ 128-bit entropy recommended), carried in `#branch=`. Two travelers presenting the same token MUST resolve to the same branch regardless of where or when they entered — sharing a link *is* the invitation. Tokens grant co-presence only; they are not identity, and SUAs MUST NOT display them (they are secrets, like capability URLs).

The physics is the mnemonic: identical worlds, decohered histories, and correlation only through a shared entangled state. The engineering is the point: **capacity limits stop being "the metaverse is full" and become "you got a fresh branch."** No world ever 404s from popularity.

---

## 9. Presence and avatars (non-normative in 0.1)

Presence is an optional, swappable layer. A manifest lists zero or more providers; an SUA speaks the ones it knows.

```json
"presence": { "providers": [
  { "type": "webrtc-mesh", "signal": "wss://relay.example.com", "max": 16 },
  { "type": "matrix", "room": "#observatory:example.com" }
] }
```

Provider bindings sketched for 0.2: `webrtc-mesh` (small rooms, one tiny stateless signaling relay), `matrix` (federated rooms — Third Room walked here first), `webtransport` (big branches, authoritative host). The wire vocabulary is deliberately tiny: `join / pose / leave / say`, poses ≤ 15 Hz quantized to centimeter/centidegree, CBOR or JSON.

**Avatars** are **VRM** (the shipped, Khronos-aligned humanoid glTF profile). A traveler's avatar is a URL they bring; SUAs MUST provide a capsule fallback and SHOULD cap triangle/texture budgets (worlds may declare stricter budgets).

**Identity is pseudonymous per origin by default** — like private browsing, you are a new stranger in each world unless you *choose* to be known (bring a display name, an avatar URL, or a portable identity such as a DID — alignment target: MSF "Open User Manifest"). No central account exists to shut down. (RPM's shutdown is the design's negative-space monument.)

---

## 10. Security, privacy, and safety considerations

- **Declarative-only content (0.1).** Manifests carry no executable code. Rendering a stranger's world is as safe as rendering their JPEG. (Scripting, when it lands in 0.2+, is opt-in, sandboxed WASM with a capability list — a world script can move *its own* nodes, never read your surroundings, never touch the network without declared endpoints. `KHR_interactivity` graphs are the preferred first step.)
- **Camera sovereignty.** Content never controls the viewpoint (§6.2). No forced motion, no view-shake, no unrequested teleports.
- **Sensor privacy.** Worlds see no camera frames, no room mesh, no eye vectors, no raw pose. Presence providers receive quantized head/hand pose only after explicit per-origin consent. (WebXR's permission architecture already enforces most of this; the spec makes it a floor, not a ceiling.)
- **Cross-origin isolation.** Panels are browser-owned (§7.1); worlds cannot read panels, screenshot them, or overlay invisible portals on their controls. Portal mouths MUST NOT occlude or mimic SUA trust UI.
- **Comfort and photosensitivity.** `comfort` metadata (§4.1) is surfaced pre-entry; SUAs own vignetting, snap-turn, and seated modes unconditionally.
- **Abuse at the presence layer** is scoped to providers (mute/block lists are SUA-and-provider concerns); a solo/`presence`-less world has no harassment surface at all. Defaulting `policy` to `solo` is a safety feature, not a limitation.

---

## 11. Accessibility

- Every world MUST remain operable in flatland mode: card readable, panels reachable, portals listable and activable by keyboard/screen reader (SUAs expose portals as a link list — `hyperspace.js` renders them in the Worlds drawer).
- `entities[].alt` and `portals[].title` are the alt-text of space; generators MUST emit them from source semantics.
- Locomotion defaults favor teleport/blink; smooth motion is opt-in.
- Spatial audio SHOULD carry captions (`audio.captions` URL, WebVTT).
- Generated worlds inherit the source page's language and reading order — a screen-reader user gets the *same* document; space is presentation, not information.

---

## 12. Search, indexing, and the Atlas

A crawler that understands one extra `GET` (the manifest) can index the metaverse: cards give it title/description/image; `portals[]` gives it the link graph — **worlds have PageRank-able topology for free.** `robots.txt` applies unchanged. Sitemaps need no extension (manifests are discovered from the pages already listed).

Anyone can therefore build an **Atlas** — a worlds search engine, a portal directory, a "constellation map" of a community. The Atlas is a category, not a product; this spec defines no registry, and any index that requires payment for inclusion is simply not the Atlas. The adoption flywheel is the OG-tags one: the day one significant consumer (a search engine, a social app, a VR browser home screen) renders cards and counts portals, every site has a reason to add the file.

---

## 13. Conformance ladder

**Worlds:** conformant iff the manifest validates against `world.schema.json` and honors §4.3 units.

**Spatial user agents:**

| Level | Name | MUST do |
|---|---|---|
| L1 | **Card** | Discover manifests (§3); render cards; list portals as links; keyboard/screen-reader operable. *(A chat app or search engine can be L1.)* |
| L2 | **Walk** | L1 + render scenes/generators on a flat screen with locomotion; traverse portals with history; honor fragments (§6.3). |
| L3 | **Immerse** | L2 + immersive presentation (WebXR or native XR) with camera sovereignty and comfort defaults. |
| L4 | **Together** | L3 (or L2) + at least one presence provider binding + branch semantics (§8). |

`hyperspace.js` (this kit) implements **L2 everywhere, L3 where WebXR exists**; L4 is roadmapped (§16).

---

## 14. Prior art, lineage, and alignment

Hyperspace is deliberately unoriginal; it is the *adoption mechanics* around known ideas.

| Work | Years | What it proved | What Hyperspace takes / changes |
|---|---|---|---|
| **VRML / X3D** | 1994–2001+ | 25 M bundled viewers ≠ adoption; parallel 3D content universe finds no authors; plugin friction kills | Declarative worlds, yes — but generated from *existing* HTML, delivered to *existing* browsers, one static file |
| **JanusVR / JanusWeb** | 2014–alive (v1.7.2, May 2026) | "Webpages as portal-linked 3D rooms" delights; a custom markup dialect inside HTML struggles for legitimacy | Portals-as-links, rooms-per-page; but standard JSON + glTF instead of bespoke tags |
| **XR Fragments** (van Kammen) | 2023–archived 2025 | URL fragments can address 3D; solo specs without a venue wither | §6.3 fragment addressing, with credit |
| **OMI glTF extensions** | 2021– | Portals/spawn/physics as glTF vocab (OMI_link now archived) | §5.2 node conventions map onto OMI/KHR names wherever they exist |
| **Mozilla Hubs → Hubs Foundation** | 2018–2024–alive | Rooms-as-URLs in the browser works and people love it; a company's patronage is mortal, a community's isn't | URLs as rooms; self-hostable everything; no load-bearing company |
| **Third Room (Matrix)** | 2021–2023 (paused) | Worlds as federated chat rooms; Web Scene Graph sandboxing | The `matrix` presence binding target; sandbox philosophy for 0.2 scripting |
| **MSF "Web of Worlds"** (Jun 2026) + **Sneeze/SOM** engine | now | The standards world is independently converging on "worlds as URI-addressable endpoints" | Hyperspace positions as the **minimal publisher-side on-ramp** to that stack — the two-line file a WordPress plugin can emit — and should be harmonized into it |
| **Web mechanics** (robots.txt, favicon, OG, sitemap, RWD, Let's Encrypt) | 1994–2020 | The complete playbook for web-layer adoption | §1 entire |

**Alignment intents:** contribute this draft CC0 to the W3C Immersive Web CG and the MSF 3D Web Interoperability WG; harmonize manifest vocabulary with the Open Spatial World API as it lands; adopt `KHR_interactivity` and `KHR_gaussian_splatting` on ratification; keep VRM as the avatar profile alongside the Khronos–VRM standardization track.

---

## 15. Roadmap to 0.2 (explicitly out of scope for 0.1)

Behaviors/scripting (sandboxed WASM + KHR_interactivity), presence provider bindings as normative specs, portable inventory/objects ("you may carry glTF"), spatial audio zones, occlusion-safe ads policy (short version: no), payment pointers for tipping creators (Web Monetization lineage), geo-anchored worlds (AR module alignment), and the `<world>` HTML element proposal (the `<model>` element's big sibling — the formal ask to WHATWG once polyfill traction exists).

## 16. Adoption ladder (how this actually happens)

- **Phase 0 — the polyfill (this kit).** `hyperspace.js` + `world.json`: any site becomes walkable in any browser today; every world is also a normal webpage, so the viewer is already installed on 5 billion devices. Value at N=1.
- **Phase 1 — the toolmakers.** A WordPress/Squarespace/itch.io plugin writes the manifest automatically (favicon economics: millions of worlds from one integration). Static-site generators emit reading-rooms per post.
- **Phase 2 — the Atlas.** Open crawlers publish card indexes + portal graphs; a "Worlds" tab appears in one search or social product and manufactures the incentive (Mobilegeddon economics).
- **Phase 3 — the browsers.** VR browsers (Quest, Wolvic, visionOS Safari) add native `rel="world"` handling: the "Enter" button in the URL bar; browser-owned panels complete §7.1. Flat browsers ship a "spatial reader mode."
- **Phase 4 — together.** Presence bindings standardize; federated branches via Matrix/WebTransport hosts; the web is multiplayer where it wants to be, solitary where it doesn't.

Each phase is independently useful; no phase requires permission from any company. That is the whole trick. There is no moat, and that is the moat.

---

## Appendix A — Physics lexicon (why the vocabulary is what it is)

The protocol borrows its conceptual frame from physics — not decoration; each borrowed structure solved an isomorphic problem:

| Term here | Physics source | Engineering meaning |
|---|---|---|
| **Atlas & charts** | Differential geometry: a manifold has no global coordinates, only overlapping local charts | No world coordinate system, no land registry; worlds are local charts stitched by portals (§1.7) |
| **Portal** | Traversable wormhole (Einstein–Rosen bridge with exotic support) | Two mouths, one link; geometry-free adjacency between distant regions (§6) |
| **Branch** | Everett many-worlds: identical initial conditions, decohered histories | Instances share content, never state; capacity spawns branches instead of queues (§8) |
| **Entanglement token** | Correlated states resolve identically when measured | Same token ⇒ same branch, wherever/whenever measured (§8) |
| **Card** | Holographic principle: a volume's information encodable on its boundary | Every 3D world fully summarized on its 2D boundary for flat consumers (§1.6, §12) |
| **Causal patch** | Light cones bound what any observer can be affected by | Interest management: full-rate sync only within your patch; beyond it, worlds may decay to impostors (§2) |
| **Observation collapse** | Unobserved systems stay in superposition | Lazy loading with dignity: distant content is a probability haze (impostor/splat) until approached |
| **Expansion** | The universe grows without a center or an edge | Address space is unbounded; scarcity is a choice Hyperspace declines to make (§1.7) |
| **Redshift** | Distant light arrives old and stretched | Stale manifests (`updated` long past) render with an archival patina in Atlas UIs — honesty about decay |

## Appendix B — Minimal manifests for common cases

```json
{ "hyperspace": "0.1", "name": "My Blog" }
```
```json
{ "hyperspace": "0.1", "name": "My Blog",
  "generator": { "name": "hyperspace:reading-room" },
  "portals": [ { "href": "https://friend.example", "title": "My friend's place", "position": [6,0,0] } ] }
```
```json
{ "hyperspace": "0.1", "name": "Studio Showfloor",
  "scene": { "src": "/showfloor.glb" },
  "branches": { "policy": "party", "capacity": 12 },
  "comfort": { "motion": "calm" } }
```

## Appendix C — What this spec refuses to contain

A coin, a chain, a land sale, a registry, a required account, a flagship app, a company name, or the word "ecosystem" used as a promise. Every one of these is load-bearing in some prior failure (§14).

---

*Draft prepared July 2026. Corrections and forks welcome — the license means never having to ask.*
