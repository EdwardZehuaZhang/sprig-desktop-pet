// The cards Sprig drags in. Which one this is comes from the window's query:
//   camera        asks for a photo, which is saved and sent to her friends.
//                 With data.replyTo it's an answer to that friend's photo.
//                 The camera only turns on after she clicks "Open camera",
//                 and turns off as soon as the photo is taken or the card goes.
//   friend-photo  a photo a friend took with their Sprig, with the choice to
//                 reply with one of her own.
//   timer       offers a focus timer while she works. Start it and Sprig
//               takes the card away again.
//   timer-done  brought back when the timer runs out.

const $ = (id) => document.getElementById(id);
const host = window.card;
const data = host.data || {};

// The character's own colours and name (Sprig's mint stays as the default).
const theme = host.theme;
if (theme) {
  const vars = { mint: theme.line, milk: theme.soft, deep: theme.deep, bead: theme.ink, paper: theme.paper, muted: theme.muted, shadow: theme.shadow };
  for (const [k, v] of Object.entries(vars)) if (v) document.documentElement.style.setProperty(`--${k}`, v);
  $("title").textContent = `${theme.name}'s camera`;
}

function say(main, small) {
  $("msg").innerHTML = "";
  $("msg").append(main);
  if (small) {
    $("msg").append(document.createElement("br"));
    const s = document.createElement("small");
    s.textContent = small;
    $("msg").append(s);
  }
}

// He has let go of the card: now its buttons work.
host.onReady(() => {
  document.querySelectorAll("button:disabled").forEach((b) => (b.disabled = false));
});

$("done").onclick = () => {
  host.answer("dismiss");
  host.close();
};

// ---- timer dial ------------------------------------------------------------

// Fill the ring by `share` (0 to 1) and print the minutes in the middle.
function setDial(minutes, share) {
  $("dialNum").textContent = String(minutes);
  $("dialUnit").textContent = minutes === 1 ? "minute" : "minutes";
  const a = Math.min(0.9999, share) * Math.PI * 2;
  const x = 60 + 50 * Math.sin(a);
  const y = 62 - 50 * Math.cos(a);
  $("arc").setAttribute("d", share <= 0 ? "" : `M 60 12 A 50 50 0 ${a > Math.PI ? 1 : 0} 1 ${x.toFixed(2)} ${y.toFixed(2)}`);
}

// SVG elements have no `hidden` property, so set the attribute itself.
const show = (id, on) => $(id).toggleAttribute("hidden", !on);
const mins = (m) => `${m} ${m === 1 ? "minute" : "minutes"}`;

function showDial() {
  show("lens", false);
  show("dial", true);
}

if (host.kind === "timer") {
  $("title").textContent = "Focus timer";
  showDial();
  say(data.app ? `Working hard in ${data.app}?` : "Time to focus?", "Start a pomodoro and I'll leave you to it.");
  const choices = host.demo ? [1, 25, 45, 60] : [25, 45, 60];
  let minutes = 45;
  setDial(minutes, minutes / 60);
  for (const m of choices) {
    const b = document.createElement("button");
    b.textContent = `${m} min`;
    b.disabled = true;
    b.setAttribute("aria-pressed", String(m === minutes));
    b.onclick = () => {
      minutes = m;
      setDial(m, m / 60);
      $("pick").querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    };
    $("pick").append(b);
  }
  $("pick").hidden = false;
  $("open").textContent = "Start";
  $("later").onclick = () => {
    host.answer("dismiss");
    host.close();
  };
  $("open").onclick = () => {
    host.startTimer(minutes);
    $("pick").hidden = true;
    $("ask").hidden = true;
    say("Started!", `See you in ${mins(minutes)}.`);
    // Sprig comes back for the card and takes it off the screen.
    host.answer("start");
  };
} else if (host.kind === "timer-done") {
  $("title").textContent = "Time's up";
  showDial();
  setDial(data.minutes ?? 45, 1);
  say(`${mins(data.minutes ?? 45)} done!`, "Stand up, stretch, look out of the window for a bit.");
  $("ask").hidden = true;
  $("show").hidden = true;
  $("done").disabled = true;
  $("after").hidden = false;
} else if (host.kind === "friend-photo") {
  friendPhoto();
} else {
  camera();
}

// ---- a friend's photo -------------------------------------------------------------

function friendPhoto() {
  const from = data.from || "A friend";
  $("title").textContent = `From ${from}`;
  host.getPhoto(data.id).then((url) => {
    if (!url) return;
    $("still").src = url;
    $("still").hidden = false;
    $("lens").toggleAttribute("hidden", true);
  });
  say(`${from} sent you a photo`, "Reply with one of you?");
  $("later").textContent = "Later";
  $("open").textContent = "Reply";
  $("later").onclick = () => {
    host.answer("dismiss");
    host.close();
  };
  // Sprig goes off to fetch the camera for her reply.
  $("open").onclick = () => {
    host.answer("reply");
    host.close();
  };
}

// ---- camera ------------------------------------------------------------------

function camera() {
  let stream = null;
  let saved = null;
  const replyTo = data.replyTo || null;
  if (replyTo) {
    $("title").textContent = `Reply to ${replyTo}`;
    say(`Send ${replyTo} one back?`, "Take a photo of you.");
  }

  const stopCamera = () => {
    if (stream) stream.getTracks().forEach((t) => t.stop());
    stream = null;
  };
  window.addEventListener("beforeunload", stopCamera);

  const noCamera = () => {
    stopCamera();
    say("I can't see the camera.", "Allow it in System Settings, Privacy & Security, Camera.");
    $("ask").hidden = true;
    $("show").hidden = true;
    $("after").hidden = false;
  };

  $("later").onclick = () => {
    host.answer("dismiss");
    host.close();
  };
  $("done").onclick = () => host.close();
  $("show").onclick = () => saved && host.showPhoto(saved);

  $("open").onclick = async () => {
    $("open").disabled = true;
    const allowed = await host.askCamera();
    if (!allowed) return noCamera();
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false });
    } catch {
      return noCamera();
    }
    $("video").srcObject = stream;
    show("lens", false);
    $("video").hidden = false;
    $("shutter").hidden = false;
    $("ask").hidden = true;
    say("Smile!", "Press the button when you're ready.");
  };

  $("shutter").onclick = async () => {
    const v = $("video");
    const c = document.createElement("canvas");
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    const g = c.getContext("2d");
    // Keep the photo the same way round as the preview she saw.
    g.translate(c.width, 0);
    g.scale(-1, 1);
    g.drawImage(v, 0, 0);
    const url = c.toDataURL("image/jpeg", 0.92);
    stopCamera();

    $("flash").classList.add("on");
    requestAnimationFrame(() => requestAnimationFrame(() => $("flash").classList.remove("on")));
    $("still").src = url;
    $("still").hidden = false;
    $("video").hidden = true;
    $("shutter").hidden = true;

    const result = await host.savePhoto(url, replyTo);
    saved = result?.file || null;
    host.answer("photo");
    if (!saved) say("I couldn't save it, sorry.");
    else if (result.sent) say(replyTo ? `Sent to ${replyTo}!` : "Sent to your friends!", "A copy is in Pictures, in the Sprig folder.");
    else say("Got it!", "Saved to Pictures, in the Sprig folder.");
    $("show").disabled = !saved;
    $("after").hidden = false;
  };

  // The close button stops the camera before the card goes.
  $("close").onclick = () => {
    stopCamera();
    host.close();
  };
}

if (host.kind !== "camera") $("close").onclick = () => host.close();
