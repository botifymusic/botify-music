import config from './config.js';
const F = 'https://www.gstatic.com/firebasejs/10.12.2/firebase-';
const NativeMediaSession = window.Capacitor?.Plugins?.MediaSession;
const $ = s => document.querySelector(s), view = $('#view'), audio = new Audio();
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const toast = m => { $('#toast').textContent = m; clearTimeout(toast.t); toast.t = setTimeout(() => $('#toast').textContent = '', 3500); };
const logo = '<div class="logo"><img src="icon-192.png" alt="">BOTIFY MUSIC</div>';
const blank = () => ({ liked: [], history: [], artists: [], playlists: [] });
let A, D, auth, ref, data = blank(), loaded = false, queue = [], at = -1, shuffle = false, repeat = 0, lists = [], objectUrl, otp, verifier, slide = 0, renderId = 0;

/* ---------- catalogue ---------- */
const track = t => ({ id: t.id, name: t.name, artist: t.artist_name, artistId: t.artist_id, image: t.album_image || t.image || '', url: t.audio, license: t.license_ccurl || '' });
async function api(path, params) {
  const r = await fetch(`/api/jamendo?${new URLSearchParams({ path, limit: 20, ...params })}`);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Could not load music');
  return j;
}
const tracks = async p => (await api('tracks', p)).filter(t => t.audio).map(track);

/* ---------- uploads (stored on this device) ---------- */
const idb = () => new Promise((ok, no) => { const r = indexedDB.open('botify', 1); r.onupgradeneeded = () => r.result.createObjectStore('files', { keyPath: 'id' }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function store(method, arg, mode = 'readonly') {
  const db = await idb();
  return new Promise((ok, no) => { const tx = db.transaction('files', mode), r = tx.objectStore('files')[method](arg); tx.oncomplete = () => ok(r.result); tx.onerror = tx.onabort = () => no(tx.error); });
}
const uploads = async () => (await store('getAll')).filter(f => f.owner === auth.currentUser.uid);

/* ---------- user data ---------- */
async function save() {
  if (!loaded) return toast('Not saved: your library did not load');
  try { await D.setDoc(ref, data); } catch { toast('Could not sync. Check your connection.'); }
}
const has = (list, id) => list.some(x => x.id === id);
function toggle(list, item) { const i = list.findIndex(x => x.id === item.id); i < 0 ? list.unshift(item) : list.splice(i, 1); save(); }

/* ---------- html ---------- */
const art = x => x?.image ? `<img class="art" src="${esc(x.image)}" alt="" loading="lazy">` : '<div class="art">♪</div>';
const keep = items => lists.push(items) - 1;
function rows(items, empty = 'Nothing here yet.', extra = '') {
  const l = keep(items);
  return items.map((t, i) => `<div class="row"><button class="main" data-act="play" data-l="${l}" data-i="${i}">${art(t)}<span><b class="clip">${esc(t.name)}</b><small class="clip">${esc(t.artist)}</small></span></button>${extra ? `<button class="icon" data-act="${extra}" data-i="${i}" aria-label="Remove">✕</button>` : ''}<button class="icon" data-act="more" data-l="${l}" data-i="${i}" aria-label="More">⋮</button></div>`).join('') || `<p>${empty}</p>`;
}
function rail(items, kind = 'play') {
  const l = keep(items);
  return `<div class="rail">${items.map((t, i) => { const inner = `${art(t)}<b class="clip">${esc(t.name)}</b><small class="clip">${esc(t.artist || '')}</small>`;
    return kind === 'play' ? `<button class="tile" data-act="play" data-l="${l}" data-i="${i}">${inner}</button>` : `<a class="tile btn ${kind === 'artist' ? 'round' : ''}" href="#${kind}/${esc(t.id)}/${encodeURIComponent(t.name)}">${inner}</a>`; }).join('') || '<p>Nothing here yet.</p>'}</div>`;
}
const genres = list => `<div class="chips">${list.map(g => `<a class="btn" href="#genre/${g}">${g}</a>`).join('')}</div>`;

/* ---------- pages ---------- */
async function render() {
  if (!auth?.currentUser) return;
  const run = ++renderId, [page, id, name] = (location.hash.slice(1) || 'home').split('/'), title = decodeURIComponent(name || id || '');
  lists = [queue]; view.innerHTML = logo + '<p>Loading…</p>';
  let html = '';
  try {
    if (page === 'home') {
      const [hot, fresh, people] = await Promise.all([tracks({ order: 'popularity_week' }), tracks({ order: 'releasedate_desc' }), api('artists', { order: 'popularity_total' })]);
      if (run !== renderId) return;
      html = `<a class="btn wide" style="display:block" href="#search">⌕ Search songs, artists, albums</a><h2>Recently played</h2>${rail(data.history.slice(0, 10))}<h2>Trending songs</h2>${rail(hot)}<h2>Popular artists</h2>${rail(people, 'artist')}<h2>Recommended playlists</h2>${genres(['chillout', 'focus', 'workout', 'party', 'sleep'])}<h2>New releases</h2>${rail(fresh)}`;
    } else if (page === 'search') {
      html = `<h1>Search</h1><form id="search"><input name="q" type="search" placeholder="Song, artist or album" required></form><div id="results"></div><h2>Browse genres</h2>${genres(['pop', 'rock', 'electronic', 'hiphop', 'jazz', 'classical', 'ambient', 'folk', 'metal', 'reggae'])}`;
    } else if (['genre', 'artist', 'album'].includes(page)) {
      const items = await tracks(page === 'genre' ? { fuzzytags: id, order: 'popularity_month' } : { [page + '_id']: id, limit: 50 });
      const fav = has(data.artists, id);
      html = `<h1>${esc(title)}</h1>${page === 'artist' ? `<button data-act="fav" data-id="${esc(id)}" data-name="${esc(title)}">${fav ? '♥ Favourite' : '♡ Add to favourites'}</button>` : ''}${rows(items, 'No playable songs found.')}`;
    } else if (page === 'playlist') {
      const p = data.playlists.find(x => x.id === id);
      html = p ? `<h1>${esc(p.name)}</h1><button data-act="drop" data-id="${p.id}">Delete playlist</button>${rows(p.tracks, 'Add songs with the ⋮ button.', 'unlist')}` : '<p>Playlist not found.</p>';
    } else {
      const mine = await uploads(), u = auth.currentUser;
      html = `<h1>Your library</h1><p>${esc(u.displayName || u.email || u.phoneNumber)}</p><button data-act="logout">Log out</button>
      <h2>Playlists</h2><form id="newlist"><input name="name" placeholder="New playlist name" maxlength="40" required><button class="go">Create playlist</button></form><div class="chips">${data.playlists.map(p => `<a class="btn" href="#playlist/${p.id}">${esc(p.name)} (${p.tracks.length})</a>`).join('')}</div>
      <h2>Liked songs</h2>${rows(data.liked)}<h2>Favourite artists</h2>${rail(data.artists, 'artist')}<h2>Your uploads</h2><p>Saved on this device only. Add audio you have the right to use.</p><input id="file" type="file" accept="audio/*" multiple>${rows(mine.map(f => ({ id: f.id, name: f.name, artist: 'Your upload' })), 'No uploads yet.', 'erase')}<h2>Recently played</h2>${rows(data.history)}`;
    }
  } catch (e) { html = `<p>${esc(e.message)}</p><button data-act="retry">Try again</button>`; }
  if (run === renderId) view.innerHTML = logo + html;
}

/* ---------- player ---------- */
async function start(i) {
  const t = queue[i]; if (!t) return;
  at = i; let src = t.url;
  if (t.id.startsWith('up-')) {
    const f = await store('get', t.id);
    if (!f) return toast('This upload is not on this device');
    URL.revokeObjectURL(objectUrl); src = objectUrl = URL.createObjectURL(f.blob);
  }
  if (queue[at] !== t) return;
  if (!src) return toast('No audio source for this song');
  audio.src = src;
  try { await audio.play(); } catch (e) { if (e.name !== 'AbortError') toast('Press play to start, or try another song'); }
  data.history = [t, ...data.history.filter(x => x.id !== t.id)].slice(0, 30); save();
  if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: t.name, artist: t.artist, artwork: [{ src: t.image || 'icon-512.png' }] });
  draw();
}
function step(d, ended) {
  if (!queue.length) return;
  if (ended && repeat === 2) return start(at);
  let n = at + d;
  if (shuffle && queue.length > 1) do n = Math.floor(Math.random() * queue.length); while (n === at);
  else if (n >= queue.length) { if (ended && !repeat) return; n = 0; }
  start(Math.max(n, 0));
}
const playIcon = () => audio.paused ? '▶' : '❚❚';
const time = s => isFinite(s) ? `${s / 60 | 0}:${String(s % 60 | 0).padStart(2, '0')}` : '0:00';
function draw() {
  const t = queue[at]; $('#mini').hidden = !t; if (!t) return;
  $('#mini').innerHTML = `<div class="row"><button class="main" data-act="open">${art(t)}<span><b class="clip">${esc(t.name)}</b><small class="clip">${esc(t.artist)}</small></span></button><button class="icon" data-act="toggle" aria-label="Play or pause">${playIcon()}</button><button class="icon" data-act="next" aria-label="Next">⏭</button></div>`;
  if ($('#full').hidden) return;
  lists[0] = queue;
  $('#full').innerHTML = `<button class="icon" data-act="close" aria-label="Close">⌄</button>${art(t)}<h2>${esc(t.name)}</h2><p>${esc(t.artist)}</p>${t.license ? `<a class="on" target="_blank" rel="noopener" href="${esc(t.license)}">Licence</a>` : ''}
  <input id="seek" type="range" min="0" max="100" value="0" aria-label="Seek"><small id="clock"></small>
  <div class="controls"><button class="icon ${shuffle ? 'on' : ''}" data-act="shuffle" aria-label="Shuffle">⇄</button><button class="icon" data-act="prev" aria-label="Previous">⏮</button><button class="go" data-act="toggle">${playIcon()}</button><button class="icon" data-act="next" aria-label="Next">⏭</button><button class="icon ${repeat ? 'on' : ''}" data-act="repeat" aria-label="Repeat">${repeat === 2 ? '↻1' : '↻'}</button></div>
  <button data-act="more" data-l="0" data-i="${at}">Like or add to playlist</button><p>Volume</p><input id="vol" type="range" min="0" max="1" step=".05" value="${audio.volume}" aria-label="Volume">
  <h2>Queue</h2><div style="text-align:left">${queue.map((q, i) => `<div class="row"><button class="main ${i === at ? 'on' : ''}" data-act="jump" data-i="${i}"><span class="clip">${esc(q.name)}</span></button>${i === at ? '' : `<button class="icon" data-act="unqueue" data-i="${i}" aria-label="Remove">✕</button>`}</div>`).join('')}</div>`;
  tick();
}
function tick() { const s = $('#seek'); if (!s) return; s.value = audio.currentTime / audio.duration * 100 || 0; $('#clock').textContent = `${time(audio.currentTime)} / ${time(audio.duration)}`; }
function menu(t) {
  lists.menu = t;
  $('#sheet').hidden = false;
  $('#sheet').innerHTML = `<h2>${esc(t.name)}</h2><button class="wide" data-act="like">${has(data.liked, t.id) ? '♥ Remove from liked' : '♡ Like and save'}</button><button class="wide" data-act="enqueue">Add to queue</button>${t.artistId ? `<a class="btn wide" data-act="shut" href="#artist/${esc(t.artistId)}/${encodeURIComponent(t.artist)}">Go to artist</a>` : ''}<h2>Add to playlist</h2>${data.playlists.map(p => `<button class="wide" data-act="add" data-id="${p.id}">${esc(p.name)}</button>`).join('') || '<p>Create a playlist in Library first.</p>'}<button class="wide go" data-act="shut">Close</button>`;
}

/* ---------- welcome and sign-in ---------- */
const slides = [['Music that is free to play', 'Stream Creative Commons songs from independent artists.'], ['Your library, everywhere', 'Likes, playlists and history sync to your account.'], ['Bring your own songs', 'Upload audio and play it on this device.']];
function welcome() {
  const [h, p] = slides[slide] || [];
  view.innerHTML = logo + (h ? `<h1>${h}</h1><p>${p}</p><button class="wide go" data-act="intro">Next</button>` :
    `<h1>Sign in to listen</h1><button class="wide" data-act="google">Continue with Google</button>
    <form id="email"><input name="email" type="email" placeholder="Email" required><input name="password" type="password" placeholder="Password (6+ characters)" minlength="6" required><button class="wide go" value="in">Log in</button><button class="wide" value="up">Create account</button></form><button data-act="forgot">Forgot password?</button>
    <h2>Use your phone</h2><form id="phone"><input name="phone" type="tel" placeholder="+91 98765 43210" required><button class="wide">Send code</button></form><form id="code" hidden><input name="code" inputmode="numeric" placeholder="6-digit code" required><button class="wide go">Verify code</button></form>`);
}

/* ---------- events ---------- */
const fail = e => toast(e.code ? e.code.replace('auth/', '').replace(/-/g, ' ') : e.message);
const actions = {
  intro: () => { slide++; welcome(); },
  google: () => A.signInWithPopup(auth, new A.GoogleAuthProvider()),
  forgot: async () => { const e = $('#email [name=email]').value; if (!e) return toast('Type your email first'); await A.sendPasswordResetEmail(auth, e); toast('If that account exists, a reset email is on its way'); },
  logout: () => A.signOut(auth), retry: render,
  play: b => { queue = [...lists[b.dataset.l]]; start(+b.dataset.i); },
  jump: b => start(+b.dataset.i),
  unqueue: b => { const i = +b.dataset.i; queue.splice(i, 1); if (i < at) at--; draw(); },
  toggle: () => audio.paused ? audio.play() : audio.pause(),
  next: () => step(1), prev: () => audio.currentTime > 3 ? audio.currentTime = 0 : step(-1),
  shuffle: () => { shuffle = !shuffle; draw(); }, repeat: () => { repeat = (repeat + 1) % 3; draw(); },
  open: () => { $('#full').hidden = false; draw(); }, close: () => $('#full').hidden = true,
  more: b => menu(lists[b.dataset.l][b.dataset.i]), shut: () => { $('#sheet').hidden = true; $('#full').hidden = true; },
  like: () => { toggle(data.liked, lists.menu); menu(lists.menu); },
  enqueue: () => { queue.push(lists.menu); if (at < 0) start(0); else draw(); toast('Added to queue'); },
  add: b => { const p = data.playlists.find(x => x.id === b.dataset.id); if (!has(p.tracks, lists.menu.id)) p.tracks.push(lists.menu); save(); toast('Saved to ' + p.name); },
  fav: b => { toggle(data.artists, { id: b.dataset.id, name: b.dataset.name }); render(); },
  drop: b => { data.playlists = data.playlists.filter(p => p.id !== b.dataset.id); save(); location.hash = 'library'; },
  unlist: b => { data.playlists.find(p => p.id === location.hash.split('/')[1]).tracks.splice(+b.dataset.i, 1); save(); render(); },
  erase: async b => { const f = (await uploads())[b.dataset.i]; await store('delete', f.id, 'readwrite'); data.liked = data.liked.filter(t => t.id !== f.id); data.history = data.history.filter(t => t.id !== f.id); data.playlists.forEach(p => p.tracks = p.tracks.filter(t => t.id !== f.id)); save(); render(); }
};
document.addEventListener('click', async e => { const b = e.target.closest('[data-act]'); if (!b) return; try { await actions[b.dataset.act]?.(b); } catch (err) { fail(err); } });
document.addEventListener('click', e => {
  const b = e.target.closest('[data-youtube-id]');
  if (!b) return;

  const id = b.dataset.youtubeId;
  const wrap = $('#youtube-mini');
  const player = $('#youtube-player');

  if (!wrap || !player) {
    toast('YouTube player not found. Check index.html.');
    return;
  }

  player.innerHTML = `<iframe
    src="https://www.youtube.com/embed/${encodeURIComponent(id)}?autoplay=1"
    title="YouTube Player"
    allow="autoplay; encrypted-media; picture-in-picture"
    allowfullscreen></iframe>`;

  wrap.hidden = false;
});
document.addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target, v = Object.fromEntries(new FormData(f));
  try {
    if (f.id === 'email') await A[e.submitter?.value === 'up' ? 'createUserWithEmailAndPassword' : 'signInWithEmailAndPassword'](auth, v.email, v.password);
    if (f.id === 'phone') { verifier ||= new A.RecaptchaVerifier(auth, 'recaptcha', { size: 'invisible' }); otp = await A.signInWithPhoneNumber(auth, v.phone.replace(/\s/g, ''), verifier); $('#code').hidden = false; toast('Code sent'); }
    if (f.id === 'code') await otp.confirm(v.code);
    if (f.id === 'newlist') { data.playlists.push({ id: 'p' + Date.now(), name: v.name, tracks: [] }); save(); render(); }

if (f.id === 'search') {
  const term = v.q.trim();
  const results = $('#results');
  results.textContent = 'Searching music...';

  let jamendoHTML = '';
  let youtubeHTML = '';
  let songs = [];

try {
  songs = await tracks({ search: term, limit: 20 });

  const words = term.toLowerCase().split(/\s+/);

  songs = songs.filter(t => {
    const name = `${t.name || ''} ${t.artist || ''}`.toLowerCase();
    return words.every(word => name.includes(word));
  });

  jamendoHTML = `<h2>Background Music</h2>
    ${rows(songs, 'No relevant songs found.')}`;

} catch (err) {
  jamendoHTML = `<p>Music search: ${esc(err.message)}</p>`;
}

  
   try {
    const r = await fetch(
      `/api/youtube?q=${encodeURIComponent(term)}`
    );
    const result = await r.json();

    if (!r.ok) throw new Error(result.error || 'Search failed');

    youtubeHTML = `<h2>YouTube Results</h2>
      ${(result.items || []).map(item => `
        <div class="track-row">
          <img src="${esc(item.thumbnail)}" width="55" alt="">
          <div>
            <b>${esc(item.title)}</b>
            <p>${esc(item.channel)}</p>
            <button type="button" class="yt-play"
              data-youtube-id="${esc(item.videoId)}">
              Play on YouTube
            </button>
          </div>
        </div>
      `).join('') || 'No videos found.'}`;
  } catch (err) {
    youtubeHTML = `<p>YouTube: ${esc(err.message)}</p>`;
    }
results.innerHTML = jamendoHTML + youtubeHTML;
  }
  } catch (err) { fail(err); if ($('#results')) $('#results').textContent = ''; }
});
document.addEventListener('change', async e => {
  if (e.target.id !== 'file') return;
  try {
    for (const file of e.target.files) {
      if (!file.type.startsWith('audio/') || file.size > 30e6) { toast('Audio files under 30 MB only'); continue; }
      await store('put', { id: 'up-' + crypto.randomUUID(), owner: auth.currentUser.uid, name: file.name.replace(/\.\w+$/, ''), blob: file }, 'readwrite');
    }
    render();
  } catch { toast('Could not save: device storage may be full'); }
});
document.addEventListener('input', e => { if (e.target.id === 'seek' && audio.duration) audio.currentTime = e.target.value / 100 * audio.duration; if (e.target.id === 'vol') audio.volume = e.target.value; });
audio.ontimeupdate = tick; audio.onplay = audio.onpause = draw; audio.onended = () => step(1, true);
audio.onerror = () => toast('This song could not be played');
if ('mediaSession' in navigator) {
  const handlers = {
    play: () => audio.play(),
    pause: () => audio.pause(),
    nexttrack: () => step(1),
    previoustrack: () => step(-1),
    seekto: d => {
      if (d.seekTime != null) audio.currentTime = d.seekTime;
    }
  };

  for (const [k, fn] of Object.entries(handlers)) {
    try {
      navigator.mediaSession.setActionHandler(k, fn);
    } catch (e) {
      console.warn('Media action unsupported:', k);
    }
  }
}

if (NativeMediaSession) {
  NativeMediaSession.setActionHandler({ action: 'play' }, () => audio.play());
  NativeMediaSession.setActionHandler({ action: 'pause' }, () => audio.pause());
  NativeMediaSession.setActionHandler({ action: 'nexttrack' }, () => step(1));
  NativeMediaSession.setActionHandler({ action: 'previoustrack' }, () => step(-1));
}
addEventListener('hashchange', () => { $('#full').hidden = $('#sheet').hidden = true; render(); });

/* ---------- boot ---------- */
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
try {
  if (!config.apiKey) throw new Error('Add your Firebase config to public/config.js (see README).');
  const [app, a, d] = await Promise.all(['app', 'auth', 'firestore'].map(m => import(`${F}${m}.js`)));
  A = a; D = d; const fb = app.initializeApp(config); auth = A.getAuth(fb); const db = D.getFirestore(fb);
  A.onAuthStateChanged(auth, async user => {
    $('#nav').hidden = !user; data = blank(); loaded = false;
    if (!user) { audio.pause(); audio.removeAttribute('src'); queue = []; at = -1; $('#mini').hidden = $('#full').hidden = $('#sheet').hidden = true; return welcome(); }
    ref = D.doc(db, 'users', user.uid);
    try { const s = await D.getDoc(ref); data = { ...blank(), ...s.data() }; loaded = true; } catch { toast('Could not load your library. Reload to retry.'); }
    render();
  });
} catch (e) { view.innerHTML = logo + `<p>${esc(e.message)}</p>`; }
