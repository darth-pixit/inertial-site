/*
 * Tool interactivity.
 *
 * Every tool page already contains a complete, correct result in HTML before
 * this file loads — a worked example with real numbers, rendered by the build.
 * This script only recalculates when someone changes an input. With JavaScript
 * off (or on a crawler that does not run it), the page still answers.
 *
 * The maths below is a deliberate second implementation of apps/site/lib. A
 * test (test/client-parity.test.ts) asserts the two agree on the reference
 * values, so a change to one that is not made to the other fails the build
 * rather than shipping a page whose printed example contradicts its widget.
 */
(function () {
  'use strict';

  var KM_PER_MILE = 1.609344;
  var DISTANCES = {
    '5k': 5,
    '10k': 10,
    'half-marathon': 21.0975,
    marathon: 42.195,
  };
  var LABELS = {
    '5k': '5K',
    '10k': '10K',
    'half-marathon': 'half marathon',
    marathon: 'marathon',
  };

  function pad(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function formatDuration(totalSeconds) {
    var s = Math.round(totalSeconds);
    var h = Math.floor(s / 3600);
    var m = Math.floor((s % 3600) / 60);
    var sec = s % 60;
    return h > 0 ? h + ':' + pad(m) + ':' + pad(sec) : m + ':' + pad(sec);
  }

  function parseDuration(text) {
    var parts = String(text)
      .trim()
      .split(/[:.\s-]+/)
      .map(Number);
    if (
      !parts.length ||
      parts.some(function (n) {
        return !isFinite(n);
      })
    )
      return null;
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 1) return parts[0] * 60;
    return null;
  }

  function formatPace(secondsPerKm) {
    return (
      formatDuration(secondsPerKm) + '/km (' + formatDuration(secondsPerKm * KM_PER_MILE) + '/mi)'
    );
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function table(headers, rows, caption) {
    var wrap = el('div', 'table-scroll');
    var t = el('table');
    if (caption) t.appendChild(el('caption', null, caption));
    var thead = el('thead');
    var hr = el('tr');
    headers.forEach(function (h) {
      var th = el('th', null, h);
      th.setAttribute('scope', 'col');
      hr.appendChild(th);
    });
    thead.appendChild(hr);
    t.appendChild(thead);
    var tbody = el('tbody');
    rows.forEach(function (row) {
      var tr = el('tr');
      row.forEach(function (cell) {
        tr.appendChild(el('td', null, cell));
      });
      tbody.appendChild(tr);
    });
    t.appendChild(tbody);
    wrap.appendChild(t);
    return wrap;
  }

  /* ————— pace calculator ————— */

  function paceCalculator(root) {
    var result = root.querySelector('[data-result]');
    var distanceInput = root.querySelector('[name=distance]');
    var timeInput = root.querySelector('[name=time]');

    function update() {
      var km = DISTANCES[distanceInput.value];
      var seconds = parseDuration(timeInput.value);
      if (!km || seconds === null || seconds <= 0) return;
      var perKm = seconds / km;

      result.innerHTML = '';
      result.appendChild(
        el(
          'p',
          'headline',
          formatDuration(seconds) +
            ' for the ' +
            LABELS[distanceInput.value] +
            ' is ' +
            formatPace(perKm) +
            '.',
        ),
      );

      var rows = [];
      var whole = Math.floor(km);
      for (var n = 1; n <= whole; n += 1) {
        rows.push([String(n) + ' km', formatDuration(perKm), formatDuration(perKm * n)]);
      }
      if (km - whole > 0.01) {
        rows.push([
          km.toFixed(3) + ' km',
          formatDuration(perKm * (km - whole)),
          formatDuration(seconds),
        ]);
      }
      result.appendChild(table(['Split', 'Pace', 'Elapsed'], rows, 'Even splits, per kilometre.'));

      var halfway = seconds / 2;
      var negativeFirst = halfway * 1.02;
      result.appendChild(
        el(
          'p',
          null,
          'Halfway on even pace: ' +
            formatDuration(halfway) +
            '. On a 2% negative split, go through halfway at ' +
            formatDuration(negativeFirst) +
            ' and run the second half in ' +
            formatDuration(seconds - negativeFirst) +
            '.',
        ),
      );
    }

    root.addEventListener('input', update);
    root.addEventListener('change', update);
  }

  /* ————— race predictor ————— */

  function riegel(t1, d1, d2, exponent) {
    return t1 * Math.pow(d2 / d1, exponent);
  }

  function vo2AtVelocity(v) {
    return -4.6 + 0.182258 * v + 0.000104 * v * v;
  }

  function fractionOfVo2max(minutes) {
    return (
      0.8 + 0.1894393 * Math.exp(-0.012778 * minutes) + 0.2989558 * Math.exp(-0.1932605 * minutes)
    );
  }

  function vdotFromRace(metres, seconds) {
    var minutes = seconds / 60;
    return vo2AtVelocity(metres / minutes) / fractionOfVo2max(minutes);
  }

  function timeForVdot(vdot, metres) {
    var low = 60;
    var high = 36000;
    for (var i = 0; i < 200; i += 1) {
      var mid = (low + high) / 2;
      var value = vdotFromRace(metres, mid);
      if (Math.abs(value - vdot) < 0.01) return mid;
      if (value > vdot) low = mid;
      else high = mid;
    }
    return (low + high) / 2;
  }

  function cameronFactor(miles) {
    return 13.49681 - 0.048865 * miles + 2.438936 / Math.pow(miles, 0.7905);
  }

  function cameronPredict(t1, m1, m2) {
    var mi1 = m1 / 1609.344;
    var mi2 = m2 / 1609.344;
    return (t1 / mi1) * (cameronFactor(mi1) / cameronFactor(mi2)) * mi2;
  }

  function racePredictor(root) {
    var result = root.querySelector('[data-result]');
    var distanceInput = root.querySelector('[name=distance]');
    var timeInput = root.querySelector('[name=time]');

    function update() {
      var km = DISTANCES[distanceInput.value];
      var seconds = parseDuration(timeInput.value);
      if (!km || seconds === null || seconds <= 0) return;
      var metres = km * 1000;

      var targets = ['5k', '10k', 'half-marathon', 'marathon'];
      var rows = targets.map(function (key) {
        var d2 = DISTANCES[key] * 1000;
        var r = Math.round(riegel(seconds, metres, d2, 1.06));
        var v = Math.round(timeForVdot(vdotFromRace(metres, seconds), d2));
        var c = Math.round(cameronPredict(seconds, metres, d2));
        var lo = Math.min(r, v, c);
        var hi = Math.max(r, v, c);
        return [
          LABELS[key],
          formatDuration(r),
          formatDuration(v),
          formatDuration(c),
          formatDuration(hi - lo),
        ];
      });

      result.innerHTML = '';
      result.appendChild(
        el(
          'p',
          'headline',
          'From ' +
            formatDuration(seconds) +
            ' for the ' +
            LABELS[distanceInput.value] +
            ', VDOT ' +
            vdotFromRace(metres, seconds).toFixed(1) +
            '.',
        ),
      );
      result.appendChild(
        table(
          ['Distance', 'Riegel', 'VDOT', 'Cameron', 'Spread'],
          rows,
          'Three published models, and how far apart they are.',
        ),
      );
    }

    root.addEventListener('input', update);
    root.addEventListener('change', update);
  }

  /* ————— heart-rate zones ————— */

  function heartRateZones(root) {
    var result = root.querySelector('[data-result]');
    var ageInput = root.querySelector('[name=age]');
    var restInput = root.querySelector('[name=resting]');
    var maxInput = root.querySelector('[name=observed]');
    var sexInput = root.querySelector('[name=sex]');

    var BANDS = [
      ['1 — very light', 50, 60],
      ['2 — easy', 60, 70],
      ['3 — moderate', 70, 80],
      ['4 — hard', 80, 90],
      ['5 — maximum', 90, 100],
    ];

    function update() {
      var age = Number(ageInput.value);
      if (!isFinite(age) || age < 10 || age > 100) return;
      var resting = Number(restInput.value) || null;
      var observed = Number(maxInput.value) || null;
      var female = sexInput && sexInput.value === 'female';

      var estimates = [
        ['220 − age', 220 - age],
        ['Tanaka (208 − 0.7 × age)', 208 - 0.7 * age],
        ['Gellish (207 − 0.7 × age)', 207 - 0.7 * age],
        ['Nes (211 − 0.64 × age)', 211 - 0.64 * age],
      ];
      if (female) estimates.push(['Gulati, women (206 − 0.88 × age)', 206 - 0.88 * age]);

      var values = estimates.map(function (e) {
        return e[1];
      });
      var spread = Math.max.apply(null, values) - Math.min.apply(null, values);
      var max = observed || 208 - 0.7 * age;

      result.innerHTML = '';
      result.appendChild(
        el(
          'p',
          'headline',
          observed
            ? 'Using your observed max of ' + observed + ' bpm.'
            : 'No observed max entered, so these zones use Tanaka: ' +
                Math.round(208 - 0.7 * age) +
                ' bpm. The formulas below disagree by ' +
                spread.toFixed(1) +
                ' bpm at your age.',
        ),
      );
      result.appendChild(
        table(
          ['Method', 'Estimated max (bpm)'],
          estimates.map(function (e) {
            return [e[0], String(Math.round(e[1]))];
          }),
          'Five ways to guess one number.',
        ),
      );
      result.appendChild(
        table(
          ['Zone', '% of max', 'bpm'],
          BANDS.map(function (b) {
            return [
              b[0],
              b[1] + '–' + b[2] + '%',
              Math.round((b[1] / 100) * max) + '–' + Math.round((b[2] / 100) * max),
            ];
          }),
          'Percent-of-max zones — what most watches ship with.',
        ),
      );
      if (resting) {
        result.appendChild(
          table(
            ['Zone', '% of reserve', 'bpm'],
            BANDS.map(function (b) {
              return [
                b[0],
                b[1] + '–' + b[2] + '%',
                Math.round(resting + (b[1] / 100) * (max - resting)) +
                  '–' +
                  Math.round(resting + (b[2] / 100) * (max - resting)),
              ];
            }),
            'Karvonen zones, using your resting heart rate of ' + resting + ' bpm.',
          ),
        );
      }
    }

    root.addEventListener('input', update);
    root.addEventListener('change', update);
  }

  /* ————— 2026 running year in review generator ————— */

  var EVEREST_M = 8849;
  var MARATHON_KM = 42.195;
  var FEET_PER_METRE = 3.28084;
  var MONTH_LABELS = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  var MONTH_INDEX = {
    jan: 0,
    feb: 1,
    mar: 2,
    apr: 3,
    may: 4,
    jun: 5,
    jul: 6,
    aug: 7,
    sep: 8,
    oct: 9,
    nov: 10,
    dec: 11,
  };
  var INDIA_TRIPS = [
    { from: 'Chennai', to: 'Mahabalipuram', routeKm: 55 },
    { from: 'Delhi', to: 'Meerut', routeKm: 75 },
    { from: 'Bengaluru', to: 'Mysuru', routeKm: 145 },
    { from: 'Mumbai', to: 'Pune', routeKm: 150 },
    { from: 'Delhi', to: 'Agra', routeKm: 230 },
    { from: 'Delhi', to: 'Jaipur', routeKm: 270 },
    { from: 'Delhi', to: 'Lucknow', routeKm: 550 },
    { from: 'Delhi', to: 'Ahmedabad', routeKm: 940 },
    { from: 'Delhi', to: 'Mumbai', routeKm: 1400 },
    { from: 'Delhi', to: 'Bengaluru', routeKm: 2150 },
    { from: 'Kashmir', to: 'Kanyakumari', routeKm: 3700 },
  ];
  var GLOBAL_TRIPS = [
    { from: 'London', to: 'Brighton', routeKm: 85 },
    { from: 'New York', to: 'Philadelphia', routeKm: 150 },
    { from: 'Paris', to: 'Amsterdam', routeKm: 500 },
    { from: 'San Francisco', to: 'Los Angeles', routeKm: 615 },
    { from: 'London', to: 'Edinburgh', routeKm: 650 },
    { from: 'New York', to: 'Chicago', routeKm: 1270 },
    { from: 'Los Angeles', to: 'New York', routeKm: 4500 },
  ];

  function pickOverlandTrip(totalKm, region) {
    var list = region === 'india' ? INDIA_TRIPS : GLOBAL_TRIPS;
    var best = null;
    var next = null;
    for (var i = 0; i < list.length; i += 1) {
      var trip = list[i];
      if (trip.routeKm <= totalKm) {
        if (!best || trip.routeKm > best.routeKm) best = trip;
      } else if (!next || trip.routeKm < next.routeKm) {
        next = trip;
      }
    }
    return { best: best, next: next };
  }

  function everestMultiple(elevationM) {
    if (!isFinite(elevationM) || elevationM <= 0) return 0;
    return elevationM / EVEREST_M;
  }

  function summarizeYearTotals(opts) {
    var safeKm = Math.max(0, Number(opts.distanceKm) || 0);
    var safeRuns = Math.max(0, Math.round(Number(opts.runs) || 0));
    var safeSec = Math.max(0, Number(opts.movingSec) || 0);
    var safeElevM = Math.max(0, Number(opts.elevationM) || 0);
    var safeLongestKm = Math.max(0, Number(opts.longestRunKm) || 0);
    var region = opts.region || 'global';
    var year = opts.year !== undefined ? opts.year : 2026;

    var distanceMi = safeKm / KM_PER_MILE;
    var avgRunKm = safeRuns > 0 ? safeKm / safeRuns : 0;
    var avgRunMi = avgRunKm / KM_PER_MILE;
    var avgPaceSecPerKm = safeKm > 0 && safeSec > 0 ? safeSec / safeKm : 0;
    var marathons = safeKm / MARATHON_KM;
    var everests = everestMultiple(safeElevM);
    var elevationFt = safeElevM * FEET_PER_METRE;
    var picked = pickOverlandTrip(safeKm, region);
    var activeDays =
      opts.activeDays !== undefined && opts.activeDays !== null
        ? opts.activeDays
        : Math.min(365, safeRuns);

    return {
      year: year,
      distanceKm: safeKm,
      distanceMi: distanceMi,
      runs: safeRuns,
      movingSec: safeSec,
      elevationM: safeElevM,
      elevationFt: elevationFt,
      longestRunKm: safeLongestKm,
      longestRunMi: safeLongestKm / KM_PER_MILE,
      avgRunKm: avgRunKm,
      avgRunMi: avgRunMi,
      avgPaceSecPerKm: avgPaceSecPerKm,
      marathons: marathons,
      everests: everests,
      trip: picked.best,
      nextTrip: picked.next,
      activeDays: activeDays,
      longestStreakDays: opts.longestStreakDays || null,
    };
  }

  function parseCsvLine(line) {
    var out = [];
    var cur = '';
    var inQuotes = false;
    for (var i = 0; i < line.length; i += 1) {
      var ch = line[i];
      if (inQuotes) {
        if (ch === '"' && line[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          cur += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        out.push(cur);
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur);
    return out;
  }

  function parseCsvNumber(raw) {
    if (raw === undefined || raw === null) return NaN;
    var cleaned = String(raw).replace(/,/g, '').trim();
    if (!cleaned || cleaned === '--') return NaN;
    return Number(cleaned);
  }

  function parseCsvDuration(raw) {
    if (raw === undefined || raw === null) return 0;
    var text = String(raw).trim();
    if (!text || text === '--') return 0;
    if (/^\d+(\.\d+)?$/.test(text)) return Number(text);
    var parts = text.split(':').map(Number);
    if (
      parts.some(function (n) {
        return !isFinite(n);
      })
    )
      return 0;
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    return 0;
  }

  function parseCsvDate(raw) {
    if (!raw) return null;
    var text = String(raw).trim();
    var iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(text);
    if (iso) {
      return { year: Number(iso[1]), month: Number(iso[2]) - 1, day: Number(iso[3]) };
    }
    var mdy = /^([A-Za-z]{3})[a-z]*\s+(\d{1,2}),\s*(\d{4})/.exec(text);
    if (mdy && MONTH_INDEX[mdy[1].toLowerCase()] !== undefined) {
      return {
        year: Number(mdy[3]),
        month: MONTH_INDEX[mdy[1].toLowerCase()],
        day: Number(mdy[2]),
      };
    }
    var dmy = /^(\d{1,2})\s+([A-Za-z]{3})[a-z]*\s+(\d{4})/.exec(text);
    if (dmy && MONTH_INDEX[dmy[2].toLowerCase()] !== undefined) {
      return {
        year: Number(dmy[3]),
        month: MONTH_INDEX[dmy[2].toLowerCase()],
        day: Number(dmy[1]),
      };
    }
    var parsed = new Date(text);
    if (!isNaN(parsed.getTime())) {
      return {
        year: parsed.getUTCFullYear(),
        month: parsed.getUTCMonth(),
        day: parsed.getUTCDate(),
      };
    }
    return null;
  }

  function isRunActivity(raw) {
    var lower = String(raw || '')
      .trim()
      .toLowerCase();
    return lower.indexOf('run') !== -1;
  }

  function computeLongestStreak(dayKeys) {
    var keys = Object.keys(dayKeys).sort();
    if (!keys.length) return 0;
    var best = 1;
    var current = 1;
    for (var i = 1; i < keys.length; i += 1) {
      var prev = Date.parse(keys[i - 1] + 'T00:00:00Z');
      var next = Date.parse(keys[i] + 'T00:00:00Z');
      if (Math.round((next - prev) / 86400000) === 1) {
        current += 1;
        if (current > best) best = current;
      } else {
        current = 1;
      }
    }
    return best;
  }

  function parseActivityCsv(csvText, opts) {
    var o = opts || {};
    var year = o.year !== undefined ? o.year : 2026;
    var garminUnit = o.garminUnit || 'km';
    var lines = String(csvText || '')
      .replace(/^\uFEFF/, '')
      .split(/\r?\n/)
      .filter(function (l) {
        return l.trim().length > 0;
      });
    if (lines.length < 2) {
      return { ok: false, error: 'CSV file needs a header row and at least one activity row.' };
    }
    var headers = parseCsvLine(lines[0]).map(function (h) {
      return h.trim().toLowerCase();
    });
    function findCol(names) {
      for (var i = 0; i < names.length; i += 1) {
        var idx = headers.indexOf(names[i]);
        if (idx !== -1) return idx;
      }
      return -1;
    }
    var dateCol = findCol(['activity date', 'date', 'start time']);
    var typeCol = findCol(['activity type', 'type', 'sport']);
    var distCol = findCol(['distance']);
    var timeCol = findCol(['moving time', 'time', 'elapsed time', 'duration']);
    var elevCol = findCol(['elevation gain', 'total ascent', 'elev gain', 'elevation']);
    var titleCol = findCol(['activity name', 'title', 'name']);

    if (dateCol === -1 || distCol === -1) {
      return {
        ok: false,
        error:
          'Could not find Date and Distance columns. Pick activities.csv from Strava or Activities.csv from Garmin Connect.',
      };
    }

    var isStrava = headers.indexOf('activity date') !== -1 || headers.indexOf('activity id') !== -1;
    var isGarmin = headers.indexOf('total ascent') !== -1 || headers.indexOf('avg hr') !== -1;
    var source = isStrava ? 'strava' : isGarmin ? 'garmin' : 'csv';

    var months = MONTH_LABELS.map(function (label) {
      return { label: label, km: 0, runs: 0 };
    });
    var dayKeys = {};
    var totalKm = 0;
    var totalSec = 0;
    var totalElevM = 0;
    var runs = 0;
    var longestRunKm = 0;
    var longestRunTitle = '';
    var skippedNonRun = 0;
    var skippedOtherYear = 0;

    for (var i = 1; i < lines.length; i += 1) {
      var cells = parseCsvLine(lines[i]);
      var date = parseCsvDate(cells[dateCol]);
      if (!date) continue;
      if (year !== 'all' && date.year !== Number(year)) {
        skippedOtherYear += 1;
        continue;
      }
      if (typeCol !== -1 && !isRunActivity(cells[typeCol])) {
        skippedNonRun += 1;
        continue;
      }
      var rawDist = parseCsvNumber(cells[distCol]);
      if (!isFinite(rawDist) || rawDist <= 0) continue;

      var km = rawDist;
      if (source === 'garmin' && garminUnit === 'mi') km = rawDist * KM_PER_MILE;
      else if (source === 'strava' && rawDist > 250) km = rawDist / 1000;

      var sec = timeCol !== -1 ? parseCsvDuration(cells[timeCol]) : 0;
      var elevM = elevCol !== -1 ? parseCsvNumber(cells[elevCol]) : 0;
      if (!isFinite(elevM) || elevM < 0) elevM = 0;
      if (source === 'garmin' && garminUnit === 'mi') elevM = elevM / FEET_PER_METRE;

      totalKm += km;
      totalSec += sec;
      totalElevM += elevM;
      runs += 1;
      if (km > longestRunKm) {
        longestRunKm = km;
        longestRunTitle = titleCol !== -1 ? String(cells[titleCol] || '').trim() : '';
      }
      if (date.month >= 0 && date.month < 12) {
        months[date.month].km += km;
        months[date.month].runs += 1;
      }
      dayKeys[date.year + '-' + pad(date.month + 1) + '-' + pad(date.day)] = true;
    }

    var biggestMonth = months[0];
    for (var m = 1; m < months.length; m += 1) {
      if (months[m].km > biggestMonth.km) biggestMonth = months[m];
    }

    return {
      ok: true,
      source: source,
      year: year,
      runs: runs,
      distanceKm: totalKm,
      movingSec: totalSec,
      elevationM: totalElevM,
      longestRunKm: longestRunKm,
      longestRunTitle: longestRunTitle,
      activeDays: Object.keys(dayKeys).length,
      longestStreakDays: computeLongestStreak(dayKeys),
      months: months,
      biggestMonth: biggestMonth.km > 0 ? biggestMonth : null,
      skippedNonRun: skippedNonRun,
      skippedOtherYear: skippedOtherYear,
    };
  }

  function renderYearCard(canvas, state, scaleFactor) {
    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    var W = canvas.width;
    var H = canvas.height;
    var s = scaleFactor || W / 540;
    var sum = state.summary;
    var style = state.style || 'poster';
    var name = (state.runnerName || '').trim();
    var yearLabel = sum.year === 'all' ? 'ALL-TIME' : String(sum.year);
    var hours = Math.floor(sum.movingSec / 3600);
    var mins = Math.round((sum.movingSec % 3600) / 60);

    ctx.save();
    // Base canvas background
    if (style === 'receipt') {
      ctx.fillStyle = '#f5f2e8';
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(20, 24, 28, 0.14)';
      ctx.lineWidth = 2 * s;
      ctx.setLineDash([8 * s, 6 * s]);
      ctx.strokeRect(24 * s, 24 * s, W - 48 * s, H - 48 * s);
      ctx.setLineDash([]);
    } else {
      var grad = ctx.createRadialGradient(W * 0.5, H * 0.08, 10 * s, W * 0.5, H * 0.35, H * 0.8);
      grad.addColorStop(0, '#103c36');
      grad.addColorStop(0.55, '#0b141a');
      grad.addColorStop(1, '#080c10');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      // Subtle architectural grid
      ctx.strokeStyle = 'rgba(245, 247, 246, 0.045)';
      ctx.lineWidth = 1 * s;
      for (var gx = 45 * s; gx < W; gx += 45 * s) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, H);
        ctx.stroke();
      }
      for (var gy = 45 * s; gy < H; gy += 45 * s) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(W, gy);
        ctx.stroke();
      }
    }

    var fg = style === 'receipt' ? '#14181c' : '#f5f7f6';
    var dim = style === 'receipt' ? 'rgba(20,24,28,0.62)' : 'rgba(245,247,246,0.68)';
    var accent = style === 'receipt' ? '#0b5f54' : '#2dd4bf';
    var lineCol = style === 'receipt' ? 'rgba(20,24,28,0.18)' : 'rgba(245,247,246,0.15)';

    // Strobe dots mark + kicker
    var dotColors =
      style === 'receipt'
        ? ['#a7d4cb', '#6fb7aa', '#389789', '#0b5f54']
        : ['#cde3dd', '#97c6bc', '#55a194', '#2dd4bf'];
    for (var d = 0; d < 4; d += 1) {
      ctx.fillStyle = dotColors[d];
      ctx.beginPath();
      ctx.arc((44 + d * 12) * s, (64 - d * 4) * s, 4.5 * s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = accent;
    ctx.font = '700 ' + 14 * s + 'px "Space Grotesk", system-ui, sans-serif';
    ctx.fillText('YEAR IN MOTION · ' + yearLabel, 102 * s, 63 * s);

    if (name) {
      ctx.fillStyle = dim;
      ctx.font = '500 ' + 16 * s + 'px "Space Grotesk", system-ui, sans-serif';
      ctx.fillText(name.toUpperCase(), 42 * s, 104 * s);
    }

    if (style === 'poster') {
      ctx.fillStyle = fg;
      ctx.font = '700 ' + 88 * s + 'px "Space Grotesk", system-ui, sans-serif';
      ctx.fillText(Math.round(sum.distanceKm).toLocaleString('en-US'), 40 * s, 212 * s);
      ctx.fillStyle = accent;
      ctx.font = '700 ' + 24 * s + 'px "Space Grotesk", system-ui, sans-serif';
      ctx.fillText('KILOMETRES  ·  ' + sum.distanceMi.toFixed(1) + ' MI', 42 * s, 250 * s);

      // 4 key stat tiles
      var tiles = [
        ['RUNS LOGGED', String(sum.runs)],
        ['MOVING TIME', hours + 'h ' + pad(mins) + 'm'],
        ['AVG PACE', sum.avgPaceSecPerKm > 0 ? formatDuration(sum.avgPaceSecPerKm) + '/km' : '—'],
        ['CLIMB GAIN', Math.round(sum.elevationM).toLocaleString('en-US') + ' m'],
      ];
      for (var t = 0; t < tiles.length; t += 1) {
        var col = t % 2;
        var row = Math.floor(t / 2);
        var tx = (40 + col * 238) * s;
        var ty = (290 + row * 116) * s;
        ctx.fillStyle = 'rgba(245, 247, 246, 0.05)';
        ctx.fillRect(tx, ty, 222 * s, 98 * s);
        ctx.strokeStyle = lineCol;
        ctx.lineWidth = 1 * s;
        ctx.strokeRect(tx, ty, 222 * s, 98 * s);
        ctx.fillStyle = dim;
        ctx.font = '600 ' + 12 * s + 'px "Space Grotesk", system-ui, sans-serif';
        ctx.fillText(tiles[t][0], tx + 16 * s, ty + 30 * s);
        ctx.fillStyle = fg;
        ctx.font = '700 ' + 30 * s + 'px "Space Grotesk", system-ui, sans-serif';
        ctx.fillText(tiles[t][1], tx + 16 * s, ty + 74 * s);
      }

      // Monthly bar chart
      ctx.fillStyle = dim;
      ctx.font = '600 ' + 12 * s + 'px "Space Grotesk", system-ui, sans-serif';
      ctx.fillText('MONTHLY DISTANCE', 42 * s, 560 * s);
      var months = state.months || [];
      var maxKm = 1;
      for (var mi = 0; mi < months.length; mi += 1) {
        if (months[mi].km > maxKm) maxKm = months[mi].km;
      }
      var chartTop = 582 * s;
      var chartH = 148 * s;
      var barW = 28 * s;
      var gap = 10.5 * s;
      for (var mb = 0; mb < 12; mb += 1) {
        var mVal = months[mb] ? months[mb].km : sum.distanceKm / 12;
        var h = Math.max(6 * s, (mVal / maxKm) * chartH);
        var bx = 42 * s + mb * (barW + gap);
        var by = chartTop + (chartH - h);
        ctx.fillStyle = mVal === maxKm ? '#2dd4bf' : 'rgba(45, 212, 191, 0.38)';
        ctx.fillRect(bx, by, barW, h);
        ctx.fillStyle = dim;
        ctx.font = '600 ' + 10 * s + 'px "Space Grotesk", system-ui, sans-serif';
        ctx.fillText(MONTH_LABELS[mb][0], bx + 9 * s, chartTop + chartH + 20 * s);
      }

      // Trip & Everest strip
      ctx.strokeStyle = lineCol;
      ctx.beginPath();
      ctx.moveTo(42 * s, 774 * s);
      ctx.lineTo(W - 42 * s, 774 * s);
      ctx.stroke();
      ctx.fillStyle = fg;
      ctx.font = '600 ' + 18 * s + 'px "Space Grotesk", system-ui, sans-serif';
      var tripLine = sum.trip
        ? sum.trip.from + ' → ' + sum.trip.to + ' (' + sum.trip.routeKm + ' km)'
        : sum.marathons.toFixed(1) + ' marathons covered';
      ctx.fillText(tripLine, 42 * s, 814 * s);
      ctx.fillStyle = dim;
      ctx.font = '500 ' + 15 * s + 'px "Space Grotesk", system-ui, sans-serif';
      ctx.fillText(
        sum.everests.toFixed(2) +
          '× Mt. Everest climbed · Longest run ' +
          sum.longestRunKm.toFixed(1) +
          ' km',
        42 * s,
        844 * s,
      );
    } else if (style === 'receipt') {
      ctx.fillStyle = fg;
      ctx.font = '700 ' + 32 * s + 'px ui-monospace, Menlo, monospace';
      ctx.fillText('RUNNING RECEIPT', 44 * s, 166 * s);
      ctx.fillStyle = dim;
      ctx.font = '500 ' + 14 * s + 'px ui-monospace, Menlo, monospace';
      ctx.fillText('ITEMISED SUMMARY · ' + yearLabel, 44 * s, 194 * s);

      var rows = [
        ['DISTANCE (KM)', sum.distanceKm.toFixed(1) + ' km'],
        ['DISTANCE (MI)', sum.distanceMi.toFixed(1) + ' mi'],
        ['TOTAL RUNS', String(sum.runs)],
        ['ACTIVE DAYS', String(sum.activeDays) + ' / 365'],
        ['MOVING TIME', hours + 'h ' + pad(mins) + 'm'],
        ['AVG PACE', sum.avgPaceSecPerKm > 0 ? formatDuration(sum.avgPaceSecPerKm) + '/km' : '—'],
        ['ELEVATION', Math.round(sum.elevationM).toLocaleString('en-US') + ' m'],
        ['EVEREST RATIO', sum.everests.toFixed(2) + 'x'],
        ['LONGEST RUN', sum.longestRunKm.toFixed(1) + ' km'],
        ['MARATHONS', sum.marathons.toFixed(1) + 'x'],
      ];
      if (sum.longestStreakDays) {
        rows.push(['BEST STREAK', sum.longestStreakDays + ' days']);
      }
      var ry = 244 * s;
      ctx.font = '600 ' + 16 * s + 'px ui-monospace, Menlo, monospace';
      for (var ri = 0; ri < rows.length; ri += 1) {
        ctx.fillStyle = dim;
        ctx.fillText(rows[ri][0], 44 * s, ry);
        ctx.fillStyle = fg;
        var valW = ctx.measureText(rows[ri][1]).width;
        ctx.fillText(rows[ri][1], W - 44 * s - valW, ry);
        ctx.strokeStyle = lineCol;
        ctx.beginPath();
        ctx.moveTo(44 * s, ry + 14 * s);
        ctx.lineTo(W - 44 * s, ry + 14 * s);
        ctx.stroke();
        ry += 48 * s;
      }
      ctx.fillStyle = accent;
      ctx.font = '700 ' + 18 * s + 'px ui-monospace, Menlo, monospace';
      ctx.fillText('PAID IN FULL · ZERO ADS', 44 * s, 836 * s);
    } else {
      // Everest & Trip keepsake
      ctx.fillStyle = dim;
      ctx.font = '600 ' + 14 * s + 'px "Space Grotesk", system-ui, sans-serif';
      ctx.fillText('VERTICAL CLIMB', 42 * s, 168 * s);
      ctx.fillStyle = fg;
      ctx.font = '700 ' + 72 * s + 'px "Space Grotesk", system-ui, sans-serif';
      ctx.fillText(sum.everests.toFixed(2) + '×', 40 * s, 250 * s);
      ctx.fillStyle = accent;
      ctx.font = '700 ' + 22 * s + 'px "Space Grotesk", system-ui, sans-serif';
      ctx.fillText(
        'MT. EVEREST (' + Math.round(sum.elevationM).toLocaleString('en-US') + ' m)',
        42 * s,
        288 * s,
      );

      // Mountain silhouette
      ctx.beginPath();
      ctx.moveTo(40 * s, 500 * s);
      ctx.lineTo(190 * s, 355 * s);
      ctx.lineTo(270 * s, 420 * s);
      ctx.lineTo(380 * s, 326 * s);
      ctx.lineTo(500 * s, 500 * s);
      ctx.closePath();
      ctx.fillStyle = 'rgba(45, 212, 191, 0.16)';
      ctx.fill();
      ctx.strokeStyle = '#2dd4bf';
      ctx.lineWidth = 2.5 * s;
      ctx.stroke();

      // Overland trip card
      ctx.fillStyle = 'rgba(245, 247, 246, 0.05)';
      ctx.fillRect(40 * s, 548 * s, W - 80 * s, 256 * s);
      ctx.strokeStyle = lineCol;
      ctx.lineWidth = 1.2 * s;
      ctx.strokeRect(40 * s, 548 * s, W - 80 * s, 256 * s);
      ctx.fillStyle = dim;
      ctx.font = '600 ' + 13 * s + 'px "Space Grotesk", system-ui, sans-serif';
      ctx.fillText('OVERLAND EQUIVALENT', 62 * s, 588 * s);
      ctx.fillStyle = fg;
      ctx.font = '700 ' + 32 * s + 'px "Space Grotesk", system-ui, sans-serif';
      if (sum.trip) {
        ctx.fillText(sum.trip.from + ' →', 62 * s, 640 * s);
        ctx.fillText(sum.trip.to, 62 * s, 682 * s);
        ctx.fillStyle = accent;
        ctx.font = '600 ' + 18 * s + 'px "Space Grotesk", system-ui, sans-serif';
        ctx.fillText(
          sum.trip.routeKm + ' km route covered inside ' + Math.round(sum.distanceKm) + ' km',
          62 * s,
          726 * s,
        );
      } else {
        ctx.fillText(Math.round(sum.distanceKm) + ' km on foot', 62 * s, 650 * s);
      }
      ctx.fillStyle = dim;
      ctx.font = '500 ' + 15 * s + 'px "Space Grotesk", system-ui, sans-serif';
      ctx.fillText(
        sum.runs +
          ' runs · ' +
          sum.marathons.toFixed(1) +
          ' marathons · ' +
          hours +
          'h ' +
          pad(mins) +
          'm',
        62 * s,
        772 * s,
      );
    }

    // Footer stamp
    ctx.fillStyle = dim;
    ctx.font = '600 ' + 13 * s + 'px "Space Grotesk", system-ui, sans-serif';
    ctx.fillText('INERTIAL.RUN/YEAR', 42 * s, H - 38 * s);
    var rightTag = 'GET ALL 26 CARDS IN THE APP';
    var rightW = ctx.measureText(rightTag).width;
    ctx.fillStyle = accent;
    ctx.fillText(rightTag, W - 42 * s - rightW, H - 38 * s);
    ctx.restore();
  }

  function yearInReview(root) {
    var result = root.querySelector('[data-result]');
    var canvas = root.querySelector('[data-yr-canvas]');
    var statusEl = root.querySelector('[data-yr-status]');
    var tabs = root.querySelectorAll('[data-yr-mode]');
    var panes = root.querySelectorAll('[data-yr-pane]');
    var styleBtns = root.querySelectorAll('[data-yr-style]');
    var downloadBtn = root.querySelector('[data-yr-download]');
    var fileInput = root.querySelector('[name=csvfile]');
    var dropzone = root.querySelector('[data-yr-dropzone]');

    var state = {
      mode: 'csv',
      style: 'poster',
      csvText: null,
      runnerName: '',
      months: [
        { label: 'Jan', km: 96, runs: 13 },
        { label: 'Feb', km: 88, runs: 11 },
        { label: 'Mar', km: 104, runs: 13 },
        { label: 'Apr', km: 92, runs: 12 },
        { label: 'May', km: 84, runs: 11 },
        { label: 'Jun', km: 78, runs: 10 },
        { label: 'Jul', km: 86, runs: 11 },
        { label: 'Aug', km: 98, runs: 13 },
        { label: 'Sep', km: 110, runs: 14 },
        { label: 'Oct', km: 122, runs: 15 },
        { label: 'Nov', km: 108, runs: 14 },
        { label: 'Dec', km: 76, runs: 11 },
      ],
      summary: summarizeYearTotals({
        distanceKm: 1142,
        runs: 148,
        movingSec: 108 * 3600 + 12 * 60,
        elevationM: 14280,
        longestRunKm: 32.4,
        activeDays: 144,
        longestStreakDays: 11,
        region: 'india',
        year: 2026,
      }),
    };

    function track(eventName, props) {
      if (typeof window.inertialTrack === 'function') {
        window.inertialTrack(eventName, props);
      }
    }

    function paint() {
      if (canvas) renderYearCard(canvas, state, 1);
      var sum = state.summary;
      var hours = Math.floor(sum.movingSec / 3600);
      var mins = Math.round((sum.movingSec % 3600) / 60);
      var tripText = sum.trip
        ? sum.trip.from +
          ' to ' +
          sum.trip.to +
          ' (' +
          sum.trip.routeKm +
          ' km / ' +
          (sum.trip.routeKm / KM_PER_MILE).toFixed(0) +
          ' mi)'
        : 'First 50 km milestone ahead';

      var rows = [
        [
          'Total distance',
          sum.distanceKm.toFixed(1) + ' km (' + sum.distanceMi.toFixed(1) + ' mi)',
        ],
        ['Runs logged', sum.runs + ' runs (' + sum.activeDays + ' active days)'],
        ['Moving time', hours + 'h ' + pad(mins) + 'm'],
        ['Average pace', sum.avgPaceSecPerKm > 0 ? formatPace(sum.avgPaceSecPerKm) : '—'],
        [
          'Elevation gain',
          Math.round(sum.elevationM).toLocaleString('en-US') +
            ' m (' +
            Math.round(sum.elevationFt).toLocaleString('en-US') +
            ' ft · ' +
            sum.everests.toFixed(2) +
            '× Mt. Everest)',
        ],
        [
          'Longest run',
          sum.longestRunKm.toFixed(1) + ' km (' + sum.longestRunMi.toFixed(1) + ' mi)',
        ],
        ['Marathon equivalents', sum.marathons.toFixed(1) + ' marathons'],
        ['Overland trip match', tripText],
      ];
      if (sum.longestStreakDays) {
        rows.push(['Longest run streak', sum.longestStreakDays + ' days']);
      }

      result.innerHTML = '';
      result.appendChild(
        el(
          'p',
          'headline',
          (sum.year === 'all' ? 'All-time' : sum.year) +
            ' recap: ' +
            sum.distanceKm.toFixed(1) +
            ' km (' +
            sum.distanceMi.toFixed(1) +
            ' mi) across ' +
            sum.runs +
            ' runs — ' +
            sum.everests.toFixed(2) +
            '× Mt. Everest and ' +
            tripText +
            '.',
        ),
      );
      result.appendChild(
        table(
          ['Metric', 'Value'],
          rows,
          'Computed locally in this browser tab using Inertial Year in Motion formulas.',
        ),
      );
      if (state.months && state.months.length === 12) {
        result.appendChild(
          table(
            ['Month', 'Distance (km)', 'Distance (mi)', 'Runs'],
            state.months.map(function (m) {
              return [
                m.label,
                m.km.toFixed(1) + ' km',
                (m.km / KM_PER_MILE).toFixed(1) + ' mi',
                String(m.runs),
              ];
            }),
            'Monthly distance breakdown.',
          ),
        );
      }
    }

    function recomputeManual() {
      var unit = root.querySelector('[name=unit]').value;
      var dist = Number(root.querySelector('[name=distance]').value) || 0;
      var runs = Number(root.querySelector('[name=runs]').value) || 0;
      var hrs = Number(root.querySelector('[name=hours]').value) || 0;
      var elev = Number(root.querySelector('[name=elevation]').value) || 0;
      var longest = Number(root.querySelector('[name=longest]').value) || 0;
      var region = root.querySelector('[name=region]').value;
      state.runnerName = root.querySelector('[name=runnerName]').value || '';

      var distKm = unit === 'mi' ? dist * KM_PER_MILE : dist;
      var elevM = unit === 'mi' ? elev / FEET_PER_METRE : elev;
      var longestKm = unit === 'mi' ? longest * KM_PER_MILE : longest;

      state.months = MONTH_LABELS.map(function (label) {
        return { label: label, km: distKm / 12, runs: Math.round(runs / 12) };
      });
      state.summary = summarizeYearTotals({
        distanceKm: distKm,
        runs: runs,
        movingSec: hrs * 3600,
        elevationM: elevM,
        longestRunKm: longestKm,
        region: region,
        year: 2026,
      });
      paint();
    }

    function recomputeCsv() {
      if (!state.csvText) return;
      var year = root.querySelector('[name=csvYear]').value;
      var garminUnit = root.querySelector('[name=garminUnit]').value;
      var region = root.querySelector('[name=csvRegion]').value;
      state.runnerName = root.querySelector('[name=csvName]').value || '';

      var parsed = parseActivityCsv(state.csvText, {
        year: year === 'all' ? 'all' : Number(year),
        garminUnit: garminUnit,
      });
      if (!parsed.ok) {
        if (statusEl) statusEl.textContent = parsed.error;
        return;
      }
      if (parsed.runs === 0) {
        if (statusEl) {
          statusEl.textContent =
            'Parsed ' +
            parsed.source.toUpperCase() +
            ' CSV, but found 0 runs for ' +
            year +
            '. Try switching Year to "All years" or "2025".';
        }
        return;
      }
      state.months = parsed.months;
      state.summary = summarizeYearTotals({
        distanceKm: parsed.distanceKm,
        runs: parsed.runs,
        movingSec: parsed.movingSec,
        elevationM: parsed.elevationM,
        longestRunKm: parsed.longestRunKm,
        activeDays: parsed.activeDays,
        longestStreakDays: parsed.longestStreakDays,
        region: region,
        year: parsed.year,
      });
      if (statusEl) {
        statusEl.textContent =
          'Loaded ' +
          parsed.runs +
          ' runs from your ' +
          parsed.source.toUpperCase() +
          ' CSV (' +
          parsed.skippedNonRun +
          ' non-run rows skipped, ' +
          parsed.skippedOtherYear +
          ' other-year rows skipped). Zero data left your device.';
      }
      paint();
      track('web_year_tool_csv_parsed', { source: parsed.source, year: String(year) });
    }

    function handleFile(file) {
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        state.csvText = String(reader.result || '');
        recomputeCsv();
      };
      reader.readAsText(file);
    }

    tabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        var nextMode = tab.getAttribute('data-yr-mode');
        state.mode = nextMode;
        tabs.forEach(function (t) {
          var active = t === tab;
          t.classList.toggle('active', active);
          t.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        panes.forEach(function (p) {
          p.hidden = p.getAttribute('data-yr-pane') !== nextMode;
        });
        if (nextMode === 'manual') recomputeManual();
        else if (state.csvText) recomputeCsv();
      });
    });

    styleBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.style = btn.getAttribute('data-yr-style');
        styleBtns.forEach(function (b) {
          b.classList.toggle('active', b === btn);
        });
        if (canvas) renderYearCard(canvas, state, 1);
      });
    });

    if (fileInput) {
      fileInput.addEventListener('change', function () {
        if (fileInput.files && fileInput.files[0]) handleFile(fileInput.files[0]);
      });
    }

    if (dropzone) {
      dropzone.addEventListener('dragover', function (e) {
        e.preventDefault();
        dropzone.classList.add('dragging');
      });
      dropzone.addEventListener('dragleave', function () {
        dropzone.classList.remove('dragging');
      });
      dropzone.addEventListener('drop', function (e) {
        e.preventDefault();
        dropzone.classList.remove('dragging');
        if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
          handleFile(e.dataTransfer.files[0]);
        }
      });
    }

    root.addEventListener('input', function (e) {
      var n = e.target && e.target.name;
      if (!n || n === 'csvfile') return;
      if (n === 'csvYear' || n === 'garminUnit' || n === 'csvRegion' || n === 'csvName') {
        state.runnerName = root.querySelector('[name=csvName]').value || '';
        if (state.csvText) recomputeCsv();
        else paint();
      } else if (state.mode === 'manual') {
        recomputeManual();
      }
    });
    root.addEventListener('change', function (e) {
      var n = e.target && e.target.name;
      if (!n || n === 'csvfile') return;
      if (n === 'csvYear' || n === 'garminUnit' || n === 'csvRegion') {
        if (state.csvText) recomputeCsv();
        else {
          state.summary = summarizeYearTotals({
            distanceKm: state.summary.distanceKm,
            runs: state.summary.runs,
            movingSec: state.summary.movingSec,
            elevationM: state.summary.elevationM,
            longestRunKm: state.summary.longestRunKm,
            activeDays: state.summary.activeDays,
            longestStreakDays: state.summary.longestStreakDays,
            region: root.querySelector('[name=csvRegion]').value,
            year: state.summary.year,
          });
          paint();
        }
      } else if (state.mode === 'manual') {
        recomputeManual();
      }
    });

    if (downloadBtn) {
      downloadBtn.addEventListener('click', function () {
        var exportCanvas = document.createElement('canvas');
        exportCanvas.width = 1080;
        exportCanvas.height = 1920;
        renderYearCard(exportCanvas, state, 2);
        var link = document.createElement('a');
        link.download = 'inertial-2026-' + state.style + '.png';
        link.href = exportCanvas.toDataURL('image/png');
        link.click();
        track('web_year_tool_card_downloaded', { mode: state.mode, style: state.style });
      });
    }

    if (canvas) renderYearCard(canvas, state, 1);
  }

  var TOOLS = {
    'pace-calculator': paceCalculator,
    'race-predictor': racePredictor,
    'heart-rate-zones': heartRateZones,
    'year-in-review': yearInReview,
  };

  document.querySelectorAll('[data-tool]').forEach(function (root) {
    var fn = TOOLS[root.getAttribute('data-tool')];
    if (fn) fn(root);
  });

  // Exposed only so test/client-parity.test.ts can check this file against
  // apps/site/lib. Nothing on a page reads it.
  window.__plainWordsTools = {
    KM_PER_MILE: KM_PER_MILE,
    DISTANCES: DISTANCES,
    formatDuration: formatDuration,
    parseDuration: parseDuration,
    formatPace: formatPace,
    riegel: riegel,
    vdotFromRace: vdotFromRace,
    timeForVdot: timeForVdot,
    cameronPredict: cameronPredict,
    pickOverlandTrip: pickOverlandTrip,
    everestMultiple: everestMultiple,
    summarizeYearTotals: summarizeYearTotals,
    parseActivityCsv: parseActivityCsv,
  };
})();
