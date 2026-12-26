<div align="center">
  <img src="src/public/app-icon.png" alt="PurePlay Logo" width="88" height="88" />
  <h1>PurePlay</h1>
  <p><strong>Local-first desktop audio player built with Tauri v2, Rust, and in-process libmpv WASAPI.</strong></p>
  <p>
    <img src="https://img.shields.io/badge/Version-1.0.0-111113?style=for-the-badge" alt="Version 1.0.0" />
    <img src="https://img.shields.io/badge/Tauri-v2-24C8DB?style=for-the-badge&logo=tauri&logoColor=white" alt="Tauri v2" />
    <img src="https://img.shields.io/badge/Rust-Audio%20Engine-000000?style=for-the-badge&logo=rust&logoColor=white" alt="Rust" />
    <img src="https://img.shields.io/badge/libmpv-WASAPI%20DSP-4B32C3?style=for-the-badge" alt="libmpv WASAPI" />
    <img src="https://img.shields.io/badge/GSAP%20%2B%20Lenis-Motion-88CE02?style=for-the-badge&logo=greensock&logoColor=white" alt="GSAP" />
    <img src="https://img.shields.io/badge/Three.js-WebGL-000000?style=for-the-badge&logo=threedotjs&logoColor=white" alt="Three.js" />
  </p>
  <br />
  <img src="data/Untitled%20Project%201.gif" alt="PurePlay Demo" width="840" />
</div>

<details>
  <summary><strong>Table of Contents</strong></summary>
  <ol>
    <li>About The Project</li>
    <li>Releases &amp; Installers</li>
    <li>Packages &amp; Dependencies</li>
    <li>Project Structure</li>
    <li>Getting Started</li>
    <li>Library &amp; Spatial Modes</li>
    <li>Now Playing, Lyrics &amp; Audio Engine</li>
    <li>Plugins &amp; Google Drive</li>
    <li>Keyboard Shortcuts</li>
  </ol>
</details>

<h2>About The Project</h2>
<p>
  <strong>PurePlay</strong> pairs a frameless, cover-reactive desktop interface with an in-process Rust and <code>libmpv</code> audio pipeline. It indexes local FLAC, MP3, M4A, WAV, OGG, and OPUS libraries via <code>lofty</code>, streams Google Drive audio folders with metadata enrichment, and drops to an ultra-low-RAM system tray mode when closed.
</p>

<h2>Releases &amp; Installers</h2>
<p>Production builds generate Windows installers and a standalone release binary under <code>src-tauri/target/release/</code>:</p>
<table>
  <thead>
    <tr>
      <th>Artifact</th>
      <th>Format</th>
      <th>Notes</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><code>PurePlay_1.0.0_x64-setup.exe</code></td>
      <td>NSIS Setup (x64)</td>
      <td>Lightweight Windows installer (~3.15 MiB)</td>
    </tr>
    <tr>
      <td><code>PurePlay_1.0.0_x64_en-US.msi</code></td>
      <td>Windows MSI (x64)</td>
      <td>Enterprise / standard Windows installer (~50.17 MiB)</td>
    </tr>
    <tr>
      <td><code>yesplaymusic-tauri.exe</code></td>
      <td>Portable Executable</td>
      <td>Requires <code>libmpv-2.dll</code> in the same directory or <code>bin/</code></td>
    </tr>
  </tbody>
</table>

<h2>Packages &amp; Dependencies</h2>
<h3>Frontend Packages (npm)</h3>
<table>
  <thead>
    <tr>
      <th>Package</th>
      <th>Version</th>
      <th>Role</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><code>@tauri-apps/api</code></td>
      <td><code>^2.2.0</code></td>
      <td>IPC bridge, window controls, and event listeners</td>
    </tr>
    <tr>
      <td><code>three</code></td>
      <td><code>^0.188.0</code></td>
      <td>Interactive 3D Turntable and WebGL spatial scenes</td>
    </tr>
    <tr>
      <td><code>gsap</code></td>
      <td><code>^3.12.7</code></td>
      <td>Smooth lyric scrolling, origin-aware transitions, and UI motion</td>
    </tr>
    <tr>
      <td><code>lenis</code></td>
      <td><code>^1.1.20</code></td>
      <td>Smooth wheel and inertia scrolling</td>
    </tr>
    <tr>
      <td><code>vite</code></td>
      <td><code>^6.0.11</code></td>
      <td>Frontend dev server and production bundler</td>
    </tr>
    <tr>
      <td><code>@tauri-apps/cli</code></td>
      <td><code>^2.2.7</code></td>
      <td>Tauri v2 build, icon, and installer CLI</td>
    </tr>
    <tr>
      <td><code>music-metadata</code></td>
      <td><code>^13.7.0</code></td>
      <td>Node dev-bridge metadata and embedded lyrics fallback</td>
    </tr>
  </tbody>
</table>

<h3>Backend Packages (Rust / Cargo)</h3>
<table>
  <thead>
    <tr>
      <th>Crate</th>
      <th>Version</th>
      <th>Role</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><code>tauri</code></td>
      <td><code>2.0</code></td>
      <td>Desktop windowing, asset protocol, and <code>tray-icon</code></td>
    </tr>
    <tr>
      <td><code>lofty</code></td>
      <td><code>0.22</code></td>
      <td>Audio tags, cover art, and embedded FLAC/MP3/M4A lyrics</td>
    </tr>
    <tr>
      <td><code>libloading</code></td>
      <td><code>0.8</code></td>
      <td>Dynamic in-process loading of <code>libmpv-2.dll</code> C-API</td>
    </tr>
    <tr>
      <td><code>rfd</code></td>
      <td><code>0.15</code></td>
      <td>Native OS folder picker dialog</td>
    </tr>
    <tr>
      <td><code>serde</code> / <code>serde_json</code></td>
      <td><code>1.0</code></td>
      <td>Library, settings, plugin, and IPC serialization</td>
    </tr>
    <tr>
      <td><code>sha1</code> / <code>hex</code></td>
      <td><code>0.10</code> / <code>0.4</code></td>
      <td>Cover cache hashing and stable track/album IDs</td>
    </tr>
    <tr>
      <td><code>dirs</code> / <code>once_cell</code></td>
      <td><code>6.0</code> / <code>1.20</code></td>
      <td>System music directory discovery and thread-safe state</td>
    </tr>
  </tbody>
</table>

<h2>Project Structure</h2>
<ul>
  <li><code>src/</code> &mdash; Frontend HTML, CSS, and modular JS (<code>app.js</code>, <code>record-shelf.js</code>, <code>disc-cascade.js</code>, <code>infinite-gallery.js</code>, <code>spatial-modes.js</code>, <code>shredder.js</code>, <code>turntable-3d.js</code>)</li>
  <li><code>src-tauri/src/</code> &mdash; Rust backend (<code>lib.rs</code>, <code>mpv.rs</code>, <code>library.rs</code>, <code>plugins.rs</code>, <code>settings.rs</code>, <code>userdata.rs</code>, <code>mcp.rs</code>)</li>
  <li><code>data/plugins/pureplay.gdrive/</code> &mdash; Built-in Google Drive music source plugin</li>
  <li><code>bin/libmpv-2.dll</code> &mdash; In-process audio demux, decode, and <code>lavfi</code> DSP library</li>
</ul>

<h2>Getting Started</h2>
<h3>Prerequisites</h3>
<ul>
  <li>Node.js 18+ and npm</li>
  <li>Rust toolchain (<code>cargo</code>) and MSVC Build Tools (Windows)</li>
  <li><code>libmpv-2.dll</code> placed in <code>bin/libmpv-2.dll</code></li>
</ul>

<h3>Installation &amp; Build</h3>
<pre><code>npm install
npm run dev
npm run tauri dev
npm run tauri build</code></pre>

<h2>Library &amp; Spatial Modes</h2>
<ul>
  <li><strong>Songs:</strong> Sort by Album, Title A-Z, Artist, or Date Added with A-Z index scrubbing.</li>
  <li><strong>Albums (Record Shelf):</strong> Scroll or drag across album spines, click to pop out the vinyl, or double-click to flip 180 degrees and browse tracks.</li>
  <li><strong>Folders &amp; Playlists:</strong> 3D glass artist/directory folders, custom playlists, and liked songs carousel.</li>
  <li><strong>3D Spatial Views:</strong> Switch between 3D CD Cascade, Infinite 3D Gallery, Curved Lens Carousel, Ferris Wheel Gallery, and 3D Globe on an OLED black stage.</li>
</ul>

<h2>Now Playing, Lyrics &amp; Audio Engine</h2>
<ul>
  <li><strong>Visual Modes:</strong> Album Sleeve, Spinning Vinyl with rim glow, and Interactive 3D Turntable.</li>
  <li><strong>Audiophile Audio Pipeline:</strong> Native sample rate and channels preserved, 28-bit SoXR resampling when needed, WASAPI Shared/Exclusive output, 10-band EQ, Vibe DSP modes, ReplayGain, and gapless playback.</li>
  <li><strong>Synced &amp; Embedded Lyrics:</strong> Reads sidecar <code>.lrc</code> files and embedded Vorbis/ID3 tags (<code>LYRICS</code>, <code>UNSYNCEDLYRICS</code>, <code>SYNCEDLYRICS</code>, <code>USLT</code>) with smooth GSAP click-to-seek scrolling and custom font upload.</li>
  <li><strong>Drag-to-Arrange &amp; Shredder Queue:</strong> Reorder upcoming tracks by dragging, or drag a track into the bottom shredder slit to remove it.</li>
  <li><strong>Low-RAM Background Tray:</strong> Closing with <code>X</code> unloads the WebView UI and trims the Rust working set while keeping audio playback and queue auto-advance active in the system tray.</li>
</ul>

<h2>Plugins &amp; Google Drive</h2>
<ul>
  <li><strong>Google Drive (<code>data/plugins/pureplay.gdrive</code>):</strong> Open <strong>Settings &rarr; Plugins &rarr; Google Drive &rarr; Configure</strong> to paste a shared Drive folder/file link (<em>Anyone with the link</em>) or enter OAuth/API credentials, with automatic album cover and metadata enrichment.</li>
  <li><strong>Community Plugins:</strong> Install YesPlayMusic-compatible plugins via GitHub <code>owner/repo</code>, release <code>.zip</code>, <code>plugin.json</code> URL, or local folder.</li>
</ul>

<h2>Keyboard Shortcuts</h2>
<table>
  <thead>
    <tr>
      <th>Shortcut</th>
      <th>Action</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><code>Space</code></td>
      <td>Play / Pause</td>
    </tr>
    <tr>
      <td><code>ArrowLeft</code> / <code>ArrowRight</code></td>
      <td>Previous / Next Track (or navigate 3D Carousel when open)</td>
    </tr>
    <tr>
      <td><code>Escape</code></td>
      <td>Close Now Playing or 3D Carousel overlay</td>
    </tr>
  </tbody>
</table>
