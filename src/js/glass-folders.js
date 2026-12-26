export function createGlassFolderGrid(mountEl, { folders = [], onSelectTrack, onPlayFolder } = {}) {
  if (!mountEl) return { destroy() {} };
  mountEl.innerHTML = '';

  const desk = document.createElement('div');
  desk.className = 'glass-folders-desk';
  const grid = document.createElement('div');
  grid.className = 'glass-folders-grid';

  folders.forEach((folder) => {
    const card = document.createElement('div');
    card.className = 'glass-folder-card';

    const tab = document.createElement('div');
    tab.className = 'glass-folder-tab';
    tab.textContent = `${folder.tracks.length} tracks`;

    const front = document.createElement('div');
    front.className = 'glass-folder-front';
    const title = document.createElement('div');
    title.className = 'glass-folder-title';
    title.textContent = folder.name;

    const actions = document.createElement('div');
    actions.className = 'glass-folder-actions';
    const playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.className = 'glass-folder-action';
    playBtn.textContent = 'Play';
    playBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (typeof onPlayFolder === 'function') onPlayFolder(folder);
    });
    actions.appendChild(playBtn);
    front.append(title, actions);

    const fan = document.createElement('div');
    fan.className = 'glass-folder-fan';
    folder.tracks.slice(0, 8).forEach((t) => {
      const sheet = document.createElement('button');
      sheet.type = 'button';
      sheet.className = 'glass-folder-sheet';
      const img = document.createElement('img');
      img.src = t.img;
      img.alt = '';
      const span = document.createElement('span');
      span.textContent = `${t.title} — ${t.artist}`;
      sheet.append(img, span);
      sheet.addEventListener('click', (e) => {
        e.stopPropagation();
        if (typeof onSelectTrack === 'function') onSelectTrack(t);
      });
      fan.appendChild(sheet);
    });

    card.addEventListener('click', () => card.classList.toggle('is-open'));
    card.append(tab, front, fan);
    grid.appendChild(card);
  });

  desk.appendChild(grid);
  mountEl.appendChild(desk);
  return {
    destroy() {
      mountEl.innerHTML = '';
    }
  };
}
