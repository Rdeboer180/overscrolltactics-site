// Hero reel: a silent loop that behaves itself.
//
// The video is decorative (aria-hidden, not focusable, pointer-events: none) —
// this button is its only control. Three things it has to get right:
//
//   1. Auto-playing motion runs past five seconds, so it must be stoppable
//      (WCAG 2.2.2). The button is that stop.
//   2. Reduced motion means nothing moves unasked. The markup carries
//      `autoplay` so the no-JS case still shows the reel; here we undo it and
//      leave the poster, with the button offering to play.
//   3. Autoplay can be refused (Low Power Mode, data saver). Reflect what the
//      element is actually doing rather than what we asked for.
(function () {
  var video = document.getElementById("hero-reel");
  var toggle = document.getElementById("hero-reel-toggle");
  if (!video || !toggle) return;

  var quiet = window.matchMedia("(prefers-reduced-motion: reduce)");

  function sync() {
    var playing = !video.paused && !video.ended;
    toggle.setAttribute("aria-label", playing ? "Pause the preview" : "Play the preview");
  }

  function play() {
    var p = video.play();
    // Older browsers return undefined; newer ones a promise that can reject.
    if (p && typeof p.catch === "function") p.catch(sync);
  }

  if (quiet.matches) {
    video.pause();
    video.removeAttribute("autoplay");
  }

  toggle.addEventListener("click", function () {
    // Once someone has chosen, stop second-guessing them on scroll.
    video.dataset.userSet = video.paused ? "play" : "pause";
    if (video.paused) play();
    else video.pause();
    sync();
  });

  video.addEventListener("play", sync);
  video.addEventListener("pause", sync);

  // A loop nobody can see is just battery. Resume only if it was running and
  // the visitor has not asked for it to stay paused.
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (quiet.matches || video.dataset.userSet === "pause") return;
          if (entry.isIntersecting) play();
          else video.pause();
        });
      },
      { threshold: 0.1 }
    ).observe(video);
  }

  sync();
})();
