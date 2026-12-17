/**
 * Progressive enhancement for Inertial Run Clubs (/clubs/).
 *
 * Every page renders complete semantic HTML without JS for crawlers and AI
 * answer engines. This script adds instant multi-pill filtering, search,
 * unit switching (sessionStorage only — no cookies), privacy-safe client-side
 * "Find clubs near you" sorting, and insert-only Supabase club submission /
 * staleness flag forms.
 */
(function () {
  'use strict';

  var track = function (event, props) {
    if (typeof window.inertialTrack === 'function') {
      window.inertialTrack(event, props || {});
    }
  };

  /* ————— Unit toggle (km / mi / both) ————— */
  var UNIT_KEY = 'inertial_clubs_unit';
  var unitButtons = Array.prototype.slice.call(document.querySelectorAll('[data-unit-choice]'));

  function applyUnit(unit) {
    try {
      sessionStorage.setItem(UNIT_KEY, unit);
    } catch {
      /* ignore private-mode storage restrictions */
    }
    unitButtons.forEach(function (btn) {
      btn.setAttribute(
        'aria-pressed',
        btn.getAttribute('data-unit-choice') === unit ? 'true' : 'false',
      );
    });
    document.querySelectorAll('[data-km-text]').forEach(function (el) {
      if (unit === 'km') el.textContent = el.getAttribute('data-km-text');
      else if (unit === 'mi') el.textContent = el.getAttribute('data-mi-text');
      else el.textContent = el.getAttribute('data-both-text');
    });
  }

  if (unitButtons.length) {
    var savedUnit = 'both';
    try {
      savedUnit = sessionStorage.getItem(UNIT_KEY) || 'both';
    } catch {
      savedUnit = 'both';
    }
    applyUnit(savedUnit);
    unitButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        applyUnit(btn.getAttribute('data-unit-choice'));
      });
    });
  }

  /* ————— Hub / City Live Filter Deck ————— */
  var grid = document.getElementById('clubs-grid');
  if (grid) {
    var cards = Array.prototype.slice.call(grid.querySelectorAll('[data-club-card]'));
    var searchInput = document.getElementById('clubs-search');
    var countEl = document.getElementById('clubs-results-count');
    var summaryEl = document.getElementById('clubs-results-summary');
    var resetBtn = document.getElementById('clubs-reset');
    var emptyResetBtn = document.getElementById('clubs-empty-reset');
    var emptyEl = document.getElementById('clubs-empty');
    var nearBtn = document.getElementById('clubs-near-me');
    var geoBanner = document.getElementById('clubs-geo-banner');
    var geoLabel = document.getElementById('clubs-geo-label');
    var clearGeoBtn = document.getElementById('clubs-clear-geo');
    var showAllCitiesBtn = document.getElementById('clubs-show-all-cities');

    var cityButtons = Array.prototype.slice.call(document.querySelectorAll('[data-filter-city]'));
    var pillButtons = Array.prototype.slice.call(document.querySelectorAll('[data-filter-tag]'));
    var paceButtons = Array.prototype.slice.call(document.querySelectorAll('[data-filter-pace]'));

    var state = {
      city: 'all',
      pace: 'all',
      query: '',
      tags: new Set(),
      coords: null,
    };

    function haversineKm(lat1, lon1, lat2, lon2) {
      var R = 6371;
      var dLat = ((lat2 - lat1) * Math.PI) / 180;
      var dLon = ((lon2 - lon1) * Math.PI) / 180;
      var a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos((lat1 * Math.PI) / 180) *
          Math.cos((lat2 * Math.PI) / 180) *
          Math.sin(dLon / 2) *
          Math.sin(dLon / 2);
      return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }

    function updateFilterUi() {
      cityButtons.forEach(function (btn) {
        var active = btn.getAttribute('data-filter-city') === state.city;
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        btn.classList.toggle('is-active', active);
      });
      if (showAllCitiesBtn) showAllCitiesBtn.hidden = state.city === 'all';

      pillButtons.forEach(function (btn) {
        var active = state.tags.has(btn.getAttribute('data-filter-tag'));
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        btn.classList.toggle('is-active', active);
      });

      document.querySelectorAll('[data-card-tag]').forEach(function (btn) {
        var active = state.tags.has(btn.getAttribute('data-card-tag'));
        btn.classList.toggle('is-active', active);
      });

      paceButtons.forEach(function (btn) {
        btn.setAttribute(
          'aria-pressed',
          btn.getAttribute('data-filter-pace') === state.pace ? 'true' : 'false',
        );
      });
    }

    function applyFilters() {
      var q = state.query.trim().toLowerCase();
      var visible = 0;

      if (state.coords) {
        cards.sort(function (a, b) {
          var da = haversineKm(
            state.coords.lat,
            state.coords.lng,
            parseFloat(a.getAttribute('data-lat') || '0'),
            parseFloat(a.getAttribute('data-lng') || '0'),
          );
          var db = haversineKm(
            state.coords.lat,
            state.coords.lng,
            parseFloat(b.getAttribute('data-lat') || '0'),
            parseFloat(b.getAttribute('data-lng') || '0'),
          );
          return da - db;
        });
        cards.forEach(function (card) {
          grid.appendChild(card);
        });
      }

      cards.forEach(function (card) {
        var city = card.getAttribute('data-city') || '';
        var tags = (card.getAttribute('data-tags') || '').split(',').filter(Boolean);
        var paces = (card.getAttribute('data-paces') || '').split(',').filter(Boolean);
        var hay = (card.getAttribute('data-search') || '').toLowerCase();

        var ok = true;
        if (state.city !== 'all' && city !== state.city) ok = false;
        if (ok && state.pace !== 'all' && paces.indexOf(state.pace) === -1) ok = false;
        if (ok && state.tags.size > 0) {
          state.tags.forEach(function (t) {
            if (tags.indexOf(t) === -1) ok = false;
          });
        }
        if (ok && q && hay.indexOf(q) === -1) ok = false;

        card.hidden = !ok;
        if (ok) visible += 1;
      });

      if (countEl) countEl.textContent = visible + ' club' + (visible === 1 ? '' : 's');
      var filtered =
        state.city !== 'all' || state.pace !== 'all' || state.tags.size > 0 || q.length > 0;
      if (resetBtn) resetBtn.hidden = !filtered;
      if (emptyEl) emptyEl.hidden = visible > 0;
      if (summaryEl) {
        if (state.tags.size > 0) {
          summaryEl.textContent = 'matching ' + Array.from(state.tags).join(' + ');
        } else if (state.city !== 'all') {
          summaryEl.textContent = 'in selected city';
        } else {
          summaryEl.textContent = summaryEl.getAttribute('data-default-summary') || '';
        }
      }
      updateFilterUi();
    }

    function toggleTag(tag) {
      if (state.tags.has(tag)) state.tags.delete(tag);
      else state.tags.add(tag);
      track('club_filter_used', { filter_type: 'theme_pill', value: tag });
      applyFilters();
    }

    function resetAll() {
      state.city = 'all';
      state.pace = 'all';
      state.query = '';
      state.tags.clear();
      if (searchInput) searchInput.value = '';
      applyFilters();
    }

    cityButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var slug = btn.getAttribute('data-filter-city');
        state.city = state.city === slug ? 'all' : slug;
        track('club_filter_used', { filter_type: 'city', value: state.city });
        applyFilters();
      });
    });

    if (showAllCitiesBtn) {
      showAllCitiesBtn.addEventListener('click', function () {
        state.city = 'all';
        applyFilters();
      });
    }

    pillButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        toggleTag(btn.getAttribute('data-filter-tag'));
      });
    });

    document.querySelectorAll('[data-card-tag]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        toggleTag(btn.getAttribute('data-card-tag'));
      });
    });

    paceButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.pace = btn.getAttribute('data-filter-pace');
        track('club_filter_used', { filter_type: 'pace', value: state.pace });
        applyFilters();
      });
    });

    if (searchInput) {
      searchInput.addEventListener('input', function () {
        state.query = searchInput.value;
        applyFilters();
      });
    }

    if (resetBtn) resetBtn.addEventListener('click', resetAll);
    if (emptyResetBtn) emptyResetBtn.addEventListener('click', resetAll);

    var nearLabel = nearBtn ? nearBtn.querySelector('[data-near-label]') : null;
    var setNearText = function (text) {
      if (nearLabel) nearLabel.textContent = text;
      else if (nearBtn) nearBtn.textContent = text;
    };

    if (nearBtn) {
      nearBtn.addEventListener('click', function () {
        if (!navigator.geolocation) {
          if (geoBanner && geoLabel) {
            geoLabel.textContent =
              'Location is unavailable in this browser. Pick a city above instead.';
            geoBanner.hidden = false;
            geoBanner.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          }
          return;
        }
        nearBtn.disabled = true;
        setNearText('Locating…');
        navigator.geolocation.getCurrentPosition(
          function (pos) {
            nearBtn.disabled = false;
            setNearText('Sorted near you');
            // Coordinates stay strictly in browser memory — never logged or sent anywhere.
            state.coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
            state.city = 'all';
            track('club_filter_used', { filter_type: 'near_me', value: 'sorted' });
            if (geoBanner && geoLabel) {
              geoLabel.textContent =
                'Sorted closest to your location — coordinates stay in your browser.';
              geoBanner.hidden = false;
            }
            applyFilters();
            if (geoBanner) geoBanner.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          },
          function () {
            nearBtn.disabled = false;
            setNearText('Find clubs near you');
            if (geoBanner && geoLabel) {
              geoLabel.textContent =
                'Could not read your location. Search a city or pick one from the strip above.';
              geoBanner.hidden = false;
              geoBanner.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }
          },
          { timeout: 6000, maximumAge: 300000 },
        );
      });
    }

    if (clearGeoBtn) {
      clearGeoBtn.addEventListener('click', function () {
        state.coords = null;
        setNearText('Find clubs near you');
        if (geoBanner) geoBanner.hidden = true;
        applyFilters();
      });
    }
  }

  /* ————— Insert-Only Supabase Forms (Submit/Claim & Outdated Flags) ————— */
  function postSupabase(table, payload, onDone) {
    var cfg = window.INERTIAL_SITE && window.INERTIAL_SITE.waitlist;
    if (!cfg || !cfg.url || !cfg.anonKey) {
      onDone(true, 'Preview mode: your details look valid and will save when live.');
      return;
    }
    fetch(String(cfg.url).replace(/\/+$/, '') + '/rest/v1/' + table, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: cfg.anonKey,
        Authorization: 'Bearer ' + cfg.anonKey,
        Prefer: 'return=minimal',
      },
      body: JSON.stringify(payload),
    })
      .then(function (res) {
        if (res.ok) onDone(true, 'Received. We verify schedules and add updates weekly.');
        else onDone(false, 'Could not submit right now. Please try again shortly.');
      })
      .catch(function () {
        onDone(false, 'Could not reach the server. Check your connection and try again.');
      });
  }

  var submitForm = document.getElementById('club-submit-form');
  if (submitForm) {
    var selectedThemes = new Set(['beginners', 'free']);
    submitForm.querySelectorAll('[data-submit-tag]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var tag = btn.getAttribute('data-submit-tag');
        if (selectedThemes.has(tag)) selectedThemes.delete(tag);
        else selectedThemes.add(tag);
        btn.setAttribute('aria-pressed', selectedThemes.has(tag) ? 'true' : 'false');
        btn.classList.toggle('is-active', selectedThemes.has(tag));
      });
    });

    submitForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var hp = submitForm.querySelector('input[name="website_hp"]');
      var status = document.getElementById('club-submit-status');
      if (hp && hp.value) {
        if (status) status.textContent = 'Received.';
        return;
      }
      var fd = new FormData(submitForm);
      var payload = {
        submission_type: String(fd.get('submission_type') || 'new'),
        club_name: String(fd.get('club_name') || '').trim(),
        city: String(fd.get('city') || '').trim(),
        country: String(fd.get('country') || '').trim(),
        schedule_text: String(fd.get('schedule_text') || '').trim(),
        meeting_point: String(fd.get('meeting_point') || '').trim(),
        pace_range: String(fd.get('pace_range') || '').trim() || null,
        official_url: String(fd.get('official_url') || '').trim(),
        themes: Array.from(selectedThemes),
        contact_email: String(fd.get('contact_email') || '').trim() || null,
        notes: String(fd.get('notes') || '').trim() || null,
      };
      if (status) status.textContent = 'Sending...';
      postSupabase('club_submissions', payload, function (ok, msg) {
        if (status) status.textContent = msg;
        if (ok) {
          track('club_submitted', { submission_type: payload.submission_type });
          submitForm.reset();
        }
      });
    });
  }

  var flagForm = document.getElementById('club-flag-form');
  if (flagForm) {
    flagForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var hp = flagForm.querySelector('input[name="website_hp"]');
      var status = document.getElementById('club-flag-status');
      if (hp && hp.value) {
        if (status) status.textContent = 'Thanks for flagging.';
        return;
      }
      var fd = new FormData(flagForm);
      var payload = {
        club_slug: String(fd.get('club_slug') || '').trim(),
        city_slug: String(fd.get('city_slug') || '').trim(),
        reason: String(fd.get('reason') || 'schedule_changed'),
        details: String(fd.get('details') || '').trim() || null,
      };
      if (status) status.textContent = 'Sending...';
      postSupabase('club_flags', payload, function (ok, msg) {
        if (status) status.textContent = ok ? 'Thanks — queued for re-verification.' : msg;
        if (ok) {
          track('club_flagged', { club_slug: payload.club_slug, reason: payload.reason });
          flagForm.reset();
        }
      });
    });
  }
})();
