/* ── MMU NLP Group – Publications auto-loader ──────────────────────── */
(function () {
  'use strict';

  const MMU_ROR = '02hstj355';
  const MAILTO = 'nlp@mmu.ac.uk';
  const MAX_PUBS = 100;
  const PUBS_PER_PAGE = 5;
  const BASE = 'https://api.openalex.org';
  const SKIP_TYPES = new Set(['dataset', 'paratext']);

  const pubDynamic = document.getElementById('pubDynamic');
  let publicationWorks = [];
  let currentPage = 1;
  let publicationQuery = '';
  if (!pubDynamic) return;

  async function apiFetch(url) {
    let lastError;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const res = await fetch(url, { cache: 'no-store' });
        if (res.ok) return res.json();
        lastError = new Error(`OpenAlex HTTP ${res.status} — ${url}`);
        if (!([429, 500, 502, 503, 504].includes(res.status))) throw lastError;
      } catch (err) {
        lastError = err;
      }
      if (attempt < 2) {
        await new Promise(resolve => setTimeout(resolve, (attempt + 1) * 750));
      }
    }
    throw lastError;
  }

  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  const GROUP_AUTHORS = [
    { name: 'Matthew Shardlow', openAlexAuthorId: 'https://openalex.org/A5035746903', googleScholarId: 'RMA0XzoAAAAJ' },
    { name: 'Xia Cui', orcid: '0000-0002-1726-3814', openAlexAuthorId: 'https://openalex.org/A5083840026', googleScholarId: 'JUqw-JgAAAAJ', hasDisambiguationIssues: true },
    { name: 'Kate Macfarlane' },
    { name: 'Seun Ajao', aliases: ['Oluwaseun Ajao'], openAlexAuthorId: 'https://openalex.org/A5047025794', googleScholarId: 'XAzESeUAAAAJ' },
    { name: 'Ashley Williams', aliases: ['Ashley H. Williams'], orcid: '0000-0002-6888-0521', openAlexAuthorId: 'https://openalex.org/A5083332145', googleScholarId: '6Vz4Yo8AAAAJ' },
    { name: 'Sam Attwood', openAlexAuthorId: 'https://openalex.org/A5052210115', googleScholarId: 'z1IzKeUAAAAJ' },
    { name: 'Naomi Adel', aliases: ['Naeemeh Adel'], openAlexAuthorId: 'https://openalex.org/A5049868897', googleScholarId: 'BLs-bJQAAAAJ' },
    { name: 'Filippos Ventirozos', openAlexAuthorId: 'https://openalex.org/A5078648336', googleScholarId: 'LCeI1s8AAAAJ' },
    { name: 'Charlie Roadhouse', openAlexAuthorId: 'https://openalex.org/A5119181306', googleScholarId: 'TCNfJ_YAAAAJ' },
    { name: 'Paula Reyero Lobo', openAlexAuthorId: 'https://openalex.org/A5000893488', googleScholarId: '8XUlBtwAAAAJ' },
    { name: 'Mkululi Sikosana', openAlexAuthorId: 'https://openalex.org/A5106700112', googleScholarId: 'YUWkDZIAAAAJ' },
  ];

  function normalizeName(value) {
    return String(value || '')
      .toLowerCase()
      .replace(/[^a-z\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function hasMmuInstitution(authorResult) {
    const institutions = Array.isArray(authorResult?.last_known_institutions)
      ? authorResult.last_known_institutions
      : [];
    return institutions.some(inst =>
      String(inst?.display_name || '').toLowerCase().includes('manchester metropolitan')
    );
  }

  function pickAuthorId(author, results) {
    const list = Array.isArray(results) ? results : [];
    if (!list.length) return null;

    const targetNames = [author?.name, ...(author?.searchNames || []), ...(author?.aliases || [])]
      .map(normalizeName)
      .filter(Boolean);
    if (!targetNames.length) return null;

    const exactMatches = list.filter(r => targetNames.includes(normalizeName(r?.display_name)));
    if (!exactMatches.length) return null;

    const mmuExact = exactMatches.find(hasMmuInstitution);
    if (mmuExact?.id) return mmuExact.id;

    if (exactMatches.length > 1) return null;
    return exactMatches[0]?.id || null;
  }

  function filterWorksByResolvedAuthors(works, resolvedAuthors, authorsWithAmbiguity = new Map()) {
    const allowed = new Set((resolvedAuthors || []).map(r => r.id));
    const mmuRor = `https://ror.org/${MMU_ROR}`;
    return (works || []).filter(work => {
      if (work.scholar_only) return true;
      const authorships = Array.isArray(work?.authorships) ? work.authorships : [];
      for (const authorship of authorships) {
        const authorId = authorship?.author?.id;
        if (!allowed.has(authorId)) continue;

        const ambiguity = authorsWithAmbiguity.get(authorId);
        if (!ambiguity) return true;

        const orcids = [
          authorship?.author?.orcid,
          ...(authorship?.author?.observed_orcids || []),
        ]
          .filter(Boolean)
          .map(orcid => orcid.replace('https://orcid.org/', '').trim());
        if (ambiguity.orcid && orcids.includes(ambiguity.orcid)) return true;

        const institutions = Array.isArray(authorship?.institutions)
          ? authorship.institutions
          : [];
        if (institutions.some(inst =>
          inst?.ror === mmuRor ||
          String(inst?.display_name || '').toLowerCase().includes('manchester metropolitan')
        )) return true;
      }
      return false;
    });
  }

  function normalizeTitle(title) {
    return String(title || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function dedupeWorks(works) {
    const seenOpenAlex = new Set();
    const seenDoi = new Set();
    const seenTitleYear = new Set();

    return (works || []).filter(work => {
      const openAlexId = String(work?.id || '').trim();
      if (openAlexId) {
        if (seenOpenAlex.has(openAlexId)) return false;
        seenOpenAlex.add(openAlexId);
      }

      const doi = String(work?.doi || '')
        .toLowerCase()
        .replace('https://doi.org/', '')
        .trim();
      if (doi) {
        if (seenDoi.has(doi)) return false;
        seenDoi.add(doi);
      }

      const year = String(work?.publication_year || '');
      const title = normalizeTitle(work?.title);
      const titleYearKey = year && title ? `${year}|${title}` : '';
      if (titleYearKey) {
        if (seenTitleYear.has(titleYearKey)) return false;
        seenTitleYear.add(titleYearKey);
      }

      return true;
    });
  }

  function shuffle(items) {
    const shuffled = [...items];
    for (let i = shuffled.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
  }

  function workMemberName(work) {
    if (work.scholar_author) return work.scholar_author;
    const matched = (work.authorships || [])
      .map(authorship => authorship.author?.display_name)
      .find(name => GROUP_AUTHORS.some(author => normalizeName(author.name) === normalizeName(name)));
    return matched || '';
  }

  function mixWorksWithEqualDates(works) {
    const dateGroups = new Map();
    works.forEach(work => {
      const date = work.publication_date || `${work.publication_year || ''}`;
      if (!dateGroups.has(date)) dateGroups.set(date, []);
      dateGroups.get(date).push(work);
    });

    const mixed = [];
    [...dateGroups.entries()]
      .sort(([dateA], [dateB]) => String(dateB).localeCompare(String(dateA)))
      .forEach(([, dateWorks]) => {
        const memberGroups = new Map();
        shuffle(dateWorks).forEach(work => {
          const member = workMemberName(work) || 'Other';
          if (!memberGroups.has(member)) memberGroups.set(member, []);
          memberGroups.get(member).push(work);
        });

        const queues = shuffle([...memberGroups.values()]);
        let remaining = true;
        while (remaining) {
          remaining = false;
          queues.forEach(queue => {
            if (queue.length) {
              mixed.push(queue.shift());
              remaining = true;
            }
          });
        }
      });
    return mixed;
  }

  async function resolveAuthorId(author) {
    if (author.openAlexAuthorId) {
      return author.openAlexAuthorId;
    }

    if (author.orcid) {
      try {
        const d = await apiFetch(
          `${BASE}/authors?filter=orcid:${encodeURIComponent(author.orcid)}&mailto=${MAILTO}`
        );
        const id = pickAuthorId(author, d.results);
        if (id) return id;
      } catch (_) {}
    }

    const q = encodeURIComponent(author.name);

    try {
      const d = await apiFetch(
        `${BASE}/authors?search=${q}&filter=affiliations.institution.ror:${MMU_ROR}&mailto=${MAILTO}`
      );
      const id = pickAuthorId(author, d.results);
      if (id) return id;
    } catch (_) {}

    try {
      const d = await apiFetch(`${BASE}/authors?search=${q}&mailto=${MAILTO}`);
      const id = pickAuthorId(author, d.results);
      if (id) return id;
    } catch (_) {}

    return null;
  }

  async function fetchWorks(authorIds) {
    const idList = authorIds.map(id => id.split('/').pop()).join('|');
    const select = [
      'id', 'title', 'authorships', 'publication_year',
      'publication_date', 'primary_location', 'doi',
      'open_access', 'type', 'cited_by_count', 'primary_topic',
    ].join(',');

    const url =
      `${BASE}/works` +
      `?filter=authorships.author.id:${idList}` +
      `&sort=publication_date:desc` +
      `&per-page=${MAX_PUBS}` +
      `&select=${select}` +
      `&mailto=${MAILTO}`;

    const data = await apiFetch(url);
    return (data.results || []).filter(w => !SKIP_TYPES.has(w.type));
  }

  async function fetchAuthorWorks(authorId) {
    try {
      return await fetchWorks([authorId]);
    } catch (_) {
      return [];
    }
  }

  async function fetchOrcidWorks(orcid) {
    if (!orcid) return [];
    const select = [
      'id', 'title', 'authorships', 'publication_year',
      'publication_date', 'primary_location', 'doi',
      'open_access', 'type', 'cited_by_count', 'primary_topic',
    ].join(',');
    const url =
      `${BASE}/works` +
      `?filter=authorships.author.orcid:${encodeURIComponent(orcid)}` +
      `&sort=publication_date:desc` +
      `&per-page=${MAX_PUBS}` +
      `&select=${select}` +
      `&mailto=${MAILTO}`;
    try {
      const data = await apiFetch(url);
      return (data.results || []).filter(w => !SKIP_TYPES.has(w.type));
    } catch (_) {
      return [];
    }
  }

  async function fetchScholarWorks() {
    try {
      const data = await apiFetch('./data/scholar-publications.json');
      return (data.works || []).map(work => {
        const authorNames = String(work.authors || '')
          .split(/,| and /i)
          .map(name => name.trim())
          .filter(name => name && name !== '...');
        if (!authorNames.length && work.scholar_author) authorNames.push(work.scholar_author);

        return {
          id: work.scholar_url || '',
          title: work.title,
          publication_year: work.publication_year,
          publication_date: work.publication_year ? `${work.publication_year}-12-31` : '',
          primary_location: {
            source: {
              display_name: work.venue,
            },
          },
          authorships: authorNames.map(name => ({
            author: {
              display_name: name,
            },
          })),
          scholar_url: work.scholar_url,
          scholar_author: work.scholar_author,
          scholar_author_id: work.scholar_author_id,
          type: 'article',
          scholar_only: true,
        };
      });
    } catch (_) {
      return [];
    }
  }

  function attachPublicationSearch() {
    const searchInput = pubDynamic.querySelector('.pub-search');
    if (!searchInput) return;
    searchInput.addEventListener('input', () => {
      publicationQuery = searchInput.value;
      currentPage = 1;
      renderWorks(publicationWorks);
      const refreshedInput = pubDynamic.querySelector('.pub-search');
      if (refreshedInput) {
        refreshedInput.focus();
        const cursor = refreshedInput.value.length;
        refreshedInput.setSelectionRange(cursor, cursor);
      }
    });
  }

  function renderWorks(works) {
    if (!works.length) {
      pubDynamic.innerHTML = '<p class="pub-empty">No publications could be loaded at this time.</p>';
      return;
    }

    const normalizedQuery = publicationQuery.trim().toLowerCase();
    const filteredWorks = normalizedQuery
      ? works.filter(work => {
        const authors = (work.authorships || [])
          .map(authorship => authorship.author?.display_name || '')
          .join(' ');
        const venue = work.primary_location?.source?.display_name || '';
        const searchableText = [
          work.title,
          authors,
          venue,
          work.publication_year,
          work.doi,
        ].filter(Boolean).join(' ').toLowerCase();
        return searchableText.includes(normalizedQuery);
      })
      : works;

    if (!filteredWorks.length) {
      pubDynamic.innerHTML = `
        <div class="pub-toolbar">
          <nav class="pub-pagination pub-pagination-empty" aria-label="Publication pages"></nav>
          <input class="pub-search" type="search" placeholder="Search publications..." value="${esc(publicationQuery)}" aria-label="Search publications">
        </div>
        <p class="pub-empty">No publications match "${esc(publicationQuery)}".</p>
      `;
      attachPublicationSearch();
      return;
    }

    const pageCount = Math.ceil(filteredWorks.length / PUBS_PER_PAGE);
    currentPage = Math.min(Math.max(currentPage, 1), pageCount);
    const start = (currentPage - 1) * PUBS_PER_PAGE;
    const pageWorks = filteredWorks.slice(start, start + PUBS_PER_PAGE);

    const html = pageWorks.map(w => {
      const year = w.publication_year || '—';
      const title = w.title || 'Untitled';

      const all = w.authorships || [];
      const authors = all
        .map(a => a.author?.display_name || '')
        .filter(Boolean)
        .join(', ');
      const venue = w.primary_location?.source?.display_name || '';

      const links = [];
      const doi = (w.doi || '').replace('https://doi.org/', '');
      if (doi) links.push(`<a href="https://doi.org/${doi}" class="pub-link" target="_blank" rel="noopener noreferrer">DOI</a>`);
      const oaUrl = w.open_access?.oa_url;
      if (oaUrl) links.push(`<a href="${esc(oaUrl)}" class="pub-link" target="_blank" rel="noopener noreferrer">PDF</a>`);
      if (w.scholar_url) {
        links.push(`<a href="${esc(w.scholar_url)}" class="pub-link" target="_blank" rel="noopener noreferrer">Google Scholar</a>`);
        if (w.scholar_author_id) {
          links.push(`<a href="https://scholar.google.com/citations?user=${encodeURIComponent(w.scholar_author_id)}&hl=en" class="pub-link" target="_blank" rel="noopener noreferrer">${esc(w.scholar_author)} Profile</a>`);
        }
      } else if (title !== 'Untitled') {
        const scholarQuery = encodeURIComponent(`"${title}"`);
        links.push(`<a href="https://scholar.google.com/scholar?q=${scholarQuery}" class="pub-link" target="_blank" rel="noopener noreferrer">Google Scholar</a>`);
      }
      const authorScholarLinks = (w.authorships || [])
        .map(a => a.author?.id)
        .filter(Boolean)
        .map(id => GROUP_AUTHORS.find(author =>
          author.googleScholarId && author.openAlexAuthorId?.endsWith(String(id).split('/').pop())
        ))
        .filter(Boolean)
        .filter((author, index, authors) => authors.findIndex(a => a.name === author.name) === index);
      authorScholarLinks.slice(0, 3).forEach(author => {
        links.push(`<a href="https://scholar.google.com/citations?user=${encodeURIComponent(author.googleScholarId)}&hl=en" class="pub-link" target="_blank" rel="noopener noreferrer">${esc(author.name)} Scholar</a>`);
      });
      if (w.id) links.push(`<a href="${esc(w.id)}" class="pub-link" target="_blank" rel="noopener noreferrer">OpenAlex</a>`);

      return `
        <article class="pub-item" data-year="${year}">
          <span class="pub-year">${year}</span>
          <div class="pub-content">
            <h4>${esc(title)}</h4>
            ${authors ? `<p class="pub-authors">${esc(authors)}</p>` : ''}
            ${venue ? `<p class="pub-venue">${esc(venue)}</p>` : ''}
            ${links.length ? `<div class="pub-links">${links.join('')}</div>` : ''}
          </div>
        </article>
      `;
    }).join('');

    let visiblePages;
    if (pageCount <= 7) {
      visiblePages = Array.from({ length: pageCount }, (_, i) => i + 1);
    } else if (currentPage <= 3) {
      visiblePages = [1, 2, 3, 'ellipsis', pageCount];
    } else if (currentPage >= pageCount - 2) {
      visiblePages = [1, 'ellipsis', pageCount - 2, pageCount - 1, pageCount];
    } else {
      visiblePages = [1, 'ellipsis', currentPage - 1, currentPage, currentPage + 1, 'ellipsis', pageCount];
    }

    const pageNumbers = visiblePages
      .map(page => {
        if (page === 'ellipsis') {
          return '<span class="pub-page-ellipsis" aria-hidden="true">…</span>';
        }
        return `
          <button class="pub-page-btn${page === currentPage ? ' active' : ''}"
                  data-page="${page}"
                  aria-label="Go to publication page ${page}"
                  ${page === currentPage ? 'aria-current="page"' : ''}>
            ${page}
          </button>`;
      }).join('');

    pubDynamic.innerHTML = `
      <div class="pub-toolbar">
        ${pageCount > 1 ? `
          <nav class="pub-pagination" aria-label="Publication pages">
            <button class="pub-page-btn" data-page="prev" ${currentPage === 1 ? 'disabled' : ''}>Previous</button>
            ${pageNumbers}
            <button class="pub-page-btn" data-page="next" ${currentPage === pageCount ? 'disabled' : ''}>Next</button>
          </nav>
        ` : '<nav class="pub-pagination pub-pagination-empty" aria-label="Publication pages"></nav>'}
        <input class="pub-search" type="search" placeholder="Search publications..." value="${esc(publicationQuery)}" aria-label="Search publications">
      </div>
      <div class="pub-list">${html}</div>
    `;

    attachPublicationSearch();
    pubDynamic.querySelectorAll('.pub-page-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        if (btn.disabled) return;
        const target = btn.dataset.page;
        if (target === 'prev') currentPage -= 1;
        else if (target === 'next') currentPage += 1;
        else currentPage = Number(target);
        renderWorks(publicationWorks);
      });
    });
  }

  async function load() {
    pubDynamic.innerHTML = `
      <div class="pub-loading" aria-live="polite">
        <div class="pub-spinner" role="status" aria-label="Loading"></div>
        <p>Loading publications from
          <a href="https://openalex.org" target="_blank" rel="noopener noreferrer">OpenAlex</a>…
        </p>
      </div>
    `;

    try {
      const resolvedAuthors = (await Promise.all(
        GROUP_AUTHORS.map(async author => {
          const id = await resolveAuthorId(author);
          return id ? { id, author } : null;
        })
      )).filter(Boolean);

      const uniqueIds = [...new Set(resolvedAuthors.map(r => r.id))];
      if (!uniqueIds.length) throw new Error('Could not resolve any author IDs');

      const [combinedResult, ...authorResults] = await Promise.allSettled([
        fetchWorks(uniqueIds),
        ...uniqueIds.map(fetchAuthorWorks),
        ...resolvedAuthors
          .filter(r => r.author.orcid)
          .map(r => fetchOrcidWorks(r.orcid)),
        fetchScholarWorks(),
      ]);

      const workLists = [combinedResult, ...authorResults]
        .filter(result => result.status === 'fulfilled')
        .map(result => result.value)
        .filter(Array.isArray);
      const mergedWorks = workLists.flat();
      const authorsWithAmbiguity = new Map(
        resolvedAuthors
          .filter(r => r.author.hasDisambiguationIssues)
          .map(r => [r.id, { orcid: r.author.orcid }])
      );
      const works = filterWorksByResolvedAuthors(mergedWorks, resolvedAuthors, authorsWithAmbiguity);
      const dedupedWorks = dedupeWorks(works);
      if (!dedupedWorks.length) throw new Error('No publications returned');

      dedupedWorks.sort((a, b) => {
        const dateA = a.publication_date
          ? new Date(`${a.publication_date}T00:00:00Z`).getTime()
          : new Date(`${a.publication_year || 0}-01-01T00:00:00Z`).getTime();
        const dateB = b.publication_date
          ? new Date(`${b.publication_date}T00:00:00Z`).getTime()
          : new Date(`${b.publication_year || 0}-01-01T00:00:00Z`).getTime();
        return (Number.isFinite(dateB) ? dateB : 0) - (Number.isFinite(dateA) ? dateA : 0);
      });
      const mixedWorks = mixWorksWithEqualDates(dedupedWorks);
      publicationWorks = mixedWorks.slice(0, MAX_PUBS);
      currentPage = 1;
      renderWorks(publicationWorks);
    } catch (err) {
      console.error('[MMU NLP] Publications load failed:', err);
      pubDynamic.innerHTML = `
        <div class="pub-error">
          <p>
            ⚠️ Publications could not be loaded automatically right now.
            <a href="https://openalex.org/works?filter=institutions.ror:${MMU_ROR}&sort=publication_date:desc"
               target="_blank" rel="noopener noreferrer">
              Browse on OpenAlex ↗
            </a>
          </p>
        </div>
      `;
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', load);
  } else {
    load();
  }
})();
