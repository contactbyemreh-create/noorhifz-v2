// Bibliothèque commune (recherche, catégories, consultation avec références) et son administration.
(() => {
  const $ = (id) => document.getElementById(id);
  let books = [], adminBooks = [];
  const norm = (text) => String(text || '').normalize('NFD').replace(/[\u0300-\u036f\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').toLowerCase();
  const json = (method, body) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const reference = (b) => [b.author ? `Auteur : ${b.author}` : '', b.source ? `Source : ${b.source}` : 'Provenance non renseignée'].filter(Boolean).join(' · ');

  function matches(book, query) {
    return !query || norm([book.title, book.author, book.category, ...book.items].join('\n')).includes(query);
  }
  function render() {
    const box = $('sharedBooksContainer');
    const query = norm($('librarySearch')?.value).trim();
    const category = $('libraryCategory')?.value || '';
    const list = books.filter((b) => (!category || b.category === category) && matches(b, query));
    if (!list.length) { box.innerHTML = `<p class="nh-muted">${books.length ? 'Aucun ouvrage ne correspond.' : 'Aucune ressource publiée pour le moment.'}</p>`; return; }
    box.innerHTML = list.map((b) => `<article class="nh-card">
      <h4>${escapeHtml(b.title)}</h4>
      <p class="nh-muted">${escapeHtml(b.category)} · ${b.items.length} passage(s)<br>${escapeHtml(reference(b))}</p>
      <div class="nh-row">
        <button type="button" class="nh-btn" onclick="NHLibrary.open('${b.id}')">Consulter</button>
        <button type="button" class="nh-btn alt" onclick="installSharedBook('${b.id}')">Ajouter à mes Kutub</button>
        ${b.hasPdf ? `<a class="nh-btn alt" href="/api/books/${encodeURIComponent(b.id)}/pdf" target="_blank" rel="noopener">PDF</a>` : ''}
      </div></article>`).join('');
  }

  window.loadSharedBooks = async () => {
    const box = $('sharedBooksContainer');
    if (!box) return;
    try {
      books = (await apiRequest('/books')).books;
      const select = $('libraryCategory'), current = select.value;
      select.innerHTML = '<option value="">Toutes les catégories</option>' + [...new Set(books.map((b) => b.category))].sort().map((c) => `<option>${escapeHtml(c)}</option>`).join('');
      select.value = current;
      render();
    } catch (error) {
      box.innerHTML = `<p class="nh-muted">Bibliothèque indisponible : ${escapeHtml(error.message)}. Les ouvrages déjà ajoutés à vos Kutub restent lisibles.</p>`;
    }
  };
  window.installSharedBook = (id) => {
    const book = books.find((b) => b.id === id);
    if (!book) return;
    if (state.kutub.some((k) => k.id === `shared-${id}`)) { showToast('Cet ouvrage est déjà dans vos Kutub.', 'info'); return; }
    state.kutub.unshift({ id: `shared-${id}`, title: book.title, category: book.category, items: book.items });
    saveState(); renderDashboard(); showToast('Ouvrage ajouté à vos Kutub.', 'success');
  };
  window.NHLibrary = {
    render,
    open(id) {
      const b = books.find((x) => x.id === id);
      if (!b) return;
      $('bookViewerTitle').textContent = b.title;
      $('bookViewerRef').textContent = reference(b) + (b.contentHash ? ` · Empreinte du texte : ${b.contentHash.slice(0, 12)}` : '');
      $('bookViewerBody').innerHTML = b.items.map((item, i) => `<p dir="auto"><small>${i + 1}</small> ${escapeHtml(item)}</p>`).join('');
      $('bookViewer').showModal();
    },
    async editMeta(id) {
      const b = adminBooks.find((x) => x.id === id);
      if (!b) return;
      const author = prompt('Auteur :', b.author); if (author === null) return;
      const source = prompt('Source (édition, éditeur ou adresse) :', b.source); if (source === null) return;
      const members = confirm('Réserver cet ouvrage aux personnes connectées ?\n\nOK = réservé aux comptes · Annuler = public');
      try { await apiRequest(`/admin/books/${id}/meta`, json('PATCH', { author, source, access: members ? 'members' : 'public' })); await window.loadAdminBooks(); await window.loadSharedBooks(); }
      catch (error) { showToast(error.message, 'warn'); }
    },
  };

  window.loadAdminBooks = async () => {
    const box = $('adminBookList');
    box.textContent = 'Chargement…';
    try {
      adminBooks = (await apiRequest('/admin/books')).books;
      box.innerHTML = adminBooks.length ? adminBooks.map((b) => `<div class="nh-line">
        <span><b>${escapeHtml(b.title)}</b><br><small>${b.published ? 'Publié' : 'Brouillon'} · ${b.hasPdf ? 'PDF présent' : 'Sans PDF'} · ${b.access === 'members' ? 'Comptes seulement' : 'Public'}<br>${escapeHtml(reference(b))}</small></span>
        <span class="nh-row"><button type="button" onclick="NHLibrary.editMeta('${b.id}')">Modifier la fiche</button>
        <button type="button" onclick="toggleAdminPublish('${b.id}',${!b.published})">${b.published ? 'Dépublier' : 'Publier'}</button>
        <button type="button" onclick="deleteAdminBook('${b.id}')">Supprimer</button></span></div>`).join('') : '<p class="nh-muted">Aucune ressource créée.</p>';
    } catch (error) { box.textContent = error.message; }
  };

  window.publishAdminBook = async (event) => {
    event.preventDefault();
    const msg = $('adminMessage');
    msg.textContent = '';
    try {
      const raw = $('adminBookItems').value.trim();
      let items;
      try {
        const parsed = JSON.parse(raw);
        const list = Array.isArray(parsed) ? parsed : Object.values(parsed || {}).find(Array.isArray);
        items = (list || []).map((x) => (typeof x === 'string' ? x : x?.text || x?.arabic || '')).map((x) => x.trim()).filter(Boolean);
        if (list && items.length !== list.length) throw new RangeError('Certaines entrées du JSON n’ont pas de texte (champ « text » ou « arabic »). Rien n’a été importé.');
      } catch (error) {
        if (error instanceof RangeError) throw error;
        if (/^[[{]/.test(raw)) throw new Error('JSON invalide : vérifiez le fichier avant de l’importer.');
        items = raw.split('\n').map((line) => line.trim()).filter(Boolean);
      }
      if (!items.length) throw new Error('Ajoutez au moins un passage.');
      const file = $('adminBookPdf').files[0];
      if (file && (file.type !== 'application/pdf' || file.size > 20 * 1024 * 1024)) throw new Error('Le PDF doit être valide et faire 20 Mo au plus.');
      const { book } = await apiRequest('/admin/books', json('POST', { title: $('adminBookTitle').value, category: $('adminBookCategory').value, author: $('adminBookAuthor').value, source: $('adminBookSource').value, access: $('adminBookAccess').value, items, published: $('adminBookPublished').checked }));
      if (file) await apiRequest(`/admin/books/${book.id}/pdf`, { method: 'PUT', headers: { 'Content-Type': 'application/pdf' }, body: file });
      $('adminBookForm').reset();
      msg.className = 'text-xs text-emerald-600'; msg.textContent = 'Ressource enregistrée.';
      await window.loadAdminBooks(); await window.loadSharedBooks();
    } catch (error) { msg.className = 'text-xs text-rose-600'; msg.textContent = error.message; }
  };
})();
