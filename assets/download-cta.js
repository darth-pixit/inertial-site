/**
 * Progressive enhancement for OS-aware Inertial download boxes.
 *
 * The HTML always renders both iPhone (App Store) and Android (Google Play) links
 * so crawlers and no-JS readers get complete content. When JavaScript runs on
 * iOS or Android, the matching platform link is promoted to the primary CTA.
 */
(function () {
  'use strict';
  var boxes = document.querySelectorAll('[data-platform-cta]');
  if (!boxes.length) return;

  var ua = (typeof navigator !== 'undefined' && navigator.userAgent) || '';
  var platform = (typeof navigator !== 'undefined' && navigator.platform) || '';
  var touchPoints = (typeof navigator !== 'undefined' && navigator.maxTouchPoints) || 0;

  var isIOS = /iPhone|iPad|iPod/i.test(ua) || (platform === 'MacIntel' && touchPoints > 1);
  var isAndroid = !isIOS && /Android/i.test(ua);
  var detected = isIOS ? 'ios' : isAndroid ? 'android' : 'desktop';

  var notes = {
    ios: 'iPhone detected — opens Inertial directly on the App Store.',
    android: 'Android detected — opens Inertial on Google Play.',
    desktop: 'Available for iPhone (App Store) and Android (Google Play).',
  };

  for (var i = 0; i < boxes.length; i++) {
    var box = boxes[i];
    box.setAttribute('data-detected', detected);
    var note = box.querySelector('[data-platform-note]');
    if (note) note.textContent = notes[detected];
  }
})();
