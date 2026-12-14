// Executado no mundo MAIN em document_start para detectar início e fim de compartilhamento de tela
(function () {
  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== "function") {
    return;
  }

  const originalGetDisplayMedia = navigator.mediaDevices.getDisplayMedia.bind(navigator.mediaDevices);
  const activeStreams = new Set();

  function notifyState() {
    window.postMessage(
      {
        source: "desfoque-ao-cubo",
        type: "SCREEN_SHARE_STATE",
        active: activeStreams.size > 0
      },
      "*"
    );
  }

  function trackStream(stream) {
    if (!stream || typeof stream.getTracks !== "function") return;
    activeStreams.add(stream);
    notifyState();

    const checkEnded = () => {
      const hasLiveTrack = stream.getTracks().some((t) => t.readyState === "live");
      if (!hasLiveTrack || !stream.active) {
        if (activeStreams.delete(stream)) {
          notifyState();
        }
      }
    };

    for (const track of stream.getTracks()) {
      track.addEventListener("ended", checkEnded, { once: true });
    }
    stream.addEventListener("inactive", checkEnded, { once: true });
  }

  navigator.mediaDevices.getDisplayMedia = async function (...args) {
    const stream = await originalGetDisplayMedia(...args);
    trackStream(stream);
    return stream;
  };
})();
