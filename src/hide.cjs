// Hiding the pet for a while without quitting. Pure logic only (no Electron),
// so main.cjs can use it and the tests can check it. A hide is either for a set
// time or open ended, until she brings him back from the tray.

const MINUTE = 60 * 1000;

// What the tray offers. `ms: null` means no end time.
const HIDE_CHOICES = [
  { label: "Hide for 30 minutes", ms: 30 * MINUTE },
  { label: "Hide for 1 hour", ms: 60 * MINUTE },
  { label: "Hide for 2 hours", ms: 120 * MINUTE },
  { label: "Hide until I bring {name} back", ms: null },
];

// The hide that starts now. `until` is a time in ms, or null for no end.
function startHide(now, ms) {
  return { since: now, until: ms === null ? null : now + ms };
}

// True once a timed hide has run out. An open ended hide never does.
function hideExpired(hide, now) {
  return Boolean(hide) && hide.until !== null && now >= hide.until;
}

// "Hidden until 15:42", or "Hidden until you bring him back". Written as a clock
// time, not minutes left, so the tray menu doesn't go stale while it sits there.
function hideLabel(hide, name = "Sprig") {
  if (!hide) return "";
  if (hide.until === null) return `Hidden until you bring ${name} back`;
  const at = new Date(hide.until);
  const pad = (n) => String(n).padStart(2, "0");
  return `Hidden until ${pad(at.getHours())}:${pad(at.getMinutes())}`;
}

module.exports = { HIDE_CHOICES, startHide, hideExpired, hideLabel };
