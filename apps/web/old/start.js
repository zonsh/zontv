// Runs first on a browser too old for ZonTV's own build (index.html asks it one question), and says
// what this page loads instead: the same app in older words (old/index.ts), or, where not even that
// runs, what to do. Whatever index.html has below stays unread, in a <noscript>.
//
// The oldest JavaScript there is, not built or checked by anything: TVs have engines back to 38.
;(function () {
  var css = window.CSS && CSS.supports
  // Chromium 85: the newest thing the older build can't do without. Before 84 rows have no gaps.
  if (css && 'noModule' in document.createElement('script') && 'replaceAll' in String.prototype) {
    document.write('<link rel="stylesheet" href="/assets/STYLES"><body><div id="root"></div><script type="module" src="/assets/SCRIPT"></' + 'script><noscript>')
    return
  }
  var german = /^de/i.test(navigator.language || '')
  document.documentElement.lang = german ? 'de' : 'en'
  document.write(
    '<body style="margin:0;background:#000;color:#f6f6f4;font:1.6em/1.45 sans-serif"><div style="max-width:32em;margin:0 auto;padding:18vh 6% 0"><h1 style="margin:0 0 .5em;font-size:1.8em;font-weight:400">' +
      (german ? 'Dieser Browser ist zu alt für ZonTV' : 'This browser is too old for ZonTV') +
      '</h1><p style="opacity:.75">' +
      (german
        ? 'ZonTV läuft auf LG-Fernsehern ab 2022 (webOS 22) und Samsung-Fernsehern ab 2022. Schau in den Einstellungen des Fernsehers nach einem Update, oder nimm einen Stick oder eine Box am HDMI-Anschluss, zum Beispiel einen Fire TV Stick.'
        : 'ZonTV runs on LG TVs from 2022 on (webOS 22) and Samsung TVs from 2022 on. Look for an update in the TV’s settings, or use a stick or box on its HDMI port, a Fire TV Stick for example.') +
      '</p></div><noscript>',
  )
})()
