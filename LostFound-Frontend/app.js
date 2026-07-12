// ===== FIREBASE CONFIG (Compat SDK - works by double click) =====
const firebaseConfig = {
  apiKey:            "AIzaSyC8NUG58roCUBAbxU5f8PcSUckMrU-i06U",
  authDomain:        "vit-lost-and-found-d16e2.firebaseapp.com",
  projectId:         "vit-lost-and-found-d16e2",
  storageBucket:     "vit-lost-and-found-d16e2.firebasestorage.app",
  messagingSenderId: "831114651838",
  appId:             "1:831114651838:web:427f1385cef504ad6c96ef"
};

firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();

// Enable offline persistence
db.enablePersistence({ synchronizeTabs: true })
  .catch(err => console.log('Persistence:', err.code));

// In-memory cache
let cachedItems = [];

// ===== REAL-TIME LISTENER =====
function startRealtimeListener() {
  db.collection('items')
    .orderBy('postedAt', 'desc')
    .onSnapshot(snapshot => {
      cachedItems = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      const activePage = document.querySelector('.page.active')?.id;
      if (activePage === 'page-home')    renderHome();
      if (activePage === 'page-browse')  renderBrowse();
      if (activePage === 'page-myposts') renderMyPosts();
    }, err => console.error('Firestore error:', err));
}

function getItems() { return cachedItems; }

// ===== SAVE TO FIRESTORE =====
async function saveItem(item) {
  const docRef = await db.collection('items').add({
    ...item,
    postedAt: firebase.firestore.FieldValue.serverTimestamp()
  });
  return docRef.id;
}

// ===== DELETE FROM FIRESTORE =====
async function deleteFromDB(id) {
  await db.collection('items').doc(id).delete();
}

// ===== UPDATE IN FIRESTORE =====
async function updateInDB(id, data) {
  await db.collection('items').doc(id).update(data);
}

// ===== PAGE NAVIGATION =====
function showPage(name) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-link').forEach(l => l.classList.remove('active'));
  document.getElementById('page-' + name).classList.add('active');
  const navEl = document.getElementById('nav-' + name);
  if (navEl) navEl.classList.add('active');
  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (name === 'home')    renderHome();
  if (name === 'browse')  renderBrowse();
  if (name === 'myposts') renderMyPosts();
}

// ===== REPORT TYPE =====
function setReportType(type) {
  document.getElementById('report-type').value = type;
  document.querySelectorAll('.toggle-btn').forEach(b => b.classList.remove('active'));
  document.getElementById('btn-' + type).classList.add('active');
  document.getElementById('submit-label').textContent =
    type === 'lost' ? 'Post Lost Report' : 'Post Found Report';
}

// ===== IMAGE PREVIEW (legacy single — kept for compatibility, not used directly) =====
function previewImage(event) {
  handleMultipleImages(event);
}

// Drag & Drop
const dropArea = document.getElementById('image-drop');
dropArea.addEventListener('dragover', e => { e.preventDefault(); dropArea.style.borderColor = 'var(--accent)'; });
dropArea.addEventListener('dragleave', () => { dropArea.style.borderColor = ''; });
dropArea.addEventListener('drop', e => {
  e.preventDefault(); dropArea.style.borderColor = '';
  const files = Array.from(e.dataTransfer.files).filter(f => f.type.startsWith('image/'));
  if (files.length) {
    handleMultipleImages({ target: { files } });
  }
});

// ===== SUBMIT REPORT =====
async function submitReport(e) {
  e.preventDefault();

  const email = document.getElementById('contact-email').value.trim();
  if (!email.endsWith('@vitstudent.ac.in')) {
    showToast('⚠️ Only @vitstudent.ac.in emails are allowed!', 'error');
    document.getElementById('contact-email').focus();
    document.getElementById('contact-email').style.borderColor = 'var(--lost)';
    return;
  }
  document.getElementById('contact-email').style.borderColor = '';

  const submitBtn  = document.getElementById('submit-label');
  const origLabel  = submitBtn.textContent;
  submitBtn.textContent = 'Posting...';

  const imageFile = document.getElementById('image-input').files[0];

  const finish = async (img) => {
    const item = {
      type:        document.getElementById('report-type').value,
      name:        document.getElementById('item-name').value.trim(),
      description: document.getElementById('item-desc').value.trim(),
      location:    document.getElementById('item-location').value,
      time:        document.getElementById('item-time').value,
      image:       img,
      contact: {
        name:  document.getElementById('contact-name').value.trim(),
        email: document.getElementById('contact-email').value.trim(),
        phone: document.getElementById('contact-phone').value.trim()
      }
    };

    try {
      const newId = await saveItem(item);
      item.id = newId;
      // Reset form
      document.getElementById('report-form').reset();
      resetImageUpload();
      setReportType('lost');
      setDefaultDateTime();

      showToast('✓ Report posted to cloud!', 'success');

      const existing = cachedItems.filter(i => i.id !== newId);
      const matches  = findMatchesWithScore(item, existing);
      if (matches.length > 0) {
        setTimeout(() => showMatchModalWithScore(item, matches), 800);
      } else {
        setTimeout(() => showPage('browse'), 1200);
      }
    } catch (err) {
      console.error('Submit error:', err);
      if (err.code === 'permission-denied') {
        showToast('❌ Permission denied. Check Firestore rules.', 'error');
      } else if (err.code === 'unavailable') {
        showToast('❌ No internet. Check your connection and retry.', 'error');
      } else {
        showToast('❌ Failed to post: ' + (err.message || 'Unknown error'), 'error');
      }
      submitBtn.textContent = origLabel;
    }
  };

  if (imageFile) {
    const reader = new FileReader();
    reader.onload = e => finish(e.target.result);
    reader.readAsDataURL(imageFile);
  } else { finish(null); }
}

// ===== RENDER CARDS =====
function createCard(item) {
  const card    = document.createElement('div');
  card.className = 'item-card';
  card.onclick   = () => openModal(item);
  const emoji   = getItemEmoji(item.name);
  const timeStr = item.time ? formatTime(item.time) : 'Time unknown';
  card.innerHTML = `
    <div class="item-img">
      ${item.image ? `<img src="${item.image}" alt="${escHtml(item.name)}" loading="lazy" />` : `<span>${emoji}</span>`}
    </div>
    <div class="item-body">
      <span class="item-badge badge-${item.type}">${item.type === 'lost' ? 'Lost' : 'Found'}</span>
      <div class="item-name">${escHtml(item.name)}</div>
      <div class="item-location">📍 ${escHtml(item.location)}</div>
      <div class="item-time">🕐 ${timeStr}</div>
    </div>`;
  return card;
}

function renderHome() {
  const items      = getItems();
  const lostCount  = items.filter(i => i.type === 'lost').length;
  const foundCount = items.filter(i => i.type === 'found').length;
  animateCounter('stat-lost',     lostCount);
  animateCounter('stat-found',    foundCount);
  animateCounter('stat-resolved', Math.floor((lostCount + foundCount) * 0.3));
  const grid = document.getElementById('recent-grid');
  grid.innerHTML = '';
  const recent = items.slice(0, 6);
  if (recent.length === 0) {
    grid.innerHTML = '<div class="empty-state">No posts yet. Be the first to report!</div>';
  } else {
    recent.forEach(item => grid.appendChild(createCard(item)));
  }
}

function renderBrowse(filtered) {
  const items = filtered !== undefined ? filtered : getItems();
  const grid  = document.getElementById('browse-grid');
  grid.innerHTML = '';
  if (items.length === 0) {
    grid.innerHTML = '<div class="empty-state">No items match your search.</div>';
  } else {
    items.forEach(item => grid.appendChild(createCard(item)));
  }
}

// ===== SEARCH & FILTER =====
function filterItems() {
  const q    = document.getElementById('search-input').value.toLowerCase().trim();
  const type = document.getElementById('filter-type').value;
  const loc  = document.getElementById('filter-location').value.toLowerCase().trim();
  let items  = getItems();
  if (q)    items = items.filter(i => i.name.toLowerCase().includes(q) || i.description.toLowerCase().includes(q));
  if (type) items = items.filter(i => i.type === type);
  if (loc)  items = items.filter(i => i.location.toLowerCase().includes(loc));
  renderBrowse(items);
}

function clearFilters() {
  document.getElementById('search-input').value    = '';
  document.getElementById('filter-type').value     = '';
  document.getElementById('filter-location').value = '';
  document.querySelectorAll('.loc-suggestions').forEach(b => b.classList.remove('open'));
  renderBrowse();
}

// ===== MODAL =====
function openModal(item) {
  const overlay = document.getElementById('modal-overlay');
  const content = document.getElementById('modal-content');
  const emoji   = getItemEmoji(item.name);
  const timeStr = item.time ? formatTime(item.time) : 'Unknown';
  const imgs = item.images && item.images.length > 0 ? item.images : (item.image ? [item.image] : []);
  const imgHtml = imgs.length > 0
    ? `<div class="modal-imgs-strip">
        ${imgs.map((src, i) => `<img src="${src}" class="modal-img-thumb ${i===0?'active':''}" onclick="setModalMainImg(this,'${src}')" alt="Image ${i+1}" />`).join('')}
       </div>
       <img class="modal-img" id="modal-main-img" src="${imgs[0]}" alt="${escHtml(item.name)}" />`
    : `<div class="modal-img-placeholder">${emoji}</div>`;

  let postedStr = '';
  if (item.postedAt?.toDate) postedStr = formatPostedDate(item.postedAt.toDate());
  else if (item.postedAt)    postedStr = formatPostedDate(new Date(item.postedAt));

  content.innerHTML = `
    ${imgHtml}
    <div class="modal-body">
      <div class="modal-badge"><span class="item-badge badge-${item.type}">${item.type === 'lost' ? '🔍 Lost' : '📦 Found'}</span></div>
      <div class="modal-title">${escHtml(item.name)}</div>
      <div class="modal-desc">${escHtml(item.description)}</div>
      <div class="modal-meta">
        <div class="meta-row"><span class="meta-icon">📍</span><span class="meta-label">Location</span><span class="meta-value">${escHtml(item.location)}</span></div>
        <div class="meta-row"><span class="meta-icon">🕐</span><span class="meta-label">Time</span><span class="meta-value">${timeStr}</span></div>
        <div class="meta-row"><span class="meta-icon">📅</span><span class="meta-label">Posted</span><span class="meta-value">${postedStr}</span></div>
      </div>
      <div class="modal-contact">
        <h4>Contact to ${item.type === 'lost' ? 'return item' : 'claim item'}</h4>
        <div class="contact-row">👤 <strong>${escHtml(item.contact.name)}</strong></div>
        <div class="contact-row">✉️ <a href="mailto:${escHtml(item.contact.email)}" style="color:var(--accent)">${escHtml(item.contact.email)}</a></div>
        <div class="contact-row">📞 <a href="tel:${escHtml(item.contact.phone)}" style="color:var(--accent)">${escHtml(item.contact.phone)}</a></div>
      </div>
    </div>`;
  overlay.classList.add('open');
}

function closeModal() { document.getElementById('modal-overlay').classList.remove('open'); }

// ===== TOAST =====
function showToast(msg, type = '') {
  const toast = document.getElementById('toast');
  toast.textContent = msg;
  toast.className = 'toast ' + type + ' show';
  setTimeout(() => toast.className = 'toast ' + type, 3000);
}

// ===== HELPERS =====
function escHtml(str) {
  return String(str || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
function formatTime(dt) {
  if (!dt) return 'Unknown';
  return new Date(dt).toLocaleString('en-IN', { day:'numeric', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit' });
}
function formatPostedDate(d) {
  const diff = Math.floor((new Date() - d) / 1000);
  if (diff < 60)    return 'Just now';
  if (diff < 3600)  return Math.floor(diff / 60) + ' min ago';
  if (diff < 86400) return Math.floor(diff / 3600) + ' hr ago';
  return Math.floor(diff / 86400) + ' days ago';
}
function getItemEmoji(name) {
  const n = (name || '').toLowerCase();
  if (n.includes('phone')||n.includes('mobile')||n.includes('iphone')||n.includes('samsung')) return '📱';
  if (n.includes('wallet')||n.includes('purse'))    return '👜';
  if (n.includes('key')||n.includes('keychain'))    return '🔑';
  if (n.includes('id')||n.includes('card'))         return '🪪';
  if (n.includes('book')||n.includes('notebook'))   return '📚';
  if (n.includes('bag')||n.includes('backpack'))    return '🎒';
  if (n.includes('laptop')||n.includes('computer')) return '💻';
  if (n.includes('watch'))                          return '⌚';
  if (n.includes('earphone')||n.includes('airpod')||n.includes('headphone')) return '🎧';
  if (n.includes('glasses')||n.includes('spectacle')) return '👓';
  if (n.includes('water')||n.includes('bottle'))    return '💧';
  if (n.includes('umbrella'))                       return '☂️';
  if (n.includes('charger')||n.includes('cable'))   return '🔌';
  return '📦';
}
function animateCounter(id, target) {
  const el = document.getElementById(id);
  if (!el) return;
  let cur = 0;
  const step = Math.max(1, Math.ceil(target / 30));
  const timer = setInterval(() => {
    cur = Math.min(cur + step, target);
    el.textContent = cur;
    if (cur >= target) clearInterval(timer);
  }, 30);
}

// ===== LOCATION AUTOCOMPLETE =====
const LOCATION_DATA = [
  { group: 'Academic Blocks', items: [
    'PRP Block','SJT Block','TT Block','MGR Block','MGB Block',
    'Between Blocks (On the way)','On the way to SJT','On the way to PRP',
    'On the way to TT Block','On the way to MGR Block'
  ]},
  { group: "Men's Hostel", items: [
    "Men's Hostel - Block A","Men's Hostel - Block B","Men's Hostel - Block C",
    "Men's Hostel - Block D","Men's Hostel - Block E","Men's Hostel - Block F",
    "Men's Hostel - Block G","Men's Hostel - Block H","Men's Hostel - Block J",
    "Men's Hostel - Block K","Men's Hostel - Block L","Men's Hostel - Block M",
    "Men's Hostel - Block N","Men's Hostel - Block P","Men's Hostel - Block Q",
    "Men's Hostel - Block S","Men's Hostel - Block T"
  ]},
  { group: "Girls' Hostel", items: ["Girls' Hostel (Coming Soon)"] },
  { group: 'Other', items: ['Cafeteria','Main Gate','Tech Tower','Anna Auditorium','Sports Complex','Library','ATM / Bank Area','Parking Lot'] }
];

function locationSuggest(input, suggestionsId) {
  const q   = input.value.toLowerCase().trim();
  const box = document.getElementById(suggestionsId);
  box.innerHTML = '';
  const filtered = LOCATION_DATA.map(g => ({
    group: g.group,
    items: q ? g.items.filter(i => i.toLowerCase().includes(q)) : g.items
  })).filter(g => g.items.length > 0);
  if (!filtered.length) { box.classList.remove('open'); return; }
  filtered.forEach(group => {
    const label = document.createElement('div');
    label.className = 'loc-group-label';
    label.textContent = group.group;
    box.appendChild(label);
    group.items.forEach(item => {
      const opt = document.createElement('div');
      opt.className = 'loc-option';
      opt.innerHTML = q ? item.replace(new RegExp(`(${q})`, 'gi'), '<mark>$1</mark>') : item;
      opt.addEventListener('mousedown', e => {
        e.preventDefault();
        input.value = item;
        box.classList.remove('open');
        if (suggestionsId === 'loc-suggestions-browse') filterItems();
      });
      box.appendChild(opt);
    });
  });
  box.classList.add('open');
}

document.addEventListener('click', e => {
  document.querySelectorAll('.loc-suggestions').forEach(box => {
    if (!box.closest('.location-wrap').contains(e.target)) box.classList.remove('open');
  });
});

// ===== GPS LOCATION =====
function getGPSLocation() {
  const btn   = document.querySelector('.btn-map-pin');
  const input = document.getElementById('item-location');
  if (!navigator.geolocation) {
    showToast('GPS not supported. Type location manually.', 'error');
    return;
  }
  btn.textContent = '📍 Getting location...';
  navigator.geolocation.getCurrentPosition(
    pos => {
      const { latitude, longitude } = pos.coords;
      fetch(`https://nominatim.openstreetmap.org/reverse?lat=${latitude}&lon=${longitude}&format=json`)
        .then(r => r.json())
        .then(data => {
          const parts = (data.display_name || '').split(',').slice(0,3).join(',').trim();
          input.value = parts || `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
          btn.textContent = '✅ Location captured!';
          showToast('✓ Location detected!', 'success');
          setTimeout(() => btn.textContent = '📍 Use My Current Location', 2000);
        })
        .catch(() => {
          input.value = `Near VIT Vellore (${latitude.toFixed(4)}, ${longitude.toFixed(4)})`;
          btn.textContent = '📍 Use My Current Location';
          showToast('✓ GPS coordinates captured!', 'success');
        });
    },
    () => {
      btn.textContent = '📍 Use My Current Location';
      showToast('GPS blocked. Type location manually.', 'error');
    },
    { timeout: 8000, enableHighAccuracy: true }
  );
}

// ===== MATCH ENGINE =====
const STOP_WORDS = new Set(['a','an','the','and','or','in','on','at','of','to','is','it','i','my','was','with','for','near','from','some','this','that','there','here','lost','found','item']);
function extractKeywords(text) {
  return (text||'').toLowerCase().replace(/[^a-z0-9\s]/g,' ').split(/\s+/).filter(w=>w.length>2&&!STOP_WORDS.has(w));
}
function scoreMatch(newItem, candidate) {
  if (newItem.type === candidate.type) return 0;
  let score = 0;
  const nw = new Set([...extractKeywords(newItem.name),...extractKeywords(newItem.description)]);
  const cw = new Set([...extractKeywords(candidate.name),...extractKeywords(candidate.description)]);
  nw.forEach(w => { if (cw.has(w)) score += 3; });
  (newItem.location||'').toLowerCase().split(/[\s\-,]+/).filter(w=>w.length>2)
    .forEach(w => { if ((candidate.location||'').toLowerCase().includes(w)) score += 2; });
  const nn = new Set(extractKeywords(newItem.name));
  const cn = new Set(extractKeywords(candidate.name));
  nn.forEach(w => { if (cn.has(w)) score += 5; });
  return score;
}
function findMatchesWithScore(newItem, existingItems) {
  return existingItems
    .map(item => {
      const score  = scoreMatch(newItem, item);
      const maxS   = (new Set([...extractKeywords(newItem.name),...extractKeywords(newItem.description)]).size * 3) + 10;
      const pct    = Math.min(100, Math.round((score / Math.max(maxS, 1)) * 100));
      return { item, score, pct };
    })
    .filter(r => r.score >= 4)
    .sort((a,b) => b.score - a.score)
    .slice(0,3)
    .map(r => ({ ...r.item, _matchPct: r.pct }));
}

// ===== EMAILJS =====
const EMAILJS_SERVICE_ID  = 'service_8ttww7i';
const EMAILJS_TEMPLATE_ID = 'template_y9vi9af';
const EMAILJS_PUBLIC_KEY  = 'hTB-NdRfDj9jRKT8L';

function initPushNotifications() {
  if (!('Notification' in window)) return;
  if (Notification.permission === 'default') Notification.requestPermission();
}
function sendPushNotification(title, body) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try { new Notification(title, { body, tag: 'vit-lf-match' }); } catch(e) {}
}
async function sendMatchEmail(toName, toEmail, myItemName, matchItem) {
  try {
    await emailjs.send(EMAILJS_SERVICE_ID, EMAILJS_TEMPLATE_ID, {
      to_name: toName, to_email: toEmail, my_item_name: myItemName,
      match_item_name: matchItem.name, match_location: matchItem.location,
      match_contact_name: matchItem.contact.name,
      match_contact_email: matchItem.contact.email,
      match_contact_phone: matchItem.contact.phone,
    });
    return true;
  } catch(err) { console.error('EmailJS:', err); return false; }
}
async function notifyBothParties(newItem, matchedItems) {
  const best = matchedItems[0];
  const [r1, r2] = await Promise.all([
    sendMatchEmail(newItem.contact.name, newItem.contact.email, newItem.name, best),
    sendMatchEmail(best.contact.name,    best.contact.email,    best.name,    newItem),
  ]);
  sendPushNotification('🔔 VIT Lost & Found — Match Found!',
    `Someone ${newItem.type==='lost'?'found':'lost'} "${best.name}" — check your email!`);
  return r1 && r2;
}

// ===== MATCH MODAL WITH SCORE =====
function showMatchModalWithScore(newItem, matches) {
  const overlay  = document.getElementById('match-modal-overlay');
  const content  = document.getElementById('match-modal-content');
  const headline = newItem.type === 'lost'
    ? '🎉 Someone may have found your item!'
    : '🔔 This might belong to someone who lost it!';

  notifyBothParties(newItem, matches).then(ok => {
    const note = document.getElementById('match-notify-status');
    if (note) {
      note.innerHTML = ok ? '✅ Emails sent to both parties!' : '⚠️ Email failed — contact directly below.';
      note.style.color = ok ? 'var(--found)' : 'var(--lost)';
    }
  });

  content.innerHTML = `
    <div class="match-header">
      <div class="match-pulse"></div>
      <h2 class="match-title">${headline}</h2>
      <p class="match-sub">We found <strong>${matches.length}</strong> possible match${matches.length>1?'es':''} for <em>"${escHtml(newItem.name)}"</em>.</p>
      <div class="match-notify-bar">
        <span class="notify-sending">📧 Sending email notifications...</span>
        <span id="match-notify-status"></span>
      </div>
    </div>
    <div class="match-list">
      ${matches.map(m=>`
        <div class="match-card" onclick="closeMatchModal();setTimeout(()=>openModal(${JSON.stringify(m).replace(/"/g,'&quot;')}),300)">
          <div class="match-img">${m.image?`<img src="${m.image}" alt="${escHtml(m.name)}" />`:`<span>${getItemEmoji(m.name)}</span>`}</div>
          <div class="match-info">
            <span class="item-badge badge-${m.type}">${m.type==='lost'?'Lost':'Found'}</span>
            <span class="match-score">${m._matchPct||'?'}% match</span>
            <div class="match-name">${escHtml(m.name)}</div>
            <div class="match-loc">📍 ${escHtml(m.location)}</div>
            <div class="match-contact">👤 ${escHtml(m.contact.name)} · ✉️ ${escHtml(m.contact.email)}</div>
          </div>
          <div class="match-arrow">→</div>
        </div>`).join('')}
    </div>
    <div class="match-actions">
      <button class="btn-primary" onclick="closeMatchModal()">View All Posts</button>
      <button class="btn-secondary" onclick="closeMatchModal()">Dismiss</button>
    </div>`;
  overlay.classList.add('open');
}

function closeMatchModal() {
  document.getElementById('match-modal-overlay').classList.remove('open');
  showPage('browse');
}

// ===== MY POSTS =====
function renderMyPosts() {
  const emailInput = document.getElementById('myposts-email');
  const email = emailInput ? emailInput.value.trim().toLowerCase() : '';
  const grid  = document.getElementById('myposts-grid');
  if (!grid) return;
  grid.innerHTML = '';
  if (!email) {
    grid.innerHTML = '<div class="empty-state">Enter your email above to see your posts.</div>';
    return;
  }
  const items = getItems().filter(i => i.contact.email.toLowerCase() === email);
  if (items.length === 0) {
    grid.innerHTML = '<div class="empty-state">No posts found for this email.</div>';
    return;
  }
  items.forEach(item => grid.appendChild(createMyPostCard(item)));
}

function createMyPostCard(item) {
  const card     = document.createElement('div');
  card.className = 'item-card';
  card.id        = 'mycard-' + item.id;
  const emoji    = getItemEmoji(item.name);
  const timeStr  = item.time ? formatTime(item.time) : 'Time unknown';
  card.innerHTML = `
    <div class="item-img" onclick="openModal(${JSON.stringify(item).replace(/"/g,'&quot;')})">
      ${item.image ? `<img src="${item.image}" alt="${escHtml(item.name)}" loading="lazy" />` : `<span>${emoji}</span>`}
    </div>
    <div class="item-body" onclick="openModal(${JSON.stringify(item).replace(/"/g,'&quot;')})">
      <span class="item-badge badge-${item.type}">${item.type === 'lost' ? 'Lost' : 'Found'}</span>
      <div class="item-name">${escHtml(item.name)}</div>
      <div class="item-location">📍 ${escHtml(item.location)}</div>
      <div class="item-time">🕐 ${timeStr}</div>
    </div>
    <div class="item-card-actions">
      <button class="btn-edit" onclick="openEditModal('${item.id}')">✏️ Edit</button>
      <button class="btn-delete" onclick="deletePost('${item.id}')">🗑️ Delete</button>
    </div>`;
  return card;
}

// ===== DELETE POST =====
async function deletePost(id) {
  if (!confirm('Are you sure you want to delete this post?')) return;
  try {
    await deleteFromDB(id);
    showToast('✓ Post deleted!', 'success');
  } catch(err) {
    showToast('❌ Delete failed. Check connection.', 'error');
  }
}

// ===== EDIT POST =====
function openEditModal(id) {
  const item = getItems().find(i => i.id === id);
  if (!item) return;
  const overlay = document.getElementById('edit-modal-overlay');
  const content = document.getElementById('edit-modal-content');
  content.innerHTML = `
    <div class="edit-form-body">
      <div class="edit-form-title">✏️ Edit Post</div>
      <div class="form-grid">
        <div class="form-group full">
          <label>Item Name <span class="req">*</span></label>
          <input type="text" id="edit-name" value="${escHtml(item.name)}" required />
        </div>
        <div class="form-group full">
          <label>Description <span class="req">*</span></label>
          <textarea id="edit-desc" rows="3" required>${escHtml(item.description)}</textarea>
        </div>
        <div class="form-group full">
          <label>Location <span class="req">*</span></label>
          <input type="text" id="edit-location" value="${escHtml(item.location)}" required />
        </div>
        <div class="form-group full">
          <label>Date & Time</label>
          <input type="datetime-local" id="edit-time" value="${item.time || ''}" />
        </div>
        <div class="form-group full">
          <label>Type</label>
          <select id="edit-type">
            <option value="lost"  ${item.type==='lost' ?'selected':''}>Lost</option>
            <option value="found" ${item.type==='found'?'selected':''}>Found</option>
          </select>
        </div>
      </div>
      <button class="btn-submit" style="margin-top:20px" onclick="saveEdit('${id}')">Save Changes</button>
    </div>`;
  overlay.classList.add('open');
}

async function saveEdit(id) {
  const data = {
    name:        document.getElementById('edit-name').value.trim(),
    description: document.getElementById('edit-desc').value.trim(),
    location:    document.getElementById('edit-location').value.trim(),
    time:        document.getElementById('edit-time').value,
    type:        document.getElementById('edit-type').value,
  };
  try {
    await updateInDB(id, data);
    closeEditModal();
    showToast('✓ Post updated!', 'success');
  } catch(err) {
    showToast('❌ Update failed. Check connection.', 'error');
  }
}

function closeEditModal() {
  document.getElementById('edit-modal-overlay').classList.remove('open');
}

// ===== DEFAULT DATE/TIME =====
function setDefaultDateTime() {
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  document.getElementById('item-time').value = now.toISOString().slice(0,16);
}

// ===== INIT =====
emailjs.init(EMAILJS_PUBLIC_KEY);
initPushNotifications();
setDefaultDateTime();
startRealtimeListener();

// ===== CONNECTION MONITOR =====
function initConnectionMonitor() {
  const bar = document.getElementById('conn-status');
  if (!bar) return;

  window.addEventListener('online', () => {
    bar.textContent = '✅ Back online!';
    bar.className = 'conn-status online';
    setTimeout(() => bar.className = 'conn-status', 3000);
  });

  window.addEventListener('offline', () => {
    bar.textContent = '❌ No internet connection';
    bar.className = 'conn-status offline';
  });

  // Check Firebase connection via Realtime Database presence
  if (!navigator.onLine) {
    bar.textContent = '❌ No internet connection';
    bar.className = 'conn-status offline';
  }
}

initConnectionMonitor();

// ===== CATEGORY SELECTION =====
function selectCategory(btn) {
  document.querySelectorAll('.cat-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  document.getElementById('item-category').value = btn.dataset.cat;
}

// ===== UPDATE FILTER ITEMS FOR CATEGORY =====
const _origFilterItems = filterItems;
filterItems = function() {
  const q        = document.getElementById('search-input').value.toLowerCase().trim();
  const type     = document.getElementById('filter-type').value;
  const loc      = document.getElementById('filter-location').value.toLowerCase().trim();
  const category = document.getElementById('filter-category') ? document.getElementById('filter-category').value : '';
  let items      = getItems().filter(i => i.status !== 'resolved');
  if (q)        items = items.filter(i => i.name.toLowerCase().includes(q) || i.description.toLowerCase().includes(q));
  if (type)     items = items.filter(i => i.type === type);
  if (loc)      items = items.filter(i => i.location.toLowerCase().includes(loc));
  if (category) items = items.filter(i => i.category === category);
  renderBrowse(items);
}

// ===== UPDATE SUBMIT TO INCLUDE CATEGORY =====
const _origSubmitReport = submitReport;
window._categorySubmitPatch = true;

// ===== RESOLVE POST =====
async function resolvePost(id) {
  if (!confirm('Mark this item as returned/resolved?')) return;
  try {
    await db.collection('items').doc(id).update({ status: 'resolved', resolvedAt: firebase.firestore.FieldValue.serverTimestamp() });
    closeModal();
    showToast('🎉 Item marked as resolved!', 'success');
  } catch(err) {
    showToast('❌ Failed to resolve. Try again.', 'error');
  }
}

// ===== RENDER RESOLVED SECTION =====
function renderResolved() {
  const items    = getItems().filter(i => i.status === 'resolved');
  const grid     = document.getElementById('resolved-grid');
  const countEl  = document.getElementById('resolved-count');
  if (!grid) return;
  if (countEl) countEl.textContent = items.length + ' item' + (items.length !== 1 ? 's' : '') + ' returned';
  grid.innerHTML = '';
  if (items.length === 0) {
    grid.innerHTML = '<div class="empty-state">No resolved items yet.</div>';
    return;
  }
  items.slice(0, 6).forEach(item => {
    const card = document.createElement('div');
    card.className = 'resolved-card';
    card.innerHTML = `
      <div class="resolved-badge">✅ Returned</div>
      <div class="resolved-name">${escHtml(item.name)}</div>
      <div class="resolved-loc">📍 ${escHtml(item.location)}</div>
      <div class="resolved-time">${item.category ? item.category + ' · ' : ''}${formatPostedDate(item.resolvedAt?.toDate ? item.resolvedAt.toDate() : new Date())}</div>
    `;
    grid.appendChild(card);
  });
}

// ===== OVERRIDE OPEN MODAL TO SHOW RESOLVE BUTTON & CATEGORY =====
const _baseOpenModal = openModal;
openModal = function(item) {
  _baseOpenModal(item);
  // Add category badge to modal
  const content = document.getElementById('modal-content');
  if (!content) return;
  // Add resolve button at bottom of modal-body
  const modalBody = content.querySelector('.modal-body');
  if (modalBody && item.status !== 'resolved') {
    const resolveBtn = document.createElement('button');
    resolveBtn.className = 'btn-resolve';
    resolveBtn.innerHTML = '✅ Mark as Resolved / Returned';
    resolveBtn.onclick = () => resolvePost(item.id);
    modalBody.appendChild(resolveBtn);
  }
  if (modalBody && item.category) {
    const badge = document.createElement('div');
    badge.className = 'item-category-badge';
    badge.textContent = getCategoryEmoji(item.category) + ' ' + item.category;
    const title = modalBody.querySelector('.modal-title');
    if (title) modalBody.insertBefore(badge, title);
  }
}

// ===== OVERRIDE CREATE CARD TO SHOW CATEGORY =====
const _baseCreateCard = createCard;
createCard = function(item) {
  const card = _baseCreateCard(item);
  if (item.category) {
    const body = card.querySelector('.item-body');
    if (body) {
      const catBadge = document.createElement('div');
      catBadge.className = 'item-category-badge';
      catBadge.textContent = getCategoryEmoji(item.category) + ' ' + item.category;
      body.insertBefore(catBadge, body.firstChild);
    }
  }
  return card;
}

function getCategoryEmoji(cat) {
  const map = {
    'Phone':'📱','Wallet':'👜','Keys':'🔑','ID Card':'🪪',
    'Bag':'🎒','Laptop':'💻','Earphones':'🎧','Watch':'⌚',
    'Glasses':'👓','Bottle':'💧','Charger':'🔌','Other':'📦'
  };
  return map[cat] || '📦';
}

// ===== OVERRIDE RENDER HOME TO INCLUDE RESOLVED =====
const _baseRenderHome = renderHome;
renderHome = function() {
  _baseRenderHome();
  renderResolved();
  // Update resolved stat counter
  const resolvedItems = getItems().filter(i => i.status === 'resolved');
  animateCounter('stat-resolved', resolvedItems.length);
}

// ===== AI SMART MATCH (watsonx.ai Granite model via our own backend) =====
// IMPORTANT: set this to your deployed IBM Cloud Code Engine URL, e.g.
// 'https://lostfound-ai-service.xxxxx.au-syd.codeengine.appdomain.cloud'
const AI_SERVICE_URL = 'https://lostfound-ai-service.onrender.com';

async function findMatchesAI(newItem, existingItems) {
  // Pre-filter with the fast local keyword matcher first, so we only ever
  // send a small, relevant candidate list to the AI service.
  const candidates = existingItems
    .filter(i => i.type !== newItem.type && i.status !== 'resolved')
    .slice(0, 10);

  if (candidates.length === 0) return [];

  try {
    const response = await fetch(`${AI_SERVICE_URL}/api/match`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        new_item: {
          name: newItem.name,
          description: newItem.description,
          location: newItem.location,
          type: newItem.type
        },
        candidates: candidates.map(function(c) {
          return {
            id: c.id,
            name: c.name,
            description: c.description,
            location: c.location,
            type: c.type,
            status: c.status
          };
        })
      })
    });

    if (!response.ok) throw new Error('AI service returned ' + response.status);
    const data = await response.json();
    const byId = new Map(candidates.map(function(c) { return [c.id, c]; }));

    return (data.matches || [])
      .map(function(m) {
        const item = byId.get(m.id);
        if (!item) return null;
        return Object.assign({}, item, { _matchPct: m.score, _aiReason: m.reason });
      })
      .filter(Boolean);
  } catch (err) {
    console.error('AI matching failed, falling back to keyword match:', err);
    // Graceful fallback so the app still works if the AI service is down
    return findMatchesWithScore(newItem, existingItems);
  }
}

// ===== OVERRIDE SUBMIT TO USE AI MATCHING + CATEGORY =====
const _origSubmit = submitReport;
submitReport = async function(e) {
  e.preventDefault();

  const email = document.getElementById('contact-email').value.trim();
  if (!email.endsWith('@vitstudent.ac.in')) {
    showToast('⚠️ Only @vitstudent.ac.in emails are allowed!', 'error');
    document.getElementById('contact-email').focus();
    document.getElementById('contact-email').style.borderColor = 'var(--lost)';
    return;
  }
  document.getElementById('contact-email').style.borderColor = '';

  const category = document.getElementById('item-category').value;
  if (!category) {
    showToast('⚠️ Please select a category!', 'error');
    document.getElementById('category-grid').scrollIntoView({ behavior: 'smooth' });
    return;
  }

  const submitBtn  = document.getElementById('submit-label');
  const origLabel  = submitBtn.textContent;
  submitBtn.textContent = 'Posting...';

  const imageFile = document.getElementById('image-input').files[0] ||
                    document.getElementById('camera-input').files[0];

  const finish = async (img) => {
    const item = {
      type:        document.getElementById('report-type').value,
      name:        document.getElementById('item-name').value.trim(),
      description: document.getElementById('item-desc').value.trim(),
      location:    document.getElementById('item-location').value,
      time:        document.getElementById('item-time').value,
      category,
      image:       uploadedImages[0] || null,
      images:      [...uploadedImages],
      status:      'active',
      contact: {
        name:  document.getElementById('contact-name').value.trim(),
        email: document.getElementById('contact-email').value.trim(),
        phone: document.getElementById('contact-phone').value.trim()
      }
    };

    try {
      const newId = await saveItem(item);
      item.id = newId;

      // Reset form
      document.getElementById('report-form').reset();
      document.querySelectorAll('.cat-btn').forEach(b => b.classList.remove('active'));
      document.getElementById('item-category').value = '';
      resetImageUpload();
      setReportType('lost');
      setDefaultDateTime();

      showToast('✓ Report posted! Finding matches with AI...', 'success');

      // Use AI matching
      submitBtn.textContent = '🤖 AI matching...';
      const existing = cachedItems.filter(i => i.id !== newId);
      const matches  = await findMatchesAI(item, existing);

      if (matches.length > 0) {
        showMatchModalWithScore(item, matches);
      } else {
        showToast('✓ Posted! No matches found yet.', 'success');
        setTimeout(() => showPage('browse'), 1200);
      }
      submitBtn.textContent = origLabel;
    } catch (err) {
      console.error(err);
      showToast('❌ Failed to post. Check your internet.', 'error');
      submitBtn.textContent = origLabel;
    }
  };

  // Images already in uploadedImages array — call finish directly
  finish(uploadedImages[0] || null);
}

// ===== OVERRIDE MATCH MODAL TO SHOW AI REASON =====
const _baseShowMatch = showMatchModalWithScore;
showMatchModalWithScore = function(newItem, matches) {
  const overlay  = document.getElementById('match-modal-overlay');
  const content  = document.getElementById('match-modal-content');
  const headline = newItem.type === 'lost'
    ? '🎉 AI found possible matches for your item!'
    : '🔔 AI found someone who may have lost this!';

  notifyBothParties(newItem, matches).then(ok => {
    const note = document.getElementById('match-notify-status');
    if (note) {
      note.innerHTML = ok ? '✅ Emails sent to both parties!' : '⚠️ Email failed — contact directly below.';
      note.style.color = ok ? 'var(--found)' : 'var(--lost)';
    }
  });

  content.innerHTML = `
    <div class="match-header">
      <div class="match-pulse"></div>
      <h2 class="match-title">${headline}</h2>
      <p class="match-sub">🤖 AI found <strong>${matches.length}</strong> possible match${matches.length>1?'es':''} for <em>"${escHtml(newItem.name)}"</em>.</p>
      <div class="match-notify-bar">
        <span class="notify-sending">📧 Sending email notifications...</span>
        <span id="match-notify-status"></span>
      </div>
    </div>
    <div class="match-list">
      ${matches.map(m=>`
        <div class="match-card" onclick="closeMatchModal();setTimeout(()=>openModal(${JSON.stringify(m).replace(/"/g,'&quot;')}),300)">
          <div class="match-img">${m.image?`<img src="${m.image}" alt="${escHtml(m.name)}" />`:`<span>${getCategoryEmoji(m.category)||getItemEmoji(m.name)}</span>`}</div>
          <div class="match-info">
            <span class="item-badge badge-${m.type}">${m.type==='lost'?'Lost':'Found'}</span>
            <span class="match-score">${m._matchPct||'?'}% match</span>
            <div class="match-name">${escHtml(m.name)}</div>
            ${m._aiReason ? `<div class="ai-explanation"><strong>🤖 AI:</strong> ${escHtml(m._aiReason)}</div>` : ''}
            <div class="match-loc">📍 ${escHtml(m.location)}</div>
            <div class="match-contact">👤 ${escHtml(m.contact.name)} · ✉️ ${escHtml(m.contact.email)}</div>
          </div>
          <div class="match-arrow">→</div>
        </div>`).join('')}
    </div>
    <div class="match-actions">
      <button class="btn-primary" onclick="closeMatchModal()">View All Posts</button>
      <button class="btn-secondary" onclick="closeMatchModal()">Dismiss</button>
    </div>`;
  overlay.classList.add('open');
}

// ===== MULTI IMAGE UPLOAD =====
let uploadedImages = []; // array of base64 strings

function handleMultipleImages(event) {
  const files = Array.from(event.target.files);
  if (!files.length) return;

  const remaining = 5 - uploadedImages.length;
  if (remaining <= 0) {
    showToast('Maximum 5 images allowed!', 'error');
    return;
  }

  const toProcess = files.slice(0, remaining);
  let loaded = 0;

  toProcess.forEach(file => {
    if (file.size > 5 * 1024 * 1024) {
      showToast(`${file.name} is over 5MB — skipped`, 'error');
      loaded++;
      if (loaded === toProcess.length) renderPreviews();
      return;
    }
    const reader = new FileReader();
    reader.onload = e => {
      uploadedImages.push(e.target.result);
      loaded++;
      if (loaded === toProcess.length) renderPreviews();
    };
    reader.readAsDataURL(file);
  });

  // Reset input so same file can be re-selected
  event.target.value = '';
}

function renderPreviews() {
  const container = document.getElementById('upload-previews');
  const dropIcon   = document.querySelector('.drop-icon');
  const dropTexts  = document.querySelectorAll('.image-drop > p');
  if (!container) return;

  container.innerHTML = '';

  uploadedImages.forEach((src, idx) => {
    const thumb = document.createElement('div');
    thumb.className = 'preview-thumb';
    thumb.innerHTML = `
      <img src="${src}" alt="Image ${idx + 1}" />
      <button class="preview-remove" onclick="event.stopPropagation(); removeImage(${idx})" type="button">✕</button>
    `;
    container.appendChild(thumb);
  });

  // Add "+" button if under 5 images
  if (uploadedImages.length > 0 && uploadedImages.length < 5) {
    const addBtn = document.createElement('div');
    addBtn.className = 'preview-add-btn';
    addBtn.innerHTML = `<span>＋</span><span>Add</span>`;
    addBtn.onclick = (e) => { e.stopPropagation(); document.getElementById('image-input').click(); };
    container.appendChild(addBtn);
  }

  // Toggle the original placeholder icon/text based on whether images exist
  const hasImages = uploadedImages.length > 0;
  if (dropIcon) dropIcon.style.display = hasImages ? 'none' : '';
  dropTexts.forEach(p => p.style.display = hasImages ? 'none' : '');

  // Update hidden field with first image for backward compat
  const hiddenField = document.getElementById('images-data');
  if (hiddenField) hiddenField.value = uploadedImages[0] || '';
}

function removeImage(idx) {
  uploadedImages.splice(idx, 1);
  renderPreviews();
}

function resetImageUpload() {
  uploadedImages = [];
  const container = document.getElementById('upload-previews');
  if (container) container.innerHTML = '';
  const dropIcon  = document.querySelector('.drop-icon');
  const dropTexts = document.querySelectorAll('.image-drop > p');
  if (dropIcon) dropIcon.style.display = '';
  dropTexts.forEach(p => p.style.display = '');
}


// ===== MODAL IMAGE SWITCHER =====
function setModalMainImg(thumb, src) {
  document.querySelectorAll('.modal-img-thumb').forEach(t => t.classList.remove('active'));
  thumb.classList.add('active');
  const main = document.getElementById('modal-main-img');
  if (main) main.src = src;
}
