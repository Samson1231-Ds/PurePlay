<div align="center">
  <img src="src/public/app-icon.png" alt="PurePlay Logo" width="88" height="88" />
  <h1>PurePlay</h1>
  <p><strong>Local-first desktop audio player built with Tauri v2, Rust, and in-process libmpv WASAPI.</strong></p>
  <p>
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
    <li>Built With</li>
    <li>Getting Started</li>
    <li>Library &amp; Spatial Modes</li>
    <li>Now Playing, Lyrics &amp; Audio Engine</li>
    <li>Plugins &amp; Google Drive</li>
    <li>Keyboard Shortcuts</li>
  </ol>
</details>

<h2>About The Project</h2>
<p>
  <strong>PurePlay</strong> pairs a frameless, cover-reactive desktop interface with an in-process Rust + <code>libmpv</code> audio pipeline. It indexes local FLAC, MP3, M4A, WAV, OGG, and OPUS libraries via <code>lofty</code>, streams Google Drive audio folders, and drops to a minimal-RAM system tray mode when closed.
</p>

<h2>Built With</h2>
<ul>
  <li><strong>Desktop Shell:</strong> Tauri v2 (frameless window, system tray, working-set memory trimming)</li>
  <li><strong>Audio Engine:</strong> In-process <code>libmpv-2.dll</code> C-API (<code>vid=no</code>, <code>vo=null</code>, WASAPI Shared/Exclusive, 28-bit SoXR resampling, 10-band EQ &amp; Vibe <code>lavfi</code> DSP)</li>
  <li><strong>Metadata &amp; Lyrics:</strong> <code>lofty</code> (ID3, Vorbis comments <code>LYRICS</code>/<code>UNSYNCEDLYRICS</code>/<code>SYNCEDLYRICS</code>, sidecar <code>.lrc</code>)</li>
  <li><strong>Frontend &amp; Motion:</strong> Vite, Three.js, GSAP, and Lenis</li>
</ul>

<h2>Getting Started</h2>
<h3>Prerequisites</h3>
<ul>
  <li>Node.js 18+ and npm</li>
  <li>Rust toolchain (<code>cargo</code>) and MSVC Build Tools (Windows)</li>
  <li><code>libmpv-2.dll</code> placed in <code>bin/libmpv-2.dll</code></li>
</ul>

<h3>Installation &amp; Run</h3>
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
  <li><strong>Synced &amp; Embedded Lyrics:</strong> Click any synced line to seek with smooth GSAP scrolling and custom <code>.ttf</code>/<code>.otf</code>/<code>.woff2</code> font upload.</li>
  <li><strong>Drag-to-Arrange &amp; Shredder Queue:</strong> Reorder upcoming tracks by dragging, or drag a track into the bottom shredder slit to remove it.</li>
  <li><strong>Low-RAM Background Tray:</strong> Closing with <code>X</code> unloads the WebView UI while keeping audio playback and queue auto-advance active in the system tray.</li>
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
