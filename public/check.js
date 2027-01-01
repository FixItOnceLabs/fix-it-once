// Written in old JavaScript on purpose, so that old browsers can run it and show the message.
(function () {
  function works() {
    try {
      new RegExp('(?<!\\p{L})a', 'u')
      return !!(window.CSS && CSS.supports('color', 'color-mix(in oklab, red, blue)') && CSS.supports('selector(:has(a))') && [].findLast)
    } catch (e) {
      return false
    }
  }
  if (!works()) {
    window.fixOnceUnsupported = true
    document.getElementById('unsupported').hidden = false
  }
})()
